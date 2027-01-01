import type { ImportedAsset, RuntimeStudioAPI, ShapeType } from '@/types/studio';

const SUPPORTED_METHODS = [
  'clear',
  'background',
  'addText',
  'addImage',
  'addVideo',
  'addShape',
  'addAudio',
  'addMusic',
  'setTransition',
];

export const SAMPLE_STARTER_CODE = `// Independent Clip Motion Script
// Params: ctx, studio, progress (0.0 to 1.0), currentTime, duration, width, height, assets

studio.background('#0f172a', '#1e1b4b');

studio.addShape('roundRect', {
  x: width / 2,
  y: height * 0.45,
  width: width * 0.65,
  height: 110,
  color: '#4f46e5',
  start: 0,
  duration: duration,
  animation: 'zoomIn'
});

studio.addText('SCENE ANIMATION', {
  x: width / 2,
  y: height * 0.45,
  fontSize: width > height ? 42 : 32,
  color: '#ffffff',
  start: 0.15,
  duration: duration - 0.15,
  animation: 'fadeIn'
});`;

interface ScriptOptions {
  id?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  start?: number;
  duration?: number;
  animation?: string;
  color?: string;
  radius?: number;
  fontSize?: number;
  fontFamily?: string;
  align?: CanvasTextAlign;
  volume?: number;
}

