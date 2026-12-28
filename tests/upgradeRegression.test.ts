import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ProjectDatabase } from '../electron/db';
import {
  getAssetCacheKey,
  getDemoCollectionStatuses,
  resolveVerifiedCachedAsset,
} from '../electron/demoService';
import { renderSpreadHighRes } from '../electron/imaging';
import {
  analyzeSpreadQuality,
  computeVisiblePhotoRect,
  findSafeInsertionRect,
  getMaskVisibleAreaFactor,
  getRotatedElementBounds,
} from '../src/shared/layoutQuality';
import { selectBestSmartLayout } from '../src/shared/smartLayoutEngine';
import { SPREAD_PRESETS, mmToPx } from '../src/shared/units';
import type { DemoManifest, DemoPhotoAsset } from '../src/shared/demoTypes';
import type { PhotoRecord, PresetCategory, ProjectConfig, SpreadRecord } from '../src/shared/types';

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function makeConfig(widthIn = 36, heightIn = 12, name = 'Synth Album'): ProjectConfig {
  return {
    name,
    status: 'editing',
    unit: 'in',
    presetName: `${widthIn}x${heightIn}`,
    trimWidthMm: widthIn * 25.4,
    trimHeightMm: heightIn * 25.4,
    bleedMm: 0.125 * 25.4,
    gutterWidthMm: 12.7,
    safeMarginMm: 12.7,
    defaultDpi: 300,
    defaultColorIcc: 'srgb',
    defaultStyleMode: 'fit',
    defaultMarginMm: 12.7,
    defaultGapMm: 4,
    defaultBgHex: '#FAF8F5',
    coverPhotoId: null,
    targetSpreads: 10,
    maxPhotosSpread: 5,
    hoursSavedSeconds: 0,
  };
}

function makeSynthPhotos(count: number): PhotoRecord[] {
  const aspects = [1.5, 0.667, 1.333, 1.0, 1.778, 0.75, 1.5, 0.8, 1.5, 1.333];
  return Array.from({ length: count }, (_, i) => {
    const ar = aspects[i % aspects.length];
    const widthPx = ar >= 1 ? 4000 : Math.round(4000 * ar);
    const heightPx = ar >= 1 ? Math.round(4000 / ar) : 4000;
    return {
      id: `synth_${String(i + 1).padStart(3, '0')}`,
      originalPath: `/synth/${i + 1}.jpg`,
      filename: `synth_${String(i + 1).padStart(3, '0')}.jpg`,
      fileSize: 500000,
      mtimeMs: Date.now() - (count - i) * 60000,
      contentHash: null,
      perceptualHash: null,
      widthPx,
      heightPx,
      aspectRatio: ar,
      capturedAt: new Date(Date.now() - (count - i) * 60000).toISOString(),
      cameraModel: 'SynthCam',
      blurScore: 120,
      status: i % 3 === 0 ? 'favorite' : 'keep',
      rating: i % 3 === 0 ? 5 : 4,
      colorLabel: null,
      isFlagged: i % 3 === 0,
      selectionRound: 1,
      chapterId: `ch_${Math.floor((i / Math.max(1, count)) * 4)}`,
      isMissing: false,
      duplicateGroup: null,
      thumbUrl: '',
      previewUrl: '',
      importedAt: new Date().toISOString(),
    };
  });
}

function makeSpread(id: string, elements: SpreadRecord['variants'][0]['elements'], presetId: string | null = null): SpreadRecord {
  const now = new Date().toISOString();
  return {
    id,
    chapterId: null,
    sortOrder: 0,
    kind: 'spread',
    activeVariant: 0,
    isLocked: false,
    updatedAt: now,
    variants: [
      {
        id: `v_${id}`,
        variantIndex: 0,
        label: 'V1',
        editorMode: 'free',
        styleMode: 'fit',
        sheetSplit: true,
        marginsLinked: true,
        margins: {
          full: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
          left: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
          right: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
        },
        gapMm: 4,
        bgHex: '#FAF8F5',
        shuffleSeed: 0,
        trees: { full: null, left: null, right: null },
        elements,
        photoStyles: {},
        activePresetId: presetId,
        layoutScore: null,
        revision: 1,
        updatedAt: now,
      },
    ],
  };
}

