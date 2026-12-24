import { createRuntimeAPI } from '@/lib/api-validator';
import type {
  HitBox,
  HitTestResult,
  ImportedAsset,
  ResizeCorner,
  StudioState,
  TimelineClip,
} from '@/types/studio';

let renderedHitBoxes: HitBox[] = [];
let audioCtx: AudioContext | null = null;
let activeAudioNodes: { source: AudioBufferSourceNode; gainNode: GainNode }[] = [];

// Cache compiled clip scripts so we don't call `new Function()` 60 times/sec
type CompiledScript = (
  ctx: CanvasRenderingContext2D,
  studio: ReturnType<typeof createRuntimeAPI>,
  progress: number,
  currentTime: number,
  duration: number,
  width: number,
  height: number,
  assets: Record<string, HTMLImageElement | HTMLVideoElement | null | undefined>
) => void;

const compiledScriptCache = new Map<string, CompiledScript>();
const MAX_SCRIPT_CACHE = 100;

function getCompiledScript(code: string): CompiledScript {
  const cached = compiledScriptCache.get(code);
  if (cached) return cached;

  const fn = new Function(
    'ctx',
    'studio',
    'progress',
    'currentTime',
    'duration',
    'width',
    'height',
    'assets',
    code
  ) as CompiledScript;

  if (compiledScriptCache.size >= MAX_SCRIPT_CACHE) {
    const firstKey = compiledScriptCache.keys().next().value;
    if (firstKey !== undefined) compiledScriptCache.delete(firstKey);
  }
  compiledScriptCache.set(code, fn);
  return fn;
}

export function clearScriptCache(): void {
  compiledScriptCache.clear();
}

export function revokeAssetUrls(assets: ImportedAsset[]): void {
  assets.forEach((a) => {
    if (a.objectUrl) {
      try {
        URL.revokeObjectURL(a.objectUrl);
      } catch {
        // Ignore already-revoked URLs
      }
    }
  });
}

export function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export async function decodeAudioAsset(
  blob: Blob
): Promise<{ audioBuffer: AudioBuffer | null; waveform: number[] }> {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return { audioBuffer: null, waveform: [] };
    const arrayBuf = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuf);

    const rawData = audioBuffer.getChannelData(0);
    const samples = 60;
    const blockSize = Math.max(1, Math.floor(rawData.length / samples));
    const waveform: number[] = [];
    for (let i = 0; i < samples; i++) {
      let sum = 0;
      for (let j = 0; j < blockSize; j++) {
        sum += Math.abs(rawData[i * blockSize + j] || 0);
      }
      waveform.push(Math.min(1, (sum / blockSize) * 2.5));
    }
    return { audioBuffer, waveform };
  } catch {
    return { audioBuffer: null, waveform: [] };
  }
}

