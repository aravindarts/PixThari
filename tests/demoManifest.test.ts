import { describe, expect, it } from 'vitest';
import manifest from '../src/shared/demoManifest.json';
import { buildReadyMadeDemoSpreads } from '../src/shared/demoSpreadBuilder';
import { SPREAD_PRESETS } from '../src/shared/units';
import type { PhotoRecord, ProjectConfig } from '../src/shared/types';

describe('Demo Asset Manifest Integrity', () => {
  it('contains all 6 required collections with exact photo counts', () => {
    const expected: Record<string, number> = {
      'indian-wedding': 30,
      'classic-wedding': 30,
      'travel-memories': 25,
      'family-moments': 20,
      'celebrations': 20,
      'photography-portfolio': 25,
    };
    expect(manifest.collections).toHaveLength(6);
    for (const col of manifest.collections) {
      expect(expected[col.id], `Unexpected collection ${col.id}`).toBeDefined();
      expect(col.photoCount).toBe(expected[col.id]);
      expect(col.photos).toHaveLength(expected[col.id]);
      expect(col.coverUrl.startsWith('https://')).toBe(true);
    }
  });

  it('includes portrait and landscape photos with verified open-license attribution', () => {
    const licRe = /^(cc0|public domain|pd|cc[- ]by(-[0-9.]+)?|cc[- ]by[- ]sa(-[0-9.]+)?)/i;
    for (const col of manifest.collections) {
      const landscapes = col.photos.filter((p) => p.orientation === 'landscape').length;
      const portraits = col.photos.filter((p) => p.orientation === 'portrait').length;
      expect(landscapes).toBeGreaterThan(0);
      expect(portraits).toBeGreaterThan(0);

      for (const p of col.photos) {
        expect(p.url.startsWith('https://')).toBe(true);
        expect(p.sourceUrl.startsWith('https://')).toBe(true);
        expect(p.photographer.length).toBeGreaterThan(0);
        expect(licRe.test(p.license), `Non-open license "${p.license}" on ${p.id}`).toBe(true);
        expect(p.width).toBeGreaterThanOrEqual(800);
        expect(p.height).toBeGreaterThanOrEqual(800);
      }
    }
  });

  it('builds 9 showcase spreads for Ready-made Demo Album mode', () => {
    const preset = SPREAD_PRESETS[0];
    const cfg: ProjectConfig = {
      name: 'Demo Showcase',
      status: 'editing',
      unit: 'in',
      presetName: preset.name,
      trimWidthMm: preset.trimWidthMm,
      trimHeightMm: preset.trimHeightMm,
      bleedMm: preset.bleedMm,
      gutterWidthMm: preset.gutterWidthMm,
      safeMarginMm: preset.safeMarginMm,
      defaultDpi: 300,
      defaultColorIcc: 'srgb',
      defaultStyleMode: 'fit',
      defaultMarginMm: preset.defaultMarginMm,
      defaultGapMm: preset.defaultGapMm,
      defaultBgHex: '#FAF8F5',
      coverPhotoId: null,
      targetSpreads: 9,
      maxPhotosSpread: 5,
      hoursSavedSeconds: 0,
    };
    const fakePhotos: PhotoRecord[] = Array.from({ length: 20 }, (_, i) => ({
      id: `ph_${i}`,
      originalPath: `/fake/${i}.jpg`,
      filename: `${i}.jpg`,
      fileSize: 100000,
      mtimeMs: Date.now(),
      contentHash: null,
      perceptualHash: null,
      widthPx: 2000,
      heightPx: i % 3 === 0 ? 3000 : 1333,
      aspectRatio: i % 3 === 0 ? 2 / 3 : 1.5,
      capturedAt: null,
      cameraModel: null,
      blurScore: 100,
      status: 'keep',
      rating: 4,
      colorLabel: null,
      isFlagged: false,
      selectionRound: 1,
      chapterId: 'ch_0',
      isMissing: false,
      duplicateGroup: null,
      thumbUrl: '',
      previewUrl: '',
      importedAt: new Date().toISOString(),
    }));
    const spreads = buildReadyMadeDemoSpreads('Indian Wedding', cfg, fakePhotos, ['ch_0', 'ch_1', 'ch_2', 'ch_3']);
    expect(spreads).toHaveLength(9);
    const hasEffect = spreads.some((s) => s.variants[0].elements.some((e) => e.kind === 'photo' && e.effect && e.effect !== 'none'));
    const hasMask = spreads.some((s) => s.variants[0].elements.some((e) => e.kind === 'photo' && e.mask && e.mask !== 'none'));
    const hasText = spreads.some((s) => s.variants[0].elements.some((e) => e.kind === 'text'));
    const hasGradientOrTex = spreads.some((s) => s.variants[0].background && s.variants[0].background.kind !== 'solid');
    expect(hasEffect).toBe(true);
    expect(hasMask).toBe(true);
    expect(hasText).toBe(true);
    expect(hasGradientOrTex).toBe(true);
  });
});