describe('Phase A — Atomic Persistence, Rollback Recovery & Integrity', () => {
  it('handles identical display names, atomic manifest revisioning, rollback on failed save, missing media refs & rolling backups', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixthari-pa-'));
    try {
      const dirA = path.join(tmpRoot, 'A.albumproj');
      const dirB = path.join(tmpRoot, 'B.albumproj');
      const cfg = makeConfig(36, 12, 'Shared Display Name');

      const dbA = new ProjectDatabase(dirA, 'id_A');
      dbA.initConfig(cfg);
      const res1 = dbA.saveMutableState(cfg, [], [makeSpread('sp_a1', [])]);
      expect(res1.revision).toBe(1);
      dbA.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      const mfAHashBefore = sha256File(path.join(dirA, 'manifest.json'));
      const backup1 = dbA.saveRollingRecoveryBackup(2);
      expect(backup1 && fs.existsSync(backup1)).toBe(true);
      dbA.close();

      // Reopen A solely to duplicate into B with IDENTICAL display name
      const src = new ProjectDatabase(dirA, 'id_A');
      fs.mkdirSync(dirB, { recursive: true });
      src.db.exec(`VACUUM INTO '${path.join(dirB, 'project.sqlite').replace(/'/g, "''")}'`);
      src.close();

      const dbB = new ProjectDatabase(dirB, 'id_B', true);
      expect(dbB.projectId).toBe('id_B');

      // Trigger missing media ref detection cleanly
      const badSpread = makeSpread('sp_b1', [
        {
          id: 'el_missing',
          kind: 'photo',
          photoId: 'ghost_photo_id',
          x: 10,
          y: 10,
          w: 100,
          h: 80,
          rotation: 0,
          borderWidthMm: 0,
          borderColor: '#fff',
          cornerRadiusMm: 0,
          crop: null,
        },
      ]);
      const resB = dbB.saveMutableState({ ...cfg, name: 'Shared Display Name' }, [], [badSpread]);
      expect(resB.missingMediaRefs).toContain('ghost_photo_id');

      // Verify SQLite ROLLBACK on interrupted/failing save leaves previous complete revision intact
      const integrityBefore = dbB.verifyIntegrity();
      expect(integrityBefore.missingMediaRefs).toContain('ghost_photo_id');
      expect(integrityBefore.sqliteIntegrity).toBe('ok');

      // Simulate error mid-transaction using a failing trigger on spreads
      dbB.db.exec(`CREATE TRIGGER fail_spreads BEFORE INSERT ON spreads BEGIN SELECT RAISE(ABORT, 'simulated disk error'); END;`);
      expect(() => dbB.saveMutableState({ ...cfg, name: 'Corrupted Half Save' }, [], [makeSpread('sp_new', [])])).toThrow();
      dbB.db.exec(`DROP TRIGGER fail_spreads;`);

      // Reopen B: previous complete version must be intact, NOT 'Corrupted Half Save'
      dbB.close();
      const reopenedB = new ProjectDatabase(dirB, 'id_B');
      expect(reopenedB.getConfig().name).toBe('Shared Display Name');
      expect(reopenedB.getFullState().spreads[0]?.id).toBe('sp_b1');
      reopenedB.close();

      // Confirm no leftover .tmp files in either project directory
      expect(fs.readdirSync(dirA).some((f) => f.endsWith('.tmp'))).toBe(false);
      expect(fs.readdirSync(dirB).some((f) => f.endsWith('.tmp'))).toBe(false);

      // Original A manifest hash completely unchanged
      expect(sha256File(path.join(dirA, 'manifest.json'))).toBe(mfAHashBefore);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 4 });
    }
  });
});

