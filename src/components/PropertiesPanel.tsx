'use client';

import React from 'react';
import { LuCopy, LuSlidersHorizontal, LuTrash2 } from 'react-icons/lu';
import Scrubber from '@/components/Scrubber';
import type {
  AnimationType,
  ShapeType,
  TimelineClip,
  TransitionType,
} from '@/types/studio';

interface PropertiesPanelProps {
  clip: TimelineClip | null;
  onUpdateClip: (patch: Partial<TimelineClip>, commit?: boolean) => void;
  onCommitHistory: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export default function PropertiesPanel({
  clip,
  onUpdateClip,
  onCommitHistory,
  onDuplicate,
  onDelete,
}: PropertiesPanelProps) {
  const isAudio = clip?.type === 'audio';

  return (
    <aside className="right-panel">
      <div className="section-header">
        <h3>
          <LuSlidersHorizontal size={13} color="#a5b4fc" /> Properties
        </h3>
        {clip && (
          <div className="header-mini-actions">
            <button
              id="duplicateSelectedClipBtn"
              className="btn-text"
              title="Duplicate Clip"
              onClick={onDuplicate}
            >
              <LuCopy size={12} /> Duplicate
            </button>
            <button
              id="deleteSelectedClipBtn"
              className="btn-text danger"
              onClick={onDelete}
            >
              <LuTrash2 size={12} /> Delete
            </button>
          </div>
        )}
      </div>

      {!clip ? (
        <div id="noSelectionState" className="empty-inspector">
          <p>
            Select any clip on the timeline or object in the preview to edit its
            properties.
            <br />
            <br />
            <small>
              Tip: Drag numbers left/right to scrub, or double-click to type an exact
              value.
            </small>
          </p>
        </div>
      ) : (
        <form
          id="propertiesForm"
          className="properties-form"
          onSubmit={(e) => e.preventDefault()}
        >
          <div className="prop-group">
            <label>Clip Name</label>
            <input
              type="text"
              id="propName"
              className="prop-input"
              value={clip.name || ''}
              onChange={(e) => onUpdateClip({ name: e.target.value })}
              onBlur={onCommitHistory}
            />
          </div>

          <div className="prop-row">
            <div className="prop-group">
              <label>Start (s)</label>
              <Scrubber
                value={clip.start}
                min={0}
                max={600}
                step={0.1}
                decimals={1}
                unit="s"
                onInput={(val) => onUpdateClip({ start: val })}
                onChange={onCommitHistory}
              />
            </div>
            <div className="prop-group">
              <label>Duration (s)</label>
              <Scrubber
                value={clip.duration}
                min={0.2}
                max={600}
                step={0.1}
                decimals={1}
                unit="s"
                onInput={(val) => onUpdateClip({ duration: val })}
                onChange={onCommitHistory}
              />
            </div>
          </div>

          {!isAudio && (
            <div id="visualPropsSection">
              <div className="prop-divider">Transform</div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Position X</label>
                  <Scrubber
                    value={Math.round(clip.x || 0)}
                    min={-2000}
                    max={4000}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ x: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Position Y</label>
                  <Scrubber
                    value={Math.round(clip.y || 0)}
                    min={-2000}
                    max={4000}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ y: val })}
                    onChange={onCommitHistory}
                  />
                </div>
              </div>

              <div className="prop-row">
                <div className="prop-group">
                  <label>Width</label>
                  <Scrubber
                    value={Math.round(clip.width || 100)}
                    min={10}
                    max={4000}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ width: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Height</label>
                  <Scrubber
                    value={Math.round(clip.height || 100)}
                    min={10}
                    max={4000}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ height: val })}
                    onChange={onCommitHistory}
                  />
                </div>
              </div>

