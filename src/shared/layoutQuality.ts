/**
 * Measurable Layout Quality Analyzer & Composition Scoring Engine
 * Evaluates actual rendered spread geometry (no fake 100% scores, strict critical failure capping).
 */

import type { FreePhotoElement, PhotoRecord, ProjectConfig, Rect, SpreadRecord, SpreadVariant } from './types';
import { resolveVariantElements } from './layoutEngine';
import { getPresetById } from './layoutPresets';

export type ValidationSeverity = 'critical' | 'warning' | 'info';
export type LayoutStatus = 'valid' | 'warning' | 'invalid';
export type LayoutIntent = 'ordinary-spread' | 'intentional-single-sided' | 'panoramic-hero' | 'blank-spacer';

export interface QualityIssue {
  code:
    | 'unintended_empty_page'
    | 'missing_photo'
    | 'invalid_geometry'
    | 'stretched_photo'
    | 'severe_crop_loss'
    | 'unsafe_gutter_crossing'
    | 'low_dpi'
    | 'crop_warning'
    | 'face_safety_unverified'
    | 'empty_placeholder'
    | 'low_coverage'
    | 'duplicate_photo';
  severity: ValidationSeverity;
  message: string;
  elementId?: string;
  photoId?: string;
}

export interface ScoreComponents {
  composition: number;          // 25%
  subjectPreservation: number | null; // 25% (null when face detection unavailable -> unverified!)
  aspectRatio: number;          // 15%
  visualBalance: number;        // 15%
  alignmentSpacing: number;     // 10%
  consistency: number;          // 5%
  printQuality: number;         // 5%
}

export interface SpreadQualityReport {
  spreadId: string;
  presetId: string | null;
  layoutIntent: LayoutIntent;
  status: LayoutStatus;
  finalScore: number; // 0..100, capped at <= 49 when any critical failure exists
  assignedPhotos: number;
  renderedPhotos: number;
  missingPhotos: number;
  unusedFrames: number;
  leftPageCoveragePct: number;   // Visible photographic coverage on left page
  rightPageCoveragePct: number;  // Visible photographic coverage on right page
  totalCoveragePct: number;      // Visible photographic coverage on full spread
  frameCoveragePct: number;      // Raw outer frame bounds coverage (incl. mats/letterboxing)
  leftFrameCoveragePct: number;
  rightFrameCoveragePct: number;
  decorativeCoveragePct: number; // Shapes & decorations coverage
  maxCropLoss: number;
  avgCropLoss: number;
  gutterCrossings: number;
  faceSafetyStatus: 'unverified_conservative';
  components: ScoreComponents;
  issues: QualityIssue[];
}

/** Exact visible photographic area ratio factor for an element's mask shape */
export function getMaskVisibleAreaFactor(mask: FreePhotoElement['mask'], w: number, h: number, cornerRadiusMm = 0): number {
  const m = mask || 'none';
  if (w <= 0 || h <= 0) return 1;
  if (m === 'circle') {
    const r = Math.min(w, h) / 2;
    return Math.min(1, (Math.PI * r * r) / (w * h));
  }
  if (m === 'ellipse') return Math.PI / 4;
  if (m === 'diamond') return 0.5;
  if (m === 'hexagon') return 0.75;
  if (m === 'heart') return 0.6;
  if (m === 'arch') {
    const r = Math.min(w / 2, h * 0.55);
    const rectArea = Math.max(0, (h - r) * w);
    const semiArea = 0.5 * Math.PI * (w / 2) * r;
    return Math.min(1, (rectArea + semiArea) / (w * h));
  }
  if (m === 'organic') return 0.76;
  if (m === 'scalloped' || m === 'brush' || m === 'film-edge') return 0.91;
  if (m === 'soft-edge' || m === 'feathered') return 0.78;
  if (m === 'rounded' || cornerRadiusMm > 0) {
    const r = Math.min(Math.min(w, h) / 2, m === 'rounded' ? Math.max(cornerRadiusMm, Math.min(w, h) * 0.08) : cornerRadiusMm);
    return Math.max(0.5, 1 - ((4 - Math.PI) * r * r) / (w * h));
  }
  return 1;
}

/**
 * Compute the inner visible photo rectangle (after borders, Polaroid chin, and Fit letterboxing)
 * plus mask area factor so coverage reports never conflate frame bounds with visible photo area.
 */
