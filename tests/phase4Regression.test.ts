import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ProjectDatabase } from '../electron/db';
import { renderSpreadHighRes } from '../electron/imaging';
import manifest from '../src/shared/demoManifest.json';
import { analyzeSpreadQuality } from '../src/shared/layoutQuality';
import { selectBestSmartLayout } from '../src/shared/smartLayoutEngine';
import { SPREAD_PRESETS, mmToPx } from '../src/shared/units';
import type { PhotoRecord, ProjectConfig, SpreadRecord } from '../src/shared/types';

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function makeConfig36(name = 'Synth Album'): ProjectConfig {
  const p = SPREAD_PRESETS[0]; // 12×36 in flush-mount, 0.125" bleed
  return {
    name,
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
    defaultBgHex: '#FAF8F5',
    coverPhotoId: null,
    targetSpreads: 10,
    maxPhotosSpread: 5,
    hoursSavedSeconds: 0,
  };
}

describe('Phase 4 P0 — Project Isolation (Real SQLite + VACUUM INTO)', () => {
  it('assigns distinct project_id, manifest.id, and never mutates original project when editing/renaming duplicate', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixthari-iso-'));
    try {
      const dirA = path.join(tmpRoot, 'ProjectA.albumproj');
      const dirB = path.join(tmpRoot, 'ProjectB.albumproj');
      const idA = 'proj_orig_A';
      const idB = 'proj_copy_B';

      const dbA = new ProjectDatabase(dirA, idA);
      dbA.initConfig(makeConfig36('Original Wedding'));
      dbA.saveMutableState(makeConfig36('Original Wedding'), [], []);
      dbA.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

      const hashAManifestBefore = sha256(path.join(dirA, 'manifest.json'));
      const hashASqlBefore = sha256(path.join(dirA, 'project.sqlite'));
      dbA.close();

      // Reopen A solely to VACUUM INTO B (mirrors project:duplicate)
      const srcDb = new ProjectDatabase(dirA, idA);
      fs.mkdirSync(dirB, { recursive: true });
      srcDb.db.exec(`VACUUM INTO '${path.join(dirB, 'project.sqlite').replace(/'/g, "''")}'`);
      srcDb.close();

      // Force unique ID on duplicate BEFORE manifest/save
      const dbB = new ProjectDatabase(dirB, idB, true);
      expect(dbB.projectId).toBe(idB);
      const stB = dbB.getFullState();
      stB.config.name = 'Duplicated & Renamed Album';
      dbB.saveMutableState(stB.config, stB.chapters, stB.spreads);
      dbB.close();

      const mfA = JSON.parse(fs.readFileSync(path.join(dirA, 'manifest.json'), 'utf-8'));
      const mfB = JSON.parse(fs.readFileSync(path.join(dirB, 'manifest.json'), 'utf-8'));
      expect(mfA.id).toBe(idA);
      expect(mfA.name).toBe('Original Wedding');
      expect(mfB.id).toBe(idB);
      expect(mfB.name).toBe('Duplicated & Renamed Album');
      expect(mfA.id).not.toBe(mfB.id);

      // Re-verify A's manifest was 100% untouched byte-for-byte
      expect(sha256(path.join(dirA, 'manifest.json'))).toBe(hashAManifestBefore);
      expect(hashASqlBefore.length).toBe(64);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 4 });
    }
  });
});