export function stopAllAudio(): void {
  activeAudioNodes.forEach((node) => {
    try {
      node.source.stop();
      node.source.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
  });
  activeAudioNodes = [];
}

function scheduleClipAudio(
  ctx: BaseAudioContext,
  targetDest: AudioNode,
  clip: TimelineClip,
  asset: ImportedAsset,
  baseTime: number,
  startTimeSec: number
): { source: AudioBufferSourceNode; gainNode: GainNode } | null {
  if (!asset.audioBuffer) return null;

  const clipEnd = clip.start + clip.duration;
  if (clipEnd <= startTimeSec) return null;

  const source = ctx.createBufferSource();
  source.buffer = asset.audioBuffer;

  const gainNode = ctx.createGain();
  const baseVol = (clip.volume !== undefined ? clip.volume : 100) / 100;
  const fadeIn = Number(clip.fadeIn) || 0;
  const fadeOut = Number(clip.fadeOut) || 0;

  const delay = Math.max(0, clip.start - startTimeSec);
  const offset = Math.max(0, startTimeSec - clip.start);
  const playDuration = Math.min(clip.duration - offset, asset.audioBuffer.duration - offset);
  if (playDuration <= 0) return null;

  const startAt = baseTime + delay;
  const effFadeIn = Math.min(fadeIn, playDuration);
  const effFadeOut = Math.min(fadeOut, Math.max(0, playDuration - effFadeIn));

  if (effFadeIn > 0 && offset < effFadeIn) {
    const startGain = Math.max(0.001, baseVol * (offset / effFadeIn));
    gainNode.gain.setValueAtTime(startGain, startAt);
    gainNode.gain.linearRampToValueAtTime(baseVol, startAt + (effFadeIn - offset));
  } else {
    gainNode.gain.setValueAtTime(baseVol, startAt);
  }

  if (effFadeOut > 0) {
    gainNode.gain.setValueAtTime(baseVol, startAt + playDuration - effFadeOut);
    gainNode.gain.linearRampToValueAtTime(0.001, startAt + playDuration);
  }

  source.connect(gainNode);
  gainNode.connect(targetDest);
  source.start(startAt, offset, playDuration);

  return { source, gainNode };
}

export function startAudioPlayback(
  state: StudioState,
  startTimeSec: number,
  destinationNode: AudioNode | null = null
): void {
  stopAllAudio();
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const targetDest = destinationNode || ctx.destination;
  const now = ctx.currentTime;
  const assetsPool = state.importedAssets || [];

  state.clips
    .filter((c) => c.type === 'audio')
    .forEach((clip) => {
      const asset = assetsPool.find((a) => a.id === clip.assetId);
      if (!asset) return;
      const node = scheduleClipAudio(ctx, targetDest, clip, asset, now, startTimeSec);
      if (node) activeAudioNodes.push(node);
    });
}

/**
 * Renders all timeline audio clips into a single mixed AudioBuffer using OfflineAudioContext
 * so WebCodecs MP4/WebM exports include exact volume & fade envelopes.
 */
export async function renderMixedAudioBuffer(
  state: StudioState,
  durationSec: number,
  sampleRate = 48000
): Promise<AudioBuffer | null> {
  const audioClips = state.clips.filter((c) => c.type === 'audio');
  if (audioClips.length === 0) return null;

  const assetsPool = state.importedAssets || [];
  const hasDecoded = audioClips.some((clip) => {
    const asset = assetsPool.find((a) => a.id === clip.assetId);
    return Boolean(asset?.audioBuffer);
  });
  if (!hasDecoded) return null;

  const length = Math.max(1, Math.ceil(durationSec * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);

  audioClips.forEach((clip) => {
    const asset = assetsPool.find((a) => a.id === clip.assetId);
    if (!asset) return;
    scheduleClipAudio(offline, offline.destination, clip, asset, 0, 0);
  });

  return await offline.startRendering();
}

/**
 * Awaits `<video>` seek completion for all active video clips at `currentTime`
 * so frame-by-frame exports never capture stale frames.
 */
export async function seekVideoElementsForTime(
  state: StudioState,
  currentTime: number
): Promise<void> {
  const globalAnimSpeed = state.globalAnimSpeed !== undefined ? Number(state.globalAnimSpeed) : 1;
  const assetsPool = state.importedAssets || [];
  const promises: Promise<void>[] = [];

  for (const clip of state.clips) {
    if (clip.type !== 'video') continue;
    if (currentTime < clip.start || currentTime > clip.start + clip.duration) continue;

    const asset = assetsPool.find((a) => a.id === clip.assetId);
    const el = asset?.element;
    if (!(el instanceof HTMLVideoElement) || !Number.isFinite(el.duration) || el.duration <= 0) {
      continue;
    }

    const clipSpeed = clip.speed !== undefined ? Number(clip.speed) : 1;
    const localTime = currentTime - clip.start;
    const targetVidTime = (localTime * clipSpeed * globalAnimSpeed) % el.duration;

    if (Math.abs(el.currentTime - targetVidTime) > 0.03) {
      promises.push(
        new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            el.removeEventListener('seeked', finish);
            resolve();
          };
          el.addEventListener('seeked', finish, { once: true });
          el.currentTime = targetVidTime;
          setTimeout(finish, 250);
        })
      );
    }
  }

  if (promises.length > 0) {
    await Promise.all(promises);
  }
}