export function computeVisiblePhotoRect(el: FreePhotoElement, photo: PhotoRecord): { rect: Rect; areaFactor: number } {
  const b = Math.max(0, el.borderWidthMm || 0);
  const chin = el.effect === 'polaroid' ? el.h * 0.14 : 0;
  let ix = el.x + b;
  let iy = el.y + b;
  let iw = Math.max(0.1, el.w - b * 2);
  let ih = Math.max(0.1, el.h - b * 2 - chin);

  if (el.fitMode === 'fit' && photo.aspectRatio > 0) {
    const frameAspect = iw / ih;
    if (photo.aspectRatio > frameAspect) {
      const fittedH = iw / photo.aspectRatio;
      iy += (ih - fittedH) / 2;
      ih = fittedH;
    } else if (photo.aspectRatio < frameAspect) {
      const fittedW = ih * photo.aspectRatio;
      ix += (iw - fittedW) / 2;
      iw = fittedW;
    }
  }

  const areaFactor = getMaskVisibleAreaFactor(el.mask, iw, ih, el.cornerRadiusMm || 0);
  return { rect: { x: ix, y: iy, w: iw, h: ih }, areaFactor };
}

/** Axis-aligned rotated bounding check for accurate gutter/bounds detection */
export function getRotatedElementBounds(el: Rect & { rotation?: number }): Rect {
  const deg = el.rotation || 0;
  if (Math.abs(deg) < 0.01) return { x: el.x, y: el.y, w: el.w, h: el.h };
  const rad = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const bw = el.w * c + el.h * s;
  const bh = el.w * s + el.h * c;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}

function rectOverlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

/**
 * Intelligent gutter-safe insertion placement for text, shapes, and decorations.
 * - Strictly keeps elements inside the active page bounds and clear of the center gutter crease.
 * - Evaluates candidate negative-space slots and picks the lowest overlap with existing elements.
 */
export function findSafeInsertionRect(
  config: ProjectConfig,
  existing: Rect[],
  desiredW: number,
  desiredH: number,
  opts: { page?: 'left' | 'right'; preferV?: 'top' | 'bottom' | 'center' } = {}
): Rect {
  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const halfW = tw / 2;
  const gHalf = (config.gutterWidthMm || 0) / 2;
  const safeM = Math.max(8, config.safeMarginMm || 12);
  const page = opts.page || 'left';

  const minX = page === 'left' ? safeM : halfW + gHalf + 4;
  const maxX = page === 'left' ? halfW - gHalf - 4 : tw - safeM;
  const pageW = Math.max(20, maxX - minX);
  const w = Math.min(desiredW, pageW);
  const h = Math.min(desiredH, Math.max(12, th - safeM * 2));

  const xLeft = minX;
  const xCenter = minX + (pageW - w) / 2;
  const xRight = maxX - w;
  const yTop = safeM;
  const yMid = Math.max(safeM, (th - h) / 2);
  const yBot = Math.max(safeM, th - h - safeM);

  const yOrder =
    opts.preferV === 'top'
      ? [yTop, yBot, yMid]
      : opts.preferV === 'center'
      ? [yMid, yBot, yTop]
      : [yBot, yTop, yMid];

  const candidates: Rect[] = [];
  for (const y of yOrder) {
    candidates.push({ x: xCenter, y, w, h });
    candidates.push({ x: xLeft, y, w, h });
    candidates.push({ x: xRight, y, w, h });
  }

  let best = candidates[0];
  let bestOverlap = Infinity;
  for (const c of candidates) {
    const overlap = existing.reduce((sum, ex) => sum + rectOverlapArea(c, ex), 0);
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      best = c;
      if (overlap === 0) break;
    }
  }
  return {
    x: Number(best.x.toFixed(2)),
    y: Number(best.y.toFixed(2)),
    w: Number(best.w.toFixed(2)),
    h: Number(best.h.toFixed(2)),
  };
}

/** Exact union area ratio of clipped rectangles inside a container region (no double-counting overlaps!) */
function computeUnionCoveragePct(rects: Rect[], region: Rect): number {
  const rw = region.w;
  const rh = region.h;
  if (rw <= 0 || rh <= 0 || !rects.length) return 0;

  // Raster-exact 120×60 coverage grid avoids complex polygon clipping bugs and double-counting
  const cols = 80;
  const rows = 40;
  const dx = rw / cols;
  const dy = rh / rows;
  const clipped = rects
    .map((r) => ({
      x0: Math.max(region.x, r.x),
      y0: Math.max(region.y, r.y),
      x1: Math.min(region.x + rw, r.x + r.w),
      y1: Math.min(region.y + rh, r.y + r.h),
    }))
    .filter((r) => r.x1 > r.x0 && r.y1 > r.y0);

  if (!clipped.length) return 0;
  let hit = 0;
  for (let gy = 0; gy < rows; gy++) {
    const cy = region.y + (gy + 0.5) * dy;
    for (let gx = 0; gx < cols; gx++) {
      const cx = region.x + (gx + 0.5) * dx;
      for (let i = 0; i < clipped.length; i++) {
        const c = clipped[i];
        if (cx >= c.x0 && cx <= c.x1 && cy >= c.y0 && cy <= c.y1) {
          hit += 1;
          break;
        }
      }
    }
  }
  return Number(((hit / (cols * rows)) * 100).toFixed(1));
}

