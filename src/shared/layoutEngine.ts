/**
 * Reactive Layout Engine — Strict TypeScript Zero-Crop Binary Slice Tree Solver
 * Implements closed-form affine invariant W = p_N * H + q_N with exact constant gaps.
 */

import type {
  DecorationElement,
  DropZone,
  FreePhotoElement,
  LayoutNode,
  PhotoRecord,
  ProjectConfig,
  Rect,
  ScoreBreakdown,
  ShapeElement,
  SolvedLeafRect,
  SolveResult,
  SplitAxis,
  SpreadVariant,
  TextElement,
} from './types';

export interface ScoringWeights {
  fill: number;
  balance: number;
  prominence: number;
  gutter: number;
  variety: number;
  minSideMm: number;
  warnDpi: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  fill: 0.35,
  balance: 0.2,
  prominence: 0.15,
  gutter: 0.15,
  variety: 0.15,
  minSideMm: 35,
  warnDpi: 200,
};

export interface PhotoLike {
  id: string;
  aspectRatio: number;
  status?: string;
  rating?: number;
  widthPx?: number;
  capturedAt?: string | null;
}

let _nodeSeq = 0;
function nextNodeId(prefix = 'n'): string {
  _nodeSeq += 1;
  return `${prefix}_${_nodeSeq}`;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeAspect(val: number): number {
  return Number.isFinite(val) && val > 0 ? val : 1.5;
}

export function makeLeaf(photo: PhotoLike): LayoutNode {
  return {
    kind: 'leaf',
    id: nextNodeId('l'),
    photoId: photo.id,
    aspect: safeAspect(photo.aspectRatio),
  };
}

export function makeSplit(axis: SplitAxis, first: LayoutNode, second: LayoutNode): LayoutNode {
  return {
    kind: 'split',
    id: nextNodeId('s'),
    axis,
    first,
    second,
  };
}

function maxGapsAlongAxis(node: LayoutNode, axis: SplitAxis): number {
  if (node.kind === 'leaf') return 0;
  const a = maxGapsAlongAxis(node.first, axis);
  const b = maxGapsAlongAxis(node.second, axis);
  return node.axis === axis ? a + b + 1 : Math.max(a, b);
}

/**
 * Solve a binary slice tree into exact millimeter Rects inside `container`.
 * Guarantees zero cropping (|w/h - aspect| < 1e-6), exact constant gaps,
 * and automatic safe gap clamping for deeply nested trees.
 */
export function solveTree(root: LayoutNode | null, container: Rect, requestedGap = 0): SolveResult {
  if (!root || container.w <= 0 || container.h <= 0) {
    return { rects: [], outerRect: { ...container, w: 0, h: 0 }, effectiveGap: 0, gapClamped: false };
  }

  let gap = Math.max(0, requestedGap);
  let gapClamped = false;

  const hGaps = maxGapsAlongAxis(root, 'V');
  const vGaps = maxGapsAlongAxis(root, 'H');
  const maxSafeH = hGaps > 0 ? (container.w * 0.45) / hGaps : gap;
  const maxSafeV = vGaps > 0 ? (container.h * 0.45) / vGaps : gap;
  const maxSafe = Math.max(0, Math.min(maxSafeH, maxSafeV));
  if (gap > maxSafe && (hGaps > 0 || vGaps > 0)) {
    gap = maxSafe;
    gapClamped = true;
  }

  function solveWithGap(testGap: number): Omit<SolveResult, 'gapClamped'> | null {
    const memo = new Map<LayoutNode, { p: number; q: number }>();

    function aff(node: LayoutNode): { p: number; q: number } {
      const cached = memo.get(node);
      if (cached) return cached;
      let res: { p: number; q: number };
      if (node.kind === 'leaf') {
        res = { p: safeAspect(node.aspect), q: 0 };
      } else {
        const A = aff(node.first);
        const B = aff(node.second);
        if (node.axis === 'V') {
          res = { p: A.p + B.p, q: A.q + B.q + testGap };
        } else {
          const invP = 1 / A.p + 1 / B.p;
          const p = 1 / invP;
          const q = p * (A.q / A.p + B.q / B.p - testGap);
          res = { p, q };
        }
      }
      memo.set(node, res);
      return res;
    }

    const rootAff = aff(root!);
    const hByW = (container.w - rootAff.q) / rootAff.p;
    let W: number;
    let H: number;
    if (hByW <= container.h && hByW > 0) {
      W = container.w;
      H = hByW;
    } else {
      H = container.h;
      W = rootAff.p * H + rootAff.q;
    }
    if (!Number.isFinite(W) || !Number.isFinite(H) || W <= 0 || H <= 0) {
      return null;
    }

    const startX = container.x + (container.w - W) / 2;
    const startY = container.y + (container.h - H) / 2;
    const rects: SolvedLeafRect[] = [];
    let valid = true;

    function place(node: LayoutNode, x: number, y: number, w: number, h: number): void {
      if (!valid) return;
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        valid = false;
        return;
      }
      if (node.kind === 'leaf') {
        rects.push({ nodeId: node.id, photoId: node.photoId, aspect: node.aspect, x, y, w, h });
        return;
      }
      const A = aff(node.first);
      if (node.axis === 'V') {
        const wA = A.p * h + A.q;
        const wB = w - testGap - wA;
        place(node.first, x, y, wA, h);
        place(node.second, x + wA + testGap, y, wB, h);
      } else {
        const hA = (w - A.q) / A.p;
        const hB = h - testGap - hA;
        place(node.first, x, y, w, hA);
        place(node.second, x, y + hA + testGap, w, hB);
      }
    }

    place(root!, startX, startY, W, H);
    if (!valid) return null;
    return { rects, outerRect: { x: startX, y: startY, w: W, h: H }, effectiveGap: testGap };
  }

  let solved = solveWithGap(gap);
  if (!solved && gap > 0) {
    gapClamped = true;
    let tryGap = gap * 0.5;
    for (let step = 0; step < 12; step++) {
      if (tryGap < 0.05) break;
      solved = solveWithGap(tryGap);
      if (solved) break;
      tryGap *= 0.5;
    }
  }
  if (!solved) {
    gapClamped = true;
    solved = solveWithGap(0)!;
  }
  return { ...solved, gapClamped };
}