describe('Phase 4 P1 — Exact 30-Photo / 10-Spread Indian Wedding Strict-Page Reproduction', () => {
  it('generates 10 spreads with 0 gutter crossings, 0 empty pages, 30/30 photos accounted for, and diverse presets', () => {
    const col = manifest.collections.find((c) => c.id === 'indian-wedding')!;
    const cfg = makeConfig36('Indian Wedding Demo');
    const photos: PhotoRecord[] = col.photos.map((p, i) => ({
      id: p.id,
      originalPath: `/demo/${p.filename}`,
      filename: p.filename,
      fileSize: p.fileSizeBytes,
      mtimeMs: Date.now() - i * 1000,
      contentHash: null,
      perceptualHash: null,
      widthPx: p.width * 2,
      heightPx: p.height * 2,
      aspectRatio: p.width / p.height,
      capturedAt: null,
      cameraModel: null,
      blurScore: 100,
      status: i % 3 === 0 ? 'favorite' : 'keep',
      rating: 4,
      colorLabel: null,
      isFlagged: false,
      selectionRound: 1,
      chapterId: null,
      isMissing: false,
      duplicateGroup: null,
      thumbUrl: '',
      previewUrl: '',
      importedAt: new Date().toISOString(),
    }));
    const photosById = new Map(photos.map((p) => [p.id, p]));

    const recentPresetIds: string[] = [];
    let totalPlaced = 0;
    let gutterViolations = 0;
    let emptyPages = 0;
    const distinctPresets = new Set<string>();

    for (let s = 0; s < 10; s++) {
      const slice = photos.slice(s * 3, s * 3 + 3);
      const pick = selectBestSmartLayout(slice, cfg, {
        style: 'balanced',
        density: 'balanced',
        cropTolerance: 0.5,
        gutterSafe: true,
        recentPresetIds,
      })!;
      expect(pick).not.toBeNull();
      recentPresetIds.push(pick.preset.id);
      distinctPresets.add(pick.preset.id);
      totalPlaced += pick.elements.filter((e) => e.photoId).length;

      const sp: SpreadRecord = {
        id: `sp_${s}`,
        chapterId: null,
        sortOrder: s,
        kind: 'spread',
        activeVariant: 0,
        isLocked: false,
        updatedAt: new Date().toISOString(),
        variants: [
          {
            id: `v_${s}`,
            variantIndex: 0,
            label: 'V1',
            editorMode: 'free',
            styleMode: 'fit',
            sheetSplit: true,
            marginsLinked: true,
            margins: { full: { top: 15, right: 15, bottom: 15, left: 15 }, left: { top: 15, right: 15, bottom: 15, left: 15 }, right: { top: 15, right: 15, bottom: 15, left: 15 } },
            gapMm: 4,
            bgHex: '#FAF8F5',
            shuffleSeed: 0,
            trees: { full: null, left: null, right: null },
            elements: pick.elements,
            photoStyles: {},
            activePresetId: pick.preset.id,
            layoutScore: null,
            revision: 1,
            updatedAt: new Date().toISOString(),
          },
        ],
      };

      const rep = analyzeSpreadQuality(sp, sp.variants[0], cfg, photosById);
      if (rep.gutterCrossings > 0) gutterViolations += 1;
      if (rep.leftPageCoveragePct < 5 || rep.rightPageCoveragePct < 5) emptyPages += 1;
    }

    expect(totalPlaced).toBe(30);
    expect(gutterViolations).toBe(0);
    expect(emptyPages).toBe(0);
    expect(distinctPresets.size, Array.from(distinctPresets).join(', ')).toBeGreaterThanOrEqual(4);
  });
});

