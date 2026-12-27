import type { SpreadPreset, Unit, TextElement } from './types';

export const MM_PER_INCH = 25.4;

export function mmToUnit(mm: number, unit: Unit, dpi = 300): number {
  if (unit === 'in') return mm / MM_PER_INCH;
  if (unit === 'cm') return mm / 10;
  if (unit === 'px') return (mm * dpi) / MM_PER_INCH;
  return mm;
}

export function unitToMm(val: number, unit: Unit, dpi = 300): number {
  if (unit === 'in') return val * MM_PER_INCH;
  if (unit === 'cm') return val * 10;
  if (unit === 'px') return (val * MM_PER_INCH) / dpi;
  return val;
}

export function formatLength(mm: number, unit: Unit, dpi = 300): string {
  const v = mmToUnit(mm, unit, dpi);
  if (unit === 'px') return `${Math.round(v)} px`;
  if (unit === 'mm') return `${v.toFixed(1)} mm`;
  return `${v.toFixed(2)} ${unit}`;
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm * dpi) / MM_PER_INCH);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export const SPREAD_PRESETS: SpreadPreset[] = [
  {
    id: 'flush-12x36',
    name: '12 × 36 in Flush-Mount (Panoramic)',
    unit: 'in',
    trimWidthMm: 36 * MM_PER_INCH,
    trimHeightMm: 12 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.5 * MM_PER_INCH,
    safeMarginMm: 0.5 * MM_PER_INCH,
    defaultMarginMm: 15,
    defaultGapMm: 4,
    defaultDpi: 300,
  },
  {
    id: 'flush-12x30',
    name: '12 × 30 in Studio Panoramic',
    unit: 'in',
    trimWidthMm: 30 * MM_PER_INCH,
    trimHeightMm: 12 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.5 * MM_PER_INCH,
    safeMarginMm: 0.5 * MM_PER_INCH,
    defaultMarginMm: 14,
    defaultGapMm: 4,
    defaultDpi: 300,
  },
  {
    id: 'flush-12x24',
    name: '12 × 24 in Square Spread',
    unit: 'in',
    trimWidthMm: 24 * MM_PER_INCH,
    trimHeightMm: 12 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.4 * MM_PER_INCH,
    safeMarginMm: 0.4 * MM_PER_INCH,
    defaultMarginMm: 14,
    defaultGapMm: 4,
    defaultDpi: 300,
  },
  {
    id: 'flush-8x24',
    name: '8 × 24 in Compact Panoramic',
    unit: 'in',
    trimWidthMm: 24 * MM_PER_INCH,
    trimHeightMm: 8 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.375 * MM_PER_INCH,
    safeMarginMm: 0.375 * MM_PER_INCH,
    defaultMarginMm: 10,
    defaultGapMm: 3,
    defaultDpi: 300,
  },
  {
    id: 'flush-10x20',
    name: '10 × 20 in Classic Wedding',
    unit: 'in',
    trimWidthMm: 20 * MM_PER_INCH,
    trimHeightMm: 10 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.375 * MM_PER_INCH,
    safeMarginMm: 0.375 * MM_PER_INCH,
    defaultMarginMm: 12,
    defaultGapMm: 3.5,
    defaultDpi: 300,
  },
  {
    id: 'flush-10x30',
    name: '10 × 30 in Wide Editorial',
    unit: 'in',
    trimWidthMm: 30 * MM_PER_INCH,
    trimHeightMm: 10 * MM_PER_INCH,
    bleedMm: 0.125 * MM_PER_INCH,
    gutterWidthMm: 0.5 * MM_PER_INCH,
    safeMarginMm: 0.45 * MM_PER_INCH,
    defaultMarginMm: 12,
    defaultGapMm: 3.5,
    defaultDpi: 300,
  },
  {
    id: 'euro-30x60',
    name: '30 × 60 cm Euro Layflat',
    unit: 'cm',
    trimWidthMm: 600,
    trimHeightMm: 300,
    bleedMm: 3,
    gutterWidthMm: 10,
    safeMarginMm: 12,
    defaultMarginMm: 15,
    defaultGapMm: 4,
    defaultDpi: 300,
  },
  {
    id: 'editorial-20x30',
    name: '20 × 30 cm Vertical Album',
    unit: 'cm',
    trimWidthMm: 300,
    trimHeightMm: 200,
    bleedMm: 3,
    gutterWidthMm: 8,
    safeMarginMm: 10,
    defaultMarginMm: 10,
    defaultGapMm: 3,
    defaultDpi: 300,
  },
];

export const CHAPTER_COLORS = [
  '#f59e0b',
  '#6366f1',
  '#ec4899',
  '#10b981',
  '#38bdf8',
  '#a855f7',
  '#f97316',
  '#14b8a6',
];

export const BG_SWATCHES = [
  '#FFFFFF',
  '#FAF8F5',
  '#F2EFEA',
  '#E5E0D8',
  '#18181B',
  '#0C0D10',
  '#1E242B',
  '#2C2523',
];

export const TEXT_PRESETS: Record<'title' | 'caption' | 'quote', Omit<TextElement, 'id' | 'kind' | 'x' | 'y' | 'w' | 'h' | 'rotation'> & { label: string }> = {
  title: {
    label: 'Title',
    fontFamily: 'Georgia, serif',
    fontSizeMm: 16,
    fontWeight: '400',
    align: 'center',
    color: '#1F2329',
    text: 'Chapter Title',
    lineHeight: 1.2,
  },
  caption: {
    label: 'Caption',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSizeMm: 5.5,
    fontWeight: '400',
    align: 'center',
    color: '#5B6270',
    text: 'A quiet moment worth keeping.',
    lineHeight: 1.35,
  },
  quote: {
    label: 'Quote',
    fontFamily: 'Georgia, serif',
    fontSizeMm: 9,
    fontWeight: '400',
    align: 'center',
    color: '#2B303A',
    text: '“Forever begins with this single day.”',
    lineHeight: 1.3,
  },
};

export function parseSpreadRange(str: string, total: number): number[] {
  const s = (str || 'all').trim().toLowerCase();
  if (!s || s === 'all') return Array.from({ length: total }, (_, i) => i);
  const out = new Set<number>();
  for (const part of s.split(',')) {
    const seg = part.trim();
    if (seg.includes('-')) {
      const [aStr, bStr] = seg.split('-');
      const a = parseInt(aStr.trim(), 10);
      const b = parseInt(bStr.trim(), 10);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
          if (i >= 1 && i <= total) out.add(i - 1);
        }
      }
    } else {
      const n = parseInt(seg, 10);
      if (Number.isFinite(n) && n >= 1 && n <= total) out.add(n - 1);
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}