export function collectLeafIds(node: LayoutNode | null | undefined, out: string[] = []): string[] {
  if (!node) return out;
  if (node.kind === 'leaf') out.push(node.photoId);
  else {
    collectLeafIds(node.first, out);
    collectLeafIds(node.second, out);
  }
  return out;
}

export function removeLeaf(node: LayoutNode | null, photoId: string): LayoutNode | null {
  if (!node) return null;
  if (node.kind === 'leaf') return node.photoId === photoId ? null : node;
  const left = removeLeaf(node.first, photoId);
  const right = removeLeaf(node.second, photoId);
  if (!left && !right) return null;
  if (!left) return right;
  if (!right) return left;
  return { ...node, first: left, second: right };
}

export function swapLeaves(node: LayoutNode | null, photoIdA: string, photoIdB: string): LayoutNode | null {
  if (!node || photoIdA === photoIdB) return node;
  const leaves: Record<string, Extract<LayoutNode, { kind: 'leaf' }>> = {};
  const find = (n: LayoutNode): void => {
    if (n.kind === 'leaf') {
      if (n.photoId === photoIdA || n.photoId === photoIdB) leaves[n.photoId] = n;
    } else {
      find(n.first);
      find(n.second);
    }
  };
  find(node);
  const a = leaves[photoIdA];
  const b = leaves[photoIdB];
  if (!a || !b) return node;

  const rebuild = (n: LayoutNode): LayoutNode => {
    if (n.kind === 'leaf') {
      if (n.photoId === photoIdA) return { ...n, photoId: b.photoId, aspect: b.aspect };
      if (n.photoId === photoIdB) return { ...n, photoId: a.photoId, aspect: a.aspect };
      return n;
    }
    return { ...n, first: rebuild(n.first), second: rebuild(n.second) };
  };
  return rebuild(node);
}

export function replaceLeaf(node: LayoutNode | null, targetPhotoId: string, replacement: PhotoLike): LayoutNode | null {
  if (!node) return null;
  if (node.kind === 'leaf') {
    if (node.photoId === targetPhotoId) {
      return { ...node, photoId: replacement.id, aspect: safeAspect(replacement.aspectRatio) };
    }
    return node;
  }
  return {
    ...node,
    first: replaceLeaf(node.first, targetPhotoId, replacement)!,
    second: replaceLeaf(node.second, targetPhotoId, replacement)!,
  };
}

