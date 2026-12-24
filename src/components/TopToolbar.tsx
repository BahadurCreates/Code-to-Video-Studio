'use client';

import React from 'react';
import {
  LuCheck,
  LuClapperboard,
  LuDownload,
  LuFolderOpen,
  LuLoader,
  LuPackage,
  LuRedo2,
  LuSave,
  LuUndo2,
  LuUpload,
} from 'react-icons/lu';
import type { AspectRatio } from '@/types/studio';

interface TopToolbarProps {
  projectName: string;
  saveStatus: 'saved' | 'saving' | 'error';
  aspect: AspectRatio;
  canUndo: boolean;
  canRedo: boolean;
  onNameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onAspectChange: (aspect: AspectRatio) => void;
  onOpenProjects: () => void;
  onSaveNow: () => void;
  onBackupZip: () => void;
  onRestoreZip: (file: File) => void;
  onOpenExport: () => void;
}

export default function TopToolbar({
  projectName,
  saveStatus,
  aspect,
  canUndo,
  canRedo,
  onNameChange,
  onUndo,
  onRedo,
  onAspectChange,
  onOpenProjects,
  onSaveNow,
  onBackupZip,
  onRestoreZip,
  onOpenExport,
}: TopToolbarProps) {
  const badgeClass =
    saveStatus === 'saved' ? 'save-badge saved' : 'save-badge unsaved';
  const badgeLabel =
    saveStatus === 'saved'
      ? 'Saved'
      : saveStatus === 'saving'
        ? 'Saving...'
        : 'Save Error';

  return (
    <header className="top-toolbar">
      <div className="toolbar-left">
        <div className="brand">
          <span className="brand-icon">
            <LuClapperboard size={16} />
          </span>
          <span className="brand-title">Code2Video</span>
        </div>
        <input
          type="text"
          id="projectNameInput"
          className="project-name-input"
          value={projectName}
          title="Project Name"
          onChange={(e) => onNameChange(e.target.value)}
        />
        <span id="saveStatusBadge" className={badgeClass}>
          {saveStatus === 'saved' ? (
            <LuCheck size={12} />
          ) : (
            <LuLoader size={12} />
          )}
          {badgeLabel}
        </span>
      </div>

      <div className="toolbar-center">
        <button
          id="undoBtn"
          className="btn secondary-btn small-btn"
          title="Undo (Ctrl+Z)"
          disabled={!canUndo}
          onClick={onUndo}
        >
          <LuUndo2 size={14} /> Undo
        </button>
        <button
          id="redoBtn"
          className="btn secondary-btn small-btn"
          title="Redo (Ctrl+Y)"
          disabled={!canRedo}
          onClick={onRedo}
        >
          <LuRedo2 size={14} /> Redo
        </button>
        <div className="divider-v" />
        <label htmlFor="aspectSelect" className="toolbar-label">
          Aspect:
        </label>
        <select
          id="aspectSelect"
          className="select-control"
          value={aspect}
          onChange={(e) => onAspectChange(e.target.value as AspectRatio)}
        >
          <option value="16:9">16:9 Landscape</option>
          <option value="9:16">9:16 Shorts / Reels</option>
        </select>
      </div>

      <div className="toolbar-right">
        <button
          id="projectsModalBtn"
          className="btn secondary-btn small-btn"
          title="Open / Manage Projects"
          onClick={onOpenProjects}
        >
          <LuFolderOpen size={14} /> Projects
        </button>
        <button
          id="saveNowBtn"
          className="btn secondary-btn small-btn"
          title="Save to IndexedDB (Ctrl+S)"
          onClick={onSaveNow}
        >
          <LuSave size={14} /> Save
        </button>
        <button
          id="backupZipBtn"
          className="btn secondary-btn small-btn"
          title="Download Editable Project ZIP"
          onClick={onBackupZip}
        >
          <LuPackage size={14} /> Backup
        </button>
        <label
          htmlFor="restoreZipInput"
          className="btn secondary-btn small-btn"
          title="Restore Project from ZIP"
        >
          <LuUpload size={14} /> Restore
        </label>
        <input
          type="file"
          id="restoreZipInput"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onRestoreZip(file);
            e.target.value = '';
          }}
        />
        <button
          id="openExportBtn"
          className="btn primary-btn small-btn"
          onClick={onOpenExport}
        >
          <LuDownload size={14} /> Export Video
        </button>
      </div>
    </header>
  );
}
