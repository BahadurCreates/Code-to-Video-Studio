import {
  ensureAudioContext,
  renderFrame,
  renderMixedAudioBuffer,
  seekVideoElementsForTime,
  startAudioPlayback,
  stopAllAudio,
} from '@/lib/renderer';
import type { StudioState } from '@/types/studio';

export interface ExportProgressCallbacks {
  onStatus: (label: string, percent: number) => void;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Hardware-accelerated video + mixed audio export powered by Mediabunny & WebCodecs.
 * Supports both MP4 (H.264/AAC or supported codec) and WebM (VP9/Opus)
 * with full OfflineAudioContext mixing.
 */
export async function exportWithMediabunny(
  state: StudioState,
  targetCanvas: HTMLCanvasElement,
  format: 'mp4' | 'webm',
  exportDuration: number,
  w: number,
  h: number,
  fps: number,
  callbacks: ExportProgressCallbacks
): Promise<void> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('WebCodecs API is not supported in this browser.');
  }

  // Ensure even dimensions required by H.264 / MP4 encoders
  const evenW = Math.max(2, w & ~1);
  const evenH = Math.max(2, h & ~1);
  if (targetCanvas.width !== evenW) targetCanvas.width = evenW;
  if (targetCanvas.height !== evenH) targetCanvas.height = evenH;

  const {
    AudioBufferSource,
    BufferTarget,
    CanvasSource,
    getFirstEncodableAudioCodec,
    getFirstEncodableVideoCodec,
    Mp4OutputFormat,
    Output,
    Quality,
    WebMOutputFormat,
  } = await import('mediabunny');

  const quality = new Quality('high');
  const outputFormat =
    format === 'mp4'
      ? new Mp4OutputFormat({ fastStart: 'in-memory' })
      : new WebMOutputFormat();
  const target = new BufferTarget();
  const output = new Output({ format: outputFormat, target });

  const supportedVideoCodecs = outputFormat.getSupportedVideoCodecs();
  const videoCodec = await getFirstEncodableVideoCodec(supportedVideoCodecs, {
    width: evenW,
    height: evenH,
    quality,
    frameRate: fps,
  });
  if (!videoCodec) {
    throw new Error(
      `No supported ${format.toUpperCase()} video codec found in this browser for ${evenW}×${evenH} @ ${fps}fps (checked: ${supportedVideoCodecs.join(', ')}).`
    );
  }

  const videoSource = new CanvasSource(targetCanvas, {
    codec: videoCodec,
    quality,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  // Mix all timeline audio clips offline so MP4 & WebM both include full audio envelopes
  callbacks.onStatus('Mixing audio tracks...', 2);
  let mixedAudio: AudioBuffer | null = null;
  let audioSource: InstanceType<typeof AudioBufferSource> | null = null;

  try {
    mixedAudio = await renderMixedAudioBuffer(state, exportDuration);
  } catch (audioErr) {
    console.warn('Audio mixing skipped:', audioErr);
    mixedAudio = null;
  }

  if (mixedAudio) {
    const supportedAudioCodecs = outputFormat.getSupportedAudioCodecs();
    const audioCodec = await getFirstEncodableAudioCodec(supportedAudioCodecs, {
      sampleRate: mixedAudio.sampleRate,
      numberOfChannels: mixedAudio.numberOfChannels,
      quality,
    });
    if (audioCodec) {
      audioSource = new AudioBufferSource({
        codec: audioCodec,
        quality,
      });
      output.addAudioTrack(audioSource);
    } else {
      console.warn(
        `No supported ${format.toUpperCase()} audio codec found (checked: ${supportedAudioCodecs.join(', ')}). Exporting video without audio.`
      );
    }
  }

  await output.start();

  // Add mixed audio buffer first so muxer has audio ready alongside video frames
  if (audioSource && mixedAudio) {
    callbacks.onStatus('Encoding audio track...', 5);
    await audioSource.add(mixedAudio);
  }

  const renderState: StudioState = { ...state, selectedClipId: null };
  const totalFrames = Math.max(1, Math.ceil(exportDuration * fps));
  const frameDuration = 1 / fps;

  for (let i = 0; i < totalFrames; i++) {
    const t = i / fps;
    renderState.currentTime = t;
    await seekVideoElementsForTime(renderState, t);
    renderFrame(targetCanvas, renderState);
    await videoSource.add(t, frameDuration);

    const pct = Math.min(95, Math.round(6 + ((i + 1) / totalFrames) * 89));
    callbacks.onStatus(
      `Encoding ${format.toUpperCase()} (${videoCodec}) ${evenW}×${evenH} — frame ${i + 1}/${totalFrames}...`,
      pct
    );
  }

  callbacks.onStatus('Finalizing video file...', 97);
  await output.finalize();

  const buffer = target.buffer;
  if (!buffer) throw new Error('Encoder produced an empty output buffer.');

  const mimeType = format === 'mp4' ? 'video/mp4' : 'video/webm';
  const ext = format === 'mp4' ? 'mp4' : 'webm';
  const blob = new Blob([buffer], { type: mimeType });
  downloadBlob(
    blob,
    `${state.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${evenW}x${evenH}.${ext}`
  );
  callbacks.onStatus('Export complete!', 100);
}

/**
 * Fallback real-time WebM export via MediaRecorder for browsers without WebCodecs.
 */
export async function exportWebMWithAudio(
  state: StudioState,
  targetCanvas: HTMLCanvasElement,
  exportDuration: number,
  w: number,
  h: number,
  fps: number,
  callbacks: ExportProgressCallbacks
): Promise<void> {
  const canvasStream = targetCanvas.captureStream(fps);
  const audioCtx = ensureAudioContext();
  if (audioCtx && audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  let combinedStream: MediaStream = canvasStream;

  if (audioCtx && state.clips.some((c) => c.type === 'audio')) {
    const dest = audioCtx.createMediaStreamDestination();
    startAudioPlayback(state, 0, dest);
    combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);
  }

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: mime,
    videoBitsPerSecond: 8_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderState: StudioState = { ...state, selectedClipId: null };

  return new Promise((resolve, reject) => {
    recorder.onerror = (ev) => {
      stopAllAudio();
      const errEvent = ev as Event & { error?: Error };
      reject(errEvent.error || new Error('MediaRecorder failed during export'));
    };
    recorder.onstop = () => {
      stopAllAudio();
      const blob = new Blob(chunks, { type: 'video/webm' });
      downloadBlob(blob, `${state.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${w}x${h}.webm`);
      callbacks.onStatus('Export complete!', 100);
      resolve();
    };

    recorder.start();
    const startTime = performance.now();
    const durMs = exportDuration * 1000;

    function recordTick(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(exportDuration, elapsed / 1000);
      renderState.currentTime = t;
      renderFrame(targetCanvas, renderState);

      const pct = Math.min(100, Math.round((elapsed / durMs) * 100));
      callbacks.onStatus(
        `Recording ${w}x${h} (${t.toFixed(1)}s / ${exportDuration.toFixed(1)}s)...`,
        pct
      );

      if (elapsed < durMs) {
        requestAnimationFrame(recordTick);
      } else {
        recorder.stop();
      }
    }
    requestAnimationFrame(recordTick);
  });
}

/**
 * Unified export entry point: prefers hardware-accelerated Mediabunny/WebCodecs
 * (with mixed audio in both MP4 & WebM), falling back to MediaRecorder for WebM.
 */
export async function exportVideo(
  state: StudioState,
  targetCanvas: HTMLCanvasElement,
  format: 'mp4' | 'webm',
  exportDuration: number,
  w: number,
  h: number,
  fps: number,
  callbacks: ExportProgressCallbacks
): Promise<void> {
  if (typeof VideoEncoder !== 'undefined') {
    await exportWithMediabunny(
      state,
      targetCanvas,
      format,
      exportDuration,
      w,
      h,
      fps,
      callbacks
    );
    return;
  }

  if (format === 'mp4') {
    throw new Error(
      'Your browser does not support WebCodecs for client-side MP4 encoding. Please use Chrome/Edge/Safari 16.4+ or export as WebM.'
    );
  }

  await exportWebMWithAudio(state, targetCanvas, exportDuration, w, h, fps, callbacks);
}