export function insertLeafNear(
  node: LayoutNode | null,
  targetPhotoId: string | null,
  edge: Exclude<DropZone, 'center'>,
  photo: PhotoLike
): LayoutNode {
  const newLeaf = makeLeaf(photo);
  if (!node) return newLeaf;
  const axis: SplitAxis = edge === 'left' || edge === 'right' ? 'V' : 'H';
  const before = edge === 'left' || edge === 'top';
  if (!targetPhotoId) return before ? makeSplit(axis, newLeaf, node) : makeSplit(axis, node, newLeaf);

  let inserted = false;
  const walk = (n: LayoutNode): LayoutNode => {
    if (n.kind === 'leaf') {
      if (!inserted && n.photoId === targetPhotoId) {
        inserted = true;
        return before ? makeSplit(axis, newLeaf, n) : makeSplit(axis, n, newLeaf);
      }
      return n;
    }
    return { ...n, first: walk(n.first), second: walk(n.second) };
  };
  const updated = walk(node);
  return inserted ? updated : makeSplit('V', updated, newLeaf);
}

export function layoutSignature(rects: SolvedLeafRect[]): string {
  return [...rects]
    .sort((a, b) => a.photoId.localeCompare(b.photoId))
    .map((r) => `${r.photoId}:${Math.round(r.x * 2)},${Math.round(r.y * 2)},${Math.round(r.w * 2)},${Math.round(r.h * 2)}`)
    .join('|');
}

export function treeArchetype(node: LayoutNode | null): string {
  if (!node) return 'empty';
  if (node.kind === 'leaf') return '1';
  const a = node.first.kind === 'leaf' ? 'L' : node.first.axis;
  const b = node.second.kind === 'leaf' ? 'L' : node.second.axis;
  return `${node.axis}(${a},${b})`;
}

function buildStrip(leaves: LayoutNode[], axis: SplitAxis): LayoutNode {
  if (leaves.length === 1) return leaves[0];
  const mid = Math.ceil(leaves.length / 2);
  return makeSplit(axis, buildStrip(leaves.slice(0, mid), axis), buildStrip(leaves.slice(mid), axis));
}

export function generateCandidateTrees(
  photos: PhotoLike[],
  opts: { maxCandidates?: number; seed?: number; preserveOrder?: boolean } = {}
): LayoutNode[] {
  const { maxCandidates = 72, seed = 0, preserveOrder = false } = opts;
  const n = photos.length;
  if (n === 0) return [];
  if (n === 1) return [makeLeaf(photos[0])];

  const baseLeaves = () => photos.map(makeLeaf);
  const candidates: LayoutNode[] = [
    buildStrip(baseLeaves(), 'V'),
    buildStrip(baseLeaves(), 'H'),
  ];

  if (n === 2) {
    if (!preserveOrder) {
      const rev = baseLeaves().reverse();
      candidates.push(makeSplit('V', rev[0], rev[1]));
      candidates.push(makeSplit('H', baseLeaves()[1], baseLeaves()[0]));
    }
    return candidates;
  }

  for (let i = 0; i < n; i++) {
    if (preserveOrder && i !== 0 && i !== n - 1) continue;
    const rest = () => photos.filter((_, idx) => idx !== i).map(makeLeaf);
    candidates.push(makeSplit('V', makeLeaf(photos[i]), buildStrip(rest(), 'H')));
    candidates.push(makeSplit('V', buildStrip(rest(), 'H'), makeLeaf(photos[i])));
    candidates.push(makeSplit('H', makeLeaf(photos[i]), buildStrip(rest(), 'V')));
    candidates.push(makeSplit('H', buildStrip(rest(), 'V'), makeLeaf(photos[i])));
    if (candidates.length >= maxCandidates * 0.6 && n > 4) break;
  }

  for (let split = 1; split < n; split++) {
    candidates.push(makeSplit('H', buildStrip(photos.slice(0, split).map(makeLeaf), 'V'), buildStrip(photos.slice(split).map(makeLeaf), 'V')));
    candidates.push(makeSplit('V', buildStrip(photos.slice(0, split).map(makeLeaf), 'H'), buildStrip(photos.slice(split).map(makeLeaf), 'H')));
  }

  if (n === 3) {
    const a = baseLeaves();
    candidates.push(makeSplit('V', a[0], makeSplit('H', a[1], a[2])));
    const b = baseLeaves();
    candidates.push(makeSplit('V', makeSplit('H', b[0], b[1]), b[2]));
    const c = baseLeaves();
    candidates.push(makeSplit('H', c[0], makeSplit('V', c[1], c[2])));
    const d = baseLeaves();
    candidates.push(makeSplit('H', makeSplit('V', d[0], d[1]), d[2]));
  }

  const rand = mulberry32(seed + 1337 + n * 7919);
  const randomSplit = (arr: LayoutNode[], depth = 0): LayoutNode => {
    if (arr.length === 1) return arr[0];
    if (arr.length === 2) return makeSplit(rand() < 0.55 ? 'V' : 'H', arr[0], arr[1]);
    const cut = 1 + Math.floor(rand() * (arr.length - 1));
    const axis: SplitAxis = depth === 0 ? (rand() < 0.65 ? 'V' : 'H') : (rand() < 0.5 ? 'V' : 'H');
    return makeSplit(axis, randomSplit(arr.slice(0, cut), depth + 1), randomSplit(arr.slice(cut), depth + 1));
  };

  const targetTotal = Math.max(maxCandidates, 40);
  let tries = 0;
  while (candidates.length < targetTotal && tries < targetTotal * 2) {
    tries += 1;
    const arr = baseLeaves();
    if (!preserveOrder && tries > 4) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
    }
    candidates.push(randomSplit(arr, 0));
  }
  return candidates;
}

