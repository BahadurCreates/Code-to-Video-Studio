'use client';

import React, { useState } from 'react';
import CodeEditor from '@/components/CodeEditor';
import type {
  GeneratedAsset,
  ImportedAsset,
  MotionTemplate,
  TimelineClip,
} from '@/types/studio';

interface LeftPanelProps {
  importedAssets: ImportedAsset[];
  generatedAssets: GeneratedAsset[];
  templates: MotionTemplate[];
  selectedClip: TimelineClip | null;
  codeText: string;
  validatorErrors: string[];
  showAutoFix: boolean;
  onImportFiles: (files: File[]) => void;
  onClearImported: () => void;
  onAddImportedToTimeline: (asset: ImportedAsset) => void;
  onPreviewAsset: (asset: ImportedAsset) => void;
  onRenameAsset: (index: number) => void;
  onDeleteImported: (index: number) => void;
  onClearGenerated: () => void;
  onAddTextClip: () => void;
  onAddShapeClip: () => void;
  onGenerateBadgeAsset: () => void;
  onInsertGenerated: (gen: GeneratedAsset) => void;
  onDeleteGenerated: (index: number) => void;
  onSaveCustomTemplate: () => void;
  onApplyTemplate: (tpl: MotionTemplate) => void;
  onCodeChange: (code: string) => void;
  onApplyCode: (forceCreateNew: boolean) => void;
  onCopyAiPrompt: () => void;
  onAutoFixCode: () => void;
  onInsertStarterCode: () => void;
  onCloseValidator: () => void;
}

type LeftTab = 'mediaTab' | 'templatesTab' | 'codeTab';

