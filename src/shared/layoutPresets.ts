/**
 * Data-Driven Wedding Album Layout Presets Engine
 * Single source of truth for BOTH miniature SVG gallery previews and real Konva canvas frames.
 * Every preset stores normalized [0..1] non-overlapping rectangles.
 */

import type { LayoutPreset, NormalizedFrame, PresetCategory, Rect, SupportedCanvasRatio } from './types';

function f(x: number, y: number, w: number, h: number): NormalizedFrame {
  return { x, y, w, h };
}

/** Generate clean uniform grid frames (cols × rows) */
function grid(cols: number, rows: number): NormalizedFrame[] {
  const out: NormalizedFrame[] = [];
  const w = 1 / cols;
  const h = 1 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push(f(c * w, r * h, w, h));
    }
  }
  return out;
}

/** Generate row-based layout where each row entry specifies column count and optional height weight */
function rowBands(spec: Array<{ cols: number; weight?: number }>): NormalizedFrame[] {
  const totalW = spec.reduce((s, r) => s + (r.weight ?? 1), 0);
  const out: NormalizedFrame[] = [];
  let y = 0;
  for (const row of spec) {
    const h = (row.weight ?? 1) / totalW;
    const w = 1 / row.cols;
    for (let c = 0; c < row.cols; c++) out.push(f(c * w, y, w, h));
    y += h;
  }
  return out;
}

/** Helper for a hero column + stacked right/left mosaic */
function sideHero(
  side: 'left' | 'right',
  heroRatio: number,
  otherCols: number,
  otherRows: number
): NormalizedFrame[] {
  const out: NormalizedFrame[] = [];
  if (side === 'left') {
    out.push(f(0, 0, heroRatio, 1));
    const remW = 1 - heroRatio;
    const cw = remW / otherCols;
    const ch = 1 / otherRows;
    for (let r = 0; r < otherRows; r++) {
      for (let c = 0; c < otherCols; c++) {
        out.push(f(heroRatio + c * cw, r * ch, cw, ch));
      }
    }
  } else {
    const remW = 1 - heroRatio;
    out.push(f(remW, 0, heroRatio, 1));
    const cw = remW / otherCols;
    const ch = 1 / otherRows;
    for (let r = 0; r < otherRows; r++) {
      for (let c = 0; c < otherCols; c++) {
        out.push(f(c * cw, r * ch, cw, ch));
      }
    }
  }
  return out;
}

const ALL_RATIOS: SupportedCanvasRatio[] = ['panoramic', 'square', 'portrait'];
const WIDE: SupportedCanvasRatio[] = ['panoramic', 'square'];