export interface ScoreOptions {
  weights?: Partial<ScoringWeights>;
  sheetSplit?: boolean;
  gutterX?: number;
  gutterWidth?: number;
  dpi?: number;
  archetype?: string;
  prevArchetype?: string | null;
}

export function scoreLayout(
  solved: SolveResult,
  photosById: Map<string, PhotoLike>,
  container: Rect,
  opts: ScoreOptions = {}
): ScoreBreakdown {
  const weights: ScoringWeights = { ...DEFAULT_SCORING_WEIGHTS, ...(opts.weights || {}) };
  const rects = solved.rects;
  if (!rects.length) {
    return { total: 0, fill: 0, balance: 0, prominence: 0, gutter: 0, variety: 0, penalty: 0 };
  }

  const containerArea = Math.max(1, container.w * container.h);
  const fillRatio = Math.min(1, (solved.outerRect.w * solved.outerRect.h) / containerArea);
  const fill = Math.pow(fillRatio, 0.85);

  let totalArea = 0;
  let cx = 0;
  let cy = 0;
  for (const r of rects) {
    const a = r.w * r.h;
    totalArea += a;
    cx += (r.x + r.w / 2) * a;
    cy += (r.y + r.h / 2) * a;
  }
  cx /= Math.max(1, totalArea);
  cy /= Math.max(1, totalArea);
  const dx = Math.abs(cx - (container.x + container.w / 2)) / (container.w / 2);
  const dy = Math.abs(cy - (container.y + container.h / 2)) / (container.h / 2);
  const balance = Math.max(0, 1 - (dx + dy) * 0.7);

  let promNum = 0;
  let promDen = 0;
  const avgArea = totalArea / rects.length;
  for (const r of rects) {
    const p = photosById.get(r.photoId);
    const weight = p ? (p.status === 'favorite' ? 2.2 : 1 + (p.rating || 0) * 0.2) : 1;
    if (weight > 1.05) {
      promNum += Math.min(1.6, (r.w * r.h) / Math.max(1, avgArea));
      promDen += 1;
    }
  }
  const prominence = promDen > 0 ? Math.min(1, promNum / (promDen * 1.25)) : 0.8;

  let gutter = 1;
  if (!opts.sheetSplit && opts.gutterX != null && opts.gutterWidth && opts.gutterWidth > 0) {
    const gHalf = opts.gutterWidth / 2;
    let bad = 0;
    for (const r of rects) {
      const crosses = r.x < opts.gutterX + gHalf && r.x + r.w > opts.gutterX - gHalf;
      if (crosses) {
        // Strongly penalize crossing the center fold so panoramic mode avoids cutting subjects
        const spanRatio = r.w / Math.max(1, container.w);
        bad += spanRatio < 0.75 ? 0.9 : 0.4;
      }
    }
    gutter = Math.max(0, 1 - bad);
  }

  const variety = opts.prevArchetype && opts.archetype === opts.prevArchetype ? 0.3 : 1.0;

  let penalty = 0;
  for (const r of rects) {
    const shortSide = Math.min(r.w, r.h);
    if (shortSide < weights.minSideMm) {
      penalty += ((weights.minSideMm - shortSide) / weights.minSideMm) * 28;
    }
    const p = photosById.get(r.photoId);
    if (p && p.widthPx && r.w > 0) {
      const effDpi = p.widthPx / (r.w / 25.4);
      if (effDpi < weights.warnDpi) {
        penalty += Math.min(18, ((weights.warnDpi - effDpi) / weights.warnDpi) * 20);
      }
    }
  }

  const raw =
    (weights.fill * fill +
      weights.balance * balance +
      weights.prominence * prominence +
      weights.gutter * gutter +
      weights.variety * variety) *
    100;

  return {
    total: Number(Math.max(0, Math.min(100, raw - penalty)).toFixed(2)),
    fill: Number((fill * 100).toFixed(1)),
    balance: Number((balance * 100).toFixed(1)),
    prominence: Number((prominence * 100).toFixed(1)),
    gutter: Number((gutter * 100).toFixed(1)),
    variety: Number((variety * 100).toFixed(1)),
    penalty: Number(penalty.toFixed(1)),
  };
}

