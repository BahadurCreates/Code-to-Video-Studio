# Code-to-Video Studio Pro

Hybrid browser-based Motion Graphics & Multi-Track Video Editor powered by **Next.js (App Router)**, **React 19**, **TypeScript**, **HTML5 Canvas**, **Web Audio API**, **IndexedDB**, **JSZip**, and **FFmpeg.wasm**.

## Features

- **Per-Clip JS Motion Scripting**: Independent timeline code clips with the deterministic `studio` runtime API, live validation, auto-fixer, and AI prompt generator.
- **Multi-Track Timeline**: Drag, move across tracks, trim edges, split at playhead, duplicate, delete, zoom, and view audio waveforms.
- **After Effects-Style Drag Scrubbers**: Drag numeric values left/right (hold `Shift` for fine precision) or double-click to type an exact value.
- **Separated Asset Pools**: Manage imported images/videos/audio and generated graphic assets independently.
- **Motion Templates**: Built-in Gaming, YouTube, Broadcast, Intro/Outro, and Callout templates plus custom saved templates.
- **Local Persistence & Backup**: Automatic IndexedDB saves with crash recovery, project manager modal, and full ZIP backup/restore.
- **Video Export**: Auto-trimmed or full-duration export in **WebM (real-time + audio)** or **MP4 (H.264 via FFmpeg.wasm)** at 720p, 1080p, or custom dimensions.

## Project Structure

```text
src/
├── app/
│   ├── globals.css        # Studio dark theme styles
│   ├── responsive.css     # Tablet & mobile responsive styles
│   ├── layout.tsx         # Root layout & FFmpeg.wasm script loader
│   └── page.tsx           # App Router entry point
├── components/
│   ├── LeftPanel.tsx      # Assets, Templates, and AI/JS Code tabs
│   ├── Modals.tsx         # Asset Preview, Projects, Export modals & Toast
│   ├── PreviewCanvas.tsx  # Interactive Canvas2D viewport & transport bar
│   ├── PropertiesPanel.tsx# Clip inspector with drag scrubbers
│   ├── Scrubber.tsx       # AE-style numeric drag scrubber component
│   ├── StudioApp.tsx      # Main studio workspace controller
│   ├── TimelinePanel.tsx  # Multi-track timeline, ruler & waveforms
│   └── TopToolbar.tsx     # Project header, undo/redo, aspect & actions
├── lib/
│   ├── api-validator.ts   # Runtime studio API, validator, auto-fix & AI prompt
│   ├── exporter.ts        # WebM MediaRecorder & FFmpeg.wasm MP4 exporters
│   ├── renderer.ts        # Canvas2D renderer, hit-testing & Web Audio mixer
│   ├── storage.ts         # IndexedDB persistence & JSZip backup/restore
│   └── templates.ts       # Built-in motion graphics templates
└── types/
    └── studio.ts          # Shared TypeScript interfaces
```

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Scripts

- `npm run dev` — Start the Next.js development server
- `npm run build` — Build for production
- `npm run start` — Start the production server
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
