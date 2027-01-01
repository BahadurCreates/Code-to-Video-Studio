'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import LeftPanel from '@/components/LeftPanel';
import {
  AssetPreviewModal,
  ExportModal,
  MusicGeneratorModal,
  ProjectsModal,
  Toast,
  type ExportOptions,
} from '@/components/Modals';
import PreviewCanvas from '@/components/PreviewCanvas';
import PropertiesPanel from '@/components/PropertiesPanel';
import TimelinePanel from '@/components/TimelinePanel';
import TopToolbar from '@/components/TopToolbar';
import {
  autoFixCode,
  extractMusicRequest,
  generateAIInstructions,
  SAMPLE_STARTER_CODE,
  validateCode,
} from '@/lib/api-validator';
import { exportVideo } from '@/lib/exporter';
import { generateThemeMusic, type GeneratedMusicResult } from '@/lib/music-generator';
import {
  decodeAudioAsset,
  renderFrame,
  revokeAssetUrls,
  startAudioPlayback,
  stopAllAudio,
} from '@/lib/renderer';
import {
  deleteProject,
  exportProjectToZip,
  getAllProjects,
  getCustomTemplates,
  getLastActiveProjectId,
  getProject,
  importProjectFromZip,
  saveCustomTemplate,
  saveProject,
} from '@/lib/storage';
import { getAllTemplates } from '@/lib/templates';
import type {
  AspectRatio,
  GeneratedAsset,
  ImportedAsset,
  MotionTemplate,
  ProjectRecord,
  StudioState,
  TimelineClip,
} from '@/types/studio';

