import { describe, it, expect } from 'vitest';
import {
  solveTree,
  makeLeaf,
  makeSplit,
  removeLeaf,
  insertLeafNear,
  selectBestLayout,
  allocateChapterSpreads,
  partitionChapterPhotos,
  mulberry32,
  getSpreadContentBoxes,
  type PhotoLike,
} from '../src/shared/layoutEngine';
import type { LayoutNode, Rect } from '../src/shared/types';
import { mmToUnit, unitToMm, mmToPx, MM_PER_INCH, parseSpreadRange } from '../src/shared/units';

const EPS = 1e-5;

function randomTree(rand: () => number, photos: PhotoLike[]): LayoutNode {
  if (photos.length === 1) return makeLeaf(photos[0]);
  const cut = 1 + Math.floor(rand() * (photos.length - 1));
  return makeSplit(rand() < 0.5 ? 'V' : 'H', randomTree(rand, photos.slice(0, cut)), randomTree(rand, photos.slice(cut)));
}

function bboxOf(node: LayoutNode, map: Map<string, Rect>): Rect {
  if (node.kind === 'leaf') return map.get(node.id)!;
  const a = bboxOf(node.first, map);
  const b = bboxOf(node.second, map);
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x + a.w, b.x + b.w);
  const y1 = Math.max(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function verifySiblingGaps(node: LayoutNode, map: Map<string, Rect>, gap: number): void {
  if (node.kind === 'leaf') return;
  verifySiblingGaps(node.first, map, gap);
  verifySiblingGaps(node.second, map, gap);
  const a = bboxOf(node.first, map);
  const b = bboxOf(node.second, map);
  if (node.axis === 'V') {
    expect(Math.abs(b.x - (a.x + a.w) - gap)).toBeLessThan(1e-4);
  } else {
    expect(Math.abs(b.y - (a.y + a.h) - gap)).toBeLessThan(1e-4);
  }
}

describe('Reactive Layout Engine (strict TS)', () => {
  it('enforces exact zero-crop invariant across 1000 random trees', () => {
    const rand = mulberry32(42);
    const container: Rect = { x: 15, y: 15, w: 884.4, h: 274.8 };
    for (let t = 0; t < 1000; t++) {
      const n = 1 + Math.floor(rand() * 10);
      const photos = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, aspectRatio: 0.4 + rand() * 2.5 }));
      const tree = randomTree(rand, photos);
      const res = solveTree(tree, container, 4);
      expect(res.rects).toHaveLength(n);
      for (const r of res.rects) {
        expect(r.w).toBeGreaterThan(0);
        expect(r.h).toBeGreaterThan(0);
        expect(Math.abs(r.w / r.h - r.aspect)).toBeLessThan(EPS);
      }
    }
  });

  it('maintains exact constant sibling gaps across 400 random trees', () => {
    const rand = mulberry32(99);
    const container: Rect = { x: 10, y: 10, w: 600, h: 300 };
    for (let t = 0; t < 400; t++) {
      const n = 2 + Math.floor(rand() * 6);
      const photos = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, aspectRatio: 0.65 + rand() * 1.4 }));
      const tree = randomTree(rand, photos);
      const res = solveTree(tree, container, 4);
      const map = new Map<string, Rect>(res.rects.map((r) => [r.nodeId, r]));
      verifySiblingGaps(tree, map, res.effectiveGap);
    }
  });

  it('keeps solved rectangles strictly inside container with flush edges', () => {
    const container: Rect = { x: 15, y: 15, w: 884.4, h: 274.8 };
    const photos: PhotoLike[] = [
      { id: 'a', aspectRatio: 1.5 },
      { id: 'b', aspectRatio: 0.6667 },
      { id: 'c', aspectRatio: 1.0 },
    ];
    const pick = selectBestLayout(photos, container, 4);
    for (const r of pick.solved.rects) {
      expect(r.x).toBeGreaterThanOrEqual(container.x - EPS);
      expect(r.y).toBeGreaterThanOrEqual(container.y - EPS);
      expect(r.x + r.w).toBeLessThanOrEqual(container.x + container.w + EPS);
      expect(r.y + r.h).toBeLessThanOrEqual(container.y + container.h + EPS);
    }
    const { outerRect } = pick.solved;
    expect(Math.abs(outerRect.w - container.w) < EPS || Math.abs(outerRect.h - container.h) < EPS).toBe(true);
  });

  it('supports remove + reinsert cleanly', () => {
    const a = { id: 'a', aspectRatio: 1.5 };
    const b = { id: 'b', aspectRatio: 0.67 };
    const c = { id: 'c', aspectRatio: 1.25 };
    let tree: LayoutNode | null = makeSplit('V', makeLeaf(a), makeSplit('H', makeLeaf(b), makeLeaf(c)));
    tree = removeLeaf(tree, 'b');
    expect(solveTree(tree, { x: 0, y: 0, w: 500, h: 250 }, 4).rects).toHaveLength(2);
    tree = insertLeafNear(tree, 'c', 'top', b);
    expect(solveTree(tree, { x: 0, y: 0, w: 500, h: 250 }, 4).rects).toHaveLength(3);
  });

  it('produces deterministic layouts for identical shuffleSeed', () => {
    const photos: PhotoLike[] = [
      { id: 'p1', aspectRatio: 1.5, status: 'favorite' },
      { id: 'p2', aspectRatio: 0.66, status: 'keep' },
      { id: 'p3', aspectRatio: 1.33, status: 'keep' },
      { id: 'p4', aspectRatio: 0.75, status: 'keep' },
    ];
    const box: Rect = { x: 12, y: 12, w: 890, h: 280 };
    const r1 = selectBestLayout(photos, box, 4, { shuffleSeed: 2, baseSeed: 7 });
    const r2 = selectBestLayout(photos, box, 4, { shuffleSeed: 2, baseSeed: 7 });
    const strip = (rs: typeof r1.solved.rects) => rs.map(({ photoId, x, y, w, h, aspect }) => ({ photoId, x, y, w, h, aspect }));
    expect(strip(r1.solved.rects)).toEqual(strip(r2.solved.rects));
  });

  it('preserves exact split-sheet symmetry across center crease', () => {
    const boxes = getSpreadContentBoxes(
      { trimWidthMm: 900, trimHeightMm: 300, bleedMm: 3 },
      {
        styleMode: 'fit',
        sheetSplit: true,
        margins: {
          full: { top: 15, right: 15, bottom: 15, left: 15 },
          left: { top: 15, right: 15, bottom: 15, left: 15 },
          right: { top: 15, right: 15, bottom: 15, left: 15 },
        },
        gapMm: 4,
      }
    );
    expect(boxes.left!.w).toBe(boxes.right!.w);
    expect(boxes.left!.x + boxes.left!.w + 15).toBe(450);
    expect(boxes.right!.x - 15).toBe(450);
  });

  it('never crosses the center gutter band on split spreads with wide 3:2 landscape photos', () => {
    const cfg = { trimWidthMm: 914.4, trimHeightMm: 304.8, bleedMm: 3.175 };
    const boxes = getSpreadContentBoxes(cfg, {
      styleMode: 'fit',
      sheetSplit: true,
      margins: {
        full: { top: 15, right: 15, bottom: 15, left: 15 },
        left: { top: 15, right: 15, bottom: 15, left: 15 },
        right: { top: 15, right: 15, bottom: 15, left: 15 },
      },
      gapMm: 4,
    });
    const halfW = cfg.trimWidthMm / 2;
    const gHalf = 12.7 / 2;
    const leftRes = selectBestLayout([{ id: 'a', aspectRatio: 1.5 }], boxes.left!, 4, { sheetSplit: true });
    const rightRes = selectBestLayout([{ id: 'b', aspectRatio: 1.5 }], boxes.right!, 4, { sheetSplit: true });
    for (const r of leftRes.solved.rects) {
      expect(r.x + r.w).toBeLessThanOrEqual(halfW - gHalf + EPS);
    }
    for (const r of rightRes.solved.rects) {
      expect(r.x).toBeGreaterThanOrEqual(halfW + gHalf - EPS);
    }
  });

  it('handles 40-spread / 180-photo multi-chapter DP pagination fast', () => {
    const chapters = [
      { id: 'c1', targetSpreads: null },
      { id: 'c2', targetSpreads: null },
      { id: 'c3', targetSpreads: null },
      { id: 'c4', targetSpreads: null },
    ];
    const counts = new Map([['c1', 40], ['c2', 50], ['c3', 45], ['c4', 45]]);
    const alloc = allocateChapterSpreads(chapters, counts, 40, 6);
    expect([...alloc.values()].reduce((s, v) => s + v, 0)).toBe(40);

    const rand = mulberry32(123);
    const box: Rect = { x: 15, y: 15, w: 884, h: 274 };
    let totalSpreads = 0;
    for (const ch of chapters) {
      const photos = Array.from({ length: counts.get(ch.id)! }, (_, i) => ({
        id: `${ch.id}_${i}`,
        aspectRatio: rand() < 0.5 ? 1.5 : 0.6667,
        status: rand() < 0.2 ? 'favorite' : 'keep',
      }));
      const groups = partitionChapterPhotos(photos, alloc.get(ch.id)!, box, 4, { maxPhotosPerSpread: 6 });
      totalSpreads += groups.length;
      expect(groups.reduce((s, g) => s + g.length, 0)).toBe(photos.length);
    }
    expect(totalSpreads).toBe(40);
  });
});

describe('Unit conversions & range parser', () => {
  it('matches exact 36×12 @ 300 DPI = 10800×3600 px', () => {
    expect(mmToPx(36 * MM_PER_INCH, 300)).toBe(10800);
    expect(mmToPx(12 * MM_PER_INCH, 300)).toBe(3600);
    expect(Math.abs(unitToMm(mmToUnit(123.45, 'in'), 'in') - 123.45)).toBeLessThan(EPS);
    expect(Math.abs(unitToMm(mmToUnit(123.45, 'cm'), 'cm') - 123.45)).toBeLessThan(EPS);
  });

  it('parses spread ranges accurately', () => {
    expect(parseSpreadRange('all', 5)).toEqual([0, 1, 2, 3, 4]);
    expect(parseSpreadRange('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
  });
});
