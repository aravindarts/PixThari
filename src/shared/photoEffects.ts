/**
 * Shared Non-Destructive Photo Adjustments, Masks & Effects Engine
 * Single source of truth consumed by BOTH Konva preview rendering and Sharp high-res print export.
 */

import type { BlendMode, MaskShape, PhotoAdjustments, PhotoEffectKind, ShadowStyle } from './types';

export const DEFAULT_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  grayscale: 0,
  sepia: 0,
  vignette: 0,
  blur: 0,
  sharpen: 0,
};

export const DEFAULT_SHADOW: ShadowStyle = {
  enabled: false,
  color: '#000000',
  blurMm: 6,
  offsetXMm: 0,
  offsetYMm: 2.5,
  opacity: 0.35,
};

export const BLEND_MODE_OPTIONS: Array<{ id: BlendMode; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'soft-light', label: 'Soft Light' },
];

export const MASK_OPTIONS: Array<{ id: MaskShape; label: string; description: string }> = [
  { id: 'none', label: 'Rectangle', description: 'Standard rectangular crop frame' },
  { id: 'rounded', label: 'Rounded', description: 'Soft rounded corners (uses Corner Radius)' },
  { id: 'circle', label: 'Circle', description: 'Centered circular medallion crop' },
  { id: 'ellipse', label: 'Ellipse', description: 'Full-frame oval portrait mask' },
  { id: 'arch', label: 'Arch', description: 'Classic wedding cathedral arch top' },
  { id: 'heart', label: 'Heart', description: 'Romantic heart silhouette mask' },
  { id: 'diamond', label: 'Diamond', description: 'Faceted editorial diamond crop' },
  { id: 'hexagon', label: 'Hexagon', description: 'Clean geometric hexagonal frame' },
  { id: 'scalloped', label: 'Scalloped', description: 'Vintage postage-stamp scalloped edge' },
  { id: 'organic', label: 'Organic Blob', description: 'Soft curved fine-art organic shape' },
  { id: 'brush', label: 'Brush Stroke', description: 'Expressive hand-brushed mask silhouette' },
  { id: 'film-edge', label: 'Film Edge', description: 'Analog rounded-notch film gate mask' },
  { id: 'feathered', label: 'Feathered', description: 'Gentle elliptical soft fade edge' },
  { id: 'soft-edge', label: 'Soft Edge', description: 'Wide vignette fade into background' },
];

export interface PhotoEffectMeta {
  id: PhotoEffectKind;
  label: string;
  description: string;
  defaultBorderMm?: number;
  defaultBorderColor?: string;
  defaultCornerRadiusMm?: number;
  defaultShadow?: ShadowStyle;
  defaultMask?: MaskShape;
  defaultRotation?: number;
  defaultAdjustments?: Partial<PhotoAdjustments>;
}

