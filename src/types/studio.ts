export type AspectRatio = '16:9' | '9:16';

export type TrackType = 'code' | 'text' | 'motion' | 'image' | 'video' | 'audio';

export type AssetType = 'image' | 'video' | 'audio';

export type AnimationType =
  | 'none'
  | 'fadeIn'
  | 'zoomIn'
  | 'slideUp'
  | 'slideLeft'
  | 'float'
  | 'pulse';

export type TransitionType = 'none' | 'crossfade' | 'wipeRight' | 'pop';

export type ShapeType = 'rect' | 'roundRect' | 'circle';

export interface ImportedAsset {
  id: string;
  name: string;
  type: AssetType;
  mimeType: string;
  width?: number;
  height?: number;
  blob?: Blob;
  objectUrl?: string;
  element?: HTMLImageElement | HTMLVideoElement | null;
  audioBuffer?: AudioBuffer | null;
  waveform?: number[];
}

export interface GeneratedAsset {
  id: string;
  name: string;
  type: string;
  shapeType?: ShapeType;
  color?: string;
  text?: string;
  width: number;
  height: number;
}

export interface TimelineClip {
  id: string;
  track: TrackType;
  type: TrackType;
  name: string;
  start: number;
  duration: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  scale?: number;
  speed?: number;
  rotation?: number;
  opacity?: number;
  animation?: AnimationType;
  transition?: TransitionType;
  // Code clip
  code?: string;
  // Asset clip
  assetId?: string;
  // Text clip
  text?: string;
  fontSize?: number;
  spacing?: number;
  color?: string;
  fontFamily?: string;
  align?: CanvasTextAlign;
  // Motion / Shape clip
  shapeType?: ShapeType;
  // Audio clip
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  sourceClipId?: string;
}

export interface MotionTemplate {
  id: string;
  category?: string;
  name: string;
  clips?: Partial<TimelineClip>[];
  code?: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  aspect: AspectRatio;
  duration: number;
  globalAnimSpeed?: number;
  clips: TimelineClip[];
  importedAssets: ImportedAsset[];
  generatedAssets: GeneratedAsset[];
  updatedAt?: number;
}

export interface StudioState extends ProjectRecord {
  globalAnimSpeed: number;
  currentTime: number;
  selectedClipId: string | null;
}

export interface HitBox {
  id: string;
  clipRef: TimelineClip;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  rotation: number;
}

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

export interface HitTestResult {
  box: HitBox;
  corner: ResizeCorner | null;
}

export interface RuntimeStudioAPI {
  clear: () => void;
  background: (color1?: string, color2?: string) => void;
  addText: (text: string, opts?: Record<string, unknown>) => void;
  addShape: (shapeType?: ShapeType, opts?: Record<string, unknown>) => void;
  addImage: (assetIndex: number, opts?: Record<string, unknown>) => void;
  addVideo: (assetIndex: number, opts?: Record<string, unknown>) => void;
  addAudio: (assetIndex: number, opts?: Record<string, unknown>) => void;
  addMusic: (theme?: string, opts?: Record<string, unknown>) => void;
  setTransition: (type?: string, opts?: Record<string, unknown>) => void;
}