function make(
  id: string,
  name: string,
  category: PresetCategory,
  frames: NormalizedFrame[],
  supportedRatios: SupportedCanvasRatio[] = ALL_RATIOS
): LayoutPreset {
  return {
    id,
    name,
    photoCount: frames.length,
    category,
    frames,
    supportedRatios,
  };
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  // ─── 1 Photo (6) ──────────────────────────────────────────────────────────
  { ...make('1-full-hero', 'Full Canvas Hero', 'hero', [f(0, 0, 1, 1)]), allowGutterCross: true },
  { ...make('1-centered', 'Gallery Frame', 'editorial', [f(0.14, 0.08, 0.72, 0.84)]), allowGutterCross: true },
  { ...make('1-left-page', 'Left Page Feature', 'asymmetrical', [f(0, 0, 0.48, 1)], WIDE), intentionalSingleSided: true },
  { ...make('1-right-page', 'Right Page Feature', 'asymmetrical', [f(0.52, 0, 0.48, 1)], WIDE), intentionalSingleSided: true },
  { ...make('1-pano-band', 'Cinema Panorama', 'panoramic', [f(0, 0.16, 1, 0.68)], WIDE), allowGutterCross: true },
  make('1-tall-editorial', 'Editorial Portrait', 'editorial', [f(0.32, 0, 0.36, 1)], ['square', 'portrait']),

  // ─── 2 Photos (10) ────────────────────────────────────────────────────────
  make('2-split-50', 'Balanced Side by Side', 'symmetrical', [f(0, 0, 0.5, 1), f(0.5, 0, 0.5, 1)]),
  make('2-dual-safe', 'Dual Page Safe Pair', 'symmetrical', [f(0, 0, 0.48, 1), f(0.52, 0, 0.48, 1)], WIDE),
  make('2-stack-50', 'Horizontal Stack', 'panoramic', [f(0, 0, 1, 0.5), f(0, 0.5, 1, 0.5)]),
  make('2-hero-left-65', 'Hero Left 65 / 35', 'hero', [f(0, 0, 0.65, 1), f(0.65, 0, 0.35, 1)], ['square', 'portrait']),
  make('2-hero-right-35', 'Hero Right 35 / 65', 'hero', [f(0, 0, 0.35, 1), f(0.35, 0, 0.65, 1)], ['square', 'portrait']),
  make('2-offset-diptych', 'Offset Diptych', 'editorial', [f(0, 0, 0.48, 0.82), f(0.52, 0.18, 0.48, 0.82)]),
  make('2-wide-narrow', 'Feature + Detail', 'asymmetrical', [f(0, 0, 0.72, 1), f(0.72, 0.15, 0.28, 0.7)], ['square', 'portrait']),
  make('2-centered-pair', 'Centered Editorial Pair', 'editorial', [f(0.1, 0.1, 0.38, 0.8), f(0.52, 0.1, 0.38, 0.8)]),
  make('2-top-wide', 'Wide Above + Banner', 'panoramic', [f(0, 0, 1, 0.68), f(0, 0.68, 1, 0.32)]),
  make('2-editorial-frame', 'Dual Framed Pair', 'symmetrical', [f(0.04, 0.08, 0.42, 0.84), f(0.54, 0.08, 0.42, 0.84)]),

  // ─── 3 Photos (12 — includes 4 strict gutter-safe compositions!) ─────────
  make('3-page-split-1-2', 'Left Hero + Right Pair (Safe)', 'hero', [f(0, 0, 0.48, 1), f(0.52, 0.08, 0.24, 0.84), f(0.76, 0.08, 0.24, 0.84)], WIDE),
  make('3-page-split-2-1', 'Left Pair + Right Hero (Safe)', 'hero', [f(0, 0.08, 0.24, 0.84), f(0.24, 0.08, 0.24, 0.84), f(0.52, 0, 0.48, 1)], WIDE),
  make('3-page-split-1-2-cols', 'Left Hero + Right Cols (Safe)', 'editorial', [f(0, 0, 0.48, 1), f(0.52, 0, 0.24, 1), f(0.76, 0, 0.24, 1)], WIDE),
  make('3-page-split-2-1-cols', 'Left Cols + Right Hero (Safe)', 'editorial', [f(0, 0, 0.24, 1), f(0.24, 0, 0.24, 1), f(0.52, 0, 0.48, 1)], WIDE),
  make('3-page-asym-safe', 'Asymmetric Safe Trio', 'asymmetrical', [f(0.03, 0.07, 0.43, 0.86), f(0.52, 0, 0.26, 1), f(0.78, 0.14, 0.22, 0.72)], WIDE),
  make('3-page-asym-safe-right', 'Asymmetric Safe Trio (R)', 'asymmetrical', [f(0, 0.14, 0.22, 0.72), f(0.22, 0, 0.26, 1), f(0.54, 0.07, 0.43, 0.86)], WIDE),
  make('3-page-mosaic-safe', 'Staggered Safe Mosaic Trio', 'mosaic', [f(0, 0.04, 0.46, 0.92), f(0.52, 0.0, 0.23, 0.80), f(0.77, 0.20, 0.23, 0.80)], WIDE),
  make('3-page-sym-safe', 'Framed Safe Trio', 'symmetrical', [f(0.02, 0.06, 0.44, 0.88), f(0.52, 0.06, 0.23, 0.88), f(0.77, 0.06, 0.21, 0.88)], WIDE),
  make('3-hero-left', 'Hero Left + Stack', 'hero', sideHero('left', 0.6, 1, 2), ['square', 'portrait']),
  make('3-hero-right', 'Hero Right + Stack', 'hero', sideHero('right', 0.6, 1, 2), ['square', 'portrait']),
  make('3-triptych', 'Classic Triptych', 'symmetrical', grid(3, 1)),
  make('3-top-hero', 'Top Hero + Pair', 'editorial', rowBands([{ cols: 1, weight: 1.55 }, { cols: 2, weight: 1 }])),
  make('3-bottom-hero', 'Pair + Bottom Hero', 'editorial', rowBands([{ cols: 2, weight: 1 }, { cols: 1, weight: 1.55 }])),
  make('3-center-anchor', 'Center Anchor', 'symmetrical', [f(0, 0, 0.26, 1), f(0.26, 0, 0.48, 1), f(0.74, 0, 0.26, 1)]),
  make('3-asym-story', 'Asymmetric Story', 'asymmetrical', [f(0, 0, 0.55, 1), f(0.55, 0, 0.45, 0.38), f(0.55, 0.38, 0.45, 0.62)], ['square', 'portrait']),
  make('3-three-bands', 'Panoramic 3-Bands', 'panoramic', grid(1, 3)),

  // ─── 4 Photos (8) ─────────────────────────────────────────────────────────
  make('4-grid-2x2', 'Classic 2×2 Grid', 'symmetrical', grid(2, 2)),
  make('4-hero-left-col', 'Hero Left + 3 Stack', 'hero', sideHero('left', 0.56, 1, 3), ['square', 'portrait']),
  make('4-hero-right-col', 'Hero Right + 3 Stack', 'hero', sideHero('right', 0.56, 1, 3), ['square', 'portrait']),
  make('4-dual-2col', 'Dual Page 2 + 2 Balanced', 'symmetrical', [
    f(0, 0, 0.48, 0.5), f(0, 0.5, 0.48, 0.5),
    f(0.52, 0, 0.48, 0.5), f(0.52, 0.5, 0.48, 0.5),
  ], WIDE),
  make('4-hero-left-page', 'Left Page Hero + Right 3', 'hero', [
    f(0, 0, 0.48, 1),
    f(0.52, 0, 0.24, 1), f(0.76, 0, 0.24, 0.5), f(0.76, 0.5, 0.24, 0.5),
  ], WIDE),
  make('4-hero-right-page', 'Left 3 + Right Page Hero', 'hero', [
    f(0, 0, 0.24, 0.5), f(0, 0.5, 0.24, 0.5), f(0.24, 0, 0.24, 1),
    f(0.52, 0, 0.48, 1),
  ], WIDE),
  make('4-dual-cols-safe', 'Gutter-Safe 4 Columns', 'symmetrical', [
    f(0, 0, 0.24, 1), f(0.24, 0, 0.24, 1),
    f(0.52, 0, 0.24, 1), f(0.76, 0, 0.24, 1),
  ], WIDE),
  make('4-top-hero-3', 'Top Hero + 3 Strip', 'editorial', rowBands([{ cols: 1, weight: 1.6 }, { cols: 3, weight: 1 }])),
  make('4-bottom-hero-3', '3 Strip + Bottom Hero', 'editorial', rowBands([{ cols: 3, weight: 1 }, { cols: 1, weight: 1.6 }])),
  make('4-filmstrip', '4-Column Filmstrip', 'panoramic', grid(4, 1), WIDE),
  make('4-split-mosaic', 'Editorial L-Mosaic', 'mosaic', [f(0, 0, 0.42, 0.6), f(0.42, 0, 0.58, 0.6), f(0, 0.6, 0.58, 0.4), f(0.58, 0.6, 0.42, 0.4)]),
  make('4-asym-pairs', 'Staggered Split', 'asymmetrical', [f(0, 0, 0.3, 1), f(0.3, 0, 0.4, 0.5), f(0.3, 0.5, 0.4, 0.5), f(0.7, 0, 0.3, 1)]),

  // ─── 5 Photos (9 — includes 2 strict gutter-safe compositions!) ──────────
  make('5-page-split-2-3', 'Page Split 2 + 3 (Safe)', 'hero', [
    f(0, 0, 0.24, 1), f(0.24, 0, 0.24, 1),
    f(0.52, 0, 0.24, 1), f(0.76, 0, 0.24, 0.5), f(0.76, 0.5, 0.24, 0.5),
  ], WIDE),
  make('5-page-split-3-2', 'Page Split 3 + 2 (Safe)', 'editorial', [
    f(0, 0, 0.24, 0.5), f(0, 0.5, 0.24, 0.5), f(0.24, 0, 0.24, 1),
    f(0.52, 0, 0.24, 1), f(0.76, 0, 0.24, 1),
  ], WIDE),
  make('5-hero-left-2x2', 'Hero Left + 2×2 Grid', 'hero', sideHero('left', 0.52, 2, 2), ['square', 'portrait']),
  make('5-hero-right-2x2', 'Hero Right + 2×2 Grid', 'hero', sideHero('right', 0.52, 2, 2)),
  make('5-2-top-3-bot', '2 Top + 3 Bottom', 'symmetrical', rowBands([{ cols: 2, weight: 1.15 }, { cols: 3, weight: 1 }])),
  make('5-3-top-2-bot', '3 Top + 2 Bottom', 'symmetrical', rowBands([{ cols: 3, weight: 1 }, { cols: 2, weight: 1.15 }])),
  make('5-center-hero', 'Center Hero + Flanks', 'hero', [
    f(0, 0, 0.27, 0.5), f(0, 0.5, 0.27, 0.5),
    f(0.27, 0, 0.46, 1),
    f(0.73, 0, 0.27, 0.5), f(0.73, 0.5, 0.27, 0.5),
  ]),
  make('5-top-hero-4', 'Top Hero + 4 Strip', 'editorial', rowBands([{ cols: 1, weight: 1.6 }, { cols: 4, weight: 1 }])),
  make('5-filmstrip', '5-Column Panorama', 'panoramic', grid(5, 1), WIDE),

  // ─── 6 Photos (7) ─────────────────────────────────────────────────────────
  make('6-grid-3x2', 'Classic 3×2 Grid', 'symmetrical', grid(3, 2)),
  make('6-grid-2x3', 'Tall 2×3 Grid', 'symmetrical', grid(2, 3)),
  make('6-dual-triptych', 'Page Split 3 + 3 (Safe)', 'editorial', [
    f(0, 0, 0.24, 1), f(0.24, 0, 0.24, 0.5), f(0.24, 0.5, 0.24, 0.5),
    f(0.52, 0, 0.24, 0.5), f(0.52, 0.5, 0.24, 0.5), f(0.76, 0, 0.24, 1),
  ]),
  make('6-hero-left-5', 'Hero Left + 5 Mosaic', 'hero', [
    f(0, 0, 0.5, 1),
    f(0.5, 0, 0.25, 0.5), f(0.75, 0, 0.25, 0.5),
    f(0.5, 0.5, 1 / 6, 0.5), f(0.5 + 1 / 6, 0.5, 1 / 6, 0.5), f(0.5 + 2 / 6, 0.5, 1 / 6, 0.5),
  ]),
  make('6-top-2-bot-4', '2 Large + 4 Strip', 'editorial', rowBands([{ cols: 2, weight: 1.4 }, { cols: 4, weight: 1 }])),
  make('6-filmstrip', '6-Column Filmstrip', 'panoramic', grid(6, 1), WIDE),
  make('6-asym-mosaic', 'Editorial 1-2-3', 'mosaic', [
    f(0, 0, 0.4, 0.6), f(0.4, 0, 0.3, 0.6), f(0.7, 0, 0.3, 0.6),
    f(0, 0.6, 0.25, 0.4), f(0.25, 0.6, 0.5, 0.4), f(0.75, 0.6, 0.25, 0.4),
  ]),

  // ─── 7 Photos (6) ─────────────────────────────────────────────────────────
  make('7-hero-left-3x2', 'Hero Left + 3×2 Grid', 'hero', sideHero('left', 0.42, 3, 2)),
  make('7-page-split-3-4', 'Page Split 3 + 4 (Safe)', 'editorial', [
    f(0, 0, 0.24, 1), f(0.24, 0, 0.24, 0.5), f(0.24, 0.5, 0.24, 0.5),
    f(0.52, 0, 0.24, 0.5), f(0.76, 0, 0.24, 0.5), f(0.52, 0.5, 0.24, 0.5), f(0.76, 0.5, 0.24, 0.5),
  ], WIDE),
  make('7-hero-right-3x2', 'Hero Right + 3×2 Grid', 'hero', sideHero('right', 0.42, 3, 2)),
  make('7-3-top-4-bot', '3 Top + 4 Bottom', 'symmetrical', rowBands([{ cols: 3, weight: 1.2 }, { cols: 4, weight: 1 }])),
  make('7-4-top-3-bot', '4 Top + 3 Bottom', 'symmetrical', rowBands([{ cols: 4, weight: 1 }, { cols: 3, weight: 1.2 }])),
  make('7-center-focal', 'Center Hero + 6 Flanks', 'mosaic', [
    f(0, 0, 0.32, 1 / 3), f(0, 1 / 3, 0.32, 1 / 3), f(0, 2 / 3, 0.32, 1 / 3),
    f(0.32, 0, 0.36, 1),
    f(0.68, 0, 0.32, 1 / 3), f(0.68, 1 / 3, 0.32, 1 / 3), f(0.68, 2 / 3, 0.32, 1 / 3),
  ]),
  make('7-story-rows', 'Story Rows 2 + 2 + 3', 'editorial', rowBands([{ cols: 2 }, { cols: 2 }, { cols: 3 }])),

  // ─── 8+ Photos (6) ────────────────────────────────────────────────────────
  make('8-grid-4x2', 'Classic 4×2 Grid (8)', 'symmetrical', grid(4, 2)),
  make('8-split-2x2', 'Dual Page 2×2 + 2×2 (8)', 'editorial', [
    f(0, 0, 0.24, 0.5), f(0.24, 0, 0.24, 0.5), f(0, 0.5, 0.24, 0.5), f(0.24, 0.5, 0.24, 0.5),
    f(0.52, 0, 0.24, 0.5), f(0.76, 0, 0.24, 0.5), f(0.52, 0.5, 0.24, 0.5), f(0.76, 0.5, 0.24, 0.5),
  ], WIDE),
  make('8-story-2-3-3', 'Editorial 2 + 3 + 3 (8)', 'mosaic', rowBands([{ cols: 2, weight: 1.2 }, { cols: 3 }, { cols: 3 }])),
  make('9-grid-3x3', 'Square 3×3 Mosaic (9)', 'mosaic', grid(3, 3)),
  make('9-page-split-4-5', 'Page Split 4 + 5 (Safe)', 'mosaic', [
    f(0, 0, 0.24, 0.5), f(0.24, 0, 0.24, 0.5), f(0, 0.5, 0.24, 0.5), f(0.24, 0.5, 0.24, 0.5),
    f(0.52, 0, 0.24, 1), f(0.76, 0, 0.12, 0.5), f(0.88, 0, 0.12, 0.5), f(0.76, 0.5, 0.12, 0.5), f(0.88, 0.5, 0.12, 0.5),
  ], WIDE),
  make('9-hero-left-8', 'Hero Left + 4×2 Grid (9)', 'hero', sideHero('left', 0.36, 4, 2)),
  make('10-grid-5x2', 'Panorama 5×2 Strip (10)', 'panoramic', grid(5, 2), WIDE),
  make('10-page-split-5-5', 'Page Split 5 + 5 (Safe)', 'symmetrical', [
    f(0, 0, 0.24, 0.5), f(0.24, 0, 0.24, 0.5), f(0, 0.5, 0.16, 0.5), f(0.16, 0.5, 0.16, 0.5), f(0.32, 0.5, 0.16, 0.5),
    f(0.52, 0, 0.24, 0.5), f(0.76, 0, 0.24, 0.5), f(0.52, 0.5, 0.16, 0.5), f(0.68, 0.5, 0.16, 0.5), f(0.84, 0.5, 0.16, 0.5),
  ], WIDE),
  make('10-story-2-4-4', 'Editorial 2 + 4 + 4 (10)', 'editorial', rowBands([{ cols: 2, weight: 1.25 }, { cols: 4 }, { cols: 4 }])),
  make('11-hero-left-10', 'Hero Left + 5×2 Grid (11)', 'hero', sideHero('left', 0.32, 5, 2), WIDE),
  make('11-story-3-4-4', 'Editorial 3 + 4 + 4 (11)', 'editorial', rowBands([{ cols: 3, weight: 1.2 }, { cols: 4 }, { cols: 4 }])),
  make('12-grid-4x3', 'Grand Collage 4×3 (12)', 'mosaic', grid(4, 3)),
  make('12-dual-3x2', 'Dual Page 3×2 + 3×2 (12)', 'symmetrical', [
    f(0, 0, 0.16, 0.5), f(0.16, 0, 0.16, 0.5), f(0.32, 0, 0.16, 0.5),
    f(0, 0.5, 0.16, 0.5), f(0.16, 0.5, 0.16, 0.5), f(0.32, 0.5, 0.16, 0.5),
    f(0.52, 0, 0.16, 0.5), f(0.68, 0, 0.16, 0.5), f(0.84, 0, 0.16, 0.5),
    f(0.52, 0.5, 0.16, 0.5), f(0.68, 0.5, 0.16, 0.5), f(0.84, 0.5, 0.16, 0.5),
  ], WIDE),
  make('13-hero-center-12', 'Center Hero + 12 Grid (13)', 'hero', [
    f(0, 0, 0.16, 1 / 3), f(0.16, 0, 0.16, 1 / 3),
    f(0, 1 / 3, 0.16, 1 / 3), f(0.16, 1 / 3, 0.16, 1 / 3),
    f(0, 2 / 3, 0.16, 1 / 3), f(0.16, 2 / 3, 0.16, 1 / 3),
    f(0.32, 0, 0.36, 1),
    f(0.68, 0, 0.16, 1 / 3), f(0.84, 0, 0.16, 1 / 3),
    f(0.68, 1 / 3, 0.16, 1 / 3), f(0.84, 1 / 3, 0.16, 1 / 3),
    f(0.68, 2 / 3, 0.16, 1 / 3), f(0.84, 2 / 3, 0.16, 1 / 3),
  ], WIDE),
  make('13-story-3-5-5', 'Story Mosaic 3 + 5 + 5 (13)', 'mosaic', rowBands([{ cols: 3, weight: 1.25 }, { cols: 5 }, { cols: 5 }])),
  make('14-grid-7x2', 'Panorama 7×2 Strip (14)', 'panoramic', grid(7, 2), WIDE),
  make('14-story-4-5-5', 'Editorial 4 + 5 + 5 (14)', 'editorial', rowBands([{ cols: 4, weight: 1.15 }, { cols: 5 }, { cols: 5 }])),
  make('15-grid-5x3', 'Grand Gallery 5×3 (15)', 'mosaic', grid(5, 3)),
  make('15-hero-left-14', 'Story 5 + 5 + 5 w/ Hero (15)', 'editorial', rowBands([{ cols: 3, weight: 1.35 }, { cols: 6 }, { cols: 6 }])),
  // ─── 16–20 Photos (10 new collage & grand wedding presets) ────────────────
  make('16-grid-4x4', 'Grand 4×4 Collage (16)', 'mosaic', grid(4, 4)),
  make('16-dual-4x2', 'Dual Page 4×2 + 4×2 (16)', 'symmetrical', [
    ...grid(4, 2).map((fr) => f(fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
    ...grid(4, 2).map((fr) => f(0.52 + fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
  ], WIDE),
  make('17-hero-left-16', 'Hero Left + 4×4 Mosaic (17)', 'hero', sideHero('left', 0.34, 4, 4), WIDE),
  make('17-story-5-6-6', 'Story Rows 5 + 6 + 6 (17)', 'editorial', rowBands([{ cols: 5, weight: 1.2 }, { cols: 6 }, { cols: 6 }])),
  make('18-grid-6x3', 'Panorama Gallery 6×3 (18)', 'panoramic', grid(6, 3), WIDE),
  make('18-dual-3x3', 'Dual Page 3×3 + 3×3 (18)', 'symmetrical', [
    ...grid(3, 3).map((fr) => f(fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
    ...grid(3, 3).map((fr) => f(0.52 + fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
  ], WIDE),
  make('19-center-hero-18', 'Center Hero + 18 Flanks (19)', 'hero', [
    ...grid(3, 3).map((fr) => f(fr.x * 0.34, fr.y, fr.w * 0.34, fr.h)),
    f(0.34, 0, 0.32, 1),
    ...grid(3, 3).map((fr) => f(0.66 + fr.x * 0.34, fr.y, fr.w * 0.34, fr.h)),
  ], WIDE),
  make('19-story-4-5-5-5', 'Grand Story 4+5+5+5 (19)', 'mosaic', rowBands([{ cols: 4, weight: 1.2 }, { cols: 5 }, { cols: 5 }, { cols: 5 }])),
  make('20-grid-5x4', 'Grand 5×4 Showcase (20)', 'mosaic', grid(5, 4)),
  make('20-dual-5x2', 'Dual Page 5×2 + 5×2 (20)', 'panoramic', [
    ...grid(5, 2).map((fr) => f(fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
    ...grid(5, 2).map((fr) => f(0.52 + fr.x * 0.48, fr.y, fr.w * 0.48, fr.h)),
  ], WIDE),
  // ─── Extra Wedding / Family Group Layouts ─────────────────────────────────
  make('4-family-banner', 'Family Wide + 3 Detail (4)', 'hero', rowBands([{ cols: 1, weight: 1.85 }, { cols: 3, weight: 0.9 }]), WIDE),
  make('6-family-hero', 'Dual Family Hero + 4 (6)', 'editorial', rowBands([{ cols: 2, weight: 1.5 }, { cols: 4, weight: 0.9 }]), WIDE),
  make('8-luxury-gallery', 'Luxury Story 1+3+4 (8)', 'mosaic', rowBands([{ cols: 1, weight: 1.45 }, { cols: 3, weight: 1 }, { cols: 4, weight: 0.9 }]), WIDE),
];

export const PRESET_TABS: Array<{ id: string; label: string; match: (count: number) => boolean }> = [
  { id: 'all', label: 'All', match: () => true },
  { id: '1', label: '1 Photo', match: (c) => c === 1 },
  { id: '2', label: '2 Photos', match: (c) => c === 2 },
  { id: '3', label: '3 Photos', match: (c) => c === 3 },
  { id: '4', label: '4 Photos', match: (c) => c === 4 },
  { id: '5', label: '5 Photos', match: (c) => c === 5 },
  { id: '6', label: '6 Photos', match: (c) => c === 6 },
  { id: '7', label: '7 Photos', match: (c) => c === 7 },
  { id: '8+', label: '8+ Photos', match: (c) => c >= 8 },
];

export function getPresetById(id: string | null | undefined): LayoutPreset | null {
  if (!id) return null;
  return LAYOUT_PRESETS.find((p) => p.id === id) || null;
}

/**
 * Convert a preset's normalized [0..1] frames into exact millimeter Rects inside `container`
 * with constant `gapMm` spacing between adjacent internal edges while keeping outer edges
 * flush with the container margin boundary.
 */
export function computePresetFramesMm(preset: LayoutPreset, container: Rect, gapMm: number): Rect[] {
  const halfGap = Math.max(0, gapMm) / 2;
  const eps = 1e-4;
  return preset.frames.map((nf) => {
    const rawX = container.x + nf.x * container.w;
    const rawY = container.y + nf.y * container.h;
    const rawW = nf.w * container.w;
    const rawH = nf.h * container.h;

    const insetLeft = nf.x > eps ? halfGap : 0;
    const insetTop = nf.y > eps ? halfGap : 0;
    const insetRight = nf.x + nf.w < 1 - eps ? halfGap : 0;
    const insetBottom = nf.y + nf.h < 1 - eps ? halfGap : 0;

    return {
      x: Number((rawX + insetLeft).toFixed(2)),
      y: Number((rawY + insetTop).toFixed(2)),
      w: Number(Math.max(4, rawW - insetLeft - insetRight).toFixed(2)),
      h: Number(Math.max(4, rawH - insetTop - insetBottom).toFixed(2)),
    };
  });
}

/** Determine ratio class for matching hints */
export function classifyCanvasRatio(widthMm: number, heightMm: number): SupportedCanvasRatio {
  const r = widthMm / Math.max(1, heightMm);
  if (r >= 2.2) return 'panoramic';
  if (r >= 0.85) return 'square';
  return 'portrait';
}

/** Extract a reusable normalized LayoutPreset from existing spread photo frames */
export function createPresetFromFrames(
  name: string,
  framesMm: Rect[],
  container: Rect,
  category: PresetCategory = 'editorial',
  id?: string
): LayoutPreset | null {
  if (!framesMm.length || container.w <= 0 || container.h <= 0) return null;
  const normalized: NormalizedFrame[] = framesMm.map((fr) => {
    const x = Math.max(0, Math.min(1, (fr.x - container.x) / container.w));
    const y = Math.max(0, Math.min(1, (fr.y - container.y) / container.h));
    const w = Math.max(0.02, Math.min(1 - x, fr.w / container.w));
    const h = Math.max(0.02, Math.min(1 - y, fr.h / container.h));
    return {
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    };
  });
  return {
    id: id || `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `Custom (${normalized.length} Photos)`,
    photoCount: normalized.length,
    category,
    frames: normalized,
    supportedRatios: ['panoramic', 'square', 'portrait'],
  };
}

/** Validate & normalize imported custom preset JSON array */
export function parseCustomPresetsJson(rawJson: string): LayoutPreset[] {
  const parsed = JSON.parse(rawJson);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const validCategories = new Set<PresetCategory>(['symmetrical', 'asymmetrical', 'editorial', 'panoramic', 'mosaic', 'hero']);
  const out: LayoutPreset[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || !Array.isArray(item.frames) || !item.frames.length) continue;
    if (item.frames.length > 24) continue;
    const frames: NormalizedFrame[] = [];
    let ok = true;
    for (const fr of item.frames) {
      if (
        typeof fr?.x !== 'number' || typeof fr?.y !== 'number' ||
        typeof fr?.w !== 'number' || typeof fr?.h !== 'number' ||
        fr.w <= 0 || fr.h <= 0 || fr.x < -0.01 || fr.y < -0.01 ||
        fr.x + fr.w > 1.01 || fr.y + fr.h > 1.01
      ) {
        ok = false;
        break;
      }
      frames.push({
        x: Math.max(0, Math.min(1, fr.x)),
        y: Math.max(0, Math.min(1, fr.y)),
        w: Math.max(0.01, Math.min(1, fr.w)),
        h: Math.max(0.01, Math.min(1, fr.h)),
      });
    }
    if (!ok) continue;
    out.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `custom_${Date.now().toString(36)}_${out.length}`,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `Imported (${frames.length})`,
      photoCount: frames.length,
      category: validCategories.has(item.category) ? item.category : 'editorial',
      frames,
      supportedRatios: ['panoramic', 'square', 'portrait'],
    });
  }
  return out;
}
