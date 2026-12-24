'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  LuCode,
  LuCopy,
  LuFilm,
  LuImage,
  LuMusic,
  LuScissors,
  LuSparkles,
  LuTrash2,
  LuType,
  LuZoomIn,
} from 'react-icons/lu';
import type { ImportedAsset, TimelineClip, TrackType } from '@/types/studio';

const TRACKS: { id: TrackType; label: string; icon: React.ReactNode }[] = [
  { id: 'code', label: 'Code Clips', icon: <LuCode size={13} color="#38bdf8" /> },
  { id: 'text', label: 'Text Track', icon: <LuType size={13} color="#fbbf24" /> },
  { id: 'motion', label: 'Motion / Shape', icon: <LuSparkles size={13} color="#a5b4fc" /> },
  { id: 'image', label: 'Image Track', icon: <LuImage size={13} color="#c084fc" /> },
  { id: 'video', label: 'Video Track', icon: <LuFilm size={13} color="#60a5fa" /> },
  { id: 'audio', label: 'Audio Track', icon: <LuMusic size={13} color="#2dd4bf" /> },
];

const VISUAL_TRACKS: TrackType[] = ['code', 'text', 'motion', 'image', 'video'];

function ClipWaveform({ width, waveform }: { width: number; waveform: number[] }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !waveform.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ccfbf1';

    const barWidth = Math.max(2, w / waveform.length);
    for (let i = 0; i < waveform.length; i++) {
      const amp = waveform[i];
      const barH = Math.max(2, amp * (h * 0.85));
      ctx.fillRect(i * barWidth, (h - barH) / 2, Math.max(1, barWidth - 1), barH);
    }
  }, [width, waveform]);

  return (
    <canvas
      ref={ref}
      className="clip-waveform"
      width={Math.max(20, Math.floor(width))}
      height={28}
    />
  );
}

interface TimelinePanelProps {
  clips: TimelineClip[];
  importedAssets: ImportedAsset[];
  selectedClipId: string | null;
  duration: number;
  playheadRef: React.RefObject<HTMLDivElement | null>;
  pixelsPerSecond: number;
  onZoomChange: (pxPerSec: number) => void;
  onSelectClip: (clipId: string) => void;
  onDeselectAll: () => void;
  onScrubTime: (timeSec: number) => void;
  onClipLiveUpdate: (clipId: string, patch: Partial<TimelineClip>) => void;
  onCommitHistory: () => void;
  onSplit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export default function TimelinePanel({
  clips,
  importedAssets,
  selectedClipId,
  duration,
  playheadRef,
  pixelsPerSecond,
  onZoomChange,
  onSelectClip,
  onDeselectAll,
  onScrubTime,
  onClipLiveUpdate,
  onCommitHistory,
  onSplit,
  onDuplicate,
  onDelete,
}: TimelinePanelProps) {
  const rulerRef = useRef<HTMLCanvasElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollWidth, setScrollWidth] = useState(800);

  const dragStateRef = useRef<{
    clipId: string;
    action: 'move' | 'trim-left' | 'trim-right';
    startX: number;
    origStart: number;
    origDuration: number;
    origTrack: TrackType;
  } | null>(null);
  const scrubbingRef = useRef(false);

  const areaWidth = Math.max(scrollWidth, Math.ceil((duration + 2) * pixelsPerSecond));

  useEffect(() => {
    const updateScrollWidth = () => {
      if (scrollRef.current) setScrollWidth(scrollRef.current.clientWidth);
    };
    updateScrollWidth();
    window.addEventListener('resize', updateScrollWidth);
    return () => window.removeEventListener('resize', updateScrollWidth);
  }, []);