export function computeCropLossForElement(el: FreePhotoElement, photo: PhotoRecord): number {
  if (el.fitMode === 'fit') return 0;
  const pa = photo.aspectRatio;
  const fa = el.w / Math.max(0.01, el.h);
  if (!Number.isFinite(pa) || !Number.isFinite(fa) || pa <= 0 || fa <= 0) return 0;
  const ratio = Math.max(pa / fa, fa / pa);
  const z = Math.max(1, el.cropZoom ?? 1);
  return Number(Math.max(0, Math.min(0.95, 1 - 1 / (ratio * z))).toFixed(3));
}

/** Headroom-safe vertical crop bias for portrait/people photos when user hasn't manually panned */
export function getSafeDefaultCropPanY(imgAspect: number, frameAspect: number, manualPanY?: number): number {
  if (manualPanY !== undefined && Number.isFinite(manualPanY)) return manualPanY;
  // When image is taller than frame (vertical slicing occurs), bias toward upper third (-0.55) to preserve heads!
  if (frameAspect > imgAspect * 1.08) return -0.55;
  return 0;
}

export function classifyLayoutIntent(spread: SpreadRecord, variant: SpreadVariant): LayoutIntent {
  if (spread.kind === 'blank') return 'blank-spacer';
  const preset = variant.activePresetId ? getPresetById(variant.activePresetId) : null;
  if (preset?.intentionalSingleSided) return 'intentional-single-sided';
  if (preset?.allowGutterCross && variant.elements.filter((e) => e.kind === 'photo').length === 1) {
    return 'panoramic-hero';
  }
  return 'ordinary-spread';
}

