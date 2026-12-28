/**
 * Smart Aesthetic Layout Engine (Phase 2)
 * Solves the skinny horizontal row problem by ranking full-canvas preset compositions (1-20 photos)
 * using aspect-ratio slot assignment, hero prominence, gutter safety, crop loss, DPI & album diversity.
 */

import type { FreePhotoElement, LayoutPreset, PhotoRecord, PresetCategory, ProjectConfig, Rect } from './types';
import { LAYOUT_PRESETS, classifyCanvasRatio, computePresetFramesMm } from './layoutPresets';
import { getSafeDefaultCropPanY } from './layoutQuality';
import { makeId } from './units';

export type LayoutStylePreference = 'balanced' | 'hero' | 'editorial' | 'minimal' | 'mosaic' | 'panoramic' | 'full-bleed';
export type LayoutDensity = 'spacious' | 'balanced' | 'dense';

export interface SmartLayoutOptions {
  style?: LayoutStylePreference;
  density?: LayoutDensity;
  cropTolerance?: number; // 0.1..0.65 (higher allows bolder cover-cropping for tighter full-bleed grids)
  gutterSafe?: boolean;
  fullBleedHero?: boolean;
  recentPresetIds?: string[]; // avoids repeating identical layouts across consecutive spreads
  recentCategories?: PresetCategory[]; // avoids repeating identical composition families
  marginMm?: number;
  gapMm?: number;
  heroPhotoIds?: string[];
  extraPresets?: LayoutPreset[];
}

export interface SmartLayoutCandidate {
  preset: LayoutPreset;
  score: number;
  cropLossAvg: number;
  gutterCrossings: number;
  fillRatio: number;
  orderedPhotos: PhotoRecord[];
  framesMm: Rect[];
  elements: FreePhotoElement[];
  constraintsSatisfied: boolean;
  conflictReason?: string;
}

/** Compute relative area lost to cover-cropping when placing photo aspect inside frame aspect */
export function computeCropLoss(photoAspect: number, frameAspect: number): number {
  if (!Number.isFinite(photoAspect) || !Number.isFinite(frameAspect) || photoAspect <= 0 || frameAspect <= 0) {
    return 0;
  }
  const ratio = Math.max(photoAspect / frameAspect, frameAspect / photoAspect);
  return Math.max(0, Math.min(0.95, 1 - 1 / ratio));
}

/**
 * Optimal greedy hero + orientation-aware photo-to-slot assignment.
 * - Highest-prominence photos (favorites, explicit hero IDs, high star ratings) claim the largest frames.
 * - Remaining photos pair portrait-with-portrait and landscape-with-landscape to minimize crop loss.
 */
function assignPhotosToFrames(
  photos: PhotoRecord[],
  framesMm: Rect[],
  heroPhotoIds: Set<string>
): PhotoRecord[] {
  if (photos.length <= 1 || framesMm.length <= 1) return photos.slice();

  const slotOrder = framesMm
    .map((r, idx) => ({ idx, area: r.w * r.h, aspect: r.w / Math.max(1, r.h) }))
    .sort((a, b) => b.area - a.area);

  const rankedPhotos = photos.slice().sort((a, b) => {
    const scoreOf = (p: PhotoRecord) =>
      (heroPhotoIds.has(p.id) ? 100 : 0) +
      (p.status === 'favorite' ? 40 : p.status === 'keep' ? 15 : 0) +
      (p.rating || 0) * 6;
    return scoreOf(b) - scoreOf(a);
  });

  const pool = rankedPhotos.slice();
  const result = new Array<PhotoRecord>(framesMm.length);

  for (let s = 0; s < slotOrder.length; s++) {
    const slot = slotOrder[s];
    if (!pool.length) break;
    let bestIdx = 0;
    let bestCost = Infinity;

    // For largest hero slot, strongly favor top-ranked hero photo while still rejecting extreme crop mismatch
    const searchLimit = s === 0 && (heroPhotoIds.has(pool[0].id) || pool[0].status === 'favorite') ? Math.min(pool.length, 3) : pool.length;
    for (let i = 0; i < searchLimit; i++) {
      const p = pool[i];
      const loss = computeCropLoss(p.aspectRatio, slot.aspect);
      const orientMismatch = (p.aspectRatio >= 1) !== (slot.aspect >= 1) ? 0.22 : 0;
      const rankPenalty = i * 0.015;
      const cost = loss + orientMismatch + rankPenalty;
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }
    result[slot.idx] = pool.splice(bestIdx, 1)[0];
  }

  return result.filter(Boolean);
}

