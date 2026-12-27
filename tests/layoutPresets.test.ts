import { describe, it, expect } from 'vitest';
import { LAYOUT_PRESETS, computePresetFramesMm } from '../src/shared/layoutPresets';

const EPS = 1e-4;

describe('Layout Presets Engine', () => {
  it('provides at least 50 unique professionally designed presets', () => {
    expect(LAYOUT_PRESETS.length).toBeGreaterThanOrEqual(50);
    const ids = new Set(LAYOUT_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(LAYOUT_PRESETS.length);
  });

  it('has valid non-overlapping normalized [0..1] frames matching photoCount', () => {
    for (const preset of LAYOUT_PRESETS) {
      expect(preset.frames.length).toBe(preset.photoCount);
      for (let i = 0; i < preset.frames.length; i++) {
        const a = preset.frames[i];
        expect(a.x).toBeGreaterThanOrEqual(-EPS);
        expect(a.y).toBeGreaterThanOrEqual(-EPS);
        expect(a.w).toBeGreaterThan(0);
        expect(a.h).toBeGreaterThan(0);
        expect(a.x + a.w).toBeLessThanOrEqual(1 + EPS);
        expect(a.y + a.h).toBeLessThanOrEqual(1 + EPS);

        for (let j = i + 1; j < preset.frames.length; j++) {
          const b = preset.frames[j];
          const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          expect(overlapX > EPS && overlapY > EPS, `Overlap in preset ${preset.id} (${i} vs ${j})`).toBe(false);
        }
      }
    }
  });

  it('covers all requested photo count buckets (1..7, 8+)', () => {
    for (const count of [1, 2, 3, 4, 5, 6, 7]) {
      expect(LAYOUT_PRESETS.some((p) => p.photoCount === count)).toBe(true);
    }
    expect(LAYOUT_PRESETS.filter((p) => p.photoCount >= 8).length).toBeGreaterThanOrEqual(4);
  });

  it('converts normalized frames into exact millimeter rects with exact gaps', () => {
    const p2 = LAYOUT_PRESETS.find((p) => p.id === '2-split-50')!;
    const rects = computePresetFramesMm(p2, { x: 15, y: 15, w: 884, h: 274 }, 4);
    expect(rects).toHaveLength(2);
    expect(rects[0].x).toBe(15);
    expect(rects[1].x + rects[1].w).toBeCloseTo(15 + 884, 2);
    expect(rects[1].x - (rects[0].x + rects[0].w)).toBeCloseTo(4, 2);
  });
});