function applyClipMotion(clip: TimelineClip, localTime: number, effectiveSpeed = 1) {
  const anim = clip.animation || 'none';
  const scaledLocalTime = localTime * effectiveSpeed;
  const p = clip.duration > 0 ? Math.max(0, Math.min(1, scaledLocalTime / clip.duration)) : 1;
  let alpha = clip.opacity !== undefined ? clip.opacity : 1;
  let scale = (clip.scale !== undefined ? clip.scale : 100) / 100;
  let dx = 0;
  let dy = 0;

  if (anim === 'fadeIn') {
    alpha *= Math.min(1, p * 3);
  } else if (anim === 'zoomIn') {
    scale *= 0.65 + 0.35 * Math.min(1, p * 2.5);
    alpha *= Math.min(1, p * 3);
  } else if (anim === 'slideUp') {
    const ease = 1 - Math.pow(1 - Math.min(1, p * 2.5), 3);
    dy = (1 - ease) * 70;
    alpha *= Math.min(1, p * 3);
  } else if (anim === 'slideLeft') {
    const ease = 1 - Math.pow(1 - Math.min(1, p * 2.5), 3);
    dx = (1 - ease) * 90;
    alpha *= Math.min(1, p * 3);
  } else if (anim === 'float') {
    dy = Math.sin(scaledLocalTime * 4) * 12;
  } else if (anim === 'pulse') {
    scale *= 1 + Math.sin(scaledLocalTime * 6) * 0.05;
  }

  if (clip.transition === 'crossfade') {
    const edge = Math.min(0.4, clip.duration * 0.25);
    if (localTime < edge) alpha *= localTime / edge;
    if (clip.duration - localTime < edge) alpha *= (clip.duration - localTime) / edge;
  } else if (clip.transition === 'pop') {
    const popP = Math.min(1, scaledLocalTime / 0.35);
    scale *= 0.5 + 0.5 * popP;
  } else if (clip.transition === 'wipeRight') {
    const wipeP = Math.min(1, scaledLocalTime / 0.4);
    const ease = 1 - Math.pow(1 - wipeP, 3);
    dx -= (1 - ease) * 160;
    alpha *= ease;
  }

  return { alpha, scale, dx, dy };
}