describe('Phase B — Demo Asset Provenance & Content-Addressed Cache Integrity', () => {
  it('detects stale filename collisions, uses content-addressed keys, rejects missing attribution & verifies offline cache', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixthari-pb-'));
    try {
      const colDir = path.join(tmpRoot, 'indian-wedding');
      fs.mkdirSync(colDir, { recursive: true });

      const contentOld = Buffer.alloc(2048, 0x41);
      const contentNew = Buffer.alloc(2048, 0x42);
      const sha1Old = crypto.createHash('sha1').update(contentOld).digest('hex');
      const sha1New = crypto.createHash('sha1').update(contentNew).digest('hex');

      // Legacy sequential file holding OLD bytes
      const legacyPath = path.join(colDir, 'indian-wedding_02.jpg');
      fs.writeFileSync(legacyPath, contentOld);

      const assetNewOrder: DemoPhotoAsset = {
        id: 'indian-wedding_02',
        filename: 'indian-wedding_02.jpg',
        title: 'Different Title After Reorder',
        url: 'https://upload.wikimedia.org/example-new.jpg',
        sourceUrl: 'https://commons.wikimedia.org/wiki/File:New.jpg',
        photographer: 'Test Photographer',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
        width: 1600,
        height: 1200,
        orientation: 'landscape',
        fileSizeBytes: contentNew.byteLength,
        sha1: sha1New,
      };

      const assetOldMatch: DemoPhotoAsset = {
        ...assetNewOrder,
        id: 'indian-wedding_01',
        title: 'Original Verified Photo',
        sha1: sha1Old,
      };

      const assetNoHash: DemoPhotoAsset = { ...assetNewOrder, id: 'no-hash', sha1: null };
      const assetNoAttr: DemoPhotoAsset = { ...assetNewOrder, id: 'no-attr', photographer: '' };

      // Keys are content-addressed, never solely sequential filenames
      expect(getAssetCacheKey(assetNewOrder)).toBe(`sha1_${sha1New}.jpg`);
      expect(getAssetCacheKey(assetNewOrder)).not.toBe(getAssetCacheKey(assetOldMatch));

      // Stale filename collision MUST be detected as mismatch and legacy file preserved
      const mismatch = resolveVerifiedCachedAsset(colDir, assetNewOrder);
      expect(mismatch.status).toBe('mismatch');
      expect(fs.existsSync(legacyPath)).toBe(true);

      // Matching legacy file migrates cleanly to content-addressed cache for offline use
      const okLegacy = resolveVerifiedCachedAsset(colDir, assetOldMatch);
      expect(okLegacy.status).toBe('verified');
      if (okLegacy.status === 'verified') {
        expect(okLegacy.migratedFromLegacy).toBe(true);
        expect(fs.existsSync(path.join(colDir, `sha1_${sha1Old}.jpg`))).toBe(true);
      }

      // Missing SHA-1 or missing attribution MUST be marked unverified
      expect(resolveVerifiedCachedAsset(colDir, assetNoHash).status).toBe('unverified');
      expect(resolveVerifiedCachedAsset(colDir, assetNoAttr).status).toBe('unverified');

      // Status summary reports verified/mismatch/unverified honestly
      const synthManifest: DemoManifest = {
        schemaVersion: 2,
        generatedAt: new Date().toISOString(),
        hostingNote: 'synthetic',
        collections: [
          {
            id: 'indian-wedding',
            name: 'Synth',
            description: '',
            coverUrl: 'https://example.com/c.jpg',
            photoCount: 3,
            estimatedSizeBytes: 6144,
            source: 'synthetic',
            photos: [assetOldMatch, assetNewOrder, assetNoHash],
          },
        ],
      };
      const [st] = getDemoCollectionStatuses(tmpRoot, synthManifest);
      expect(st.cachedCount).toBe(1);
      expect(st.mismatchCount).toBe(1);
      expect(st.unverifiedCount).toBe(1);
      expect(st.isCached).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 4 });
    }
  });
});

