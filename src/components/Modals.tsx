'use client';

import React, { useEffect, useState } from 'react';
import {
  LuTriangleAlert,
  LuBriefcase,
  LuClapperboard,
  LuCoffee,
  LuDownload,
  LuFolderOpen,
  LuGamepad2,
  LuInfo,
  LuMic,
  LuMusic,
  LuPlus,
  LuRefreshCw,
  LuRocket,
  LuSparkles,
  LuTrash2,
  LuX,
} from 'react-icons/lu';
import {
  generateThemeMusic,
  MUSIC_THEMES,
  type GeneratedMusicResult,
  type MusicThemeId,
} from '@/lib/music-generator';
import type { ImportedAsset, ProjectRecord } from '@/types/studio';

export interface ExportOptions {
  range: 'auto' | 'full';
  format: 'webm' | 'mp4';
  resolution: '720' | '1080' | 'custom';
  fps: number;
  customW: number;
  customH: number;
}

const THEME_ICONS: Record<MusicThemeId, React.ReactNode> = {
  lofi: <LuCoffee size={14} color="#fbbf24" />,
  synthwave: <LuSparkles size={14} color="#c084fc" />,
  gaming: <LuGamepad2 size={14} color="#38bdf8" />,
  corporate: <LuBriefcase size={14} color="#60a5fa" />,
  cinematic: <LuClapperboard size={14} color="#f472b6" />,
  minimal: <LuMic size={14} color="#34d399" />,
};

export function AssetPreviewModal({
  asset,
  onClose,
}: {
  asset: ImportedAsset | null;
  onClose: () => void;
}) {
  if (!asset) return null;

  return (
    <div id="assetPreviewModal" className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 id="assetPreviewTitle">Preview: {asset.name}</h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            <LuX size={15} />
          </button>
        </div>
        <div
          className="modal-body"
          id="assetPreviewBody"
          style={{ alignItems: 'center', textAlign: 'center' }}
        >
          {asset.type === 'image' && asset.objectUrl && (
            <img
              src={asset.objectUrl}
              alt={asset.name}
              style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 8 }}
            />
          )}
          {asset.type === 'video' && asset.objectUrl && (
            <video
              src={asset.objectUrl}
              controls
              style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 8 }}
            />
          )}
          {asset.type === 'audio' && asset.objectUrl && (
            <audio src={asset.objectUrl} controls style={{ width: '100%' }} />
          )}
          <p style={{ fontSize: 12, color: '#94a3b8' }}>
            {asset.type.toUpperCase()} •{' '}
            {asset.width ? `${asset.width}x${asset.height}px • ` : ''}
            {asset.mimeType}
          </p>
        </div>
      </div>
    </div>
  );
}

