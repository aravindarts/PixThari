import { describe, expect, it } from 'vitest';
import {
  analyzeSpreadQuality,
  getSafeDefaultCropPanY,
} from '../src/shared/layoutQuality';
import { computePresetFramesMm, getPresetById } from '../src/shared/layoutPresets';
import { selectBestSmartLayout } from '../src/shared/smartLayoutEngine';
import { SPREAD_PRESETS } from '../src/shared/units';
import type { PhotoRecord, ProjectConfig, SpreadRecord } from '../src/shared/types';

function makeCfg(presetId: string): ProjectConfig {
  const p = SPREAD_PRESETS.find((x) => x.id === presetId) || SPREAD_PRESETS[0];
  return {
    name: 'Regression Test',
    status: 'editing',
    unit: 'in',
    presetName: p.name,
    trimWidthMm: p.trimWidthMm,
    trimHeightMm: p.trimHeightMm,
    bleedMm: p.bleedMm,
    gutterWidthMm: p.gutterWidthMm,
    safeMarginMm: p.safeMarginMm,
    defaultDpi: 300,
    defaultColorIcc: 'srgb',
    defaultStyleMode: 'fit',
    defaultMarginMm: p.defaultMarginMm,
    defaultGapMm: p.defaultGapMm,
    defaultBgHex: '#FFFFFF',
    coverPhotoId: null,
    targetSpreads: 20,
    maxPhotosSpread: 6,
    hoursSavedSeconds: 0,
  };
}

function makePhoto(id: string, aspectRatio: number, widthPx = 4800, status: PhotoRecord['status'] = 'keep'): PhotoRecord {
  return {
    id,
    originalPath: `/test/${id}.jpg`,
    filename: `${id}.jpg`,
    fileSize: 2_000_000,
    mtimeMs: Date.now(),
    contentHash: null,
    perceptualHash: null,
    widthPx,
    heightPx: Math.round(widthPx / aspectRatio),
    aspectRatio,
    capturedAt: null,
    cameraModel: null,
    blurScore: 120,
    status,
    rating: status === 'favorite' ? 5 : 4,
    colorLabel: null,
    isFlagged: status === 'favorite',
    selectionRound: 1,
    chapterId: null,
    isMissing: false,
    duplicateGroup: null,
    thumbUrl: '',
    previewUrl: '',
    importedAt: new Date().toISOString(),
  };
}