describe('Phase C — Constraint-Driven Generation, Coverage Metrics & Scale Tests', () => {
  it('generates 30-photo / 10-spread strict-page album with 0 gutter violations, 0 invalid spreads & ≥4 composition families', () => {
    const cfg = makeConfig(36, 12);
    const photos = makeSynthPhotos(30);
    const photosById = new Map(photos.map((p) => [p.id, p]));
    const recentPresetIds: string[] = [];
    const recentCategories: PresetCategory[] = [];
    const families = new Set<PresetCategory>();
    let maxConsecutiveSameFamily = 1;
    let curRun = 1;

    let placed = 0;
    let gutterViolations = 0;
    let emptyPages = 0;
    let invalidSpreads = 0;

    for (let s = 0; s < 10; s++) {
      const slice = photos.slice(s * 3, s * 3 + 3);
      const pick = selectBestSmartLayout(slice, cfg, {
        style: 'balanced',
        density: 'balanced',
        cropTolerance: 0.5,
        gutterSafe: true,
        recentPresetIds,
        recentCategories,
      })!;
      expect(pick).not.toBeNull();
      expect(pick.constraintsSatisfied).toBe(true);
      if (s > 0 && recentCategories[s - 1] === pick.preset.category) {
        curRun += 1;
        maxConsecutiveSameFamily = Math.max(maxConsecutiveSameFamily, curRun);
      } else {
        curRun = 1;
      }
      recentPresetIds.push(pick.preset.id);
      recentCategories.push(pick.preset.category);
      families.add(pick.preset.category);
      placed += pick.elements.filter((e) => e.photoId).length;

      const sp = makeSpread(`sp_${s}`, pick.elements, pick.preset.id);
      const rep = analyzeSpreadQuality(sp, sp.variants[0], cfg, photosById);
      if (rep.gutterCrossings > 0) gutterViolations += 1;
      if (rep.leftPageCoveragePct < 5 || rep.rightPageCoveragePct < 5) emptyPages += 1;
      if (rep.status === 'invalid') invalidSpreads += 1;
    }

    expect(placed).toBe(30);
    expect(gutterViolations).toBe(0);
    expect(emptyPages).toBe(0);
    expect(invalidSpreads).toBe(0);
    expect(families.size, `Families used: ${Array.from(families).join(', ')}`).toBeGreaterThanOrEqual(4);
    expect(maxConsecutiveSameFamily).toBeLessThanOrEqual(2);
  });

  it('maintains 0 unsafe gutter crossings for 2–10 photos across 36×12, 30×12, 24×12, and 24×8 in', () => {
    const sizes: Array<[number, number]> = [
      [36, 12],
      [30, 12],
      [24, 12],
      [24, 8],
    ];
    for (const [w, h] of sizes) {
      const cfg = makeConfig(w, h);
      for (let count = 2; count <= 10; count++) {
        const photos = makeSynthPhotos(count);
        const pick = selectBestSmartLayout(photos, cfg, { gutterSafe: true, style: 'balanced' })!;
        expect(pick, `${w}x${h} count=${count}`).not.toBeNull();
        expect(pick.gutterCrossings, `${w}x${h} count=${count} preset=${pick.preset.id}`).toBe(0);
      }
    }
  });

  it('distinguishes visible photographic area from outer frame bounds (masks, Polaroid chin, Fit letterboxing, rotation)', () => {
    const cfg = makeConfig(36, 12);
    const widePhoto = { ...makeSynthPhotos(1)[0], aspectRatio: 2.0 };
    const squareRect = { x: 20, y: 20, w: 100, h: 100 };

    // Circle inside square loses ~21.5% corner area
    const circleRatio = getMaskVisibleAreaFactor('circle', 100, 100);
    expect(circleRatio).toBeCloseTo(Math.PI / 4, 2);

    // Polaroid + Fit letterboxing reduces visible photo area significantly below frame bounds
    const polFit = computeVisiblePhotoRect(
      {
        id: 'el_pf',
        kind: 'photo',
        photoId: widePhoto.id,
        ...squareRect,
        rotation: 0,
        borderWidthMm: 4,
        borderColor: '#FFFFFF',
        cornerRadiusMm: 0,
        crop: null,
        fitMode: 'fit',
        effect: 'polaroid',
        mask: 'circle',
      },
      widePhoto
    );
    expect(polFit.rect.h).toBeLessThan(squareRect.h * 0.55);
    expect(polFit.areaFactor).toBeLessThan(0.8);

    const sp = makeSpread('sp_cov', [
      {
        id: 'el_pf',
        kind: 'photo',
        photoId: widePhoto.id,
        ...squareRect,
        rotation: 0,
        borderWidthMm: 4,
        borderColor: '#FFFFFF',
        cornerRadiusMm: 0,
        crop: null,
        fitMode: 'fit',
        effect: 'polaroid',
        mask: 'circle',
      },
    ]);
    const rep = analyzeSpreadQuality(sp, sp.variants[0], cfg, new Map([[widePhoto.id, widePhoto]]));
    expect(rep.totalCoveragePct).toBeLessThan(rep.frameCoveragePct);

    // Rotated element crossing gutter is caught by rotated bounding check
    const rotB = getRotatedElementBounds({ x: cfg.trimWidthMm / 2 - 110, y: 20, w: 100, h: 100, rotation: 30 });
    expect(rotB.x + rotB.w).toBeGreaterThan(cfg.trimWidthMm / 2 - cfg.gutterWidthMm / 2);
  });

  it('scales cleanly on 50, 100, and 500-photo synthetic albums with bounded generation time', () => {
    const cfg = makeConfig(36, 12);
    for (const total of [50, 100, 500]) {
      const t0 = performance.now();
      const photos = makeSynthPhotos(total);
      const perSpread = 5;
      const spreads = Math.ceil(total / perSpread);
      let placed = 0;
      let gutterBad = 0;
      for (let i = 0; i < spreads; i++) {
        const slice = photos.slice(i * perSpread, (i + 1) * perSpread);
        const pick = selectBestSmartLayout(slice, cfg, { gutterSafe: true, style: 'balanced' })!;
        placed += pick.elements.filter((e) => e.photoId).length;
        gutterBad += pick.gutterCrossings;
      }
      const ms = performance.now() - t0;
      expect(placed).toBe(total);
      expect(gutterBad).toBe(0);
      expect(ms).toBeLessThan(5000);
    }
  });
});

