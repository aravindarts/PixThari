export type Unit = 'in' | 'cm' | 'mm' | 'px';
export type ProjectStatus = 'pending' | 'selecting' | 'editing' | 'ready' | 'exported';
export type PhotoStatus = 'unreviewed' | 'keep' | 'reject' | 'favorite';
export type EditorMode = 'reactive' | 'free';
export type StyleMode = 'fit' | 'expand';
export type SpreadKind = 'spread' | 'blank' | 'cover';
export type ExportFormat = 'jpeg' | 'png' | 'tiff' | 'pdf';
export type ExportPageMode = 'spreads' | 'pages';
export type ColorProfile = 'srgb' | 'adobergb' | 'prophoto';
export type SplitAxis = 'H' | 'V';
export type DropZone = 'center' | 'left' | 'right' | 'top' | 'bottom';
export type FitMode = 'fill' | 'fit' | 'stretch';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'soft-light';
export type MaskShape =
  | 'none'
  | 'rounded'
  | 'circle'
  | 'ellipse'
  | 'heart'
  | 'arch'
  | 'diamond'
  | 'hexagon'
  | 'scalloped'
  | 'organic'
  | 'brush'
  | 'film-edge'
  | 'feathered'
  | 'soft-edge';
export type PhotoEffectKind =
  | 'none'
  | 'polaroid'
  | 'torn-paper'
  | 'hanging'
  | 'photo-corners'
  | 'film-strip'
  | 'vintage'
  | 'floating'
  | 'staggered'
  | 'double-frame'
  | 'fine-art-border'
  | 'soft-fade'
  | 'editorial-frame';
export type ShapeKind = 'rect' | 'circle' | 'ellipse' | 'line' | 'divider' | 'frame';

export interface PhotoAdjustments {
  brightness: number;   // -100..100 (0 = neutral)
  contrast: number;     // -100..100
  saturation: number;   // -100..100
  exposure: number;     // -100..100
  temperature: number;  // -100..100 (cool..warm)
  tint: number;         // -100..100 (green..magenta)
  highlights: number;   // -100..100
  shadows: number;      // -100..100
  grayscale: number;    // 0..100
  sepia: number;        // 0..100
  vignette: number;     // 0..100
  blur: number;         // 0..20 px
  sharpen: number;      // 0..100
}

export interface ShadowStyle {
  enabled: boolean;
  color: string;
  blurMm: number;
  offsetXMm: number;
  offsetYMm: number;
  opacity: number; // 0..1
}

export interface BackgroundSpec {
  kind: 'solid' | 'linear-gradient' | 'radial-gradient' | 'texture' | 'image';
  color: string;
  color2?: string;
  angle?: number;       // degrees for linear gradient
  textureId?: string;
  imagePath?: string;   // local absolute or data/media URL
  opacity?: number;     // 0..1
}

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpreadPreset {
  id: string;
  name: string;
  unit: Unit;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  gutterWidthMm: number;
  safeMarginMm: number;
  defaultMarginMm: number;
  defaultGapMm: number;
  defaultDpi: number;
}

export interface ProjectConfig {
  name: string;
  status: ProjectStatus;
  unit: Unit;
  presetName: string;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  gutterWidthMm: number;
  safeMarginMm: number;
  defaultDpi: number;
  defaultColorIcc: ColorProfile;
  defaultStyleMode: StyleMode;
  defaultMarginMm: number;
  defaultGapMm: number;
  defaultBgHex: string;
  coverPhotoId: string | null;
  targetSpreads: number;
  maxPhotosSpread: number;
  hoursSavedSeconds: number;
}

export interface ProjectSummary {
  id: string;
  folderPath: string;
  name: string;
  status: ProjectStatus;
  unit: Unit;
  trimWidthMm: number;
  trimHeightMm: number;
  defaultDpi: number;
  photoCount: number;
  spreadCount: number;
  coverThumbUrl: string | null;
  hoursSavedSeconds: number;
  updatedAt: string;
  isDemo?: boolean;
}

export interface PhotoRecord {
  id: string;
  originalPath: string;
  filename: string;
  fileSize: number;
  mtimeMs: number;
  contentHash: string | null;
  perceptualHash: string | null;
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  capturedAt: string | null;
  cameraModel: string | null;
  blurScore: number | null;
  status: PhotoStatus;
  rating: number;
  colorLabel: string | null;
  isFlagged: boolean;
  selectionRound: number;
  chapterId: string | null;
  isMissing: boolean;
  duplicateGroup: string | null;
  thumbUrl: string;
  previewUrl: string;
  importedAt: string;
}