export interface SelectLayoutOptions extends ScoreOptions {
  maxCandidates?: number;
  baseSeed?: number;
  shuffleSeed?: number;
  preserveOrder?: boolean;
}

export interface SelectedLayout {
  tree: LayoutNode | null;
  solved: SolveResult;
  score: ScoreBreakdown;
  archetype: string;
  candidateCount: number;
  selectedIndex: number;
}

export function selectBestLayout(
  photos: PhotoLike[],
  container: Rect,
  gap: number,
  opts: SelectLayoutOptions = {}
): SelectedLayout {
  if (!photos.length) {
    return {
      tree: null,
      solved: { rects: [], outerRect: { ...container, w: 0, h: 0 }, effectiveGap: gap, gapClamped: false },
      score: { total: 0, fill: 0, balance: 0, prominence: 0, gutter: 0, variety: 0, penalty: 0 },
      archetype: 'empty',
      candidateCount: 0,
      selectedIndex: 0,
    };
  }
  const photosById = new Map(photos.map((p) => [p.id, p]));
  const raw = generateCandidateTrees(photos, {
    maxCandidates: opts.maxCandidates ?? 72,
    seed: opts.baseSeed ?? 0,
    preserveOrder: Boolean(opts.preserveOrder),
  });

  const seen = new Set<string>();
  const scored: Array<{ tree: LayoutNode; solved: SolveResult; score: ScoreBreakdown; archetype: string; sig: string }> = [];
  for (const tree of raw) {
    const solved = solveTree(tree, container, gap);
    const sig = layoutSignature(solved.rects);
    if (seen.has(sig)) continue;
    seen.add(sig);
    const archetype = treeArchetype(tree);
    const score = scoreLayout(solved, photosById, container, { ...opts, archetype });
    scored.push({ tree, solved, score, archetype, sig });
  }
  scored.sort((a, b) => b.score.total - a.score.total || a.sig.localeCompare(b.sig));
  const idx = (((opts.shuffleSeed ?? 0) % scored.length) + scored.length) % scored.length;
  const pick = scored[idx];
  return {
    tree: pick.tree,
    solved: pick.solved,
    score: pick.score,
    archetype: pick.archetype,
    candidateCount: scored.length,
    selectedIndex: idx,
  };
}