  useEffect(() => {
    const rulerCanvas = rulerRef.current;
    if (!rulerCanvas) return;
    const totalWidth = Math.max(800, Math.ceil((duration + 2) * pixelsPerSecond));
    rulerCanvas.width = totalWidth;
    const ctx = rulerCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, totalWidth, rulerCanvas.height);
    ctx.fillStyle = 'rgba(9, 14, 26, 0.9)';
    ctx.fillRect(0, 0, totalWidth, rulerCanvas.height);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';

    const step = pixelsPerSecond >= 100 ? 0.5 : 1;
    for (let t = 0; t <= duration + 2; t += step) {
      const x = Math.round(t * pixelsPerSecond);
      const isMajor = Math.abs(t % 1) < 0.01;
      ctx.beginPath();
      ctx.moveTo(x, isMajor ? 8 : 16);
      ctx.lineTo(x, 26);
      ctx.stroke();

      if (isMajor) {
        ctx.fillText(`${t}s`, x + 3, 14);
      }
    }
  }, [duration, pixelsPerSecond]);

  useEffect(() => {
    const scrubFromEvent = (clientX: number) => {
      const rulerCanvas = rulerRef.current;
      if (!rulerCanvas) return;
      const rect = rulerCanvas.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      const time = Math.min(duration, x / pixelsPerSecond);
      onScrubTime(time);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (scrubbingRef.current) {
        scrubFromEvent(e.clientX);
        return;
      }

      const d = dragStateRef.current;
      if (!d) return;

      const deltaPx = e.clientX - d.startX;
      const deltaSec = deltaPx / pixelsPerSecond;

      if (d.action === 'move') {
        const nextStart = Math.max(0, Number((d.origStart + deltaSec).toFixed(2)));
        const patch: Partial<TimelineClip> = { start: nextStart };

        const hoveredEl = document.elementFromPoint(e.clientX, e.clientY);
        const lane = hoveredEl?.closest('.track-lane') as HTMLElement | null;
        if (lane) {
          const targetTrack = lane.dataset.track as TrackType;
          if (
            VISUAL_TRACKS.includes(d.origTrack) &&
            VISUAL_TRACKS.includes(targetTrack)
          ) {
            patch.track = targetTrack;
          }
        }
        onClipLiveUpdate(d.clipId, patch);
      } else if (d.action === 'trim-right') {
        const nextDur = Math.max(0.2, Number((d.origDuration + deltaSec).toFixed(2)));
        onClipLiveUpdate(d.clipId, { duration: nextDur });
      } else if (d.action === 'trim-left') {
        const maxShift = d.origDuration - 0.2;
        const shift = Math.max(-d.origStart, Math.min(maxShift, deltaSec));
        onClipLiveUpdate(d.clipId, {
          start: Number((d.origStart + shift).toFixed(2)),
          duration: Number((d.origDuration - shift).toFixed(2)),
        });
      }
    };

    const onMouseUp = () => {
      if (scrubbingRef.current) {
        scrubbingRef.current = false;
      }
      if (dragStateRef.current) {
        dragStateRef.current = null;
        onCommitHistory();
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [duration, pixelsPerSecond, onScrubTime, onClipLiveUpdate, onCommitHistory]);

  return (
    <section className="timeline-panel">
      <div className="timeline-toolbar">
        <div className="tl-tools-left">
          <button
            id="splitClipBtn"
            className="btn small-btn secondary-btn"
            title="Split Selected Clip at Playhead (S)"
            onClick={onSplit}
          >
            <LuScissors size={13} /> Split
          </button>
          <button
            id="duplicateClipBtn"
            className="btn small-btn secondary-btn"
            title="Duplicate Selected Clip (Ctrl+D)"
            onClick={onDuplicate}
          >
            <LuCopy size={13} /> Duplicate
          </button>
          <button
            id="deleteClipBtn"
            className="btn small-btn secondary-btn"
            title="Delete Selected Clip (Del)"
            onClick={onDelete}
          >
            <LuTrash2 size={13} /> Delete
          </button>
          <span className="tl-hint">
            Select a clip to edit its properties or code • Click empty space to deselect
          </span>
        </div>
        <div className="tl-tools-right">
          <label
            htmlFor="timelineZoomInput"
            className="toolbar-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <LuZoomIn size={13} /> Zoom
          </label>
          <input
            type="range"
            id="timelineZoomInput"
            min={30}
            max={200}
            value={pixelsPerSecond}
            onChange={(e) => onZoomChange(parseInt(e.target.value, 10))}
          />
        </div>
      </div>

      <div className="timeline-body" id="timelineBody">
        <div className="track-headers">
          <div className="ruler-corner">Tracks</div>
          {TRACKS.map((t) => (
            <div key={t.id} className="track-label" data-track={t.id}>
              {t.icon}
              <span>{t.label}</span>
            </div>
          ))}
        </div>

        <div className="timeline-scroll" id="timelineScroll" ref={scrollRef}>
          <div
            className="timeline-canvas-area"
            id="timelineCanvasArea"
            style={{ width: `${areaWidth}px` }}
          >
            <canvas
              ref={rulerRef}
              id="rulerCanvas"
              height={26}
              onMouseDown={(e) => {
                scrubbingRef.current = true;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, e.clientX - rect.left);
                onScrubTime(Math.min(duration, x / pixelsPerSecond));
              }}
            />

            {TRACKS.map((track) => {
              const laneClips = clips.filter((c) => c.track === track.id);
              return (
                <div
                  key={track.id}
                  className="track-lane"
                  data-track={track.id}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) onDeselectAll();
                  }}
                >
                  {laneClips.map((clip) => {
                    const widthPx = Math.max(14, clip.duration * pixelsPerSecond);
                    const asset =
                      clip.type === 'audio' && clip.assetId
                        ? importedAssets.find((a) => a.id === clip.assetId)
                        : null;

                    return (
                      <div
                        key={clip.id}
                        className={`tl-clip${clip.id === selectedClipId ? ' selected' : ''}`}
                        data-clip-id={clip.id}
                        data-type={clip.type}
                        style={{
                          left: `${clip.start * pixelsPerSecond}px`,
                          width: `${widthPx}px`,
                        }}
                        title={`${clip.name} (${clip.start.toFixed(1)}s - ${(clip.start + clip.duration).toFixed(1)}s)`}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          const target = e.target as HTMLElement;
                          const action =
                            (target.dataset.action as
                              | 'move'
                              | 'trim-left'
                              | 'trim-right') || 'move';
                          dragStateRef.current = {
                            clipId: clip.id,
                            action,
                            startX: e.clientX,
                            origStart: clip.start,
                            origDuration: clip.duration,
                            origTrack: clip.track,
                          };
                        }}
                      >
                        <div
                          className="clip-trim-handle left"
                          data-action="trim-left"
                        />
                        {asset?.waveform && asset.waveform.length > 0 && (
                          <ClipWaveform width={widthPx} waveform={asset.waveform} />
                        )}
                        <span>{clip.name}</span>
                        <div
                          className="clip-trim-handle right"
                          data-action="trim-right"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            <div id="playheadLine" className="playhead-line" ref={playheadRef}>
              <div className="playhead-head" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
