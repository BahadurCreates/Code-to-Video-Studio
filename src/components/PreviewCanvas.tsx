'use client';

import React, { useEffect, useRef } from 'react';
import {
  LuGauge,
  LuPause,
  LuPlay,
  LuSkipBack,
} from 'react-icons/lu';
import Scrubber from '@/components/Scrubber';
import { hitTestDetailed } from '@/lib/renderer';
import type { AspectRatio, ResizeCorner } from '@/types/studio';

interface PreviewCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  aspect: AspectRatio;
  selectedClipId: string | null;
  isPlaying: boolean;
  currentTimeLabel: string;
  totalDurationLabel: string;
  globalAnimSpeed: number;
  projectDuration: number;
  onSkipStart: () => void;
  onTogglePlay: () => void;
  onGlobalAnimSpeedInput: (val: number) => void;
  onGlobalAnimSpeedChange: () => void;
  onProjectDurationInput: (val: number) => void;
  onProjectDurationChange: () => void;
  onCanvasSelectClip: (clipId: string) => void;
  onCanvasDeselectAll: () => void;
  onCanvasDragMove: (clipId: string, x: number, y: number) => void;
  onCanvasResize: (clipId: string, width: number, height: number) => void;
  onCanvasDragEnd: () => void;
}

type DragState =
  | {
      mode: 'move';
      clipId: string;
      offsetX: number;
      offsetY: number;
    }
  | {
      mode: 'resize';
      clipId: string;
      corner: ResizeCorner;
      centerX: number;
      centerY: number;
      rotation: number;
      scale: number;
      origWidth: number;
      origHeight: number;
      startLocalX: number;
      startLocalY: number;
    };

export default function PreviewCanvas({
  canvasRef,
  aspect,
  selectedClipId,
  isPlaying,
  currentTimeLabel,
  totalDurationLabel,
  globalAnimSpeed,
  projectDuration,
  onSkipStart,
  onTogglePlay,
  onGlobalAnimSpeedInput,
  onGlobalAnimSpeedChange,
  onProjectDurationInput,
  onProjectDurationChange,
  onCanvasSelectClip,
  onCanvasDeselectAll,
  onCanvasDragMove,
  onCanvasResize,
  onCanvasDragEnd,
}: PreviewCanvasProps) {
  const dragRef = useRef<DragState | null>(null);

  const width = aspect === '9:16' ? 720 : 1280;
  const height = aspect === '9:16' ? 1280 : 720;

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const pt = getCanvasCoords(e.clientX, e.clientY);

      if (drag.mode === 'move') {
        onCanvasDragMove(
          drag.clipId,
          Math.round(pt.x - drag.offsetX),
          Math.round(pt.y - drag.offsetY)
        );
      } else {
        const rad = (-drag.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = pt.x - drag.centerX;
        const dy = pt.y - drag.centerY;
        const localX = dx * cos - dy * sin;
        const localY = dx * sin + dy * cos;

        const signX = drag.corner === 'ne' || drag.corner === 'se' ? 1 : -1;
        const signY = drag.corner === 'sw' || drag.corner === 'se' ? 1 : -1;
        const effScale = Math.max(0.05, drag.scale);

        const deltaW = ((localX - drag.startLocalX) * signX * 2) / effScale;
        const deltaH = ((localY - drag.startLocalY) * signY * 2) / effScale;

        onCanvasResize(
          drag.clipId,
          Math.max(20, Math.round(drag.origWidth + deltaW)),
          Math.max(20, Math.round(drag.origHeight + deltaH))
        );
      }
    };

    const onMouseUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        onCanvasDragEnd();
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  });

  return (
    <main className="center-panel">
      <div className="viewport-stage" id="viewportStage">
        <canvas
          ref={canvasRef}
          id="previewCanvas"
          width={width}
          height={height}
          onMouseDown={(e) => {
            const pt = getCanvasCoords(e.clientX, e.clientY);
            const hit = hitTestDetailed(pt.x, pt.y, selectedClipId);
            if (!hit) {
              onCanvasDeselectAll();
              return;
            }

            const { box, corner } = hit;
            onCanvasSelectClip(box.id);

            if (corner) {
              const rad = (-(box.rotation || 0) * Math.PI) / 180;
              const cos = Math.cos(rad);
              const sin = Math.sin(rad);
              const dx = pt.x - box.x;
              const dy = pt.y - box.y;
              dragRef.current = {
                mode: 'resize',
                clipId: box.id,
                corner,
                centerX: box.x,
                centerY: box.y,
                rotation: box.rotation || 0,
                scale: box.scale || 1,
                origWidth: box.width || 100,
                origHeight: box.height || 100,
                startLocalX: dx * cos - dy * sin,
                startLocalY: dx * sin + dy * cos,
              };
            } else {
              dragRef.current = {
                mode: 'move',
                clipId: box.id,
                offsetX: pt.x - (box.clipRef.x ?? 0),
                offsetY: pt.y - (box.clipRef.y ?? 0),
              };
            }
          }}
        />
      </div>

      <div className="transport-bar">
        <div className="transport-left">
          <button
            id="skipStartBtn"
            className="btn secondary-btn small-btn icon-only-btn"
            title="Jump to Start"
            onClick={onSkipStart}
          >
            <LuSkipBack size={14} />
          </button>
          <button
            id="playPauseBtn"
            className="btn primary-btn small-btn"
            title="Play / Pause (Space)"
            onClick={onTogglePlay}
          >
            {isPlaying ? <LuPause size={14} /> : <LuPlay size={14} />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <span className="timecode-box">
            <span id="currentTimeLabel">{currentTimeLabel}</span> /{' '}
            <span id="totalDurationLabel">{totalDurationLabel}</span>
          </span>
        </div>

        <div className="transport-right">
          <span
            className="toolbar-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            title="Adjust animation speed to sync with audio"
          >
            <LuGauge size={13} /> Speed:
          </span>
          <Scrubber
            value={globalAnimSpeed}
            min={0.1}
            max={5.0}
            step={0.05}
            decimals={2}
            unit="x"
            onInput={onGlobalAnimSpeedInput}
            onChange={onGlobalAnimSpeedChange}
          />
          <div className="divider-v" />
          <span className="toolbar-label">Timeline:</span>
          <Scrubber
            value={projectDuration}
            min={1}
            max={600}
            step={1}
            decimals={0}
            unit="s"
            onInput={onProjectDurationInput}
            onChange={onProjectDurationChange}
          />
        </div>
      </div>
    </main>
  );
}
