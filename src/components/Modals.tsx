'use client';

import React, { useState } from 'react';
import type { ImportedAsset, ProjectRecord } from '@/types/studio';

export interface ExportOptions {
  range: 'auto' | 'full';
  format: 'webm' | 'mp4';
  resolution: '720' | '1080' | 'custom';
  fps: number;
  customW: number;
  customH: number;
}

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
            &times;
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
              style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 6 }}
            />
          )}
          {asset.type === 'video' && asset.objectUrl && (
            <video
              src={asset.objectUrl}
              controls
              style={{ maxWidth: '100%', maxHeight: 320 }}
            />
          )}
          {asset.type === 'audio' && asset.objectUrl && (
            <audio src={asset.objectUrl} controls />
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
          <h3>📂 Local Projects & Crash Recovery</h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-actions-top">
            <button id="newProjectBtn" className="btn primary-btn" onClick={onCreateNew}>
              ➕ Create New Project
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
                      className="btn small-btn secondary-btn"
                      onClick={() => onDeleteProject(p.id)}
                    >
                      🗑️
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
  const [format, setFormat] = useState<'webm' | 'mp4'>('webm');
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
          <h3>🎥 Export Final Video</h3>
          <button className="btn-icon-sm close-modal" onClick={onClose}>
            &times;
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
              <option value="auto">
                ✨ Auto-Trim to Active Clips (No Blank End)
              </option>
              <option value="full">📏 Full Timeline Duration</option>
            </select>
            <small
              id="exportDurationPreview"
              style={{ color: '#5eead4', fontSize: 11, marginTop: 2 }}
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
                <strong>⚠️ Export Failed</strong>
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
            🚀 Start Render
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
      {message}
    </div>
  );
}