function formatTimecode(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function getCanvasResolution(aspect: AspectRatio) {
  return aspect === '9:16'
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

/**
 * Proportionally remaps clip positions and fits clip dimensions inside the new
 * canvas frame when switching between Landscape (16:9) and Portrait (9:16).
 */
function remapClipsForAspect(
  clips: TimelineClip[],
  prevAspect: AspectRatio,
  nextAspect: AspectRatio
): TimelineClip[] {
  if (prevAspect === nextAspect) return clips;
  const prevRes = getCanvasResolution(prevAspect);
  const nextRes = getCanvasResolution(nextAspect);

  return clips.map((clip) => {
    if (clip.type === 'audio') return clip;

    const origX = clip.x !== undefined ? clip.x : prevRes.width / 2;
    const origY = clip.y !== undefined ? clip.y : prevRes.height / 2;
    const origW = clip.width !== undefined ? clip.width : prevRes.width * 0.45;
    const origH = clip.height !== undefined ? clip.height : prevRes.height * 0.45;

    // Preserve relative center position across aspect ratios
    const relX = origX / prevRes.width;
    const relY = origY / prevRes.height;
    let nextX = Math.round(relX * nextRes.width);
    let nextY = Math.round(relY * nextRes.height);

    // Scale dimensions proportionally so content fits inside the new frame without clipping
    let nextW = origW;
    let nextH = origH;
    const fitScale = Math.min(
      1,
      (nextRes.width * 0.94) / Math.max(1, origW),
      (nextRes.height * 0.94) / Math.max(1, origH)
    );

    if (clip.type === 'code') {
      nextW = Math.round(nextRes.width * 0.85);
      nextH = Math.round(nextRes.height * 0.85);
      nextX = Math.round(nextRes.width / 2);
      nextY = Math.round(nextRes.height / 2);
    } else if (clip.type === 'text') {
      const textScale = Math.min(1, nextRes.width / prevRes.width);
      const nextFontSize = clip.fontSize
        ? Math.max(14, Math.round(clip.fontSize * (textScale < 1 ? 0.78 : 1.28)))
        : clip.fontSize;
      nextW = Math.round(origW * fitScale);
      nextH = Math.round(origH * fitScale);
      return {
        ...clip,
        x: Math.max(40, Math.min(nextRes.width - 40, nextX)),
        y: Math.max(40, Math.min(nextRes.height - 40, nextY)),
        width: nextW,
        height: nextH,
        fontSize: nextFontSize,
      };
    } else if (fitScale < 1) {
      nextW = Math.max(20, Math.round(origW * fitScale));
      nextH = Math.max(20, Math.round(origH * fitScale));
    }

    // Clamp center coordinates so the clip remains fully inside the new viewport
    const halfW = (nextW * ((clip.scale ?? 100) / 100)) / 2;
    const halfH = (nextH * ((clip.scale ?? 100) / 100)) / 2;
    if (halfW * 2 <= nextRes.width) {
      nextX = Math.max(Math.round(halfW), Math.min(Math.round(nextRes.width - halfW), nextX));
    } else {
      nextX = Math.round(nextRes.width / 2);
    }
    if (halfH * 2 <= nextRes.height) {
      nextY = Math.max(Math.round(halfH), Math.min(Math.round(nextRes.height - halfH), nextY));
    } else {
      nextY = Math.round(nextRes.height / 2);
    }

    return {
      ...clip,
      x: nextX,
      y: nextY,
      width: nextW,
      height: nextH,
    };
  });
}

function getActiveDurationFromClips(clips: TimelineClip[], fallback: number): number {
  if (!clips || clips.length === 0) return fallback;
  const maxEnd = Math.max(
    ...clips.map((c) => (Number(c.start) || 0) + (Number(c.duration) || 0))
  );
  return maxEnd > 0.1 ? Number(maxEnd.toFixed(2)) : fallback;
}

async function hydrateImportedAssets(rawAssets: ImportedAsset[]): Promise<ImportedAsset[]> {
  const hydrated: ImportedAsset[] = [];
  for (const item of rawAssets) {
    if (!item.blob) continue;
    const url = URL.createObjectURL(item.blob);

    if (item.type === 'image') {
      const img = await new Promise<HTMLImageElement | null>((res) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => res(null);
        el.src = url;
      });
      if (img) {
        hydrated.push({
          ...item,
          objectUrl: url,
          width: img.naturalWidth || img.width || 0,
          height: img.naturalHeight || img.height || 0,
          element: img,
        });
      }
    } else if (item.type === 'video') {
      const vid = await new Promise<HTMLVideoElement | null>((res) => {
        const el = document.createElement('video');
        el.muted = true;
        el.playsInline = true;
        el.preload = 'auto';
        el.onloadedmetadata = () => res(el);
        el.onerror = () => res(null);
        el.src = url;
      });
      if (vid) {
        hydrated.push({
          ...item,
          objectUrl: url,
          width: vid.videoWidth || 0,
          height: vid.videoHeight || 0,
          element: vid,
        });
      }
    } else if (item.type === 'audio') {
      const { audioBuffer, waveform } = await decodeAudioAsset(item.blob);
      hydrated.push({
        ...item,
        objectUrl: url,
        element: null,
        audioBuffer,
        waveform,
      });
    }
  }
  return hydrated;
}

function createInitialState(): StudioState {
  return {
    id: 'proj_' + Date.now(),
    name: 'Untitled Motion Project',
    aspect: '16:9',
    duration: 12,
    globalAnimSpeed: 1,
    currentTime: 0,
    importedAssets: [],
    generatedAssets: [],
    clips: [],
    selectedClipId: null,
  };
}

export default function StudioApp() {
  const [state, setState] = useState<StudioState>(createInitialState);
  const stateRef = useRef<StudioState>(state);
  stateRef.current = state;

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const [currentTimeDisplay, setCurrentTimeDisplay] = useState(0);
  const [pixelsPerSecond, setPixelsPerSecond] = useState(80);
  const pxPerSecRef = useRef(80);
  pxPerSecRef.current = pixelsPerSecond;

  const [templates, setTemplates] = useState<MotionTemplate[]>(() => getAllTemplates([]));
  const [codeText, setCodeText] = useState('');
  const [validatorErrors, setValidatorErrors] = useState<string[]>([]);
  const [showAutoFix, setShowAutoFix] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [previewAsset, setPreviewAsset] = useState<ImportedAsset | null>(null);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectsList, setProjectsList] = useState<ProjectRecord[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [musicModalOpen, setMusicModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('Preparing...');
  const [exportPercent, setExportPercent] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);
  const lastRuntimeErrorRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2800);
  }, []);

  const updatePlayheadEl = useCallback((timeSec: number) => {
    if (playheadRef.current) {
      playheadRef.current.style.left = `${timeSec * pxPerSecRef.current}px`;
    }
  }, []);

  const drawPreview = useCallback((overrideState?: StudioState) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const target = overrideState || stateRef.current;
    renderFrame(canvas, target, (errMsg) => {
      if (errMsg !== lastRuntimeErrorRef.current) {
        lastRuntimeErrorRef.current = errMsg;
        if (errMsg) {
          setValidatorErrors([`Runtime Error: ${errMsg}`]);
        }
      }
    });
  }, []);

  const updateUndoRedoMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 1,
      canRedo: redoStackRef.current.length > 0,
    });
  }, []);

  const performSave = useCallback(
    async (isAuto = false) => {
      const s = stateRef.current;
      try {
        const serializableImported: ImportedAsset[] = s.importedAssets.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          mimeType: a.mimeType,
          width: a.width || 0,
          height: a.height || 0,
          blob: a.blob,
        }));

        await saveProject({
          id: s.id,
          name: s.name,
          aspect: s.aspect,
          duration: s.duration,
          globalAnimSpeed: s.globalAnimSpeed,
          clips: s.clips,
          importedAssets: serializableImported,
          generatedAssets: s.generatedAssets,
        });

        setSaveStatus('saved');
        if (!isAuto) showToast('Project saved locally.');
      } catch (err) {
        setSaveStatus('error');
        if (!isAuto) {
          showToast(
            'Failed to save project: ' +
              (err instanceof Error ? err.message : String(err))
          );
        }
      }
    },
    [showToast]
  );

  const scheduleAutosave = useCallback(() => {
    setSaveStatus('saving');
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      void performSave(true);
    }, 1200);
  }, [performSave]);

  const pushHistorySnapshot = useCallback(
    (explicitState?: StudioState) => {
      const s = explicitState || stateRef.current;
      const snapshot = JSON.stringify({
        name: s.name,
        aspect: s.aspect,
        duration: s.duration,
        globalAnimSpeed: s.globalAnimSpeed,
        clips: s.clips,
        generatedAssets: s.generatedAssets,
      });
      const stack = undoStackRef.current;
      if (stack.length > 0 && stack[stack.length - 1] === snapshot) return;
      stack.push(snapshot);
      if (stack.length > 40) stack.shift();
      redoStackRef.current.length = 0;
      updateUndoRedoMeta();
      scheduleAutosave();
    },
    [updateUndoRedoMeta, scheduleAutosave]
  );

  const syncCodeEditorForClip = useCallback((clip: TimelineClip | null) => {
    if (!clip || clip.type !== 'code') {
      setCodeText('');
    } else {
      setCodeText(clip.code || '');
    }
  }, []);

  const restoreSnapshot = useCallback(
    (jsonStr: string) => {
      const snap = JSON.parse(jsonStr);
      const next: StudioState = {
        ...stateRef.current,
        name: snap.name,
        aspect: snap.aspect,
        duration: snap.duration,
        globalAnimSpeed: snap.globalAnimSpeed !== undefined ? snap.globalAnimSpeed : 1,
        clips: snap.clips,
        generatedAssets: snap.generatedAssets || [],
        selectedClipId: null,
      };
      stateRef.current = next;
      setState(next);
      syncCodeEditorForClip(null);
    },
    [syncCodeEditorForClip]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length <= 1) return;
    const current = undoStackRef.current.pop()!;
    redoStackRef.current.push(current);
    restoreSnapshot(undoStackRef.current[undoStackRef.current.length - 1]);
    updateUndoRedoMeta();
  }, [restoreSnapshot, updateUndoRedoMeta]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(next);
    restoreSnapshot(next);
    updateUndoRedoMeta();
  }, [restoreSnapshot, updateUndoRedoMeta]);

  const pausePlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    stopAllAudio();
  }, []);

  const startPlayback = useCallback(() => {
    if (isPlayingRef.current) return;
    isPlayingRef.current = true;
    setIsPlaying(true);
    lastTickRef.current = 0;
    startAudioPlayback(stateRef.current, stateRef.current.currentTime);

    const loop = (now: number) => {
      if (!isPlayingRef.current) return;
      if (!lastTickRef.current) lastTickRef.current = now;
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;

      const s = stateRef.current;
      const loopEnd = getActiveDurationFromClips(s.clips, s.duration);
      let nextTime = s.currentTime + dt;
      if (nextTime >= loopEnd) {
        nextTime = 0;
        startAudioPlayback(s, 0);
      }
      s.currentTime = nextTime;
      setCurrentTimeDisplay(nextTime);
      updatePlayheadEl(nextTime);
      drawPreview(s);
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }, [drawPreview, updatePlayheadEl]);

  const loadProjectRecord = useCallback(
    async (record: ProjectRecord) => {
      pausePlayback();
      // Revoke object URLs from the previous project to avoid memory leaks
      revokeAssetUrls(stateRef.current.importedAssets);
      const rawImported = record.importedAssets || [];
      const hydrated = await hydrateImportedAssets(rawImported);
      const next: StudioState = {
        id: record.id,
        name: record.name || 'Untitled Project',
        aspect: record.aspect || '16:9',
        duration: record.duration || 12,
        globalAnimSpeed: record.globalAnimSpeed !== undefined ? record.globalAnimSpeed : 1,
        currentTime: 0,
        clips: record.clips || [],
        selectedClipId: null,
        importedAssets: hydrated,
        generatedAssets: record.generatedAssets || [],
      };
      stateRef.current = next;
      setState(next);
      setCurrentTimeDisplay(0);
      updatePlayheadEl(0);
      syncCodeEditorForClip(null);

      undoStackRef.current = [];
      redoStackRef.current = [];
      pushHistorySnapshot(next);
      setSaveStatus('saved');
    },
    [pausePlayback, pushHistorySnapshot, syncCodeEditorForClip, updatePlayheadEl]
  );

  // Re-render preview whenever state or canvas dimensions change
  useEffect(() => {
    drawPreview(state);
    updatePlayheadEl(state.currentTime);
  }, [state, pixelsPerSecond, drawPreview, updatePlayheadEl]);

  // Initial boot & crash recovery
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const custom = await getCustomTemplates();
        if (!cancelled) setTemplates(getAllTemplates(custom));
      } catch {
        // Ignore IndexedDB errors on initial template load
      }

      try {
        const lastId = await getLastActiveProjectId();
        if (lastId && !cancelled) {
          const recovered = await getProject(lastId);
          if (recovered && !cancelled) {
            await loadProjectRecord(recovered);
            showToast(`Recovered last saved project: "${recovered.name}"`);
            return;
          }
        }
      } catch (err) {
        console.warn('Crash recovery unavailable:', err);
      }

      if (!cancelled) {
        pushHistorySnapshot(stateRef.current);
      }
    })();

    return () => {
      cancelled = true;
      pausePlayback();
    };
  }, [loadProjectRecord, pushHistorySnapshot, pausePlayback, showToast]);

  const mutateState = useCallback(
    (updater: (prev: StudioState) => StudioState, commitHistory = false) => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setState(next);
      if (commitHistory) {
        pushHistorySnapshot(next);
      } else {
        scheduleAutosave();
      }
      return next;
    },
    [pushHistorySnapshot, scheduleAutosave]
  );

  const selectClip = useCallback(
    (clipId: string | null) => {
      const clip = clipId
        ? stateRef.current.clips.find((c) => c.id === clipId) || null
        : null;
      const next = { ...stateRef.current, selectedClipId: clipId };
      stateRef.current = next;
      setState(next);
      syncCodeEditorForClip(clip);
    },
    [syncCodeEditorForClip]
  );

  const updateSelectedClip = useCallback(
    (patch: Partial<TimelineClip>, commit = false) => {
      const id = stateRef.current.selectedClipId;
      if (!id) return;
      const next = mutateState(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        }),
        commit
      );
      if (patch.name !== undefined || patch.start !== undefined || patch.duration !== undefined) {
        const updated = next.clips.find((c) => c.id === id) || null;
        if (updated?.type === 'code') {
          setCodeText(updated.code || '');
        }
      }
    },
    [mutateState]
  );

  const handleClipLiveUpdate = useCallback(
    (clipId: string, patch: Partial<TimelineClip>) => {
      mutateState((prev) => ({
        ...prev,
        clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
      }));
    },
    [mutateState]
  );

  const handleImportFiles = async (files: File[]) => {
    const newHydrated: ImportedAsset[] = [];
    for (const file of files) {
      let type: ImportedAsset['type'] = 'image';
      if (file.type.startsWith('video/')) type = 'video';
      else if (file.type.startsWith('audio/')) type = 'audio';

      const newAsset: ImportedAsset = {
        id: 'imp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: file.name,
        type,
        mimeType: file.type || 'image/png',
        blob: file,
      };
      const [hydrated] = await hydrateImportedAssets([newAsset]);
      if (hydrated) newHydrated.push(hydrated);
    }

    if (newHydrated.length > 0) {
      mutateState(
        (prev) => ({
          ...prev,
          importedAssets: [...prev.importedAssets, ...newHydrated],
        }),
        true
      );
    }
    showToast(`${files.length} file(s) added to Imported Assets.`);
  };

  const addImportedAssetToTimeline = (asset: ImportedAsset) => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    let clipDur = 4;
    const w = res.width * 0.45;
    let h = res.height * 0.45;

    if (asset.type === 'image' && asset.element) {
      const natW = asset.width || (asset.element as HTMLImageElement).width || 200;
      const natH = asset.height || (asset.element as HTMLImageElement).height || 200;
      h = w * (natH / natW);
    } else if (asset.type === 'video' && asset.element) {
      const vid = asset.element as HTMLVideoElement;
      const rawDur =
        Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
      clipDur = Math.max(2, Number(rawDur.toFixed(1)));
      const natW = asset.width || vid.videoWidth || 1280;
      const natH = asset.height || vid.videoHeight || 720;
      h = w * (natH / natW);
    } else if (asset.type === 'audio' && asset.audioBuffer) {
      clipDur = Math.max(1, Number(asset.audioBuffer.duration.toFixed(1)));
    }

    const startAt = Number(s.currentTime.toFixed(2));
    const nextDuration =
      startAt + clipDur > s.duration ? Math.ceil(startAt + clipDur) : s.duration;

    const newClip: TimelineClip = {
      id: 'clip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      track: asset.type,
      type: asset.type,
      name: asset.name,
      assetId: asset.id,
      start: startAt,
      duration: clipDur,
      x: Math.round(res.width / 2),
      y: Math.round(res.height / 2),
      width: Math.round(w),
      height: Math.round(h),
      scale: 100,
      speed: 1,
      rotation: 0,
      opacity: 1,
      animation: 'none',
      transition: 'none',
      volume: 100,
      fadeIn: 0,
      fadeOut: 0,
    };

    mutateState(
      (prev) => ({
        ...prev,
        duration: nextDuration,
        clips: [...prev.clips, newClip],
        selectedClipId: newClip.id,
      }),
      true
    );
    syncCodeEditorForClip(newClip);
  };

  const addTextClip = () => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    const clip: TimelineClip = {
      id: 'clip_' + Date.now(),
      track: 'text',
      type: 'text',
      name: 'Title Text',
      text: 'YOUR TITLE HERE',
      start: Number(s.currentTime.toFixed(2)),
      duration: 3,
      x: Math.round(res.width / 2),
      y: Math.round(res.height / 2),
      width: 420,
      height: 60,
      scale: 100,
      speed: 1,
      fontSize: 44,
      spacing: 0,
      color: '#ffffff',
      fontFamily: 'sans-serif',
      align: 'center',
      rotation: 0,
      opacity: 1,
      animation: 'fadeIn',
      transition: 'none',
    };
    mutateState(
      (prev) => ({
        ...prev,
        clips: [...prev.clips, clip],
        selectedClipId: clip.id,
      }),
      true
    );
    syncCodeEditorForClip(clip);
  };

  const addShapeClip = () => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    const clip: TimelineClip = {
      id: 'clip_' + Date.now(),
      track: 'motion',
      type: 'motion',
      name: 'Motion Box',
      shapeType: 'roundRect',
      start: Number(s.currentTime.toFixed(2)),
      duration: 3,
      x: Math.round(res.width / 2),
      y: Math.round(res.height / 2),
      width: 300,
      height: 140,
      scale: 100,
      speed: 1,
      color: '#6366f1',
      rotation: 0,
      opacity: 0.9,
      animation: 'zoomIn',
      transition: 'none',
    };
    mutateState(
      (prev) => ({
        ...prev,
        clips: [...prev.clips, clip],
        selectedClipId: clip.id,
      }),
      true
    );
    syncCodeEditorForClip(clip);
  };

  const generateBadgeAsset = () => {
    const palette = ['#6366f1', '#0d9488', '#e11d48', '#d97706', '#2563eb'];
    const count = stateRef.current.generatedAssets.length;
    const genAsset: GeneratedAsset = {
      id: 'gen_' + Date.now(),
      name: `Motion Card #${count + 1}`,
      type: 'shape',
      shapeType: 'roundRect',
      color: palette[count % palette.length],
      width: 340,
      height: 150,
    };
    mutateState(
      (prev) => ({
        ...prev,
        generatedAssets: [...prev.generatedAssets, genAsset],
      }),
      true
    );
    showToast(`Generated "${genAsset.name}" in Generated Assets.`);
  };

  const handleApplyGeneratedMusic = (result: GeneratedMusicResult) => {
    const ownedUrl = URL.createObjectURL(result.blob);
    const assetId = 'music_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    const newAsset: ImportedAsset = {
      id: assetId,
      name: result.name,
      type: 'audio',
      mimeType: 'audio/wav',
      blob: result.blob,
      objectUrl: ownedUrl,
      audioBuffer: result.audioBuffer,
      waveform: result.waveform,
    };

    const s = stateRef.current;
    const startAt = Number(s.currentTime.toFixed(2));
    const clipDur = Number(result.duration.toFixed(2));
    const nextDuration =
      startAt + clipDur > s.duration ? Math.ceil(startAt + clipDur) : s.duration;

    const newClip: TimelineClip = {
      id: 'clip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      track: 'audio',
      type: 'audio',
      name: result.name,
      assetId,
      start: startAt,
      duration: clipDur,
      volume: 85,
      fadeIn: 0.4,
      fadeOut: 0.8,
    };

    mutateState(
      (prev) => ({
        ...prev,
        duration: nextDuration,
        importedAssets: [...prev.importedAssets, newAsset],
        clips: [...prev.clips, newClip],
        selectedClipId: newClip.id,
      }),
      true
    );
    syncCodeEditorForClip(newClip);
    showToast(`Added "${result.name}" to Audio Track!`);
  };

  const insertGeneratedAsset = (gen: GeneratedAsset) => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    const clip: TimelineClip = {
      id: 'clip_' + Date.now(),
      track: 'motion',
      type: 'motion',
      name: gen.name,
      shapeType: gen.shapeType || 'roundRect',
      start: Number(s.currentTime.toFixed(2)),
      duration: 3,
      x: Math.round(res.width / 2),
      y: Math.round(res.height / 2),
      width: gen.width || 300,
      height: gen.height || 140,
      scale: 100,
      speed: 1,
      color: gen.color || '#6366f1',
      rotation: 0,
      opacity: 0.95,
      animation: 'zoomIn',
      transition: 'none',
    };
    mutateState(
      (prev) => ({
        ...prev,
        clips: [...prev.clips, clip],
        selectedClipId: clip.id,
      }),
      true
    );
    syncCodeEditorForClip(clip);
  };

  const syncMusicForCodeClip = async (codeClip: TimelineClip, codeString: string) => {
    const req = extractMusicRequest(codeString);
    if (!req) return;

    showToast(`Generating "${req.theme}" music for "${codeClip.name}"...`);
    try {
      const result = await generateThemeMusic(req.theme, {
        bpm: req.bpm,
        duration: Math.max(2, codeClip.duration),
      });
      const ownedUrl = URL.createObjectURL(result.blob);
      const assetId = 'music_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
      const newAsset: ImportedAsset = {
        id: assetId,
        name: result.name,
        type: 'audio',
        mimeType: 'audio/wav',
        blob: result.blob,
        objectUrl: ownedUrl,
        audioBuffer: result.audioBuffer,
        waveform: result.waveform,
      };
      const audioClip: TimelineClip = {
        id: 'clip_audio_' + Date.now() + '_' + Math.random().toString(36).slice(2, 4),
        track: 'audio',
        type: 'audio',
        name: result.name,
        assetId,
        sourceClipId: codeClip.id,
        start: codeClip.start,
        duration: codeClip.duration,
        volume: req.volume !== undefined ? req.volume : 80,
        fadeIn: req.fadeIn !== undefined ? req.fadeIn : 0.3,
        fadeOut: req.fadeOut !== undefined ? req.fadeOut : 0.6,
      };

      mutateState((prev) => {
        // Remove previous auto-generated music tied to this same code clip
        const oldAudioClips = prev.clips.filter(
          (c) => c.type === 'audio' && c.sourceClipId === codeClip.id
        );
        const oldAssetIds = new Set(oldAudioClips.map((c) => c.assetId));
        prev.importedAssets
          .filter((a) => oldAssetIds.has(a.id))
          .forEach((a) => {
            if (a.objectUrl) URL.revokeObjectURL(a.objectUrl);
          });

        return {
          ...prev,
          importedAssets: [
            ...prev.importedAssets.filter((a) => !oldAssetIds.has(a.id)),
            newAsset,
          ],
          clips: [
            ...prev.clips.filter(
              (c) => !(c.type === 'audio' && c.sourceClipId === codeClip.id)
            ),
            audioClip,
          ],
        };
      }, true);
      showToast(`Synced "${result.name}" to Audio Track!`);
    } catch (err) {
      showToast(
        'Music generation failed: ' + (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const createIndependentCodeClip = (codeString: string) => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    const existingCodeClips = s.clips.filter((c) => c.type === 'code');
    const codeClipCount = existingCodeClips.length + 1;

    let startAt = Number(s.currentTime.toFixed(2));
    if (existingCodeClips.length > 0 && startAt === 0) {
      const maxEnd = Math.max(...existingCodeClips.map((c) => c.start + c.duration));
      startAt = Number(maxEnd.toFixed(2));
    }

    const audioClips = s.clips.filter((c) => c.type === 'audio');
    let defaultDur = 4;
    if (audioClips.length > 0 && existingCodeClips.length === 0) {
      const audioEnd = Math.max(...audioClips.map((a) => a.start + a.duration));
      if (audioEnd > startAt) defaultDur = Number((audioEnd - startAt).toFixed(2));
    }

    const newClip: TimelineClip = {
      id: 'code_clip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      track: 'code',
      type: 'code',
      name: `Code Scene ${codeClipCount}`,
      code: codeString,
      start: startAt,
      duration: defaultDur,
      x: Math.round(res.width / 2),
      y: Math.round(res.height / 2),
      width: Math.round(res.width * 0.85),
      height: Math.round(res.height * 0.85),
      scale: 100,
      speed: 1,
      rotation: 0,
      opacity: 1,
      animation: 'none',
      transition: 'none',
    };

    const nextDur =
      newClip.start + newClip.duration > s.duration
        ? Math.ceil(newClip.start + newClip.duration)
        : s.duration;

    mutateState(
      (prev) => ({
        ...prev,
        duration: nextDur,
        clips: [...prev.clips, newClip],
        selectedClipId: newClip.id,
      }),
      true
    );
    syncCodeEditorForClip(newClip);
    showToast(`Created "${newClip.name}" (${newClip.duration}s) on timeline.`);
    void syncMusicForCodeClip(newClip, codeString);
  };

  const applyCodeHandler = (forceCreateNew: boolean, overrideCode?: string) => {
    const rawCode = overrideCode !== undefined ? overrideCode : codeText;
    if (!rawCode.trim()) {
      showToast('Write some JavaScript code first before applying.');
      return;
    }

    const errors = validateCode(rawCode, stateRef.current.importedAssets.length);
    if (errors.length > 0) {
      setValidatorErrors(errors);
      setShowAutoFix(true);
      return;
    }

    setValidatorErrors([]);
    setShowAutoFix(false);

    const selected = stateRef.current.clips.find(
      (c) => c.id === stateRef.current.selectedClipId
    );
    if (!forceCreateNew && selected && selected.type === 'code') {
      mutateState(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === selected.id ? { ...c, code: rawCode } : c
          ),
        }),
        true
      );
      showToast(`Updated "${selected.name}".`);
      void syncMusicForCodeClip(selected, rawCode);
    } else {
      createIndependentCodeClip(rawCode);
    }
  };

  const handleCopyAiPrompt = async () => {
    const s = stateRef.current;
    const instructions = generateAIInstructions(s.importedAssets, s.aspect, s.duration);
    try {
      await navigator.clipboard.writeText(instructions);
    } catch {
      const tempArea = document.createElement('textarea');
      tempArea.value = instructions;
      document.body.appendChild(tempArea);
      tempArea.select();
      document.execCommand('copy');
      document.body.removeChild(tempArea);
    }
    showToast('AI Instructions copied! Paste into any AI to generate valid clip JS.');
  };

  const handleApplyTemplate = (tpl: MotionTemplate) => {
    const s = stateRef.current;
    const res = getCanvasResolution(s.aspect);
    const scaleX = res.width / 1280;
    const scaleY = res.height / 720;

    const addedClips: TimelineClip[] = (tpl.clips || []).map((c, idx) => {
      const cloned = JSON.parse(JSON.stringify(c)) as TimelineClip;
      cloned.id = 'clip_' + Date.now() + '_' + idx;
      cloned.track =
        cloned.type === 'text' ? 'text' : cloned.type === 'code' ? 'code' : 'motion';
      cloned.start = Number(s.currentTime.toFixed(2));
      cloned.scale = cloned.scale || 100;
      cloned.speed = cloned.speed || 1;
      cloned.x = Math.round((cloned.x || 640) * scaleX);
      cloned.y = Math.round((cloned.y || 360) * scaleY);
      cloned.width = Math.round((cloned.width || 300) * scaleX);
      if (cloned.fontSize) {
        cloned.fontSize = Math.round(cloned.fontSize * Math.min(1, scaleX * 1.35));
      }
      return cloned;
    });

    if (addedClips.length > 0) {
      const lastClip = addedClips[addedClips.length - 1];
      mutateState(
        (prev) => ({
          ...prev,
          clips: [...prev.clips, ...addedClips],
          selectedClipId: lastClip.id,
        }),
        true
      );
      syncCodeEditorForClip(lastClip);
    }

    if (tpl.code) {
      createIndependentCodeClip(tpl.code);
      return;
    }

    showToast(`Applied template: ${tpl.name}`);
  };

  const handleSaveCustomTemplate = async () => {
    const s = stateRef.current;
    const selected = s.clips.find((c) => c.id === s.selectedClipId);
    const customTpl: MotionTemplate = {
      id: 'custom_tpl_' + Date.now(),
      category: 'My Template',
      name: `${s.name} Preset`,
      clips: JSON.parse(
        JSON.stringify(s.clips.filter((c) => c.type === 'text' || c.type === 'motion'))
      ),
      code: selected && selected.type === 'code' ? selected.code : '',
    };
    await saveCustomTemplate(customTpl);
    const customList = await getCustomTemplates();
    setTemplates(getAllTemplates(customList));
    showToast('Saved current design as a reusable template!');
  };

  const deleteSelectedClip = useCallback(() => {
    const id = stateRef.current.selectedClipId;
    if (!id) return;
    mutateState(
      (prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.id !== id),
        selectedClipId: null,
      }),
      true
    );
    syncCodeEditorForClip(null);
  }, [mutateState, syncCodeEditorForClip]);

  const duplicateSelectedClip = useCallback(() => {
    const s = stateRef.current;
    const clip = s.clips.find((c) => c.id === s.selectedClipId);
    if (!clip) {
      showToast('Select a clip first to duplicate it.');
      return;
    }
    const copy: TimelineClip = JSON.parse(JSON.stringify(clip));
    copy.id = 'clip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    copy.start = Number((clip.start + clip.duration).toFixed(2));
    copy.name = clip.name + ' (Copy)';
    const nextDur =
      copy.start + copy.duration > s.duration
        ? Math.ceil(copy.start + copy.duration)
        : s.duration;

    mutateState(
      (prev) => ({
        ...prev,
        duration: nextDur,
        clips: [...prev.clips, copy],
        selectedClipId: copy.id,
      }),
      true
    );
    syncCodeEditorForClip(copy);
    showToast(`Duplicated "${clip.name}".`);
  }, [mutateState, showToast, syncCodeEditorForClip]);

  const splitSelectedClipAtPlayhead = useCallback(() => {
    const s = stateRef.current;
    const clip = s.clips.find((c) => c.id === s.selectedClipId);
    if (!clip) {
      showToast('Select a clip first to split it at the playhead.');
      return;
    }
    const t = s.currentTime;
    if (t <= clip.start + 0.15 || t >= clip.start + clip.duration - 0.15) {
      showToast('Move playhead inside the selected clip to split.');
      return;
    }

    const firstDur = Number((t - clip.start).toFixed(2));
    const secondDur = Number((clip.duration - firstDur).toFixed(2));
    const secondClip: TimelineClip = JSON.parse(JSON.stringify(clip));
    secondClip.id = 'clip_' + Date.now();
    secondClip.start = Number(t.toFixed(2));
    secondClip.duration = secondDur;
    secondClip.name = clip.name + ' (Part 2)';

    mutateState(
      (prev) => ({
        ...prev,
        clips: [
          ...prev.clips.map((c) =>
            c.id === clip.id ? { ...c, duration: firstDur } : c
          ),
          secondClip,
        ],
        selectedClipId: secondClip.id,
      }),
      true
    );
    syncCodeEditorForClip(secondClip);
    showToast('Clip split at playhead.');
  }, [mutateState, showToast, syncCodeEditorForClip]);

  const handleBackupZip = async () => {
    try {
      showToast('Creating ZIP backup...');
      const s = stateRef.current;
      const zipBlob = await exportProjectToZip(s);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_backup.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Project ZIP backup downloaded!');
    } catch (err) {
      showToast(
        'ZIP Backup failed: ' + (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const handleRestoreZip = async (file: File) => {
    try {
      showToast('Restoring project from ZIP...');
      const restored = await importProjectFromZip(file);
      await loadProjectRecord(restored);
      await performSave(true);
      showToast('Project restored successfully!');
    } catch (err) {
      showToast('Restore failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleOpenProjectsModal = async () => {
    const list = await getAllProjects();
    setProjectsList(list);
    setProjectsOpen(true);
  };

  const handleStartExport = async (opts: ExportOptions) => {
    const s = stateRef.current;
    const isPortrait = s.aspect === '9:16';
    const autoDur = getActiveDurationFromClips(s.clips, s.duration);
    const exportDuration = opts.range === 'auto' ? autoDur : s.duration;

    let outW = 1280;
    let outH = 720;
    if (opts.resolution === 'custom') {
      outW = Math.max(2, (opts.customW || 1280) & ~1);
      outH = Math.max(2, (opts.customH || 720) & ~1);
    } else if (opts.resolution === '1080') {
      outW = isPortrait ? 1080 : 1920;
      outH = isPortrait ? 1920 : 1080;
    } else {
      outW = isPortrait ? 720 : 1280;
      outH = isPortrait ? 1280 : 720;
    }

    setIsExporting(true);
    setExportError(null);
    setExportStatus('Preparing...');
    setExportPercent(0);

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;

    let succeeded = false;
    try {
      const progressCb = {
        onStatus: (label: string, percent: number) => {
          setExportStatus(label);
          setExportPercent(percent);
        },
      };
      await exportVideo(
        s,
        exportCanvas,
        opts.format,
        exportDuration,
        outW,
        outH,
        opts.fps,
        progressCb
      );
      succeeded = true;
      showToast(`Exported ${exportDuration.toFixed(1)}s video at ${outW}x${outH}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Export failed:', err);
      setExportError(msg);
      showToast('Export Error: ' + msg);
    } finally {
      setIsExporting(false);
      if (succeeded) {
        setExportOpen(false);
      }
      stateRef.current.currentTime = 0;
      setCurrentTimeDisplay(0);
      updatePlayheadEl(0);
      drawPreview(stateRef.current);
    }
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName || '';
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const hasOpenModal = !!document.querySelector('.modal-backdrop');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void performSave(false);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'd' &&
        !isTyping &&
        !hasOpenModal
      ) {
        e.preventDefault();
        duplicateSelectedClip();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !isTyping &&
        !hasOpenModal
      ) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'y' &&
        !isTyping &&
        !hasOpenModal
      ) {
        e.preventDefault();
        handleRedo();
      } else if (
        !isTyping &&
        !hasOpenModal &&
        e.key.toLowerCase() === 's' &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        splitSelectedClipAtPlayhead();
      } else if (!isTyping && !hasOpenModal && e.code === 'Space') {
        e.preventDefault();
        if (isPlayingRef.current) pausePlayback();
        else startPlayback();
      } else if (
        !isTyping &&
        !hasOpenModal &&
        (e.key === 'Delete' || e.key === 'Backspace')
      ) {
        deleteSelectedClip();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    performSave,
    duplicateSelectedClip,
    handleUndo,
    handleRedo,
    splitSelectedClipAtPlayhead,
    pausePlayback,
    startPlayback,
    deleteSelectedClip,
  ]);

  const selectedClip = state.clips.find((c) => c.id === state.selectedClipId) || null;
  const activeDuration = getActiveDurationFromClips(state.clips, state.duration);

  return (
    <>
      <TopToolbar
        projectName={state.name}
        saveStatus={saveStatus}
        aspect={state.aspect}
        canUndo={historyMeta.canUndo}
        canRedo={historyMeta.canRedo}
        onNameChange={(name) => mutateState((prev) => ({ ...prev, name }))}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAspectChange={(aspect) =>
          mutateState(
            (prev) => ({
              ...prev,
              aspect,
              clips: remapClipsForAspect(prev.clips, prev.aspect, aspect),
            }),
            true
          )
        }
        onOpenProjects={handleOpenProjectsModal}
        onSaveNow={() => void performSave(false)}
        onBackupZip={() => void handleBackupZip()}
        onRestoreZip={(file) => void handleRestoreZip(file)}
        onOpenExport={() => {
          pausePlayback();
          setExportError(null);
          setExportOpen(true);
        }}
      />

      <div className="workspace-grid">
        <LeftPanel
          importedAssets={state.importedAssets}
          generatedAssets={state.generatedAssets}
          templates={templates}
          selectedClip={selectedClip}
          codeText={codeText}
          validatorErrors={validatorErrors}
          showAutoFix={showAutoFix}
          onImportFiles={(files) => void handleImportFiles(files)}
          onClearImported={() => {
            stateRef.current.importedAssets.forEach((a) => {
              if (a.objectUrl) URL.revokeObjectURL(a.objectUrl);
            });
            mutateState((prev) => ({ ...prev, importedAssets: [] }), true);
          }}
          onAddImportedToTimeline={addImportedAssetToTimeline}
          onPreviewAsset={(asset) => setPreviewAsset(asset)}
          onRenameAsset={(index) => {
            const target = stateRef.current.importedAssets[index];
            if (!target) return;
            const nextName = prompt('Rename imported asset:', target.name);
            if (nextName && nextName.trim()) {
              mutateState(
                (prev) => ({
                  ...prev,
                  importedAssets: prev.importedAssets.map((a, i) =>
                    i === index ? { ...a, name: nextName.trim() } : a
                  ),
                }),
                true
              );
            }
          }}
          onDeleteImported={(index) => {
            const target = stateRef.current.importedAssets[index];
            if (target?.objectUrl) URL.revokeObjectURL(target.objectUrl);
            mutateState(
              (prev) => ({
                ...prev,
                importedAssets: prev.importedAssets.filter((_, i) => i !== index),
              }),
              true
            );
          }}
          onClearGenerated={() =>
            mutateState((prev) => ({ ...prev, generatedAssets: [] }), true)
          }
          onAddTextClip={addTextClip}
          onAddShapeClip={addShapeClip}
          onGenerateBadgeAsset={generateBadgeAsset}
          onOpenMusicGenerator={() => setMusicModalOpen(true)}
          onInsertGenerated={insertGeneratedAsset}
          onDeleteGenerated={(index) =>
            mutateState(
              (prev) => ({
                ...prev,
                generatedAssets: prev.generatedAssets.filter((_, i) => i !== index),
              }),
              true
            )
          }
          onSaveCustomTemplate={() => void handleSaveCustomTemplate()}
          onApplyTemplate={handleApplyTemplate}
          onCodeChange={setCodeText}
          onApplyCode={(forceNew) => applyCodeHandler(forceNew)}
          onCopyAiPrompt={() => void handleCopyAiPrompt()}
          onAutoFixCode={() => {
            const fixed = autoFixCode(
              codeText,
              stateRef.current.importedAssets.length
            );
            setCodeText(fixed);
            applyCodeHandler(false, fixed);
          }}
          onInsertStarterCode={() => setCodeText(SAMPLE_STARTER_CODE)}
          onCloseValidator={() => {
            setValidatorErrors([]);
            setShowAutoFix(false);
          }}
        />

        <PreviewCanvas
          canvasRef={canvasRef}
          aspect={state.aspect}
          selectedClipId={state.selectedClipId}
          isPlaying={isPlaying}
          currentTimeLabel={formatTimecode(currentTimeDisplay)}
          totalDurationLabel={formatTimecode(activeDuration)}
          globalAnimSpeed={state.globalAnimSpeed}
          projectDuration={state.duration}
          onSkipStart={() => {
            pausePlayback();
            stateRef.current.currentTime = 0;
            setCurrentTimeDisplay(0);
            updatePlayheadEl(0);
            drawPreview(stateRef.current);
          }}
          onTogglePlay={() => {
            if (isPlayingRef.current) pausePlayback();
            else startPlayback();
          }}
          onGlobalAnimSpeedInput={(val) =>
            mutateState((prev) => ({ ...prev, globalAnimSpeed: val }))
          }
          onGlobalAnimSpeedChange={() => pushHistorySnapshot()}
          onProjectDurationInput={(val) => {
            const clampedTime =
              stateRef.current.currentTime > val ? 0 : stateRef.current.currentTime;
            mutateState((prev) => ({
              ...prev,
              duration: val,
              currentTime: clampedTime,
            }));
            setCurrentTimeDisplay(clampedTime);
          }}
          onProjectDurationChange={() => pushHistorySnapshot()}
          onCanvasSelectClip={(clipId) => selectClip(clipId)}
          onCanvasDeselectAll={() => selectClip(null)}
          onCanvasDragMove={(clipId, x, y) =>
            handleClipLiveUpdate(clipId, { x, y })
          }
          onCanvasResize={(clipId, width, height) =>
            handleClipLiveUpdate(clipId, { width, height })
          }
          onCanvasDragEnd={() => pushHistorySnapshot()}
        />

        <PropertiesPanel
          clip={selectedClip}
          onUpdateClip={updateSelectedClip}
          onCommitHistory={() => pushHistorySnapshot()}
          onDuplicate={duplicateSelectedClip}
          onDelete={deleteSelectedClip}
        />
      </div>

      <TimelinePanel
        clips={state.clips}
        importedAssets={state.importedAssets}
        selectedClipId={state.selectedClipId}
        duration={state.duration}
        playheadRef={playheadRef}
        pixelsPerSecond={pixelsPerSecond}
        onZoomChange={setPixelsPerSecond}
        onSelectClip={(clipId) => selectClip(clipId)}
        onDeselectAll={() => selectClip(null)}
        onScrubTime={(timeSec) => {
          pausePlayback();
          stateRef.current.currentTime = timeSec;
          setCurrentTimeDisplay(timeSec);
          updatePlayheadEl(timeSec);
          drawPreview(stateRef.current);
        }}
        onClipLiveUpdate={handleClipLiveUpdate}
        onCommitHistory={() => pushHistorySnapshot()}
        onSplit={splitSelectedClipAtPlayhead}
        onDuplicate={duplicateSelectedClip}
        onDelete={deleteSelectedClip}
      />

      <AssetPreviewModal
        asset={previewAsset}
        onClose={() => setPreviewAsset(null)}
      />

      <ProjectsModal
        open={projectsOpen}
        projects={projectsList}
        onClose={() => setProjectsOpen(false)}
        onCreateNew={() => {
          void (async () => {
            await loadProjectRecord(createInitialState());
            setProjectsOpen(false);
            showToast('Created new project.');
          })();
        }}
        onOpenProject={(id) => {
          void (async () => {
            const fullProj = await getProject(id);
            if (fullProj) {
              await loadProjectRecord(fullProj);
              setProjectsOpen(false);
              showToast(`Loaded "${fullProj.name}"`);
            }
          })();
        }}
        onDeleteProject={(id) => {
          void (async () => {
            await deleteProject(id);
            setProjectsList((prev) => prev.filter((p) => p.id !== id));
          })();
        }}
      />

      <ExportModal
        open={exportOpen}
        autoDuration={activeDuration}
        fullDuration={state.duration}
        isExporting={isExporting}
        exportStatus={exportStatus}
        exportPercent={exportPercent}
        exportError={exportError}
        onClose={() => setExportOpen(false)}
        onStartExport={(opts) => void handleStartExport(opts)}
      />

      <MusicGeneratorModal
        open={musicModalOpen}
        defaultDuration={activeDuration}
        onClose={() => setMusicModalOpen(false)}
        onApplyToTimeline={handleApplyGeneratedMusic}
      />

      <Toast message={toastMessage} />
    </>
  );
}
