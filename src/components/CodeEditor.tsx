'use client';

import React, { useEffect, useRef } from 'react';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view';

const STUDIO_COMPLETIONS = [
  {
    label: 'studio.background',
    type: 'method',
    detail: '(color1, color2?)',
    info: 'Solid background or vertical linear gradient.',
  },
  {
    label: 'studio.clear',
    type: 'method',
    detail: '()',
    info: 'Clears the canvas transparently.',
  },
  {
    label: 'studio.addText',
    type: 'method',
    detail: '(text, opts)',
    info: 'Draw animated text. Supports \\n multi-line strings.',
  },
  {
    label: 'studio.addShape',
    type: 'method',
    detail: '(type, opts)',
    info: "type: 'rect' | 'roundRect' | 'circle'",
  },
  {
    label: 'studio.addImage',
    type: 'method',
    detail: '(assetIndex, opts)',
    info: 'Draws an imported image asset by index.',
  },
  {
    label: 'studio.addVideo',
    type: 'method',
    detail: '(assetIndex, opts)',
    info: 'Draws a synced imported video asset by index.',
  },
  {
    label: 'studio.addAudio',
    type: 'method',
    detail: '(assetIndex, opts)',
    info: 'Registers an audio asset for playback.',
  },
  {
    label: 'studio.addMusic',
    type: 'method',
    detail: '(theme, { bpm, volume, fadeIn, fadeOut })',
    info: "Auto-generates background music: 'lofi' | 'synthwave' | 'gaming' | 'corporate' | 'cinematic' | 'minimal'",
  },
  {
    label: 'studio.setTransition',
    type: 'method',
    detail: '(type, opts)',
    info: "type: 'crossfade' | 'wipeRight'",
  },
  { label: 'progress', type: 'variable', detail: '0.0 – 1.0' },
  { label: 'currentTime', type: 'variable', detail: 'seconds' },
  { label: 'duration', type: 'variable', detail: 'clip seconds' },
  { label: 'width', type: 'variable', detail: 'canvas px' },
  { label: 'height', type: 'variable', detail: 'canvas px' },
  { label: 'ctx', type: 'variable', detail: 'CanvasRenderingContext2D' },
  { label: 'assets', type: 'variable', detail: 'Record<string, HTMLElement>' },
  { label: "'fadeIn'", type: 'keyword', detail: 'animation' },
  { label: "'zoomIn'", type: 'keyword', detail: 'animation' },
  { label: "'slideUp'", type: 'keyword', detail: 'animation' },
  { label: "'slideLeft'", type: 'keyword', detail: 'animation' },
  { label: "'float'", type: 'keyword', detail: 'animation' },
  { label: "'pulse'", type: 'keyword', detail: 'animation' },
];

function studioCompletionSource(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[\w.']+/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return {
    from: word.from,
    options: STUDIO_COMPLETIONS,
    validFor: /^[\w.']*$/,
  };
}

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholderText?: string;
}

export default function CodeEditor({
  value,
  onChange,
  placeholderText = '// Select a timeline clip to edit its JS code, or write code here...',
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        javascript(),
        oneDark,
        autocompletion({ override: [studioCompletionSource] }),
        placeholder(placeholderText),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '&': {
            flex: '1',
            minHeight: '190px',
            maxHeight: '100%',
            fontSize: '12px',
            borderRadius: '6px',
            border: '1px solid #2a344a',
            overflow: 'hidden',
            backgroundColor: '#090d16',
          },
          '.cm-scroller': {
            fontFamily: '"Fira Code", Consolas, monospace',
            overflow: 'auto',
          },
          '.cm-content': {
            padding: '6px 0',
          },
          '.cm-gutters': {
            backgroundColor: '#0d121d',
            borderRight: '1px solid #1e2638',
            color: '#475569',
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (switching clips, auto-fix, insert starter)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={containerRef} className="codemirror-wrapper" />;
}