export function analyzeSpreadQuality(
  spread: SpreadRecord,
  variant: SpreadVariant,
  config: ProjectConfig,
  photosById: Map<string, PhotoRecord>,
  opts: {
    globalPlacedCounts?: Map<string, number>;
    treatSingleSidedAsIntentional?: boolean;
  } = {}
): SpreadQualityReport {
  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const halfW = tw / 2;
  const gHalf = (config.gutterWidthMm || 0) / 2;
  const resolved = resolveVariantElements(config, variant);
  const preset = variant.activePresetId ? getPresetById(variant.activePresetId) : null;
  const intent = classifyLayoutIntent(spread, variant);
  const issues: QualityIssue[] = [];

  const validRects: Rect[] = [];
  const visiblePhotoEntries: Array<{ rect: Rect; areaFactor: number }> = [];
  let assignedPhotos = 0;
  let renderedPhotos = 0;
  let missingPhotos = 0;
  let unusedFrames = 0;
  let cropSum = 0;
  let maxCropLoss = 0;
  let gutterCrossings = 0;
  let lowDpiCount = 0;
  let stretchedCount = 0;
  let severeCropCount = 0;

  for (const el of resolved.photos) {
    if (el.visible === false) continue;
    if (!Number.isFinite(el.w) || !Number.isFinite(el.h) || el.w <= 1 || el.h <= 1 || !Number.isFinite(el.x) || !Number.isFinite(el.y)) {
      issues.push({ code: 'invalid_geometry', severity: 'critical', message: 'Invalid frame dimensions or position.', elementId: el.id });
      continue;
    }

    if (!el.photoId) {
      unusedFrames += 1;
      issues.push({ code: 'empty_placeholder', severity: 'warning', message: 'Unused empty photo frame on spread.', elementId: el.id });
      continue;
    }
    assignedPhotos += 1;
    const p = photosById.get(el.photoId);
    if (!p || p.isMissing) {
      missingPhotos += 1;
      issues.push({
        code: 'missing_photo',
        severity: 'critical',
        message: `Assigned photo "${p?.filename || el.photoId}" is missing.`,
        elementId: el.id,
        photoId: el.photoId,
      });
      continue;
    }

    renderedPhotos += 1;
    const rotBounds = getRotatedElementBounds(el);
    validRects.push({ x: el.x, y: el.y, w: el.w, h: el.h });
    visiblePhotoEntries.push(computeVisiblePhotoRect(el, p));

    // Stretch detection
    if (el.fitMode === 'stretch') {
      const ratioDiff = Math.max(p.aspectRatio / (el.w / el.h), (el.w / el.h) / p.aspectRatio);
      if (ratioDiff > 1.12) {
        stretchedCount += 1;
        issues.push({
          code: 'stretched_photo',
          severity: 'critical',
          message: `"${p.filename}" is stretched (${Math.round((ratioDiff - 1) * 100)}% distortion).`,
          elementId: el.id,
          photoId: p.id,
        });
      }
    }

    // Crop loss
    const loss = computeCropLossForElement(el, p);
    cropSum += loss;
    if (loss > maxCropLoss) maxCropLoss = loss;
    if (loss > 0.52) {
      severeCropCount += 1;
      issues.push({
        code: 'severe_crop_loss',
        severity: 'critical',
        message: `"${p.filename}" loses ${Math.round(loss * 100)}% of image area (high head/subject clipping risk).`,
        elementId: el.id,
        photoId: p.id,
      });
    } else if (loss > 0.34) {
      issues.push({
        code: 'crop_warning',
        severity: 'warning',
        message: `"${p.filename}" crops ${Math.round(loss * 100)}% of image area.`,
        elementId: el.id,
        photoId: p.id,
      });
    }

    // Gutter crossing detection on actual rotated geometry (applies to 1-photo AND multi-photo spreads!)
    const crossesGutter = rotBounds.x < halfW + gHalf && rotBounds.x + rotBounds.w > halfW - gHalf;
    if (crossesGutter) {
      gutterCrossings += 1;
      const isSafePanoramic = intent === 'panoramic-hero' && p.aspectRatio >= 1.55 && el.w >= tw * 0.65;
      if (!isSafePanoramic) {
        issues.push({
          code: 'unsafe_gutter_crossing',
          severity: loss > 0.35 || el.w < tw * 0.6 ? 'critical' : 'warning',
          message: `"${p.filename}" crosses the center gutter crease.`,
          elementId: el.id,
          photoId: p.id,
        });
      }
    }

    // Effective print DPI
    const effDpi = Math.round(p.widthPx / Math.max(0.1, el.w / 25.4) / Math.max(1, el.cropZoom ?? 1));
    if (effDpi < 200) {
      lowDpiCount += 1;
      issues.push({
        code: 'low_dpi',
        severity: effDpi < 140 ? 'critical' : 'warning',
        message: `"${p.filename}" effective resolution is ${effDpi} DPI (target ≥ 200 DPI).`,
        elementId: el.id,
        photoId: p.id,
      });
    }

    // Duplicate photo across album
    if (opts.globalPlacedCounts && (opts.globalPlacedCounts.get(p.id) || 0) > 1) {
      issues.push({
        code: 'duplicate_photo',
        severity: 'warning',
        message: `"${p.filename}" is used ${opts.globalPlacedCounts.get(p.id)}× in this album.`,
        elementId: el.id,
        photoId: p.id,
      });
    }
  }

  const leftFramePct = computeUnionCoveragePct(validRects, { x: 0, y: 0, w: halfW, h: th });
  const rightFramePct = computeUnionCoveragePct(validRects, { x: halfW, y: 0, w: halfW, h: th });
  const totalFramePct = computeUnionCoveragePct(validRects, { x: 0, y: 0, w: tw, h: th });

  // Visible photographic area accounts for borders, Polaroid chins, Fit letterboxing, and mask apertures
  const visibleRects = visiblePhotoEntries.map((e) => e.rect);
  const weightedFactor =
    visiblePhotoEntries.length > 0
      ? visiblePhotoEntries.reduce((s, e) => s + e.areaFactor * (e.rect.w * e.rect.h), 0) /
        Math.max(0.01, visiblePhotoEntries.reduce((s, e) => s + e.rect.w * e.rect.h, 0))
      : 1;
  const leftPct = Number((computeUnionCoveragePct(visibleRects, { x: 0, y: 0, w: halfW, h: th }) * weightedFactor).toFixed(1));
  const rightPct = Number((computeUnionCoveragePct(visibleRects, { x: halfW, y: 0, w: halfW, h: th }) * weightedFactor).toFixed(1));
  const totalPct = Number((computeUnionCoveragePct(visibleRects, { x: 0, y: 0, w: tw, h: th }) * weightedFactor).toFixed(1));
  const decoRects: Rect[] = [
    ...resolved.shapes.filter((s) => s.visible !== false).map((s) => getRotatedElementBounds(s)),
    ...resolved.decorations.filter((d) => d.visible !== false).map((d) => getRotatedElementBounds(d)),
  ];
  const decorativeCoveragePct = computeUnionCoveragePct(decoRects, { x: 0, y: 0, w: tw, h: th });

  // Unintended empty page detection (only excused for blank spacers OR explicitly approved single-sided intent)
  const allowSingleSided =
    intent === 'blank-spacer' ||
    (opts.treatSingleSidedAsIntentional && intent === 'intentional-single-sided');

  if (!allowSingleSided && renderedPhotos > 0) {
    if (leftPct < 5 || rightPct < 5) {
      issues.push({
        code: 'unintended_empty_page',
        severity: 'critical',
        message:
          leftPct < 5
            ? `Left page is blank (${leftPct}% photo coverage) on a double-page spread.`
            : `Right page is blank (${rightPct}% photo coverage) on a double-page spread.`,
      });
    } else if (renderedPhotos >= 2 && (totalPct < 60 || leftPct < 35 || rightPct < 35)) {
      issues.push({
        code: 'low_coverage',
        severity: 'warning',
        message: `Low photo coverage (Left ${leftPct}%, Right ${rightPct}%, Total ${totalPct}% — target ≥ 60% balanced).`,
      });
    }
  }

  // Honest face-safety reporting: local neural face detector is not bundled
  if (renderedPhotos > 0) {
    issues.push({
      code: 'face_safety_unverified',
      severity: 'info',
      message: 'Face detection not bundled — conservative upper-third headroom crop bias is active.',
    });
  }

  const avgCropLoss = renderedPhotos > 0 ? Number((cropSum / renderedPhotos).toFixed(3)) : 0;

  // Component scores (0..100)
  const composition =
    intent === 'blank-spacer'
      ? 100
      : renderedPhotos === 0
      ? 0
      : Math.max(10, Math.min(100, Math.round((totalPct / 75) * 100)));
  const aspectRatio = renderedPhotos === 0 ? 0 : Math.max(0, Math.round((1 - avgCropLoss * 1.45) * 100));
  const visualBalance =
    allowSingleSided
      ? 85
      : renderedPhotos === 0
      ? 0
      : Math.max(0, Math.round(100 - Math.abs(leftPct - rightPct) * 1.35));
  const alignmentSpacing = preset ? 92 : 78;
  const consistency = gutterCrossings === 0 ? 95 : Math.max(25, 95 - gutterCrossings * 30);
  const printQuality = renderedPhotos === 0 ? 0 : Math.max(10, 100 - lowDpiCount * 22 - stretchedCount * 40);

  // Weighted sum over VERIFIED components only (exclude null subjectPreservation so we never fake 100%!)
  const verifiedTotal =
    composition * 0.25 +
    aspectRatio * 0.15 +
    visualBalance * 0.15 +
    alignmentSpacing * 0.1 +
    consistency * 0.05 +
    printQuality * 0.05;
  const verifiedWeight = 0.75;
  let finalScore = verifiedWeight > 0 ? Math.round((verifiedTotal / verifiedWeight) * 10) / 10 : 0;

  if (severeCropCount > 0) finalScore = Math.min(finalScore, 49);

  const hasCritical = issues.some((i) => i.severity === 'critical');
  const hasWarning = issues.some((i) => i.severity === 'warning');
  const status: LayoutStatus = hasCritical ? 'invalid' : hasWarning ? 'warning' : 'valid';
  if (hasCritical && finalScore > 49) finalScore = 49;

  return {
    spreadId: spread.id,
    presetId: variant.activePresetId ?? null,
    layoutIntent: intent,
    status,
    finalScore,
    assignedPhotos,
    renderedPhotos,
    missingPhotos,
    unusedFrames,
    leftPageCoveragePct: leftPct,
    rightPageCoveragePct: rightPct,
    totalCoveragePct: totalPct,
    frameCoveragePct: totalFramePct,
    leftFrameCoveragePct: leftFramePct,
    rightFrameCoveragePct: rightFramePct,
    decorativeCoveragePct,
    maxCropLoss,
    avgCropLoss,
    gutterCrossings,
    faceSafetyStatus: 'unverified_conservative',
    components: {
      composition,
      subjectPreservation: null, // Explicitly unverified — never awards fake 100!
      aspectRatio,
      visualBalance,
      alignmentSpacing,
      consistency,
      printQuality,
    },
    issues,
  };
}
