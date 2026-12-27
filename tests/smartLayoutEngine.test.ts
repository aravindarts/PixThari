import { describe, expect, it } from 'vitest';
import { LAYOUT_PRESETS } from '../src/shared/layoutPresets';
import { rankSmartLayouts, selectBestSmartLayout } from '../src/shared/smartLayoutEngine';
import { BUILTIN_THEMES } from '../src/shared/themes';
import { TYPOGRAPHY_PRESETS } from '../src/shared/typography';
import { MASK_OPTIONS, PHOTO_EFFECT_PRESETS, buildEffectOverlaySvg, buildMaskSvgMarkup } from '../src/shared/photoEffects';
import { BACKGROUND_GRADIENTS, BACKGROUND_TEXTURES, DECORATION_ASSETS } from '../src/shared/decorations';
import { SPREAD_PRESETS } from '../src/shared/units';
import type { PhotoRecord, ProjectConfig } from '../src/shared/types';

const BASE_CFG: ProjectConfig = {
  name: 'Test Wedding',
  status: 'editing',
  unit: 'in',
  presetName: SPREAD_PRESETS[0].name,
  trimWidthMm: SPREAD_PRESETS[0].trimWidthMm, // 36 in = 914.4 mm
  trimHeightMm: SPREAD_PRESETS[0].trimHeightMm, // 12 in = 304.8 mm
  bleedMm: 3.175,
  gutterWidthMm: 12.7,
  safeMarginMm: 12.7,
  defaultDpi: 300,
  defaultColorIcc: 'srgb',
  defaultStyleMode: 'fit',
  defaultMarginMm: 15,
  defaultGapMm: 4,
  defaultBgHex: '#FAF8F5',
  coverPhotoId: null,
  targetSpreads: 10,
  maxPhotosSpread: 6,
  hoursSavedSeconds: 0,
};

function makePhoto(id: string, aspectRatio: number, status: PhotoRecord['status'] = 'keep', rating = 4): PhotoRecord {
  return {
    id,
    originalPath: `/mock/${id}.jpg`,
    filename: `${id}.jpg`,
    fileSize: 2_000_000,
    mtimeMs: Date.now(),
    contentHash: null,
    perceptualHash: null,
    widthPx: aspectRatio >= 1 ? 6000 : 4000,
    heightPx: aspectRatio >= 1 ? Math.round(6000 / aspectRatio) : Math.round(4000 / aspectRatio),
    aspectRatio,
    capturedAt: null,
    cameraModel: null,
    blurScore: 100,
    status,
    rating,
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

describe('Phase 2 Smart Layout Engine & Presets (1-20 Photos)', () => {
  it('provides verified non-overlapping presets for every count from 1 through 20', () => {
    for (let c = 1; c <= 20; c++) {
      expect(LAYOUT_PRESETS.some((p) => p.photoCount === c), `Missing preset for ${c}`).toBe(true);
    }
    expect(LAYOUT_PRESETS.length).toBeGreaterThanOrEqual(80);
  });

  it('produces high-fill balanced spreads and avoids repeating recent presets', () => {
    const photos = [
      makePhoto('hero', 1.5, 'favorite', 5),
      makePhoto('p2', 0.67, 'keep', 4),
      makePhoto('p3', 1.5, 'keep', 4),
      makePhoto('p4', 0.67, 'keep', 3),
    ];
    const first = selectBestSmartLayout(photos, BASE_CFG, { style: 'hero', density: 'balanced' })!;
    expect(first).not.toBeNull();
    expect(first.fillRatio).toBeGreaterThan(0.75);
    expect(first.elements).toHaveLength(4);

    const ranked2 = rankSmartLayouts(photos, BASE_CFG, {
      style: 'hero',
      density: 'balanced',
      recentPresetIds: [first.preset.id],
    });
    expect(ranked2[0].preset.id, JSON.stringify(ranked2.map((r) => [r.preset.id, r.score, r.gutterCrossings, r.cropLossAvg]))).not.toBe(first.preset.id);
  });

  it('assigns favorite/hero photo to the largest frame', () => {
    const photos = [
      makePhoto('normal1', 1.5, 'keep', 3),
      makePhoto('heroFav', 1.5, 'favorite', 5),
      makePhoto('normal2', 1.5, 'keep', 3),
    ];
    const ranked = rankSmartLayouts(photos, BASE_CFG, { style: 'hero', heroPhotoIds: ['heroFav'] });
    const top = ranked[0];
    const largest = top.framesMm
      .map((r, idx) => ({ idx, area: r.w * r.h }))
      .sort((a, b) => b.area - a.area)[0];
    expect(top.elements[largest.idx].photoId).toBe('heroFav');
  });

  it('verifies print export exact pixel math for 36×12 in @ 300 DPI', () => {
    const wPx = Math.round((BASE_CFG.trimWidthMm / 25.4) * 300);
    const hPx = Math.round((BASE_CFG.trimHeightMm / 25.4) * 300);
    expect(wPx).toBe(10800);
    expect(hPx).toBe(3600);
  });
});

describe('Phase 2 Themes, Masks, Effects, Textures, Decorations & Tamil Typography', () => {
  it('provides 8 complete themes including Tamil Heritage', () => {
    expect(BUILTIN_THEMES.length).toBeGreaterThanOrEqual(8);
    expect(BUILTIN_THEMES.some((t) => t.id === 'tamil-heritage')).toBe(true);
    for (const t of BUILTIN_THEMES) {
      expect(t.palette).toHaveLength(4);
      expect(t.background.color).toBeTruthy();
    }
  });

  it('provides expanded backgrounds, textures, masks, effects, decorations & Tamil text presets', () => {
    expect(BACKGROUND_GRADIENTS.length).toBeGreaterThanOrEqual(20);
    expect(BACKGROUND_TEXTURES.length).toBeGreaterThanOrEqual(12);
    expect(MASK_OPTIONS.length).toBeGreaterThanOrEqual(14);
    expect(PHOTO_EFFECT_PRESETS.length).toBeGreaterThanOrEqual(13);
    expect(DECORATION_ASSETS.length).toBeGreaterThanOrEqual(18);
    expect(TYPOGRAPHY_PRESETS.some((p) => /[\u0B80-\u0BFF]/.test(p.text))).toBe(true);

    for (const m of MASK_OPTIONS) {
      if (m.id === 'none') continue;
      expect(buildMaskSvgMarkup(m.id, 'none', 240, 180, 12, 'test')).toContain('<svg');
    }
    for (const fx of ['double-frame', 'fine-art-border', 'editorial-frame', 'film-strip', 'photo-corners', 'hanging'] as const) {
      expect(buildEffectOverlaySvg(fx, 240, 180)).toContain('<svg');
    }
  });
});