export interface ChapterRecord {
  id: string;
  name: string;
  colorHex: string;
  sortOrder: number;
  targetSpreads: number | null;
  isLocked: boolean;
}

export type LayoutNode =
  | {
      kind: 'leaf';
      id: string;
      photoId: string;
      aspect: number;
    }
  | {
      kind: 'split';
      id: string;
      axis: SplitAxis;
      first: LayoutNode;
      second: LayoutNode;
    };

export interface SolvedLeafRect extends Rect {
  nodeId: string;
  photoId: string;
  aspect: number;
}

export interface SolveResult {
  rects: SolvedLeafRect[];
  outerRect: Rect;
  effectiveGap: number;
  gapClamped: boolean;
}

export interface ScoreBreakdown {
  total: number;
  fill: number;
  balance: number;
  prominence: number;
  gutter: number;
  variety: number;
  penalty: number;
}

export interface PhotoStyle {
  borderWidthMm?: number;
  borderColor?: string;
  cornerRadiusMm?: number;
}

export type PresetCategory = 'symmetrical' | 'asymmetrical' | 'editorial' | 'panoramic' | 'mosaic' | 'hero';
export type SupportedCanvasRatio = 'panoramic' | 'square' | 'portrait';

export interface NormalizedFrame {
  x: number; // [0..1]
  y: number; // [0..1]
  w: number; // [0..1]
  h: number; // [0..1]
}

export interface LayoutPreset {
  id: string;
  name: string;
  photoCount: number;
  category: PresetCategory;
  frames: NormalizedFrame[];
  supportedRatios: SupportedCanvasRatio[];
  intentionalSingleSided?: boolean; // True only for deliberate Left/Right editorial feature layouts
  allowGutterCross?: boolean;       // True only for intentional panoramic/full-bleed spreads
}

export interface FreePhotoElement extends Rect {
  id: string;
  kind: 'photo';
  photoId: string | null; // null = empty placeholder frame
  slotIndex?: number;
  rotation: number;
  borderWidthMm: number;
  borderColor: string;
  cornerRadiusMm: number;
  crop: Rect | null; // normalized [0..1] source crop window
  cropPanX?: number; // [-1..1] non-destructive pan inside frame
  cropPanY?: number; // [-1..1] non-destructive pan inside frame
  cropZoom?: number; // [1..4] non-destructive zoom factor inside frame
  // Pro Studio optional fields (fully backward-compatible with v1 projects)
  name?: string;
  visible?: boolean;
  locked?: boolean;
  groupId?: string | null;
  opacity?: number; // 0..1
  blendMode?: BlendMode;
  fitMode?: FitMode;
  flipX?: boolean;
  flipY?: boolean;
  shadow?: ShadowStyle;
  mask?: MaskShape;
  effect?: PhotoEffectKind;
  adjustments?: Partial<PhotoAdjustments>;
}

export interface TextElement extends Rect {
  id: string;
  kind: 'text';
  text: string;
  fontFamily: string;
  fontSizeMm: number;
  fontWeight: string;
  fontStyle?: 'normal' | 'italic';
  align: 'left' | 'center' | 'right';
  color: string;
  rotation: number;
  lineHeight?: number;
  letterSpacing?: number; // px / mm tracking
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  strokeColor?: string | null;
  strokeWidthMm?: number;
  // Pro Studio optional fields
  name?: string;
  visible?: boolean;
  locked?: boolean;
  groupId?: string | null;
  opacity?: number;
  blendMode?: BlendMode;
  bgColor?: string | null;
  paddingMm?: number;
  shadow?: ShadowStyle;
}

export interface ShapeElement extends Rect {
  id: string;
  kind: 'shape';
  shapeType: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidthMm: number;
  cornerRadiusMm: number;
  rotation: number;
  opacity?: number;
  blendMode?: BlendMode;
  shadow?: ShadowStyle;
  name?: string;
  visible?: boolean;
  locked?: boolean;
  groupId?: string | null;
}