describe('Phase F — Rotated Photo/Shadow & Tamil/English Text Export Parity', () => {
  it('centers rotated Polaroid prints & renders English + Tamil text overlays cleanly via Sharp', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixthari-pf-'));
    try {
      const imgPath = path.join(tmpRoot, 'red.jpg');
      await sharp({
        create: { width: 600, height: 600, channels: 3, background: { r: 220, g: 40, b: 40 } },
      })
        .jpeg({ quality: 95 })
        .toFile(imgPath);

      const cfg: ProjectConfig = { ...makeConfig(12, 6), bleedMm: 0 };
      const photo: PhotoRecord = { ...makeSynthPhotos(1)[0], id: 'ph_red', originalPath: imgPath, widthPx: 600, heightPx: 600, aspectRatio: 1 };
      const sp = makeSpread('sp_rot', [
        {
          id: 'el_rot',
          kind: 'photo',
          photoId: photo.id,
          x: 40,
          y: 30,
          w: 80,
          h: 95,
          rotation: 25,
          borderWidthMm: 4,
          borderColor: '#FFFFFF',
          cornerRadiusMm: 0,
          crop: null,
          effect: 'polaroid',
          mask: 'circle',
          shadow: { enabled: true, color: '#000000', blurMm: 5, offsetXMm: 2, offsetYMm: 3, opacity: 0.45 },
        },
        {
          id: 'txt_bi',
          kind: 'text',
          text: 'Wedding · திருமணம்',
          fontFamily: '"Nirmala UI", "Noto Sans Tamil", sans-serif',
          fontSizeMm: 10,
          fontWeight: '600',
          align: 'center',
          color: '#FFFFFF',
          textTransform: 'uppercase',
          opacity: 0.9,
          x: 170,
          y: 40,
          w: 120,
          h: 35,
          rotation: -5,
          shadow: { enabled: true, color: '#000000', blurMm: 2, offsetXMm: 1, offsetYMm: 1, opacity: 0.6 },
        },
      ]);
      sp.variants[0].bgHex = '#18181B';

      const dpi = 72;
      const { buffer, pixelWidth, pixelHeight } = await renderSpreadHighRes(cfg, sp.variants[0], new Map([[photo.id, photo]]), dpi, 'srgb');
      const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });

      // Check pixel at center of photo frame (80mm, 70mm) is bright red (rotated around its center!)
      const px = Math.round((80 * dpi) / 25.4);
      const py = Math.round((70 * dpi) / 25.4);
      const i = (py * info.width + px) * info.channels;
      expect(data[i]).toBeGreaterThan(180);
      expect(data[i + 1]).toBeLessThan(80);
      expect(pixelWidth).toBe(mmToPx(cfg.trimWidthMm, dpi));
      expect(pixelHeight).toBe(mmToPx(cfg.trimHeightMm, dpi));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 4 });
    }
  });
});

describe('Phase H — Intelligent Gutter-Safe Object Placement', () => {
  it('places newly inserted text, shapes, and decorations strictly inside active page bounds clear of the gutter', () => {
    const cfg = makeConfig(36, 12);
    const halfW = cfg.trimWidthMm / 2;
    const gHalf = cfg.gutterWidthMm / 2;
    const existing = [
      { x: 20, y: 20, w: 410, h: 160 }, // occupies top of left page
    ];
    const leftRect = findSafeInsertionRect(cfg, existing, 180, 35, { page: 'left', preferV: 'bottom' });
    expect(leftRect.x).toBeGreaterThanOrEqual(cfg.safeMarginMm);
    expect(leftRect.x + leftRect.w).toBeLessThanOrEqual(halfW - gHalf);
    expect(leftRect.y).toBeGreaterThan(180); // avoids existing top block!

    const rightRect = findSafeInsertionRect(cfg, [], 180, 35, { page: 'right', preferV: 'top' });
    expect(rightRect.x).toBeGreaterThanOrEqual(halfW + gHalf);
    expect(rightRect.x + rightRect.w).toBeLessThanOrEqual(cfg.trimWidthMm - cfg.safeMarginMm);
  });

  it('keeps SPREAD_PRESETS[0] exact 36×12 in @ 300 DPI dimensions', () => {
    const p = SPREAD_PRESETS[0];
    expect(mmToPx(p.trimWidthMm, 300)).toBe(10800);
    expect(mmToPx(p.trimHeightMm, 300)).toBe(3600);
    expect(mmToPx(p.trimWidthMm + p.bleedMm * 2, 300)).toBe(10875);
    expect(mmToPx(p.trimHeightMm + p.bleedMm * 2, 300)).toBe(3675);
  });
});