export function getSpreadContentBoxes(
  config: Pick<ProjectConfig, 'trimWidthMm' | 'trimHeightMm' | 'bleedMm'>,
  variant: Pick<SpreadVariant, 'styleMode' | 'sheetSplit' | 'margins' | 'gapMm'>
): { full?: Rect; left?: Rect; right?: Rect } {
  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const bleed = config.bleedMm || 0;
  const isExpand = variant.styleMode === 'expand';
  const m = variant.margins;

  if (variant.sheetSplit) {
    const halfW = tw / 2;
    if (isExpand) {
      const innerGap = Math.max(0, (variant.gapMm || 0) / 2);
      return {
        left: { x: -bleed, y: -bleed, w: halfW + bleed - innerGap, h: th + bleed * 2 },
        right: { x: halfW + innerGap, y: -bleed, w: halfW + bleed - innerGap, h: th + bleed * 2 },
      };
    }
    const ml = m.left || m.full;
    const mr = m.right || m.full;
    return {
      left: { x: ml.left, y: ml.top, w: Math.max(10, halfW - ml.left - ml.right), h: Math.max(10, th - ml.top - ml.bottom) },
      right: { x: halfW + mr.left, y: mr.top, w: Math.max(10, halfW - mr.left - mr.right), h: Math.max(10, th - mr.top - mr.bottom) },
    };
  }

  if (isExpand) {
    return { full: { x: -bleed, y: -bleed, w: tw + bleed * 2, h: th + bleed * 2 } };
  }
  const mf = m.full;
  return {
    full: { x: mf.left, y: mf.top, w: Math.max(10, tw - mf.left - mf.right), h: Math.max(10, th - mf.top - mf.bottom) },
  };
}

export function resolveVariantElements(
  config: Pick<ProjectConfig, 'trimWidthMm' | 'trimHeightMm' | 'bleedMm' | 'defaultGapMm'>,
  variant: SpreadVariant
): {
  photos: FreePhotoElement[];
  texts: TextElement[];
  shapes: ShapeElement[];
  decorations: DecorationElement[];
  boxes: { full?: Rect; left?: Rect; right?: Rect };
} {
  const photos: FreePhotoElement[] = [];
  const gap = variant.gapMm ?? config.defaultGapMm ?? 4;
  const boxes = getSpreadContentBoxes(config, variant);

  if (variant.editorMode === 'free') {
    for (const el of variant.elements) {
      if (el.kind === 'photo') photos.push(el);
    }
  } else {
    const pushSolved = (tree: LayoutNode | null, box: Rect | undefined) => {
      if (!tree || !box) return;
      const res = solveTree(tree, box, gap);
      for (const r of res.rects) {
        const st = variant.photoStyles[r.photoId] || {};
        photos.push({
          id: r.nodeId,
          kind: 'photo',
          photoId: r.photoId,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          rotation: 0,
          borderWidthMm: st.borderWidthMm ?? 0,
          borderColor: st.borderColor ?? '#FFFFFF',
          cornerRadiusMm: st.cornerRadiusMm ?? 0,
          crop: null,
        });
      }
    };
    if (variant.sheetSplit) {
      pushSolved(variant.trees.left, boxes.left);
      pushSolved(variant.trees.right, boxes.right);
    } else {
      pushSolved(variant.trees.full, boxes.full);
    }
  }

  const texts = variant.elements.filter((e): e is TextElement => e.kind === 'text');
  const shapes = variant.elements.filter((e): e is ShapeElement => e.kind === 'shape');
  const decorations = variant.elements.filter((e): e is DecorationElement => e.kind === 'decoration');
  return { photos, texts, shapes, decorations, boxes };
}

export function allocateChapterSpreads(
  unlockedChapters: Array<{ id: string; targetSpreads: number | null }>,
  photoCountByChapter: Map<string, number>,
  totalBudget: number,
  maxPerSpread = 6
): Map<string, number> {
  const result = new Map<string, number>();
  if (!unlockedChapters.length || totalBudget <= 0) return result;
  const totalPhotos = unlockedChapters.reduce((s, ch) => s + (photoCountByChapter.get(ch.id) || 0), 0);
  if (totalPhotos === 0) return result;

  const raw = unlockedChapters.map((ch) => {
    const count = photoCountByChapter.get(ch.id) || 0;
    if (count === 0) return { id: ch.id, fixed: true, value: 0, rem: 0, max: 0 };
    if (ch.targetSpreads != null && ch.targetSpreads > 0) {
      return { id: ch.id, fixed: true, value: Math.min(count, ch.targetSpreads), rem: 0, max: count };
    }
    const share = (count / totalPhotos) * totalBudget;
    const minNeeded = Math.max(1, Math.ceil(count / maxPerSpread));
    const floored = Math.max(minNeeded, Math.floor(share));
    return { id: ch.id, fixed: false, value: Math.min(count, floored), rem: share - Math.floor(share), max: count };
  });

  let used = raw.reduce((s, r) => s + r.value, 0);
  const flex = raw.filter((r) => !r.fixed);
  if (used < totalBudget && flex.length) {
    const ord = [...flex].sort((a, b) => b.rem - a.rem);
    let i = 0;
    for (let guard = 0; guard < 500 && used < totalBudget; guard++) {
      const t = ord[i++ % ord.length];
      if (t.value < t.max) { t.value += 1; used += 1; }
      if (ord.every((x) => x.value >= x.max)) break;
    }
  } else if (used > totalBudget && flex.length) {
    const ord = [...flex].sort((a, b) => a.rem - b.rem);
    let i = 0;
    for (let guard = 0; guard < 500 && used > totalBudget; guard++) {
      const t = ord[i++ % ord.length];
      if (t.value > 1) { t.value -= 1; used -= 1; }
      if (ord.every((x) => x.value <= 1)) break;
    }
  }
  for (const r of raw) result.set(r.id, r.value);
  return result;
}