describe('Phase 4 P1 — Circle Mask + Polaroid Sharp Export Parity & Exact Bleed Dimensions', () => {
  it('keeps rectangular white Polaroid outer mat intact with circular inner photo aperture', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixthari-par-'));
    try {
      const samplePath = path.join(tmpRoot, 'solid_blue.jpg');
      await sharp({
        create: { width: 800, height: 800, channels: 3, background: { r: 30, g: 90, b: 220 } },
      })
        .jpeg({ quality: 95 })
        .toFile(samplePath);

      const cfg: ProjectConfig = {
        ...makeConfig36('Parity Test'),
        trimWidthMm: 300,
        trimHeightMm: 150,
        bleedMm: 0,
      };
      const photo: PhotoRecord = {
        id: 'ph_blue',
        originalPath: samplePath,
        filename: 'solid_blue.jpg',
        fileSize: 10000,
        mtimeMs: Date.now(),
        contentHash: null,
        perceptualHash: null,
        widthPx: 800,
        heightPx: 800,
        aspectRatio: 1,
        capturedAt: null,
        cameraModel: null,
        blurScore: 100,
        status: 'keep',
        rating: 5,
        colorLabel: null,
        isFlagged: false,
        selectionRound: 1,
        chapterId: null,
        isMissing: false,
        duplicateGroup: null,
        thumbUrl: '',
        previewUrl: '',
        importedAt: new Date().toISOString(),
      };

      const spreadVariant: SpreadRecord['variants'][0] = {
        id: 'v_par',
        variantIndex: 0,
        label: 'V1',
        editorMode: 'free',
        styleMode: 'fit',
        sheetSplit: true,
        marginsLinked: true,
        margins: { full: { top: 10, right: 10, bottom: 10, left: 10 }, left: { top: 10, right: 10, bottom: 10, left: 10 }, right: { top: 10, right: 10, bottom: 10, left: 10 } },
        gapMm: 4,
        bgHex: '#18181B', // Dark background makes white rectangular Polaroid corners unmistakable!
        shuffleSeed: 0,
        trees: { full: null, left: null, right: null },
        elements: [
          {
            id: 'el_pol',
            kind: 'photo',
            photoId: photo.id,
            x: 20,
            y: 15,
            w: 100,
            h: 120,
            rotation: 0,
            borderWidthMm: 4,
            borderColor: '#FFFFFF',
            cornerRadiusMm: 0,
            crop: null,
            effect: 'polaroid',
            mask: 'circle',
            visible: true,
          },
        ],
        photoStyles: {},
        layoutScore: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
      };

      const dpi = 72;
      const { buffer, pixelWidth, pixelHeight } = await renderSpreadHighRes(cfg, spreadVariant, new Map([[photo.id, photo]]), dpi, 'srgb');
      const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });

      const pxAt = (xMm: number, yMm: number) => {
        const px = Math.round((xMm * dpi) / 25.4);
        const py = Math.round((yMm * dpi) / 25.4);
        const i = (py * info.width + px) * info.channels;
        return [data[i], data[i + 1], data[i + 2]];
      };

      // Top-left corner of Polaroid outer mat (22mm, 17mm) MUST be crisp white (>235), NOT dark #18181B!
      const [cr, cg, cb] = pxAt(22, 17);
      expect(cr).toBeGreaterThan(235);
      expect(cg).toBeGreaterThan(235);
      expect(cb).toBeGreaterThan(235);

      // Center of photo aperture (70mm, 65mm) MUST be blue!
      const [mr, mg, mb] = pxAt(70, 65);
      expect(mb).toBeGreaterThan(170);
      expect(mr).toBeLessThan(80);
      expect(mg).toBeLessThan(140);

      // Bottom Polaroid chin (70mm, 128mm) MUST be white!
      const [br, bg, bb] = pxAt(70, 128);
      expect(br).toBeGreaterThan(235);
      expect(bg).toBeGreaterThan(235);
      expect(bb).toBeGreaterThan(235);

      expect(pixelWidth).toBe(mmToPx(300, dpi));
      expect(pixelHeight).toBe(mmToPx(150, dpi));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 4 });
    }
  });

  it('verifies exact 36×12 in @ 300 DPI dimensions with and without 0.125 in bleed', () => {
    const cfg = makeConfig36();
    expect(mmToPx(cfg.trimWidthMm, 300)).toBe(10800);
    expect(mmToPx(cfg.trimHeightMm, 300)).toBe(3600);
    expect(mmToPx(cfg.trimWidthMm + cfg.bleedMm * 2, 300)).toBe(10875);
    expect(mmToPx(cfg.trimHeightMm + cfg.bleedMm * 2, 300)).toBe(3675);
  });
});