export function createRuntimeAPI(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTime: number,
  duration: number,
  orderedAssets: ImportedAsset[],
  generatedObjects: Record<string, unknown>[]
): RuntimeStudioAPI {
  function computeAnimTransform(opts: ScriptOptions, localTime: number, itemDuration: number) {
    const anim = opts.animation || 'none';
    const p = itemDuration > 0 ? Math.max(0, Math.min(1, localTime / itemDuration)) : 1;
    let alpha = opts.opacity !== undefined ? opts.opacity : 1;
    let scale = opts.scale !== undefined ? opts.scale : 1;
    let offsetX = 0;
    let offsetY = 0;

    if (anim === 'fadeIn') {
      alpha *= Math.min(1, p * 3);
    } else if (anim === 'zoomIn') {
      scale *= 0.6 + 0.4 * Math.min(1, p * 2.5);
      alpha *= Math.min(1, p * 3);
    } else if (anim === 'slideUp') {
      const ease = 1 - Math.pow(1 - Math.min(1, p * 2.5), 3);
      offsetY = (1 - ease) * 80;
      alpha *= Math.min(1, p * 3);
    } else if (anim === 'slideLeft') {
      const ease = 1 - Math.pow(1 - Math.min(1, p * 2.5), 3);
      offsetX = (1 - ease) * 100;
      alpha *= Math.min(1, p * 3);
    } else if (anim === 'float') {
      offsetY = Math.sin(localTime * 4) * 12;
    } else if (anim === 'pulse') {
      scale *= 1 + Math.sin(localTime * 6) * 0.06;
    }

    return { alpha, scale, offsetX, offsetY };
  }

  function isVisibleAtTime(opts: ScriptOptions) {
    const start = Number(opts.start) || 0;
    const dur = opts.duration !== undefined ? Number(opts.duration) : duration;
    if (currentTime < start || currentTime > start + dur) return null;
    return { localTime: currentTime - start, itemDuration: dur };
  }

  const api: RuntimeStudioAPI = {
    clear() {
      ctx.clearRect(0, 0, width, height);
    },

    background(color1?: string, color2?: string) {
      if (color2 && color1) {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, color1);
        grad.addColorStop(1, color2);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = color1 || '#0f172a';
      }
      ctx.fillRect(0, 0, width, height);
    },

    addText(text: string, rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      const timing = isVisibleAtTime(opts);
      if (!timing) return;
      const { alpha, scale, offsetX, offsetY } = computeAnimTransform(
        opts,
        timing.localTime,
        timing.itemDuration
      );

      const x = (opts.x !== undefined ? opts.x : width / 2) + offsetX;
      const y = (opts.y !== undefined ? opts.y : height / 2) + offsetY;
      const fontSize = opts.fontSize || 42;
      const fontFamily = opts.fontFamily || 'sans-serif';
      const rotation = ((opts.rotation || 0) * Math.PI) / 180;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.fillStyle = opts.color || '#ffffff';
      ctx.font = `bold ${fontSize}px ${fontFamily}`;
      ctx.textAlign = opts.align || 'center';
      ctx.textBaseline = 'middle';
      const lines = String(text).split('\n');
      const lineHeight = fontSize * 1.25;
      const totalH = lines.length * lineHeight;
      const startY = -totalH / 2 + lineHeight / 2;
      let maxW = 120;
      lines.forEach((line, i) => {
        const w = ctx.measureText(line).width;
        if (w > maxW) maxW = w;
        ctx.fillText(line, 0, startY + i * lineHeight);
      });
      ctx.restore();

      generatedObjects.push({
        id: opts.id || `ai_text_${generatedObjects.length}`,
        type: 'text',
        text: String(text),
        x,
        y,
        width: Math.max(120, Math.ceil(maxW + 16)),
        height: Math.ceil(totalH + 8),
        fontSize,
        color: opts.color || '#ffffff',
        fontFamily,
        align: opts.align || 'center',
        rotation: opts.rotation || 0,
        opacity: opts.opacity !== undefined ? opts.opacity : 1,
        start: Number(opts.start) || 0,
        duration: timing.itemDuration,
        animation: opts.animation || 'none',
        isScriptGenerated: true,
      });
    },

    addShape(shapeType: ShapeType = 'rect', rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      const timing = isVisibleAtTime(opts);
      if (!timing) return;
      const { alpha, scale, offsetX, offsetY } = computeAnimTransform(
        opts,
        timing.localTime,
        timing.itemDuration
      );

      const x = (opts.x !== undefined ? opts.x : width / 2) + offsetX;
      const y = (opts.y !== undefined ? opts.y : height / 2) + offsetY;
      const w = opts.width || 240;
      const h = opts.height || 120;
      const rotation = ((opts.rotation || 0) * Math.PI) / 180;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.fillStyle = opts.color || '#6366f1';

      if (shapeType === 'circle') {
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeType === 'roundRect' && typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, opts.radius || 16);
        ctx.fill();
      } else {
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }
      ctx.restore();

      generatedObjects.push({
        id: opts.id || `ai_shape_${generatedObjects.length}`,
        type: 'motion',
        shapeType,
        x,
        y,
        width: w,
        height: h,
        color: opts.color || '#6366f1',
        rotation: opts.rotation || 0,
        opacity: opts.opacity !== undefined ? opts.opacity : 1,
        start: Number(opts.start) || 0,
        duration: timing.itemDuration,
        animation: opts.animation || 'none',
        isScriptGenerated: true,
      });
    },

    addImage(assetIndex: number, rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      const timing = isVisibleAtTime(opts);
      if (!timing) return;
      const asset = orderedAssets[assetIndex];
      if (!asset || !asset.element) return;

      const { alpha, scale, offsetX, offsetY } = computeAnimTransform(
        opts,
        timing.localTime,
        timing.itemDuration
      );
      const el = asset.element;
      const srcW = el instanceof HTMLVideoElement ? el.videoWidth || 200 : el.width || 200;
      const srcH = el instanceof HTMLVideoElement ? el.videoHeight || 200 : el.height || 200;
      const w = opts.width || Math.min(width * 0.45, srcW);
      const h = opts.height || w * (srcH / srcW);
      const x = (opts.x !== undefined ? opts.x : width / 2) + offsetX;
      const y = (opts.y !== undefined ? opts.y : height / 2) + offsetY;
      const rotation = ((opts.rotation || 0) * Math.PI) / 180;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.drawImage(el, -w / 2, -h / 2, w, h);
      ctx.restore();

      generatedObjects.push({
        id: opts.id || `ai_img_${generatedObjects.length}`,
        type: 'image',
        assetIndex,
        x,
        y,
        width: w,
        height: h,
        rotation: opts.rotation || 0,
        opacity: opts.opacity !== undefined ? opts.opacity : 1,
        start: Number(opts.start) || 0,
        duration: timing.itemDuration,
        animation: opts.animation || 'none',
        isScriptGenerated: true,
      });
    },

    addVideo(assetIndex: number, rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      const timing = isVisibleAtTime(opts);
      if (!timing) return;
      const asset = orderedAssets[assetIndex];
      if (!asset || !asset.element) return;

      if (
        asset.element instanceof HTMLVideoElement &&
        Number.isFinite(asset.element.duration) &&
        asset.element.duration > 0
      ) {
        const targetVidTime = timing.localTime % asset.element.duration;
        if (Math.abs(asset.element.currentTime - targetVidTime) > 0.08) {
          asset.element.currentTime = targetVidTime;
        }
      }
      api.addImage(assetIndex, opts as Record<string, unknown>);
    },

    addAudio(assetIndex: number, rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      generatedObjects.push({
        id: opts.id || `ai_audio_${generatedObjects.length}`,
        type: 'audio',
        assetIndex,
        start: Number(opts.start) || 0,
        duration: opts.duration !== undefined ? Number(opts.duration) : duration,
        volume: opts.volume !== undefined ? Number(opts.volume) : 100,
      });
    },

    addMusic(theme = 'lofi', rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions & { bpm?: number };
      generatedObjects.push({
        id: opts.id || `ai_music_${generatedObjects.length}`,
        type: 'music',
        theme,
        bpm: opts.bpm,
        start: Number(opts.start) || 0,
        duration: opts.duration !== undefined ? Number(opts.duration) : duration,
        volume: opts.volume !== undefined ? Number(opts.volume) : 85,
      });
    },

    setTransition(type = 'crossfade', rawOpts: Record<string, unknown> = {}) {
      const opts = rawOpts as ScriptOptions;
      const start = Number(opts.start) || 0;
      const dur = Number(opts.duration) || 0.5;
      if (currentTime >= start && currentTime <= start + dur) {
        const p = (currentTime - start) / dur;
        ctx.save();
        if (type === 'crossfade') {
          ctx.fillStyle = `rgba(0, 0, 0, ${Math.sin(p * Math.PI)})`;
          ctx.fillRect(0, 0, width, height);
        } else if (type === 'wipeRight') {
          ctx.fillStyle = opts.color || '#0f172a';
          ctx.fillRect(0, 0, width * Math.sin(p * Math.PI), height);
        }
        ctx.restore();
      }
    },
  };

  return api;
}