export function partitionChapterPhotos<T extends PhotoLike>(
  photos: T[],
  spreadCount: number,
  container: Rect,
  gap: number,
  opts: { maxPhotosPerSpread?: number; gutterX?: number; gutterWidth?: number; dpi?: number } = {}
): T[][] {
  const m = photos.length;
  const maxPerSpread = Math.max(1, Math.min(opts.maxPhotosPerSpread ?? 6, m));
  if (m === 0 || spreadCount <= 0) return [];
  const k = Math.max(1, Math.min(spreadCount, m));
  if (k === 1) return [photos.slice()];
  if (k === m) return photos.map((p) => [p]);

  const INF = 1e12;
  const dp = Array.from({ length: m + 1 }, () => new Float64Array(k + 1).fill(INF));
  const prev = Array.from({ length: m + 1 }, () => new Int32Array(k + 1).fill(-1));
  dp[0][0] = 0;

  const idealAvg = m / k;
  const cache = new Map<string, number>();

  const sliceCost = (i: number, j: number): number => {
    const key = `${i}:${j}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const slice = photos.slice(i, j);
    const res = selectBestLayout(slice, container, gap, {
      maxCandidates: 24,
      preserveOrder: true,
      gutterX: opts.gutterX,
      gutterWidth: opts.gutterWidth,
      dpi: opts.dpi,
    });
    let cost = 100 - res.score.total + Math.abs(slice.length - idealAvg) * 3.5;
    if (slice.length === 1 && slice[0].status === 'favorite') cost -= 12;
    if (i > 0 && photos[i - 1].capturedAt && slice[0].capturedAt) {
      const gapSec = Math.abs(Date.parse(slice[0].capturedAt!) - Date.parse(photos[i - 1].capturedAt!)) / 1000;
      if (Number.isFinite(gapSec) && gapSec < 15) cost += 6;
    }
    cache.set(key, cost);
    return cost;
  };

  for (let j = 1; j <= m; j++) {
    const maxS = Math.min(j, k);
    for (let s = 1; s <= maxS; s++) {
      const iMin = Math.max(s - 1, j - Math.max(maxPerSpread, Math.ceil(m / k) + 1));
      for (let i = iMin; i < j; i++) {
        if (dp[i][s - 1] >= INF) continue;
        const c = dp[i][s - 1] + sliceCost(i, j);
        if (c < dp[j][s]) {
          dp[j][s] = c;
          prev[j][s] = i;
        }
      }
    }
  }

  const groups: T[][] = [];
  let curJ = m;
  for (let s = k; s >= 1; s--) {
    const p = prev[curJ][s];
    if (p < 0) break;
    groups.push(photos.slice(p, curJ));
    curJ = p;
  }
  return groups.reverse();
}

export function getPlacedPhotoIds(variant: SpreadVariant): string[] {
  if (variant.editorMode === 'free') {
    return variant.elements
      .filter((e): e is FreePhotoElement => e.kind === 'photo' && Boolean(e.photoId))
      .map((e) => e.photoId!);
  }
  const out: string[] = [];
  if (variant.sheetSplit) {
    collectLeafIds(variant.trees.left, out);
    collectLeafIds(variant.trees.right, out);
  } else {
    collectLeafIds(variant.trees.full, out);
  }
  return out;
}

export function computePhotoEffectiveDpi(photo: PhotoRecord, widthMm: number): number {
  if (widthMm <= 0) return 0;
  return Math.round(photo.widthPx / (widthMm / 25.4));
}