export function ProjectsModal({
  open,
  projects,
  onClose,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
}: {
  open: boolean;
  projects: ProjectRecord[];
  onClose: () => void;
  onCreateNew: () => void;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}) {
  if (!open) return null;

  return (
    <div id="projectsModal" className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <LuFolderOpen size={16} color="#a5b4fc" /> Local Projects & Recovery
          </h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            <LuX size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-actions-top">
            <button id="newProjectBtn" className="btn primary-btn" onClick={onCreateNew}>
              <LuPlus size={14} /> Create New Project
            </button>
          </div>
          <ul id="recentProjectsList" className="projects-list">
            {projects.length === 0 ? (
              <li className="empty-hint">No saved projects yet.</li>
            ) : (
              projects.map((p) => (
                <li key={p.id} className="project-row">
                  <div>
                    <strong>{p.name}</strong>
                    <br />
                    <small style={{ color: '#94a3b8' }}>
                      {p.aspect} • {p.duration}s • Saved{' '}
                      {new Date(p.updatedAt || Date.now()).toLocaleString()}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn small-btn primary-btn"
                      onClick={() => onOpenProject(p.id)}
                    >
                      Open
                    </button>
                    <button
                      className="btn small-btn secondary-btn icon-only-btn"
                      title="Delete Project"
                      onClick={() => onDeleteProject(p.id)}
                    >
                      <LuTrash2 size={13} />
                    </button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function ExportModal({
  open,
  autoDuration,
  fullDuration,
  isExporting,
  exportStatus,
  exportPercent,
  exportError,
  onClose,
  onStartExport,
}: {
  open: boolean;
  autoDuration: number;
  fullDuration: number;
  isExporting: boolean;
  exportStatus: string;
  exportPercent: number;
  exportError: string | null;
  onClose: () => void;
  onStartExport: (opts: ExportOptions) => void;
}) {
  const [range, setRange] = useState<'auto' | 'full'>('auto');
  const [format, setFormat] = useState<'webm' | 'mp4'>('mp4');
  const [resolution, setResolution] = useState<'720' | '1080' | 'custom'>('720');
  const [fps, setFps] = useState(30);
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1920);

  if (!open) return null;

  const chosenDur = range === 'auto' ? autoDuration : fullDuration;

  return (
    <div id="exportModal" className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <LuDownload size={16} color="#38bdf8" /> Export Final Video
          </h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            <LuX size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="prop-group">
            <label>Export Duration Range</label>
            <select
              id="exportRangeSelect"
              className="prop-input"
              value={range}
              onChange={(e) => setRange(e.target.value as 'auto' | 'full')}
            >
              <option value="auto">Auto-Trim to Active Clips (No Blank End)</option>
              <option value="full">Full Timeline Duration</option>
            </select>
            <small
              id="exportDurationPreview"
              style={{ color: '#6ee7b7', fontSize: 11, marginTop: 2 }}
            >
              Will export {chosenDur.toFixed(1)}s (Active content ends at{' '}
              {autoDuration.toFixed(1)}s)
            </small>
          </div>
          <div className="prop-group">
            <label>Format</label>
            <select
              id="exportFormatSelect"
              className="prop-input"
              value={format}
              onChange={(e) => setFormat(e.target.value as 'webm' | 'mp4')}
            >
              <option value="mp4">MP4 (Hardware-Accelerated WebCodecs + Audio)</option>
              <option value="webm">WebM (WebCodecs / Real-Time + Audio)</option>
            </select>
          </div>
          <div className="prop-row">
            <div className="prop-group">
              <label>Resolution</label>
              <select
                id="exportResSelect"
                className="prop-input"
                value={resolution}
                onChange={(e) =>
                  setResolution(e.target.value as '720' | '1080' | 'custom')
                }
              >
                <option value="720">HD (720p)</option>
                <option value="1080">Full HD (1080p)</option>
                <option value="custom">Custom Dimensions</option>
              </select>
            </div>
            <div className="prop-group">
              <label>Frame Rate (FPS)</label>
              <select
                id="exportFpsSelect"
                className="prop-input"
                value={fps}
                onChange={(e) => setFps(parseInt(e.target.value, 10))}
              >
                <option value={24}>24 FPS</option>
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
              </select>
            </div>
          </div>

          {resolution === 'custom' && (
            <div id="customResRow" className="prop-row">
              <div className="prop-group">
                <label>Custom Width</label>
                <input
                  type="number"
                  id="exportCustomW"
                  className="prop-input"
                  value={customW}
                  min={128}
                  max={3840}
                  onChange={(e) => setCustomW(parseInt(e.target.value, 10) || 1280)}
                />
              </div>
              <div className="prop-group">
                <label>Custom Height</label>
                <input
                  type="number"
                  id="exportCustomH"
                  className="prop-input"
                  value={customH}
                  min={128}
                  max={3840}
                  onChange={(e) => setCustomH(parseInt(e.target.value, 10) || 720)}
                />
              </div>
            </div>
          )}

          {isExporting && (
            <div id="exportProgressContainer" className="progress-wrapper">
              <div className="progress-text-row">
                <span id="exportStatusLabel">{exportStatus}</span>
                <span id="exportPercentLabel">{exportPercent}%</span>
              </div>
              <div className="progress-track">
                <div
                  id="exportProgressFill"
                  className="progress-fill"
                  style={{ width: `${exportPercent}%` }}
                />
              </div>
            </div>
          )}

          {exportError && (
            <div className="validator-box" style={{ maxHeight: 'none' }}>
              <div className="validator-header">
                <strong>
                  <LuTriangleAlert size={13} /> Export Failed
                </strong>
              </div>
              <p style={{ fontSize: 12, color: '#fecdd3', lineHeight: 1.4 }}>
                {exportError}
              </p>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn secondary-btn close-modal" onClick={onClose}>
            Close
          </button>
          <button
            id="confirmStartExportBtn"
            className="btn success-btn"
            disabled={isExporting}
            onClick={() =>
              onStartExport({ range, format, resolution, fps, customW, customH })
            }
          >
            <LuRocket size={14} /> Start Render
          </button>
        </div>
      </div>
    </div>
  );
}

export function MusicGeneratorModal({
  open,
  defaultDuration,
  onClose,
  onApplyToTimeline,
}: {
  open: boolean;
  defaultDuration: number;
  onClose: () => void;
  onApplyToTimeline: (result: GeneratedMusicResult) => void;
}) {
  const [theme, setTheme] = useState<MusicThemeId>('lofi');
  const [bpm, setBpm] = useState<number>(78);
  const [duration, setDuration] = useState<number>(Math.max(4, Math.round(defaultDuration)));
  const [isGenerating, setIsGenerating] = useState(false);
  const [preview, setPreview] = useState<GeneratedMusicResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedTheme = MUSIC_THEMES.find((t) => t.id === theme) || MUSIC_THEMES[0];

  useEffect(() => {
    if (open) {
      setDuration(Math.max(4, Math.round(defaultDuration)));
      setError(null);
    }
  }, [open, defaultDuration]);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) URL.revokeObjectURL(preview.objectUrl);
    };
  }, [preview]);

  if (!open) return null;

  const handleSelectTheme = (next: MusicThemeId) => {
    setTheme(next);
    const info = MUSIC_THEMES.find((t) => t.id === next);
    if (info) setBpm(info.defaultBpm);
  };

  const handleGenerate = async (autoApply = false) => {
    setIsGenerating(true);
    setError(null);
    try {
      const result = await generateThemeMusic(theme, {
        bpm,
        duration,
        seed: Math.floor(Math.random() * 100000),
      });
      if (autoApply) {
        onApplyToTimeline(result);
        onClose();
      } else {
        setPreview((prev) => {
          if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
          return result;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div id="musicGeneratorModal" className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ width: 540, maxWidth: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>
            <LuMusic size={16} color="#2dd4bf" /> Generate Background Music
          </h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            <LuX size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="prop-group">
            <label>Select Mood / Theme</label>
            <div className="template-grid" style={{ marginTop: 4 }}>
              {MUSIC_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`template-card${theme === t.id ? ' active' : ''}`}
                  style={{ textAlign: 'left' }}
                  onClick={() => handleSelectTheme(t.id)}
                >
                  <span className="tpl-name">
                    {THEME_ICONS[t.id]}
                    {t.name}
                  </span>
                  <span
                    className="tpl-badge"
                    style={{
                      color: '#94a3b8',
                      fontWeight: 400,
                      textTransform: 'none',
                      letterSpacing: 0,
                    }}
                  >
                    {t.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="prop-row">
            <div className="prop-group">
              <label>
                Tempo: <strong>{bpm} BPM</strong>
              </label>
              <input
                type="range"
                min={selectedTheme.bpmRange[0]}
                max={selectedTheme.bpmRange[1]}
                value={bpm}
                onChange={(e) => setBpm(parseInt(e.target.value, 10))}
              />
            </div>
            <div className="prop-group">
              <label>Duration (seconds)</label>
              <input
                type="number"
                className="prop-input"
                min={2}
                max={180}
                value={duration}
                onChange={(e) =>
                  setDuration(Math.max(2, Math.min(180, parseInt(e.target.value, 10) || 12)))
                }
              />
            </div>
          </div>

          {preview && (
            <div className="progress-wrapper">
              <div className="progress-text-row">
                <span>Preview: {preview.name}</span>
                <span>{preview.duration}s</span>
              </div>
              <audio
                controls
                src={preview.objectUrl}
                style={{ width: '100%', height: 34 }}
              />
            </div>
          )}

          {error && (
            <div className="validator-box" style={{ maxHeight: 'none' }}>
              <p style={{ fontSize: 12, color: '#fecdd3' }}>{error}</p>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button
            className="btn secondary-btn"
            disabled={isGenerating}
            onClick={() => void handleGenerate(false)}
          >
            <LuRefreshCw size={13} />
            {isGenerating ? 'Synthesizing...' : preview ? 'New Variation' : 'Preview'}
          </button>
          <button
            className="btn success-btn"
            disabled={isGenerating}
            onClick={() => {
              if (preview) {
                onApplyToTimeline(preview);
                setPreview(null);
                onClose();
              } else {
                void handleGenerate(true);
              }
            }}
          >
            <LuPlus size={14} />
            {isGenerating ? 'Generating...' : 'Add to Audio Track'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div id="toastNotification" className="toast">
      <LuInfo size={14} color="#a5b4fc" />
      <span>{message}</span>
    </div>
  );
}