export interface DecorationElement extends Rect {
  id: string;
  kind: 'decoration';
  assetId?: string;
  svgMarkup?: string; // sanitized SVG
  imagePath?: string; // optional imported transparent PNG path
  tint?: string | null;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity?: number;
  blendMode?: BlendMode;
  shadow?: ShadowStyle;
  name?: string;
  visible?: boolean;
  locked?: boolean;
  groupId?: string | null;
}

export type SpreadElement = FreePhotoElement | TextElement | ShapeElement | DecorationElement;

export interface SpreadVariant {
  id: string;
  variantIndex: number;
  label: string;
  editorMode: EditorMode;
  styleMode: StyleMode;
  sheetSplit: boolean;
  marginsLinked: boolean;
  margins: {
    full: Margins;
    left: Margins;
    right: Margins;
  };
  gapMm: number;
  bgHex: string;
  shuffleSeed: number;
  trees: {
    full: LayoutNode | null;
    left: LayoutNode | null;
    right: LayoutNode | null;
  };
  elements: SpreadElement[];
  photoStyles: Record<string, PhotoStyle>;
  background?: BackgroundSpec | null;
  activePresetId?: string | null;
  layoutScore: ScoreBreakdown | null;
  revision: number;
  updatedAt: string;
}

export interface SpreadRecord {
  id: string;
  chapterId: string | null;
  sortOrder: number;
  kind: SpreadKind;
  activeVariant: number;
  isLocked: boolean;
  variants: SpreadVariant[];
  updatedAt: string;
}

export interface SnapshotDiffItem {
  spreadId: string;
  status: 'new' | 'changed' | 'moved' | 'removed';
  label: string;
  canRestore: boolean;
}

export interface SnapshotRecord {
  id: string;
  name: string;
  kind: 'manual' | 'auto' | 'pre_export';
  spreadCount: number;
  createdAt: string;
  diffs?: SnapshotDiffItem[];
}

export interface ExportJobRecord {
  id: string;
  outputDir: string;
  format: ExportFormat;
  dpi: number;
  colorIcc: ColorProfile;
  spreadRange: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

export interface SavedStylePayload {
  borderWidthMm?: number;
  borderColor?: string;
  cornerRadiusMm?: number;
  opacity?: number;
  blendMode?: BlendMode;
  shadow?: ShadowStyle;
  mask?: MaskShape;
  effect?: PhotoEffectKind;
  adjustments?: Partial<PhotoAdjustments>;
}

export interface SavedStyleRecord {
  id: string;
  name: string;
  payload: SavedStylePayload;
  createdAt: string;
}

export interface CustomPresetRecord extends LayoutPreset {
  isCustom: true;
  createdAt: string;
}

export interface ProofCommentRecord {
  id: string;
  spreadId: string;
  author: string;
  body: string;
  kind: 'comment' | 'change_request' | 'approval';
  resolved: boolean;
  createdAt: string;
}

export interface PsdImportReport {
  filename: string;
  widthPx: number;
  heightPx: number;
  importedLayers: number;
  rasterizedFallbackUsed: boolean;
  warnings: string[];
  unsupportedFeatures: string[];
}

export interface ProjectState {
  id: string;
  folderPath: string;
  config: ProjectConfig;
  chapters: ChapterRecord[];
  photos: PhotoRecord[];
  spreads: SpreadRecord[];
  snapshots: SnapshotRecord[];
  exportJobs: ExportJobRecord[];
  customPresets?: CustomPresetRecord[];
  savedStyles?: SavedStyleRecord[];
  proofComments?: ProofCommentRecord[];
  recoveredFromCrash?: boolean;
}

export interface ExportValidationResult {
  indices: number[];
  blockers: string[];
  warnings: string[];
  pixelWidth: number;
  pixelHeight: number;
  megapixels: number;
  criticalCount?: number;
  spreadReports?: Array<{
    spreadIndex: number;
    spreadId: string;
    status: 'valid' | 'warning' | 'invalid';
    finalScore: number;
    gutterCrossings: number;
  }>;
}

export interface ExportOptions {
  outputDir: string;
  format: ExportFormat;
  dpi: number;
  colorIcc: ColorProfile;
  quality: number;
  rangeStr: string;
  prefix: string;
  pageMode?: ExportPageMode;
  zipOutput?: boolean;
  filenameTemplate?: string;
}

export interface ExportProgressEvent {
  current: number;
  total: number;
  message: string;
}

export interface ImportProgressEvent {
  current: number;
  total: number;
  filename: string;
  skipped: number;
}