function densitySpacing(config: ProjectConfig, density: LayoutDensity, overrideMargin?: number, overrideGap?: number) {
  const baseM = overrideMargin ?? config.defaultMarginMm ?? 14;
  const baseG = overrideGap ?? config.defaultGapMm ?? 4;
  if (density === 'spacious') return { margin: Math.max(12, baseM * 1.35), gap: Math.max(5, baseG * 1.5) };
  if (density === 'dense') return { margin: Math.max(4, baseM * 0.55), gap: Math.max(2, baseG * 0.65) };
  return { margin: baseM, gap: baseG };
}

function matchesStyle(cat: PresetCategory, style: LayoutStylePreference): number {
  if (style === 'balanced') return 4;
  if (style === 'hero') return cat === 'hero' ? 14 : cat === 'editorial' ? 8 : 0;
  if (style === 'editorial') return cat === 'editorial' ? 14 : cat === 'asymmetrical' ? 8 : 0;
  if (style === 'minimal') return cat === 'editorial' || cat === 'symmetrical' ? 10 : 0;
  if (style === 'mosaic') return cat === 'mosaic' ? 14 : cat === 'symmetrical' ? 6 : 0;
  if (style === 'panoramic') return cat === 'panoramic' ? 15 : 0;
  if (style === 'full-bleed') return cat === 'hero' || cat === 'panoramic' ? 12 : 4;
  return 0;
}

/**
 * Rank all matching layout presets (1–20 photos) for a photo group.
 * Guarantees rich visual diversity, full-spread canvas utilization, and hero hierarchy.
 */