              <div className="prop-row">
                <div className="prop-group">
                  <label>Scale (%)</label>
                  <Scrubber
                    value={Math.round(clip.scale !== undefined ? clip.scale : 100)}
                    min={5}
                    max={500}
                    step={1}
                    decimals={0}
                    unit="%"
                    onInput={(val) => onUpdateClip({ scale: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Speed (x)</label>
                  <Scrubber
                    value={clip.speed !== undefined ? clip.speed : 1}
                    min={0.1}
                    max={10}
                    step={0.05}
                    decimals={2}
                    unit="x"
                    onInput={(val) => onUpdateClip({ speed: val })}
                    onChange={onCommitHistory}
                  />
                </div>
              </div>

              <div className="prop-row">
                <div className="prop-group">
                  <label>Rotation (°)</label>
                  <Scrubber
                    value={Math.round(clip.rotation || 0)}
                    min={-360}
                    max={360}
                    step={1}
                    decimals={0}
                    unit="°"
                    onInput={(val) => onUpdateClip({ rotation: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Opacity (%)</label>
                  <Scrubber
                    value={Math.round((clip.opacity !== undefined ? clip.opacity : 1) * 100)}
                    min={0}
                    max={100}
                    step={1}
                    decimals={0}
                    unit="%"
                    onInput={(val) =>
                      onUpdateClip({ opacity: Math.max(0, Math.min(1, val / 100)) })
                    }
                    onChange={onCommitHistory}
                  />
                </div>
              </div>

              <div className="prop-divider">Motion & Transition</div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Animation</label>
                  <select
                    id="propAnimation"
                    className="prop-input"
                    value={clip.animation || 'none'}
                    onChange={(e) =>
                      onUpdateClip({ animation: e.target.value as AnimationType }, true)
                    }
                  >
                    <option value="none">None</option>
                    <option value="fadeIn">Fade In</option>
                    <option value="zoomIn">Zoom In</option>
                    <option value="slideUp">Slide Up</option>
                    <option value="slideLeft">Slide Left</option>
                    <option value="float">Gentle Float</option>
                    <option value="pulse">Pulse</option>
                  </select>
                </div>
                <div className="prop-group">
                  <label>Transition</label>
                  <select
                    id="propTransition"
                    className="prop-input"
                    value={clip.transition || 'none'}
                    onChange={(e) =>
                      onUpdateClip({ transition: e.target.value as TransitionType }, true)
                    }
                  >
                    <option value="none">None</option>
                    <option value="crossfade">Crossfade</option>
                    <option value="wipeRight">Wipe Right</option>
                    <option value="pop">Pop Scale</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {clip.type === 'text' && (
            <div id="textPropsSection">
              <div className="prop-divider">Typography</div>
              <div className="prop-group">
                <label>Text Content</label>
                <textarea
                  id="propTextContent"
                  className="prop-input"
                  rows={2}
                  value={clip.text || ''}
                  onChange={(e) => onUpdateClip({ text: e.target.value })}
                  onBlur={onCommitHistory}
                />
              </div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Font Size</label>
                  <Scrubber
                    value={clip.fontSize || 42}
                    min={8}
                    max={300}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ fontSize: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Spacing (px)</label>
                  <Scrubber
                    value={clip.spacing || 0}
                    min={-20}
                    max={100}
                    step={1}
                    decimals={0}
                    unit="px"
                    onInput={(val) => onUpdateClip({ spacing: val })}
                    onChange={onCommitHistory}
                  />
                </div>
              </div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Color</label>
                  <input
                    type="color"
                    id="propColor"
                    className="prop-color"
                    value={clip.color || '#ffffff'}
                    onChange={(e) => onUpdateClip({ color: e.target.value }, true)}
                  />
                </div>
                <div className="prop-group">
                  <label>Alignment</label>
                  <select
                    id="propTextAlign"
                    className="prop-input"
                    value={clip.align || 'center'}
                    onChange={(e) =>
                      onUpdateClip({ align: e.target.value as CanvasTextAlign }, true)
                    }
                  >
                    <option value="center">Center</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
              <div className="prop-group">
                <label>Font Family</label>
                <select
                  id="propFontFamily"
                  className="prop-input"
                  value={clip.fontFamily || 'sans-serif'}
                  onChange={(e) => onUpdateClip({ fontFamily: e.target.value }, true)}
                >
                  <option value="sans-serif">Sans-Serif</option>
                  <option value="Impact, sans-serif">Impact / Gaming</option>
                  <option value="Georgia, serif">Georgia Serif</option>
                  <option value="monospace">Monospace</option>
                </select>
              </div>
            </div>
          )}

          {clip.type === 'motion' && (
            <div id="shapePropsSection">
              <div className="prop-divider">Shape Style</div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Shape Type</label>
                  <select
                    id="propShapeType"
                    className="prop-input"
                    value={clip.shapeType || 'rect'}
                    onChange={(e) =>
                      onUpdateClip({ shapeType: e.target.value as ShapeType }, true)
                    }
                  >
                    <option value="rect">Rectangle</option>
                    <option value="roundRect">Rounded Box</option>
                    <option value="circle">Circle / Ellipse</option>
                  </select>
                </div>
                <div className="prop-group">
                  <label>Fill Color</label>
                  <input
                    type="color"
                    id="propShapeColor"
                    className="prop-color"
                    value={clip.color || '#6366f1'}
                    onChange={(e) => onUpdateClip({ color: e.target.value }, true)}
                  />
                </div>
              </div>
            </div>
          )}

          {isAudio && (
            <div id="audioPropsSection">
              <div className="prop-divider">Audio Mixer</div>
              <div className="prop-group">
                <label>Volume (%)</label>
                <Scrubber
                  value={clip.volume !== undefined ? clip.volume : 100}
                  min={0}
                  max={200}
                  step={1}
                  decimals={0}
                  unit="%"
                  onInput={(val) => onUpdateClip({ volume: val })}
                  onChange={onCommitHistory}
                />
              </div>
              <div className="prop-row">
                <div className="prop-group">
                  <label>Fade In (s)</label>
                  <Scrubber
                    value={clip.fadeIn || 0}
                    min={0}
                    max={30}
                    step={0.1}
                    decimals={1}
                    unit="s"
                    onInput={(val) => onUpdateClip({ fadeIn: val })}
                    onChange={onCommitHistory}
                  />
                </div>
                <div className="prop-group">
                  <label>Fade Out (s)</label>
                  <Scrubber
                    value={clip.fadeOut || 0}
                    min={0}
                    max={30}
                    step={0.1}
                    decimals={1}
                    unit="s"
                    onInput={(val) => onUpdateClip({ fadeOut: val })}
                    onChange={onCommitHistory}
                  />
                </div>
              </div>
            </div>
          )}
        </form>
      )}
    </aside>
  );
}
