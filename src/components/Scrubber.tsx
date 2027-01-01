'use client';

import React, { useEffect, useRef, useState } from 'react';

interface ScrubberProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  unit?: string;
  onInput: (val: number) => void;
  onChange?: (val: number) => void;
}

export default function Scrubber({
  value,
  min = -Infinity,
  max = Infinity,
  step = 1,
  decimals = 0,
  unit = '',
  onInput,
  onChange,
}: ScrubberProps) {
  const [isEditingExact, setIsEditingExact] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [draftText, setDraftText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startVal: number;
    moved: boolean;
    lastVal: number;
  } | null>(null);

  const clampAndRound = (val: number) => {
    const clamped = Math.max(min, Math.min(max, val));
    const factor = Math.pow(10, decimals);
    return Math.round(clamped * factor) / factor;
  };

  useEffect(() => {
    if (isEditingExact && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditingExact]);

  useEffect(() => {
    if (!isDragging) return;

    const updateDrag = (clientX: number, shiftKey: boolean) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = clientX - d.startX;
      if (Math.abs(dx) > 2) d.moved = true;
      const multiplier = shiftKey ? 0.2 : 1;
      const deltaUnits = Math.round(dx / 2) * step * multiplier;
      const next = clampAndRound(d.startVal + deltaUnits);
      d.lastVal = next;
      onInput(next);
    };

    const endDrag = () => {
      const d = dragRef.current;
      dragRef.current = null;
      setIsDragging(false);
      document.body.style.cursor = '';
      if (d?.moved && onChange) {
        onChange(d.lastVal);
      }
    };

    const onMouseMove = (e: MouseEvent) => updateDrag(e.clientX, e.shiftKey);
    const onMouseUp = () => endDrag();
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) updateDrag(e.touches[0].clientX, false);
    };
    const onTouchEnd = () => endDrag();

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [isDragging, step, min, max, decimals, onInput, onChange]);

  const beginDrag = (clientX: number) => {
    if (isEditingExact) return;
    dragRef.current = {
      startX: clientX,
      startVal: Number(value) || 0,
      moved: false,
      lastVal: Number(value) || 0,
    };
    setIsDragging(true);
    document.body.style.cursor = 'ew-resize';
  };

  const commitExact = () => {
    if (!isEditingExact) return;
    setIsEditingExact(false);
    const parsed = parseFloat(draftText);
    if (!Number.isNaN(parsed)) {
      const next = clampAndRound(parsed);
      onInput(next);
      if (onChange) onChange(next);
    }
  };

  if (isEditingExact) {
    return (
      <input
        ref={inputRef}
        type="number"
        className="ae-scrubber-input"
        step={String(step)}
        min={Number.isFinite(min) ? String(min) : undefined}
        max={Number.isFinite(max) ? String(max) : undefined}
        value={draftText}
        onChange={(e) => setDraftText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitExact();
          } else if (e.key === 'Escape') {
            setIsEditingExact(false);
          }
        }}
        onBlur={commitExact}
      />
    );
  }

  return (
    <div
      className={`ae-scrubber${isDragging ? ' dragging' : ''}`}
      title="Drag left/right to scrub • Double-click to type exact value"
      onMouseDown={(e) => {
        if (e.button === 0) beginDrag(e.clientX);
      }}
      onTouchStart={(e) => {
        if (e.touches.length === 1) beginDrag(e.touches[0].clientX);
      }}
      onDoubleClick={() => {
        setDraftText(String(Number(value) || 0));
        setIsEditingExact(true);
      }}
    >
      <span className="ae-scrubber-val">{(Number(value) || 0).toFixed(decimals)}</span>
      {unit && <span className="ae-scrubber-unit">{unit}</span>}
    </div>
  );
}