export function rankSmartLayouts(
  photos: PhotoRecord[],
  config: ProjectConfig,
  opts: SmartLayoutOptions = {}
): SmartLayoutCandidate[] {
  const count = Math.max(1, Math.min(20, photos.length));
  const style = opts.style || 'balanced';
  const density = opts.density || 'balanced';
  const cropTolerance = opts.cropTolerance ?? 0.38;
  const gutterSafe = opts.gutterSafe ?? true;
  const heroSet = new Set(opts.heroPhotoIds || []);
  const recentSet = new Set((opts.recentPresetIds || []).slice(-4));
  const recentCats = opts.recentCategories || [];
  const lastTwoCats = recentCats.slice(-2);
  const usedCatCounts = new Map<PresetCategory, number>();
  for (const c of recentCats) usedCatCounts.set(c, (usedCatCounts.get(c) || 0) + 1);

  const { margin, gap } = densitySpacing(config, density, opts.marginMm, opts.gapMm);
  const fullBleed = opts.fullBleedHero && count === 1 && !gutterSafe;
  const container: Rect = fullBleed
    ? { x: 0, y: 0, w: config.trimWidthMm, h: config.trimHeightMm }
    : { x: margin, y: margin, w: Math.max(20, config.trimWidthMm - margin * 2), h: Math.max(20, config.trimHeightMm - margin * 2) };

  const allPresets = [...(opts.extraPresets || []), ...LAYOUT_PRESETS];
  const ratioClass = classifyCanvasRatio(config.trimWidthMm, config.trimHeightMm);
  const halfW = config.trimWidthMm / 2;
  const gHalf = (config.gutterWidthMm || 0) / 2;

  /**
   * Ensure page-split frames clear the physical gutter safely even on narrow spreads
   * (e.g. 24×8 in) or generous gutter widths (e.g. 20 mm).
   */
  const enforceStrictPageBounds = (frames: Rect[]): { frames: Rect[]; crossed: boolean } => {
    if (!gutterSafe) return { frames, crossed: false };
    const safeGap = Math.max(1, gHalf + 1);
    const out: Rect[] = [];
    let crossed = false;
    for (const fr of frames) {
      const cx = fr.x + fr.w / 2;
      const onLeft = cx < halfW;
      const touchesGutter = fr.x < halfW + gHalf && fr.x + fr.w > halfW - gHalf;
      if (!touchesGutter) {
        out.push(fr);
        continue;
      }
      // Only nudge single-sided frames whose center is decisively inside one page (never split panoramic spans)
      const ratioOver = onLeft
        ? (fr.x + fr.w - (halfW - gHalf)) / Math.max(1, fr.w)
        : ((halfW + gHalf) - fr.x) / Math.max(1, fr.w);
      if (ratioOver <= 0.14 && fr.w < config.trimWidthMm * 0.54) {
        if (onLeft) {
          const nw = Math.max(8, halfW - safeGap - fr.x);
          out.push({ ...fr, w: Number(nw.toFixed(2)) });
        } else {
          const nx = halfW + safeGap;
          const nw = Math.max(8, fr.x + fr.w - nx);
          out.push({ ...fr, x: Number(nx.toFixed(2)), w: Number(nw.toFixed(2)) });
        }
      } else {
        crossed = true;
        out.push(fr);
      }
    }
    return { frames: out, crossed };
  };

  // ─── Strict Hard-Constraint Filtering BEFORE aesthetic ranking ────────────
  // 1. Exclude intentional single-sided presets from ordinary multi-photo spreads
  // 2. When gutterSafe (Strict Page 1/2) is enabled, exclude ALL presets with frames crossing the center gutter!
  const hasFrameCrossingCenter = (p: LayoutPreset) => {
    const raw = computePresetFramesMm(p, container, fullBleed ? 0 : gap);
    return enforceStrictPageBounds(raw).crossed;
  };

  const compatiblePool = allPresets
    .filter((p) => !p.intentionalSingleSided)
    .filter((p) => p.supportedRatios.includes(ratioClass));
  const strictSafeExact = gutterSafe && count > 1
    ? compatiblePool.filter((p) => p.photoCount === count && !hasFrameCrossingCenter(p))
    : [];
  const strictSafeAny = gutterSafe && count > 1 && !strictSafeExact.length
    ? allPresets.filter((p) => !p.intentionalSingleSided && p.photoCount === count && !hasFrameCrossingCenter(p))
    : [];
  const exactPool = compatiblePool.filter((p) => p.photoCount === count);
  const pool = strictSafeExact.length
    ? strictSafeExact
    : strictSafeAny.length
    ? strictSafeAny
    : exactPool.length
    ? exactPool
    : allPresets.filter((p) => !p.intentionalSingleSided && p.photoCount === count).length
    ? allPresets.filter((p) => !p.intentionalSingleSided && p.photoCount === count)
    : allPresets.filter((p) => p.photoCount >= count).slice(0, 8);

  const candidates: SmartLayoutCandidate[] = pool.map((preset) => {
    const rawFrames = computePresetFramesMm(preset, container, fullBleed ? 0 : gap);
    const { frames: framesMm } = enforceStrictPageBounds(rawFrames);
    const ordered = assignPhotosToFrames(photos, framesMm, heroSet);

    let cropSum = 0;
    let maxCrop = 0;
    let gutterCrossings = 0;
    let unsafeGutterCrossings = 0;
    let dpiPenalty = 0;
    let totalFrameArea = 0;

    framesMm.forEach((fr, i) => {
      totalFrameArea += fr.w * fr.h;
      const p = ordered[i];
      if (!p) return;
      const frameAspect = fr.w / Math.max(1, fr.h);
      const loss = computeCropLoss(p.aspectRatio, frameAspect);
      cropSum += loss;
      if (loss > maxCrop) maxCrop = loss;

      // Check gutter crossing for BOTH 1-photo AND multi-photo spreads!
      if (fr.x < halfW + gHalf && fr.x + fr.w > halfW - gHalf) {
        gutterCrossings += 1;
        const safePanoHero =
          !gutterSafe &&
          count === 1 &&
          Boolean(preset.allowGutterCross) &&
          p.aspectRatio >= 1.55 &&
          fr.w >= config.trimWidthMm * 0.68;
        if (!safePanoHero) unsafeGutterCrossings += 1;
      }

      const effDpi = p.widthPx / Math.max(0.2, fr.w / 25.4);
      if (effDpi < 180) dpiPenalty += 8;
    });

    const cropLossAvg = ordered.length ? cropSum / ordered.length : 0;
    const fillRatio = Math.min(1, totalFrameArea / Math.max(1, config.trimWidthMm * config.trimHeightMm));

    // Check left/right balance to prevent accidentally empty pages
    const hasLeft = framesMm.some((fr) => fr.x < halfW - 2);
    const hasRight = framesMm.some((fr) => fr.x + fr.w > halfW + 2);
    const hasEmptySide = count > 1 && (!hasLeft || !hasRight);

    let score = 70;
    score += fillRatio * 24;
    score -= Math.max(0, cropLossAvg - cropTolerance * 0.4) * 60;
    if (maxCrop > 0.48) score -= 28; // Strongly reject head-slicing extreme strips!
    score += matchesStyle(preset.category, style);
    if (gutterSafe) score -= unsafeGutterCrossings * 22;
    score -= dpiPenalty;

    // Hard validity cap: critical failures can never beat valid candidates
    const hasCritical = hasEmptySide || maxCrop > 0.56 || (gutterSafe && unsafeGutterCrossings > 0);
    if (hasCritical) score = Math.min(score, 49);

    // Diversity balancing: avoid repeats and reward under-used composition families across the album
    if (recentSet.has(preset.id)) score -= 32;
    if (lastTwoCats.length >= 2 && lastTwoCats[0] === preset.category && lastTwoCats[1] === preset.category) {
      score -= 26;
    } else if (lastTwoCats.length >= 1 && lastTwoCats[lastTwoCats.length - 1] === preset.category) {
      score -= 10;
    }
    const famUses = usedCatCounts.get(preset.category) || 0;
    if (recentCats.length > 0 && famUses === 0) score += 8;
    else score -= famUses * 2.5;

    const elements: FreePhotoElement[] = framesMm.map((fr, i) => {
      const p = ordered[i];
      const frameAspect = fr.w / Math.max(1, fr.h);
      const loss = p ? computeCropLoss(p.aspectRatio, frameAspect) : 0;
      // Progressive subject-safe fallback: if even best compatible frame exceeds 42% crop loss, switch to Fit!
      const autoFitMode = loss > 0.42 ? ('fit' as const) : ('fill' as const);
      return {
        id: makeId('el'),
        kind: 'photo',
        photoId: p?.id ?? null,
        slotIndex: i,
        x: fr.x,
        y: fr.y,
        w: fr.w,
        h: fr.h,
        rotation: 0,
        borderWidthMm: 0,
        borderColor: '#FFFFFF',
        cornerRadiusMm: 0,
        crop: null,
        cropZoom: 1,
        cropPanX: 0,
        cropPanY: p && autoFitMode === 'fill' ? getSafeDefaultCropPanY(p.aspectRatio, frameAspect) : 0,
        fitMode: autoFitMode,
        opacity: 1,
        visible: true,
      };
    });

    const conflictReasons: string[] = [];
    if (gutterSafe && unsafeGutterCrossings > 0) conflictReasons.push(`${unsafeGutterCrossings} frame(s) cross the center gutter`);
    if (hasEmptySide) conflictReasons.push('leaves one page empty');
    if (maxCrop > 0.56) conflictReasons.push(`max crop loss ${Math.round(maxCrop * 100)}% (auto-switched to Fit)`);

    return {
      preset,
      score: Number(Math.max(0, Math.min(100, score)).toFixed(1)),
      cropLossAvg: Number(cropLossAvg.toFixed(3)),
      gutterCrossings: unsafeGutterCrossings,
      fillRatio: Number(fillRatio.toFixed(3)),
      orderedPhotos: ordered,
      framesMm,
      elements,
      constraintsSatisfied: !hasCritical,
      conflictReason: conflictReasons.length ? conflictReasons.join('; ') : undefined,
    };
  });

  return candidates.sort((a, b) => {
    if (a.constraintsSatisfied !== b.constraintsSatisfied) return a.constraintsSatisfied ? -1 : 1;
    return b.score - a.score;
  });
}

/** Pick the single best layout while preserving album-wide diversity */
export function selectBestSmartLayout(
  photos: PhotoRecord[],
  config: ProjectConfig,
  opts: SmartLayoutOptions = {}
): SmartLayoutCandidate | null {
  const ranked = rankSmartLayouts(photos, config, opts);
  return ranked[0] || null;
}