export const PHOTO_EFFECT_PRESETS: PhotoEffectMeta[] = [
  { id: 'none', label: 'Clean', description: 'No creative frame effect' },
  {
    id: 'polaroid',
    label: 'Polaroid',
    description: 'Classic instant print mat with wide bottom border',
    defaultBorderMm: 3,
    defaultBorderColor: '#FAF8F5',
    defaultCornerRadiusMm: 1,
    defaultShadow: { enabled: true, color: '#000000', blurMm: 7, offsetXMm: 0, offsetYMm: 3, opacity: 0.35 },
  },
  {
    id: 'torn-paper',
    label: 'Torn Edge',
    description: 'Hand-ripped deckled archival paper silhouette',
    defaultBorderMm: 0,
    defaultShadow: { enabled: true, color: '#000000', blurMm: 4, offsetXMm: 0, offsetYMm: 2, opacity: 0.28 },
  },
  {
    id: 'hanging',
    label: 'Hanging Print',
    description: 'Mat print suspended with brass pin & subtle tilt',
    defaultBorderMm: 3.5,
    defaultBorderColor: '#FFFFFF',
    defaultRotation: -2.5,
    defaultShadow: { enabled: true, color: '#000000', blurMm: 9, offsetXMm: 1.5, offsetYMm: 4, opacity: 0.36 },
  },
  {
    id: 'photo-corners',
    label: 'Photo Corners',
    description: 'Heritage album mounting corner triangles',
    defaultBorderMm: 2.5,
    defaultBorderColor: '#FAF8F5',
    defaultShadow: { enabled: true, color: '#000000', blurMm: 4, offsetXMm: 0, offsetYMm: 1.5, opacity: 0.25 },
  },
  {
    id: 'film-strip',
    label: 'Film Strip',
    description: '35mm darkroom border with sprocket perforations',
    defaultBorderMm: 0,
    defaultCornerRadiusMm: 0.5,
  },
  {
    id: 'vintage',
    label: 'Vintage',
    description: 'Warm archival cream frame with soft sepia tone',
    defaultBorderMm: 4,
    defaultBorderColor: '#F1E8D6',
    defaultCornerRadiusMm: 1.5,
    defaultAdjustments: { sepia: 32, contrast: 8, temperature: 18, vignette: 30 },
    defaultShadow: { enabled: true, color: '#2b2016', blurMm: 6, offsetXMm: 0, offsetYMm: 2.5, opacity: 0.3 },
  },
  {
    id: 'floating',
    label: 'Floating Card',
    description: 'Elevated borderless gallery print with soft depth shadow',
    defaultCornerRadiusMm: 2.5,
    defaultShadow: { enabled: true, color: '#000000', blurMm: 12, offsetXMm: 0, offsetYMm: 6, opacity: 0.42 },
  },
  {
    id: 'staggered',
    label: 'Staggered Print',
    description: 'Slight candid editorial tilt with offset shadow',
    defaultBorderMm: 2.5,
    defaultBorderColor: '#FFFFFF',
    defaultRotation: 2.2,
    defaultShadow: { enabled: true, color: '#000000', blurMm: 8, offsetXMm: 2, offsetYMm: 3.5, opacity: 0.34 },
  },
  {
    id: 'double-frame',
    label: 'Double Frame',
    description: 'Classic luxury inner hairline border inside mat frame',
    defaultBorderMm: 3,
    defaultBorderColor: '#FAF8F5',
    defaultShadow: { enabled: true, color: '#000000', blurMm: 7, offsetXMm: 0, offsetYMm: 3, opacity: 0.28 },
  },
  {
    id: 'fine-art-border',
    label: 'Fine-Art Mat',
    description: 'Gallery deckled museum border with crisp gold accent line',
    defaultBorderMm: 4,
    defaultBorderColor: '#FFFFFF',
    defaultShadow: { enabled: true, color: '#000000', blurMm: 6, offsetXMm: 0, offsetYMm: 2, opacity: 0.22 },
  },
  {
    id: 'soft-fade',
    label: 'Soft Fade',
    description: 'Feathered dreamy blend fading softly into the spread',
    defaultBorderMm: 0,
    defaultMask: 'feathered',
  },
  {
    id: 'editorial-frame',
    label: 'Editorial Frame',
    description: 'Magazine-style offset corner rule accent',
    defaultBorderMm: 2,
    defaultBorderColor: '#FFFFFF',
    defaultShadow: { enabled: true, color: '#000000', blurMm: 9, offsetXMm: 0, offsetYMm: 4, opacity: 0.28 },
  },
];

export function mergeAdjustments(partial?: Partial<PhotoAdjustments>): PhotoAdjustments {
  return { ...DEFAULT_ADJUSTMENTS, ...(partial || {}) };
}

export function hasActiveAdjustments(adj?: Partial<PhotoAdjustments>): boolean {
  if (!adj) return false;
  for (const k of Object.keys(DEFAULT_ADJUSTMENTS) as Array<keyof PhotoAdjustments>) {
    if ((adj[k] ?? 0) !== 0) return true;
  }
  return false;
}