function executeCodeClip(
  ctx: CanvasRenderingContext2D,
  logicalWidth: number,
  logicalHeight: number,
  clip: TimelineClip,
  currentTime: number,
  globalAnimSpeed: number,
  importedAssets: ImportedAsset[],
  onRuntimeError?: (msg: string | null) => void
) {
  if (!clip.code || !clip.code.trim()) return;

  const clipSpeed = clip.speed !== undefined ? Number(clip.speed) : 1;
  const effectiveSpeed = clipSpeed * globalAnimSpeed;
  const rawLocalTime = Math.max(0, currentTime - clip.start);
  const localTime = rawLocalTime * effectiveSpeed;
  const clipDuration = Math.max(0.01, clip.duration);
  const clipProgress = Math.max(0, Math.min(1, localTime / clipDuration));

  const legacyAssetsMap: Record<string, HTMLImageElement | HTMLVideoElement | null | undefined> =
    {};
  importedAssets.forEach((a, idx) => {
    const key = `${a.name.replace(/[^a-zA-Z0-9_]/g, '_')}_${idx}`;
    legacyAssetsMap[key] = a.element;
  });

  const { alpha, scale, dx, dy } = applyClipMotion(clip, rawLocalTime, effectiveSpeed);
  const offsetX = (clip.x !== undefined ? clip.x : logicalWidth / 2) - logicalWidth / 2 + dx;
  const offsetY = (clip.y !== undefined ? clip.y : logicalHeight / 2) - logicalHeight / 2 + dy;
  const rad = ((clip.rotation || 0) * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(logicalWidth / 2 + offsetX, logicalHeight / 2 + offsetY);
  ctx.rotate(rad);
  ctx.scale(scale, scale);
  ctx.translate(-logicalWidth / 2, -logicalHeight / 2);

  try {
    const dummyObjects: Record<string, unknown>[] = [];
    const runtimeStudio = createRuntimeAPI(
      ctx,
      logicalWidth,
      logicalHeight,
      localTime,
      clipDuration,
      importedAssets,
      dummyObjects
    );
    const fn = getCompiledScript(clip.code);
    fn(
      ctx,
      runtimeStudio,
      clipProgress,
      localTime,
      clipDuration,
      logicalWidth,
      logicalHeight,
      legacyAssetsMap
    );
    if (onRuntimeError) onRuntimeError(null);
  } catch (err) {
    if (onRuntimeError) {
      onRuntimeError(
        `Clip "${clip.name}": ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } finally {
    ctx.restore();
  }
}

export function renderFrame(
  canvas: HTMLCanvasElement,
  state: StudioState,
  onRuntimeError?: (msg: string | null) => void
): void {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  const actualW = canvas.width;
  const actualH = canvas.height;

  const isPortrait = state.aspect === '9:16';
  const logicalW = isPortrait ? 720 : 1280;
  const logicalH = isPortrait ? 1280 : 720;

  const scaleX = actualW / logicalW;
  const scaleY = actualH / logicalH;

  const currentTime = state.currentTime;
  const globalAnimSpeed = state.globalAnimSpeed !== undefined ? Number(state.globalAnimSpeed) : 1;
  const importedAssets = state.importedAssets || [];

  renderedHitBoxes = [];

  ctx.save();
  ctx.clearRect(0, 0, actualW, actualH);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, actualW, actualH);

  ctx.scale(scaleX, scaleY);

  const layerOrder = ['code', 'video', 'image', 'motion', 'text'];
  const activeClips = state.clips.filter(
    (c) => c.type !== 'audio' && currentTime >= c.start && currentTime <= c.start + c.duration
  );

  activeClips.sort((a, b) => layerOrder.indexOf(a.track) - layerOrder.indexOf(b.track));

  let hadError = false;
  const reportError = onRuntimeError
    ? (msg: string | null) => {
        if (msg) {
          hadError = true;
          onRuntimeError(msg);
        }
      }
    : undefined;

  activeClips.forEach((clip) => {
    if (clip.type === 'code') {
      executeCodeClip(
        ctx,
        logicalW,
        logicalH,
        clip,
        currentTime,
        globalAnimSpeed,
        importedAssets,
        reportError
      );

      const clipSpeed = clip.speed !== undefined ? Number(clip.speed) : 1;
      const { scale } = applyClipMotion(
        clip,
        Math.max(0, currentTime - clip.start),
        clipSpeed * globalAnimSpeed
      );
      const w = clip.width || Math.round(logicalW * 0.85);
      const h = clip.height || Math.round(logicalH * 0.85);
      const x = clip.x !== undefined ? clip.x : logicalW / 2;
      const y = clip.y !== undefined ? clip.y : logicalH / 2;
      renderedHitBoxes.push({
        id: clip.id,
        clipRef: clip,
        x,
        y,
        width: w,
        height: h,
        scale,
        rotation: clip.rotation || 0,
      });
      return;
    }

    const clipSpeed = clip.speed !== undefined ? Number(clip.speed) : 1;
    const effectiveSpeed = clipSpeed * globalAnimSpeed;
    const localTime = currentTime - clip.start;
    const { alpha, scale, dx, dy } = applyClipMotion(clip, localTime, effectiveSpeed);

    const x = (clip.x !== undefined ? clip.x : logicalW / 2) + dx;
    const y = (clip.y !== undefined ? clip.y : logicalH / 2) + dy;
    let w = clip.width || 300;
    let h = clip.height || 180;
    const rad = ((clip.rotation || 0) * Math.PI) / 180;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    ctx.rotate(rad);
    ctx.scale(scale, scale);

    if (clip.type === 'video' || clip.type === 'image') {
      const asset = importedAssets.find((a) => a.id === clip.assetId);
      if (asset && asset.element) {
        if (
          asset.element instanceof HTMLVideoElement &&
          Number.isFinite(asset.element.duration) &&
          asset.element.duration > 0
        ) {
          const targetVidTime = (localTime * effectiveSpeed) % asset.element.duration;
          if (Math.abs(asset.element.currentTime - targetVidTime) > 0.08) {
            asset.element.currentTime = targetVidTime;
          }
        }
        ctx.drawImage(asset.element, -w / 2, -h / 2, w, h);
      }
    } else if (clip.type === 'motion') {
      ctx.fillStyle = clip.color || '#6366f1';
      if (clip.shapeType === 'circle') {
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (clip.shapeType === 'roundRect' && typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 16);
        ctx.fill();
      } else {
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }
    } else if (clip.type === 'text') {
      const fontSize = clip.fontSize || 42;
      const lineHeight = fontSize * 1.25;
      const lines = String(clip.text || 'Text').split('\n');
      ctx.fillStyle = clip.color || '#ffffff';
      ctx.font = `bold ${fontSize}px ${clip.fontFamily || 'sans-serif'}`;
      ctx.textAlign = clip.align || 'center';
      ctx.textBaseline = 'middle';
      if ('letterSpacing' in ctx && clip.spacing !== undefined) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
          `${clip.spacing}px`;
      }

      let maxLineWidth = 80;
      const totalH = lines.length * lineHeight;
      const startY = -totalH / 2 + lineHeight / 2;
      lines.forEach((line, idx) => {
        const measured = ctx.measureText(line);
        if (measured.width > maxLineWidth) maxLineWidth = measured.width;
        ctx.fillText(line, 0, startY + idx * lineHeight);
      });

      w = Math.max(80, Math.ceil(maxLineWidth + 16));
      h = Math.max(fontSize, Math.ceil(totalH + 8));
    }

    ctx.restore();

    renderedHitBoxes.push({
      id: clip.id,
      clipRef: clip,
      x,
      y,
      width: w,
      height: h,
      scale,
      rotation: clip.rotation || 0,
    });

    if (clip.id === state.selectedClipId) {
      const scaledW = w * scale;
      const scaledH = h * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rad);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-scaledW / 2 - 4, -scaledH / 2 - 4, scaledW + 8, scaledH + 8);
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      const corners: [number, number][] = [
        [-scaledW / 2 - 4, -scaledH / 2 - 4],
        [scaledW / 2 + 4, -scaledH / 2 - 4],
        [-scaledW / 2 - 4, scaledH / 2 + 4],
        [scaledW / 2 + 4, scaledH / 2 + 4],
      ];
      corners.forEach(([cx, cy]) => {
        ctx.fillRect(cx - 5, cy - 5, 10, 10);
        ctx.strokeRect(cx - 5, cy - 5, 10, 10);
      });
      ctx.restore();
    }
  });

  if (onRuntimeError && !hadError) {
    onRuntimeError(null);
  }

  ctx.restore();
}

/**
 * Rotation & scale aware hit-testing that also detects corner resize handles.
 */
export function hitTestDetailed(
  logicalX: number,
  logicalY: number,
  selectedClipId: string | null
): HitTestResult | null {
  for (let i = renderedHitBoxes.length - 1; i >= 0; i--) {
    const box = renderedHitBoxes[i];
    const rad = ((box.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(-rad);
    const sin = Math.sin(-rad);
    const dx = logicalX - box.x;
    const dy = logicalY - box.y;
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const halfW = ((box.width || 100) * (box.scale || 1)) / 2;
    const halfH = ((box.height || 60) * (box.scale || 1)) / 2;

    if (box.id === selectedClipId) {
      const handleRadius = 14;
      const handles: { corner: ResizeCorner; cx: number; cy: number }[] = [
        { corner: 'nw', cx: -halfW - 4, cy: -halfH - 4 },
        { corner: 'ne', cx: halfW + 4, cy: -halfH - 4 },
        { corner: 'sw', cx: -halfW - 4, cy: halfH + 4 },
        { corner: 'se', cx: halfW + 4, cy: halfH + 4 },
      ];
      for (const h of handles) {
        if (Math.abs(localX - h.cx) <= handleRadius && Math.abs(localY - h.cy) <= handleRadius) {
          return { box, corner: h.corner };
        }
      }
    }

    if (Math.abs(localX) <= halfW + 8 && Math.abs(localY) <= halfH + 8) {
      return { box, corner: null };
    }
  }
  return null;
}

export function hitTest(logicalX: number, logicalY: number): HitBox | null {
  const res = hitTestDetailed(logicalX, logicalY, null);
  return res ? res.box : null;
}