function buildSpreadFromPreset(cfg: ProjectConfig, presetId: string, photos: PhotoRecord[]): SpreadRecord {
  const preset = getPresetById(presetId)!;
  const m = cfg.defaultMarginMm;
  const rects = computePresetFramesMm(preset, { x: m, y: m, w: cfg.trimWidthMm - m * 2, h: cfg.trimHeightMm - m * 2 }, cfg.defaultGapMm);
  return {
    id: `sp_${presetId}`,
    chapterId: null,
    sortOrder: 0,
    kind: 'spread',
    activeVariant: 0,
    isLocked: false,
    updatedAt: new Date().toISOString(),
    variants: [
      {
        id: `var_${presetId}`,
        variantIndex: 0,
        label: 'V1',
        editorMode: 'free',
        styleMode: 'fit',
        sheetSplit: true,
        marginsLinked: true,
        margins: { full: { top: m, right: m, bottom: m, left: m }, left: { top: m, right: m, bottom: m, left: m }, right: { top: m, right: m, bottom: m, left: m } },
        gapMm: cfg.defaultGapMm,
        bgHex: '#FFFFFF',
        shuffleSeed: 0,
        trees: { full: null, left: null, right: null },
        elements: rects.map((r, i) => ({
          id: `el_${i}`,
          kind: 'photo',
          photoId: photos[i]?.id ?? null,
          slotIndex: i,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          rotation: 0,
          borderWidthMm: 0,
          borderColor: '#FFFFFF',
          cornerRadiusMm: 0,
          crop: null,
        })),
        photoStyles: {},
        activePresetId: presetId,
        layoutScore: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

describe('Spot-Check Reproduction & Quality Validator (36×12 in)', () => {
  const cfg36 = makeCfg('flush-12x36');

  it('catches Spread 12 (Left Page Feature) & Spread 15 (Right Page Feature) as invalid unintended empty pages', () => {
    const p = makePhoto('group1', 1.5);
    const map = new Map([[p.id, p]]);
    const s12 = buildSpreadFromPreset(cfg36, '1-left-page', [p]);
    const s15 = buildSpreadFromPreset(cfg36, '1-right-page', [p]);

    const r12 = analyzeSpreadQuality(s12, s12.variants[0], cfg36, map);
    expect(r12.status).toBe('invalid');
    expect(r12.finalScore).toBeLessThanOrEqual(49);
    expect(r12.rightPageCoveragePct).toBe(0);
    expect(r12.issues.some((i) => i.code === 'unintended_empty_page')).toBe(true);

    const r15 = analyzeSpreadQuality(s15, s15.variants[0], cfg36, map);
    expect(r15.status).toBe('invalid');
    expect(r15.finalScore).toBeLessThanOrEqual(49);
    expect(r15.leftPageCoveragePct).toBe(0);

    // When explicitly treated as intentional single-sided editorial layout, it is valid!
    const r12Int = analyzeSpreadQuality(s12, s12.variants[0], cfg36, map, { treatSingleSidedAsIntentional: true });
    expect(r12Int.issues.some((i) => i.code === 'unintended_empty_page')).toBe(false);
  });

  it('catches Spread 13 (Editorial Portrait across gutter) as unsafe gutter crossing', () => {
    const p = makePhoto('group_wide', 1.5);
    const s13 = buildSpreadFromPreset(cfg36, '1-tall-editorial', [p]);
    const r13 = analyzeSpreadQuality(s13, s13.variants[0], cfg36, new Map([[p.id, p]]));
    expect(r13.status).toBe('invalid');
    expect(r13.finalScore).toBeLessThanOrEqual(49);
    expect(r13.issues.some((i) => i.code === 'unsafe_gutter_crossing')).toBe(true);
    expect(r13.components.subjectPreservation).toBeNull(); // honest unverified face safety!
  });

  it('catches Spread 14 (Hero Left + 3 Stack extreme portrait-slicing strips) as critical failure', () => {
    const photos = [
      makePhoto('hero', 1.5, 6000, 'favorite'),
      makePhoto('port1', 0.67, 4000),
      makePhoto('port2', 0.67, 4000),
      makePhoto('port3', 0.67, 4000),
    ];
    const s14 = buildSpreadFromPreset(cfg36, '4-hero-left-col', photos);
    const r14 = analyzeSpreadQuality(s14, s14.variants[0], cfg36, new Map(photos.map((x) => [x.id, x])));
    expect(r14.status).toBe('invalid');
    expect(r14.finalScore).toBeLessThanOrEqual(49);
    expect(r14.issues.some((i) => i.code === 'severe_crop_loss')).toBe(true);
  });

  it('ensures automatic selection never picks single-sided blank-page or tall-center-gutter presets on 36×12', () => {
    const singleGroup = [makePhoto('g1', 1.5)];
    const pick = selectBestSmartLayout(singleGroup, cfg36, { style: 'balanced', gutterSafe: true })!;
    expect(pick.preset.id).not.toBe('1-left-page');
    expect(pick.preset.id).not.toBe('1-right-page');
    expect(pick.preset.id).not.toBe('1-tall-editorial');
  });

  it('applies headroom-safe upper-third bias (-0.55) when vertically cropping portraits unless manually panned', () => {
    expect(getSafeDefaultCropPanY(0.67, 2.5, undefined)).toBe(-0.55);
    expect(getSafeDefaultCropPanY(0.67, 2.5, 0.25)).toBe(0.25); // respects user manual pan!
    expect(getSafeDefaultCropPanY(1.5, 1.5, undefined)).toBe(0);
  });
});

describe('Full Regression Matrix: 1-10 Photos × 4 Spread Sizes + Failure Scenarios', () => {
  const sizes = ['flush-12x36', 'flush-12x30', 'flush-12x24', 'flush-8x24'];

  it('generates valid layouts for counts 1..10 across all 4 standard album dimensions', () => {
    for (const sizeId of sizes) {
      const cfg = makeCfg(sizeId);
      for (let n = 1; n <= 10; n++) {
        const photos = Array.from({ length: n }, (_, i) => makePhoto(`p_${i}`, i % 3 === 0 ? 0.67 : 1.5));
        const pick = selectBestSmartLayout(photos, cfg, { style: 'balanced', gutterSafe: true });
        expect(pick, `No layout for ${n} photos on ${sizeId}`).not.toBeNull();
        expect(pick!.elements.length).toBeGreaterThanOrEqual(n);
      }
    }
  });

  it('detects missing photos, stretched photos, low DPI, and invalid geometry', () => {
    const cfg = makeCfg('flush-12x36');
    const lowRes = makePhoto('tiny', 1.5, 600);
    const sp = buildSpreadFromPreset(cfg, '2-split-50', [lowRes]);
    const el0 = sp.variants[0].elements[0];
    const el1 = sp.variants[0].elements[1];
    if (el0.kind === 'photo') {
      el0.fitMode = 'stretch';
      el0.w = 500;
      el0.h = 120;
    }
    if (el1.kind === 'photo') {
      el1.photoId = 'does_not_exist';
    }

    const rep = analyzeSpreadQuality(sp, sp.variants[0], cfg, new Map([[lowRes.id, lowRes]]));
    expect(rep.status).toBe('invalid');
    expect(rep.finalScore).toBeLessThanOrEqual(49);
    expect(rep.issues.some((i) => i.code === 'missing_photo')).toBe(true);
    expect(rep.issues.some((i) => i.code === 'stretched_photo')).toBe(true);
    expect(rep.issues.some((i) => i.code === 'low_dpi')).toBe(true);
  });

  it('benchmarks smart layout generation for 50, 100, and 500 photo albums', () => {
    const cfg = makeCfg('flush-12x36');
    for (const total of [50, 100, 500]) {
      const photos = Array.from({ length: total }, (_, i) => makePhoto(`b_${i}`, i % 3 === 0 ? 0.67 : 1.5));
      const t0 = performance.now();
      let spreadsBuilt = 0;
      for (let i = 0; i < photos.length; i += 4) {
        const chunk = photos.slice(i, i + 4);
        const pick = selectBestSmartLayout(chunk, cfg, { style: 'balanced', gutterSafe: true });
        if (pick) spreadsBuilt += 1;
      }
      const ms = performance.now() - t0;
      expect(spreadsBuilt).toBe(Math.ceil(total / 4));
      expect(ms).toBeLessThan(2500);
    }
  });
});