export function validateCode(code: string, assetCount: number): string[] {
  const errors: string[] = [];

  if (/<html|<body|<div|<style|<script/i.test(code)) {
    errors.push(
      'HTML or CSS tags detected. Only pure JavaScript is allowed inside the code editor.'
    );
  }

  if (/requestAnimationFrame\s*\(/i.test(code)) {
    errors.push(
      'Do not call requestAnimationFrame(). The studio engine calls your script automatically on every frame.'
    );
  }

  try {
    new Function(
      'ctx',
      'studio',
      'progress',
      'currentTime',
      'duration',
      'width',
      'height',
      'assets',
      code
    );
  } catch (syntaxErr) {
    errors.push(
      `Syntax Error: ${syntaxErr instanceof Error ? syntaxErr.message : String(syntaxErr)}`
    );
  }

  const methodCalls = [...code.matchAll(/studio\.([a-zA-Z0-9_]+)\s*\(/g)];
  for (const match of methodCalls) {
    const fnName = match[1];
    if (!SUPPORTED_METHODS.includes(fnName)) {
      errors.push(
        `Unsupported API method: studio.${fnName}(). Allowed: ${SUPPORTED_METHODS.join(', ')}`
      );
    }
  }

  const assetCalls = [...code.matchAll(/studio\.(?:addImage|addVideo|addAudio)\s*\(\s*(\d+)/g)];
  for (const match of assetCalls) {
    const idx = parseInt(match[1], 10);
    if (idx >= assetCount) {
      errors.push(
        `Invalid Asset Index (${idx}): Only ${assetCount} asset(s) uploaded (valid indices: 0 to ${Math.max(0, assetCount - 1)}).`
      );
    }
  }

  const negTiming = [...code.matchAll(/(?:start|duration)\s*:\s*(-\d+(?:\.\d+)?)/g)];
  for (const match of negTiming) {
    errors.push(
      `Invalid negative timing value (${match[1]}). Start and duration must be >= 0.`
    );
  }

  return errors;
}

export function autoFixCode(code: string, assetCount: number): string {
  let fixed = code;

  fixed = fixed.replace(/^```(?:javascript|js)?\s*/i, '').replace(/```\s*$/i, '');
  fixed = fixed.replace(/<\/?(?:html|head|body|script|style)[^>]*>/gi, '');
  fixed = fixed.replace(/studio\.(?:drawText|createText|text)\s*\(/g, 'studio.addText(');
  fixed = fixed.replace(/studio\.(?:drawImage|createImage|image)\s*\(/g, 'studio.addImage(');
  fixed = fixed.replace(
    /studio\.(?:drawRect|createShape|rect)\s*\(/g,
    'studio.addShape("rect", '
  );

  if (assetCount > 0) {
    fixed = fixed.replace(
      /(studio\.(?:addImage|addVideo|addAudio)\s*\(\s*)(\d+)/g,
      (_, prefix: string, numStr: string) => {
        const idx = Math.min(parseInt(numStr, 10), assetCount - 1);
        return `${prefix}${idx}`;
      }
    );
  }

  fixed = fixed.replace(/(start\s*:\s*)-\d+(?:\.\d+)?/g, '$10');
  fixed = fixed.replace(/(duration\s*:\s*)-\d+(?:\.\d+)?/g, '$11');

  return fixed.trim();
}

export interface CodeMusicRequest {
  theme: 'lofi' | 'synthwave' | 'gaming' | 'corporate' | 'cinematic' | 'minimal';
  bpm?: number;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
}

const VALID_MUSIC_THEMES = new Set([
  'lofi',
  'synthwave',
  'gaming',
  'corporate',
  'cinematic',
  'minimal',
]);

/**
 * Extracts a `studio.addMusic('theme', { ... })` declaration from a code clip
 * so applying the clip automatically synthesizes and attaches its audio track.
 */
export function extractMusicRequest(code: string): CodeMusicRequest | null {
  const match = code.match(/studio\.addMusic\s*\(\s*(['"`])([a-zA-Z0-9_-]+)\1(?:\s*,\s*\{([^}]*)\})?\s*\)/);
  if (!match) return null;

  const rawTheme = match[2].toLowerCase();
  const theme = (VALID_MUSIC_THEMES.has(rawTheme) ? rawTheme : 'lofi') as CodeMusicRequest['theme'];
  const optsBlock = match[3] || '';

  const readNum = (key: string): number | undefined => {
    const m = optsBlock.match(new RegExp(`${key}\\s*:\\s*(\\d+(?:\\.\\d+)?)`));
    return m ? Number(m[1]) : undefined;
  };

  return {
    theme,
    bpm: readNum('bpm'),
    volume: readNum('volume'),
    fadeIn: readNum('fadeIn'),
    fadeOut: readNum('fadeOut'),
  };
}

export function generateAIInstructions(
  assets: ImportedAsset[],
  aspect: string,
  duration: number
): string {
  const assetSummary =
    assets.length > 0
      ? assets
          .map(
            (a, idx) =>
              `- Asset ${idx} (${a.type.toUpperCase()}): "${a.name}" -> access via index ${idx} or assets[Object.keys(assets)[${idx}]]`
          )
          .join('\n')
      : '- No assets uploaded yet. Use studio.addText() and studio.addShape() or fallback shapes.';

  return `# Code-to-Video Studio — Strict AI Motion Graphics Instructions

Write **ONLY pure JavaScript code** for the frame render function.
Do NOT include HTML, CSS, \`<script>\` tags, markdown explanations, or \`requestAnimationFrame\`.

## 1. Pre-Defined Execution Variables
Your code runs on every frame with these variables already defined:
- \`studio\`: Built-in Motion Graphics API (recommended)
- \`ctx\`: HTML5 CanvasRenderingContext2D (\`alpha: true\`)
- \`progress\`: Number from \`0.0\` to \`1.0\`
- \`currentTime\`: Current time in seconds (\`0\` to \`${duration}\`)
- \`duration\`: Total video duration in seconds (currently \`${duration}s\`)
- \`width\`: Canvas width in pixels (${aspect === '9:16' ? '720' : '1280'})
- \`height\`: Canvas height in pixels (${aspect === '9:16' ? '1280' : '720'})
- \`assets\`: Ordered map of uploaded media elements

## 2. Currently Available Project Assets
${assetSummary}

## 3. Supported \`studio\` JavaScript API (Use ONLY these functions)
- \`studio.clear()\` — Clears the canvas transparently.
- \`studio.background(color1, color2)\` — Solid color or vertical linear gradient.
- \`studio.addText(text, { x, y, fontSize, color, fontFamily, align, rotation, opacity, start, duration, animation })\`
- \`studio.addImage(assetIndex, { x, y, width, height, scale, rotation, opacity, start, duration, animation })\`
- \`studio.addVideo(assetIndex, { x, y, width, height, scale, rotation, opacity, start, duration, animation })\`
- \`studio.addShape(type, { x, y, width, height, color, radius, rotation, opacity, start, duration, animation })\`
  - Supported \`type\`: \`'rect'\`, \`'roundRect'\`, \`'circle'\`
- \`studio.addAudio(assetIndex, { start, duration, volume })\`
- \`studio.addMusic(theme, { bpm, volume, fadeIn, fadeOut })\` — Auto-generates procedural background music synced to the clip!
  - Supported \`theme\`: \`'lofi'\`, \`'synthwave'\`, \`'gaming'\`, \`'corporate'\`, \`'cinematic'\`, \`'minimal'\`
- \`studio.setTransition(type, { start, duration, color })\`
  - Supported \`type\`: \`'crossfade'\`, \`'wipeRight'\`

### Supported \`animation\` values:
\`'none'\`, \`'fadeIn'\`, \`'zoomIn'\`, \`'slideUp'\`, \`'slideLeft'\`, \`'float'\`, \`'pulse'\`

## 4. Rules to Avoid Errors
1. Never invent functions like \`studio.createScene()\` or \`studio.animate()\`.
2. Always position relative to \`width\` and \`height\` (e.g., \`width / 2\`, \`height * 0.35\`) so both 16:9 and 9:16 Shorts look clean.
3. Keep \`start >= 0\` and \`duration > 0\`.

## 5. Working Example
\`\`\`javascript
studio.background('#0f172a', '#1e1b4b');

studio.addShape('roundRect', {
  x: width / 2,
  y: height * 0.25,
  width: width * 0.7,
  height: 90,
  color: '#4f46e5',
  start: 0,
  duration: duration,
  animation: 'zoomIn'
});

studio.addText('LEVEL UP YOUR CONTENT', {
  x: width / 2,
  y: height * 0.25,
  fontSize: width > height ? 40 : 32,
  color: '#ffffff',
  start: 0.2,
  duration: duration - 0.2,
  animation: 'fadeIn'
});
\`\`\``;
}