export function adjustmentsCacheKey(adj?: Partial<PhotoAdjustments>): string {
  if (!hasActiveAdjustments(adj)) return 'none';
  const a = mergeAdjustments(adj);
  return (Object.keys(DEFAULT_ADJUSTMENTS) as Array<keyof PhotoAdjustments>)
    .map((k) => `${a[k]}`)
    .join(',');
}

/** Deterministic PRNG for torn-paper edges so Konva preview matches Sharp export exactly */
function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: string): () => number {
  let s = hashSeed(seed);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate deterministic torn-paper deckled polygon points in [0..w] x [0..h] */
export function buildTornPaperPoints(seed: string, w: number, h: number): Array<[number, number]> {
  const rng = seededRand(seed);
  const amp = Math.max(2, Math.min(w, h) * 0.024);
  const stepsX = Math.max(12, Math.min(40, Math.round(w / 14)));
  const stepsY = Math.max(10, Math.min(32, Math.round(h / 14)));
  const pts: Array<[number, number]> = [];

  for (let i = 0; i <= stepsX; i++) pts.push([(i / stepsX) * w, rng() * amp]);
  for (let i = 1; i <= stepsY; i++) pts.push([w - rng() * amp, (i / stepsY) * h]);
  for (let i = stepsX - 1; i >= 0; i--) pts.push([(i / stepsX) * w, h - rng() * amp]);
  for (let i = stepsY - 1; i >= 1; i--) pts.push([rng() * amp, (i / stepsY) * h]);
  return pts;
}

/** SVG path `d` attribute for any supported mask shape in pixel space [0..w] x [0..h] */
export function buildMaskSvgPath(mask: MaskShape | undefined, w: number, h: number, radiusPx = 0, seed = 'mask'): string {
  const m = mask || 'none';
  if (m === 'circle') {
    const r = Math.min(w, h) / 2;
    const cx = w / 2;
    const cy = h / 2;
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  }
  if (m === 'ellipse') {
    const rx = w / 2;
    const ry = h / 2;
    return `M 0 ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 0 ${ry} Z`;
  }
  if (m === 'arch') {
    const r = Math.min(w / 2, h * 0.55);
    return `M 0 ${h} L 0 ${r} A ${w / 2} ${r} 0 0 1 ${w} ${r} L ${w} ${h} Z`;
  }
  if (m === 'diamond') {
    return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
  }
  if (m === 'hexagon') {
    return `M ${w * 0.25} 0 L ${w * 0.75} 0 L ${w} ${h * 0.5} L ${w * 0.75} ${h} L ${w * 0.25} ${h} L 0 ${h * 0.5} Z`;
  }
  if (m === 'scalloped') {
    const seg = 6;
    const dx = w / seg;
    const dy = h / seg;
    const r = Math.min(dx, dy) * 0.26;
    let d = `M 0 ${r}`;
    for (let i = 0; i < seg; i++) d += ` Q ${(i + 0.5) * dx} ${-r * 0.4} ${(i + 1) * dx} ${r}`;
    for (let i = 0; i < seg; i++) d += ` Q ${w + r * 0.4} ${(i + 0.5) * dy} ${w} ${(i + 1) * dy}`;
    for (let i = seg; i > 0; i--) d += ` Q ${(i - 0.5) * dx} ${h + r * 0.4} ${(i - 1) * dx} ${h}`;
    for (let i = seg; i > 0; i--) d += ` Q ${-r * 0.4} ${(i - 0.5) * dy} 0 ${(i - 1) * dy}`;
    return d + ' Z';
  }
  if (m === 'organic') {
    return `M ${w * 0.14} ${h * 0.18} C ${w * 0.35} ${-h * 0.04}, ${w * 0.78} ${h * 0.02}, ${w * 0.92} ${h * 0.24} C ${w * 1.04} ${h * 0.46}, ${w * 0.95} ${h * 0.86}, ${w * 0.72} ${h * 0.94} C ${w * 0.42} ${h * 1.04}, ${w * 0.08} ${h * 0.94}, ${w * 0.04} ${h * 0.62} C 0 ${h * 0.38}, ${w * 0.02} ${h * 0.28}, ${w * 0.14} ${h * 0.18} Z`;
  }
  if (m === 'brush' || m === 'film-edge') {
    const r = Math.min(w, h) * 0.05;
    if (m === 'film-edge') {
      return `M ${r} ${r * 0.6} H ${w - r} L ${w} ${r * 1.6} V ${h - r * 1.6} L ${w - r} ${h - r * 0.6} H ${r} L 0 ${h - r * 1.6} V ${r * 1.6} Z`;
    }
    const pts = buildTornPaperPoints('brush-mask', w, h);
    return `M ${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`;
  }
  if (m === 'heart') {
    const sx = w / 100;
    const sy = h / 100;
    return [
      `M ${50 * sx} ${92 * sy}`,
      `C ${14 * sx} ${66 * sy}, ${2 * sx} ${36 * sy}, ${18 * sx} ${16 * sy}`,
      `C ${30 * sx} ${2 * sy}, ${47 * sx} ${10 * sy}, ${50 * sx} ${26 * sy}`,
      `C ${53 * sx} ${10 * sy}, ${70 * sx} ${2 * sy}, ${82 * sx} ${16 * sy}`,
      `C ${98 * sx} ${36 * sy}, ${86 * sx} ${66 * sy}, ${50 * sx} ${92 * sy} Z`,
    ].join(' ');
  }
  if (m === 'rounded' || radiusPx > 0) {
    const r = Math.max(0, Math.min(Math.min(w, h) / 2, radiusPx || Math.min(w, h) * 0.08));
    return `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  }
  if (seed === 'torn') {
    const pts = buildTornPaperPoints('torn-edge', w, h);
    return `M ${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`;
  }
  return `M 0 0 H ${w} V ${h} H 0 Z`;
}

/** Build an SVG mask buffer (white = visible, black = transparent) for Sharp dest-in compositing */
export function buildMaskSvgMarkup(
  mask: MaskShape | undefined,
  effect: PhotoEffectKind | undefined,
  w: number,
  h: number,
  radiusPx: number,
  seed: string
): string | null {
  const m = mask || 'none';
  if (effect === 'torn-paper') {
    const pts = buildTornPaperPoints(seed, w, h);
    const poly = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon points="${poly}" fill="white"/></svg>`;
  }
  if (m === 'none' && radiusPx <= 0.5) return null;
  if (m === 'soft-edge' || m === 'feathered') {
    const inner = m === 'feathered' ? '45%' : '55%';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <defs>
        <radialGradient id="fe" cx="50%" cy="50%" r="50%">
          <stop offset="${inner}" stop-color="white" stop-opacity="1"/>
          <stop offset="84%" stop-color="white" stop-opacity="0.58"/>
          <stop offset="100%" stop-color="white" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#fe)"/>
    </svg>`;
  }
  const d = buildMaskSvgPath(m, w, h, radiusPx, seed);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${d}" fill="white"/></svg>`;
}

/** Minimal structural Canvas2D path interface (keeps module DOM-free for Node & renderer) */
export interface ClipCanvasContext {
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number, ccw?: boolean): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
}

/** Canvas2D clip helper mirroring buildMaskSvgPath for fast Konva clipFunc */
export function applyMaskCanvasClip(
  ctx: ClipCanvasContext,
  mask: MaskShape | undefined,
  effect: PhotoEffectKind | undefined,
  w: number,
  h: number,
  radiusPx: number,
  seed: string
): void {
  if (effect === 'torn-paper') {
    const pts = buildTornPaperPoints(seed, w, h);
    ctx.beginPath();
    pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.closePath();
    return;
  }
  const m = mask || 'none';
  if (m === 'circle') {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (m === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (m === 'arch') {
    const r = Math.min(w / 2, h * 0.55);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, r);
    ctx.ellipse(w / 2, r, w / 2, r, 0, Math.PI, 0, false);
    ctx.lineTo(w, h);
    ctx.closePath();
    return;
  }
  if (m === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
    return;
  }
  if (m === 'hexagon') {
    ctx.beginPath();
    ctx.moveTo(w * 0.25, 0);
    ctx.lineTo(w * 0.75, 0);
    ctx.lineTo(w, h * 0.5);
    ctx.lineTo(w * 0.75, h);
    ctx.lineTo(w * 0.25, h);
    ctx.lineTo(0, h * 0.5);
    ctx.closePath();
    return;
  }
  if (m === 'brush') {
    const pts = buildTornPaperPoints('brush-mask', w, h);
    ctx.beginPath();
    pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.closePath();
    return;
  }
  if (m === 'organic') {
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 0.18);
    ctx.bezierCurveTo(w * 0.35, -h * 0.04, w * 0.78, h * 0.02, w * 0.92, h * 0.24);
    ctx.bezierCurveTo(w * 1.04, h * 0.46, w * 0.95, h * 0.86, w * 0.72, h * 0.94);
    ctx.bezierCurveTo(w * 0.42, h * 1.04, w * 0.08, h * 0.94, w * 0.04, h * 0.62);
    ctx.bezierCurveTo(0, h * 0.38, w * 0.02, h * 0.28, w * 0.14, h * 0.18);
    ctx.closePath();
    return;
  }
  if (m === 'scalloped') {
    const seg = 6;
    const dx = w / seg;
    const dy = h / seg;
    const r = Math.min(dx, dy) * 0.22;
    ctx.beginPath();
    ctx.moveTo(r, r);
    for (let i = 0; i < seg; i++) ctx.lineTo((i + 0.5) * dx, 0), ctx.lineTo((i + 1) * dx, r);
    for (let i = 0; i < seg; i++) ctx.lineTo(w, (i + 0.5) * dy), ctx.lineTo(w - r, (i + 1) * dy);
    for (let i = seg; i > 0; i--) ctx.lineTo((i - 0.5) * dx, h), ctx.lineTo((i - 1) * dx, h - r);
    for (let i = seg; i > 0; i--) ctx.lineTo(0, (i - 0.5) * dy), ctx.lineTo(r, (i - 1) * dy);
    ctx.closePath();
    return;
  }
  if (m === 'heart') {
    const sx = w / 100;
    const sy = h / 100;
    ctx.beginPath();
    ctx.moveTo(50 * sx, 92 * sy);
    ctx.bezierCurveTo(14 * sx, 66 * sy, 2 * sx, 36 * sy, 18 * sx, 16 * sy);
    ctx.bezierCurveTo(30 * sx, 2 * sy, 47 * sx, 10 * sy, 50 * sx, 26 * sy);
    ctx.bezierCurveTo(53 * sx, 10 * sy, 70 * sx, 2 * sy, 82 * sx, 16 * sy);
    ctx.bezierCurveTo(98 * sx, 36 * sy, 86 * sx, 66 * sy, 50 * sx, 92 * sy);
    ctx.closePath();
    return;
  }
  const r = m === 'rounded' ? Math.max(radiusPx, Math.min(w, h) * 0.08) : radiusPx;
  if (r > 0.5) {
    const cr = Math.min(r, Math.min(w, h) / 2);
    ctx.beginPath();
    ctx.moveTo(cr, 0);
    ctx.arcTo(w, 0, w, h, cr);
    ctx.arcTo(w, h, 0, h, cr);
    ctx.arcTo(0, h, 0, 0, cr);
    ctx.arcTo(0, 0, w, 0, cr);
    ctx.closePath();
    return;
  }
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.closePath();
}

/**
 * Pure per-pixel RGBA color adjustment (shared conceptually with Sharp export).
 * Runs in browser offscreen canvas for fast live Konva previews.
 */
export function applyPixelAdjustments(data: Uint8ClampedArray, w: number, h: number, adj?: Partial<PhotoAdjustments>): void {
  if (!hasActiveAdjustments(adj)) return;
  const a = mergeAdjustments(adj);
  const brightFactor = 1 + a.brightness / 100 + a.exposure / 115;
  const contrastFactor = Math.pow((a.contrast + 100) / 100, 1.35);
  const satFactor = 1 + a.saturation / 100;
  const tempShift = a.temperature * 0.48;
  const tintShift = a.tint * 0.36;
  const grayAmt = Math.max(0, Math.min(1, a.grayscale / 100));
  const sepiaAmt = Math.max(0, Math.min(1, a.sepia / 100));
  const hiAmt = a.highlights * 0.45;
  const shAmt = a.shadows * 0.45;
  const vigAmt = Math.max(0, Math.min(1, a.vignette / 100));
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.hypot(cx, cy) || 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      // Exposure / Brightness
      r *= brightFactor;
      g *= brightFactor;
      b *= brightFactor;

      // Highlights & Shadows lift/recover
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (shAmt !== 0) {
        const wSh = Math.pow(Math.max(0, 1 - lum), 1.6);
        r += shAmt * wSh;
        g += shAmt * wSh;
        b += shAmt * wSh;
      }
      if (hiAmt !== 0) {
        const wHi = Math.pow(Math.max(0, lum), 1.6);
        r += hiAmt * wHi;
        g += hiAmt * wHi;
        b += hiAmt * wHi;
      }

      // Contrast
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;

      // Temperature & Tint
      r += tempShift + tintShift * 0.5;
      g -= tintShift * 0.5;
      b -= tempShift;

      // Saturation
      const l2 = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l2 + (r - l2) * satFactor;
      g = l2 + (g - l2) * satFactor;
      b = l2 + (b - l2) * satFactor;

      // Grayscale
      if (grayAmt > 0) {
        const gVal = 0.299 * r + 0.587 * g + 0.114 * b;
        r = r * (1 - grayAmt) + gVal * grayAmt;
        g = g * (1 - grayAmt) + gVal * grayAmt;
        b = b * (1 - grayAmt) + gVal * grayAmt;
      }

      // Sepia
      if (sepiaAmt > 0) {
        const sr = r * 0.393 + g * 0.769 + b * 0.189;
        const sg = r * 0.349 + g * 0.686 + b * 0.168;
        const sb = r * 0.272 + g * 0.534 + b * 0.131;
        r = r * (1 - sepiaAmt) + sr * sepiaAmt;
        g = g * (1 - sepiaAmt) + sg * sepiaAmt;
        b = b * (1 - sepiaAmt) + sb * sepiaAmt;
      }

      // Vignette
      if (vigAmt > 0) {
        const d = Math.hypot(x - cx, y - cy) / maxR;
        const vf = 1 - vigAmt * Math.pow(Math.max(0, (d - 0.35) / 0.65), 1.7) * 0.78;
        r *= vf;
        g *= vf;
        b *= vf;
      }

      data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
}

/** Generate CSS filter preview string (fast hardware path when only basic sliders change) */
export function buildCssFilterPreview(adj?: Partial<PhotoAdjustments>): string {
  if (!hasActiveAdjustments(adj)) return 'none';
  const a = mergeAdjustments(adj);
  const parts: string[] = [];
  const bright = 1 + a.brightness / 100 + a.exposure / 120;
  if (Math.abs(bright - 1) > 0.005) parts.push(`brightness(${bright.toFixed(2)})`);
  const con = 1 + a.contrast / 100;
  if (Math.abs(con - 1) > 0.005) parts.push(`contrast(${con.toFixed(2)})`);
  const sat = 1 + a.saturation / 100;
  if (Math.abs(sat - 1) > 0.005) parts.push(`saturate(${sat.toFixed(2)})`);
  if (a.grayscale > 0) parts.push(`grayscale(${(a.grayscale / 100).toFixed(2)})`);
  if (a.sepia > 0) parts.push(`sepia(${(a.sepia / 100).toFixed(2)})`);
  if (a.blur > 0) parts.push(`blur(${a.blur.toFixed(1)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

/** Build SVG overlay decoration markup for creative photo effects (photo-corners, film-strip, hanging pin) */
export function buildEffectOverlaySvg(effect: PhotoEffectKind | undefined, w: number, h: number): string | null {
  if (!effect || effect === 'none' || effect === 'torn-paper' || effect === 'floating' || effect === 'polaroid' || effect === 'vintage') {
    return null;
  }
  if (effect === 'photo-corners') {
    const c = Math.max(12, Math.min(w, h) * 0.14);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <polygon points="0,0 ${c},0 0,${c}" fill="#2b2622" opacity="0.92"/>
      <polygon points="${w},0 ${w - c},0 ${w},${c}" fill="#2b2622" opacity="0.92"/>
      <polygon points="0,${h} ${c},${h} 0,${h - c}" fill="#2b2622" opacity="0.92"/>
      <polygon points="${w},${h} ${w - c},${h} ${w},${h - c}" fill="#2b2622" opacity="0.92"/>
    </svg>`;
  }
  if (effect === 'film-strip') {
    const bar = Math.max(10, Math.min(w, h) * 0.085);
    const holeW = bar * 0.56;
    const holeH = bar * 0.42;
    const gap = holeW * 1.9;
    let holes = '';
    for (let x = gap * 0.4; x < w - holeW; x += gap) {
      holes += `<rect x="${x.toFixed(1)}" y="${((bar - holeH) / 2).toFixed(1)}" width="${holeW.toFixed(1)}" height="${holeH.toFixed(1)}" rx="2" fill="#faf8f5" opacity="0.88"/>`;
      holes += `<rect x="${x.toFixed(1)}" y="${(h - bar + (bar - holeH) / 2).toFixed(1)}" width="${holeW.toFixed(1)}" height="${holeH.toFixed(1)}" rx="2" fill="#faf8f5" opacity="0.88"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <rect x="0" y="0" width="${w}" height="${bar}" fill="#121214"/>
      <rect x="0" y="${h - bar}" width="${w}" height="${bar}" fill="#121214"/>
      ${holes}
    </svg>`;
  }
  if (effect === 'double-frame' || effect === 'fine-art-border') {
    const pad = Math.max(6, Math.min(w, h) * 0.045);
    const stroke = effect === 'fine-art-border' ? '#D4A24C' : '#C8BFA8';
    const sw = Math.max(1.2, Math.min(w, h) * 0.008);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <rect x="${pad}" y="${pad}" width="${w - pad * 2}" height="${h - pad * 2}" fill="none" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" opacity="0.9"/>
    </svg>`;
  }
  if (effect === 'editorial-frame') {
    const l = Math.max(14, Math.min(w, h) * 0.14);
    const sw = Math.max(2, Math.min(w, h) * 0.012);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <path d="M ${sw} ${l} V ${sw} H ${l}" fill="none" stroke="#FFFFFF" stroke-width="${sw}" opacity="0.88"/>
      <path d="M ${w - l} ${h - sw} H ${w - sw} V ${h - l}" fill="none" stroke="#FFFFFF" stroke-width="${sw}" opacity="0.88"/>
    </svg>`;
  }
  if (effect === 'hanging') {
    const r = Math.max(5, Math.min(w, h) * 0.032);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <circle cx="${w / 2}" cy="${r * 1.5}" r="${r * 1.25}" fill="#000" opacity="0.24"/>
      <circle cx="${w / 2}" cy="${r * 1.35}" r="${r}" fill="#d4a24c" stroke="#7c5a20" stroke-width="${Math.max(1, r * 0.22)}"/>
      <circle cx="${w / 2 - r * 0.28}" cy="${r * 1.05}" r="${r * 0.25}" fill="#fff3d1" opacity="0.8"/>
    </svg>`;
  }
  return null;
}