export default function LeftPanel({
  importedAssets,
  generatedAssets,
  templates,
  selectedClip,
  codeText,
  validatorErrors,
  showAutoFix,
  onImportFiles,
  onClearImported,
  onAddImportedToTimeline,
  onPreviewAsset,
  onRenameAsset,
  onDeleteImported,
  onClearGenerated,
  onAddTextClip,
  onAddShapeClip,
  onGenerateBadgeAsset,
  onInsertGenerated,
  onDeleteGenerated,
  onSaveCustomTemplate,
  onApplyTemplate,
  onCodeChange,
  onApplyCode,
  onCopyAiPrompt,
  onAutoFixCode,
  onInsertStarterCode,
  onCloseValidator,
}: LeftPanelProps) {
  const [activeTab, setActiveTab] = useState<LeftTab>('mediaTab');

  const clipBannerText = !selectedClip
    ? 'No clip selected — apply code to create a new clip'
    : selectedClip.type === 'code'
      ? `Editing Clip: "${selectedClip.name}" (${selectedClip.start.toFixed(1)}s – ${(selectedClip.start + selectedClip.duration).toFixed(1)}s)`
      : `Selected "${selectedClip.name}" (${selectedClip.type}) — click '＋ New Clip' to add a code clip`;

  return (
    <aside className="left-panel">
      <div className="panel-tabs">
        <button
          className={`tab-btn${activeTab === 'mediaTab' ? ' active' : ''}`}
          onClick={() => setActiveTab('mediaTab')}
        >
          📁 Assets
        </button>
        <button
          className={`tab-btn${activeTab === 'templatesTab' ? ' active' : ''}`}
          onClick={() => setActiveTab('templatesTab')}
        >
          ✨ Templates
        </button>
        <button
          className={`tab-btn${activeTab === 'codeTab' ? ' active' : ''}`}
          onClick={() => setActiveTab('codeTab')}
        >
          ⚡ AI / JS Code
        </button>
      </div>

      {/* TAB 1: ASSETS */}
      <div id="mediaTab" className={`tab-content${activeTab === 'mediaTab' ? ' active' : ''}`}>
        <div className="asset-section-block">
          <div className="section-header">
            <h3>
              📥 Imported Assets{' '}
              <span id="importedAssetCount" className="count-pill">
                {importedAssets.length}
              </span>
            </h3>
            <button
              id="clearImportedAssetsBtn"
              className="btn-text danger"
              onClick={onClearImported}
            >
              Clear
            </button>
          </div>
          <label htmlFor="mediaUploadInput" className="upload-dropzone">
            <span className="upload-title">➕ Import PNG, JPG, SVG, GIF, Video, Audio</span>
            <span className="upload-sub">
              Shared across all timeline clips (Asset 0, Asset 1...)
            </span>
          </label>
          <input
            type="file"
            id="mediaUploadInput"
            multiple
            accept="image/*,.svg,.gif,video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) onImportFiles(files);
              e.target.value = '';
            }}
          />

          <ul id="importedAssetList" className="asset-list">
            {importedAssets.length === 0 ? (
              <li className="empty-hint">No imported files yet.</li>
            ) : (
              importedAssets.map((asset, index) => {
                const dimInfo =
                  asset.width && asset.height
                    ? `${asset.width}×${asset.height}`
                    : asset.type.toUpperCase();
                return (
                  <li key={asset.id} className="asset-item">
                    <div className="asset-meta">
                      {asset.type === 'image' && asset.objectUrl ? (
                        <img
                          src={asset.objectUrl}
                          className="asset-thumb"
                          alt={asset.name}
                        />
                      ) : (
                        <div className="asset-thumb">
                          {asset.type === 'video' ? '🎞️' : '🎵'}
                        </div>
                      )}
                      <div className="asset-info-col">
                        <div className="asset-title-row">
                          <span className="asset-idx-badge">Asset {index}</span>
                          <span className="asset-title" title={asset.name}>
                            {asset.name}
                          </span>
                        </div>
                        <span className="asset-sub-info">
                          {dimInfo} • {asset.mimeType.split('/')[1] || asset.type}
                        </span>
                      </div>
                    </div>
                    <div className="asset-actions">
                      <button
                        className="btn small-btn secondary-btn"
                        title="Add to Timeline"
                        onClick={() => onAddImportedToTimeline(asset)}
                      >
                        ＋
                      </button>
                      <button
                        className="btn small-btn secondary-btn"
                        title="Preview"
                        onClick={() => onPreviewAsset(asset)}
                      >
                        👁
                      </button>
                      <button
                        className="btn small-btn secondary-btn"
                        title="Rename"
                        onClick={() => onRenameAsset(index)}
                      >
                        ✎
                      </button>
                      <button
                        className="btn small-btn secondary-btn"
                        title="Delete"
                        onClick={() => onDeleteImported(index)}
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        <div className="asset-section-block">
          <div className="section-header">
            <h3>
              ✨ Generated Assets{' '}
              <span id="generatedAssetCount" className="count-pill">
                {generatedAssets.length}
              </span>
            </h3>
            <button
              id="clearGeneratedAssetsBtn"
              className="btn-text danger"
              onClick={onClearGenerated}
            >
              Clear
            </button>
          </div>
          <div className="quick-add-bar">
            <button
              id="addTextClipBtn"
              className="btn small-btn secondary-btn"
              onClick={onAddTextClip}
            >
              ➕ Text
            </button>
            <button
              id="addShapeClipBtn"
              className="btn small-btn secondary-btn"
              onClick={onAddShapeClip}
            >
              ➕ Shape
            </button>
            <button
              id="generateBadgeAssetBtn"
              className="btn small-btn secondary-btn"
              title="Generate reusable graphic asset"
              onClick={onGenerateBadgeAsset}
            >
              ⚡ Gen Graphic
            </button>
          </div>
          <ul id="generatedAssetList" className="asset-list">
            {generatedAssets.length === 0 ? (
              <li className="empty-hint">No generated assets yet.</li>
            ) : (
              generatedAssets.map((gen, index) => (
                <li key={gen.id} className="asset-item">
                  <div className="asset-meta">
                    <div
                      className="asset-thumb"
                      style={{ background: gen.color || '#4f46e5', color: '#fff' }}
                    >
                      ⚡
                    </div>
                    <div className="asset-info-col">
                      <span className="asset-title" title={gen.name}>
                        {gen.name}
                      </span>
                      <span className="asset-sub-info">
                        Generated {gen.type} • {gen.width}×{gen.height}
                      </span>
                    </div>
                  </div>
                  <div className="asset-actions">
                    <button
                      className="btn small-btn secondary-btn"
                      title="Insert onto Timeline"
                      onClick={() => onInsertGenerated(gen)}
                    >
                      ＋
                    </button>
                    <button
                      className="btn small-btn secondary-btn"
                      title="Remove"
                      onClick={() => onDeleteGenerated(index)}
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      {/* TAB 2: TEMPLATES */}
      <div
        id="templatesTab"
        className={`tab-content${activeTab === 'templatesTab' ? ' active' : ''}`}
      >
        <div className="section-header">
          <h3>Motion Templates</h3>
          <button
            id="saveCustomTemplateBtn"
            className="btn small-btn primary-btn"
            title="Save current timeline & code as template"
            onClick={onSaveCustomTemplate}
          >
            ＋ Save Current
          </button>
        </div>
        <p className="panel-hint">
          Click a template to insert onto the timeline at the playhead.
        </p>
        <div id="templateGrid" className="template-grid">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="template-card"
              onClick={() => onApplyTemplate(tpl)}
            >
              <span className="tpl-badge">{tpl.category || 'Custom'}</span>
              <span className="tpl-name">{tpl.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* TAB 3: AI / JS CODE */}
      <div id="codeTab" className={`tab-content${activeTab === 'codeTab' ? ' active' : ''}`}>
        <div className="clip-code-banner" id="activeCodeClipBanner">
          <span id="activeCodeClipLabel">{clipBannerText}</span>
        </div>
        <div className="code-toolbar">
          <button
            id="applyCodeToClipBtn"
            className="btn small-btn success-btn"
            title="Save code to selected clip or create a new clip"
            onClick={() => onApplyCode(false)}
          >
            ▶ Apply to Clip
          </button>
          <button
            id="createNewCodeClipBtn"
            className="btn small-btn primary-btn"
            title="Create a brand-new independent timeline clip from this code"
            onClick={() => onApplyCode(true)}
          >
            ＋ New Clip
          </button>
          <button
            id="copyAiPromptBtn"
            className="btn small-btn secondary-btn"
            title="Copy exact API & asset rules for AI"
            onClick={onCopyAiPrompt}
          >
            📋 AI Prompt
          </button>
          {showAutoFix && (
            <button
              id="autoFixCodeBtn"
              className="btn small-btn warning-btn"
              title="Automatically repair common syntax/API issues"
              onClick={onAutoFixCode}
            >
              🔧 Auto-Fix
            </button>
          )}
        </div>
        <div className="code-subbar">
          <span className="code-hint">Each timeline clip stores its own JS code</span>
          <button
            id="insertStarterCodeBtn"
            className="btn-text"
            onClick={onInsertStarterCode}
          >
            Insert Starter
          </button>
        </div>
        <CodeEditor
          value={codeText}
          onChange={onCodeChange}
          placeholderText="// Select a timeline clip to edit its JS code, or write code here and click 'Apply to Clip'..."
        />

        {validatorErrors.length > 0 && (
          <div id="validatorBox" className="validator-box">
            <div className="validator-header">
              <strong id="validatorTitle">⚠️ Code Validation</strong>
              <button
                id="closeValidatorBtn"
                className="btn-icon-sm"
                onClick={onCloseValidator}
              >
                &times;
              </button>
            </div>
            <ul id="validatorList" className="validator-list">
              {validatorErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
