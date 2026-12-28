/**
 * Electron Main Process (Secure, Local-First, Zero Cloud)
 * - contextIsolation: true, sandbox: true, nodeIntegration: false
 * - Custom media:// protocol serving cached WebP thumbnails/previews safely
 * - Built-in node:sqlite (.albumproj folders)
 * - Sharp native image pipeline + pdf-lib export
 * - zod-validated IPC router
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import JSZip from 'jszip';
import { ProjectDatabase, type RegistryEntry } from './db';
import { convertBufferFormat, detectDuplicateGroups, ingestImageFile, renderSpreadHighRes, splitSpreadBufferToPages } from './imaging';
import { buildPrintPdf } from './pdfExport';
import { importPsdAsSpreadElements } from './psdImport';
import { buildOfflineProofingBundle } from './proofingExport';
import {
  cancelActiveDemoDownload,
  clearDemoCache,
  downloadDemoCollection,
  getCollectionById,
  getDemoCollectionStatuses,
  getDemoManifest,
} from './demoService';
import { buildReadyMadeDemoSpreads } from '../src/shared/demoSpreadBuilder';
import { CHAPTER_COLORS, SPREAD_PRESETS, makeId, mmToPx, parseSpreadRange } from '../src/shared/units';
import { getPlacedPhotoIds, resolveVariantElements } from '../src/shared/layoutEngine';
import { analyzeSpreadQuality } from '../src/shared/layoutQuality';
import { parseCustomPresetsJson } from '../src/shared/layoutPresets';
import { sanitizeSvgMarkup } from '../src/shared/decorations';
import type {
  CustomPresetRecord,
  ExportOptions,
  ExportValidationResult,
  ProjectConfig,
  ProjectSummary,
  ProofCommentRecord,
  SavedStyleRecord,
  SpreadRecord,
} from '../src/shared/types';

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let mainWindow: BrowserWindow | null = null;
const openDbs = new Map<string, ProjectDatabase>();
let importCancelRequested = false;
let exportCancelRequested = false;

function projectsRoot(): string {
  const dir = path.join(app.getPath('documents'), 'PixThari Projects');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function demoProjectsRoot(): string {
  const dir = path.join(app.getPath('documents'), 'PixThari Demo Projects');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function demoCacheRoot(): string {
  const dir = path.join(app.getPath('userData'), 'demo-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function registryPath(): string {
  const newPath = path.join(app.getPath('userData'), 'pixthari-registry.json');
  const legacyPath = path.join(app.getPath('userData'), 'projects-registry.json');
  // Preserve existing saved projects seamlessly across rebrand
  if (!fs.existsSync(newPath) && fs.existsSync(legacyPath)) {
    try {
      fs.copyFileSync(legacyPath, newPath);
    } catch {
      return legacyPath;
    }
  }
  return newPath;
}

function readRegistry(): RegistryEntry[] {
  try {
    const raw = fs.readFileSync(registryPath(), 'utf-8');
    return (JSON.parse(raw) as RegistryEntry[]).filter((e) => fs.existsSync(path.join(e.folderPath, 'project.sqlite')));
  } catch {
    return [];
  }
}

function writeRegistry(entries: RegistryEntry[]): void {
  const target = registryPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmpPath = `${target}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(entries, null, 2), 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, target);
}

function getDb(projectId: string): ProjectDatabase {
  const cached = openDbs.get(projectId);
  if (cached) return cached;
  const entry = readRegistry().find((e) => e.id === projectId);
  if (!entry) throw new Error(`Project not found: ${projectId}`);
  const db = new ProjectDatabase(entry.folderPath, projectId);
  openDbs.set(projectId, db);
  return db;
}

function summarize(entry: RegistryEntry): ProjectSummary | null {
  try {
    const mf = JSON.parse(fs.readFileSync(path.join(entry.folderPath, 'manifest.json'), 'utf-8'));
    return {
      id: entry.id,
      folderPath: entry.folderPath,
      name: mf.name,
      status: mf.status,
      unit: mf.unit,
      trimWidthMm: mf.trimWidthMm,
      trimHeightMm: mf.trimHeightMm,
      defaultDpi: mf.defaultDpi,
      photoCount: mf.photoCount || 0,
      spreadCount: mf.spreadCount || 0,
      coverThumbUrl: null,
      hoursSavedSeconds: mf.hoursSavedSeconds || 0,
      updatedAt: mf.updatedAt || entry.updatedAt,
      isDemo: Boolean(entry.isDemo),
    };
  } catch {
    return null;
  }
}

function createEmptySpread(config: ProjectConfig, chapterId: string | null, kind: 'spread' | 'blank' = 'spread'): SpreadRecord {
  const m = config.defaultMarginMm;
  return {
    id: makeId('sp'),
    chapterId,
    sortOrder: 0,
    kind,
    activeVariant: 0,
    isLocked: false,
    updatedAt: new Date().toISOString(),
    variants: [
      {
        id: makeId('var'),
        variantIndex: 0,
        label: 'V1',
        editorMode: 'reactive',
        styleMode: config.defaultStyleMode,
        sheetSplit: true,
        marginsLinked: true,
        margins: {
          full: { top: m, right: m, bottom: m, left: m },
          left: { top: m, right: Math.max(m, 12), bottom: m, left: m },
          right: { top: m, right: m, bottom: m, left: Math.max(m, 12) },
        },
        gapMm: config.defaultGapMm,
        bgHex: config.defaultBgHex,
        shuffleSeed: 0,
        trees: { full: null, left: null, right: null },
        elements: [],
        photoStyles: {},
        layoutScore: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

function setupMediaProtocol(): void {
  protocol.handle('media', (request) => {
    try {
      const u = new URL(request.url);
      const projectId = decodeURIComponent(u.hostname);
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length !== 2) return new Response('Bad Request', { status: 400 });
      const kind = parts[0];
      const file = decodeURIComponent(parts[1]);
      if ((kind !== 'thumbs' && kind !== 'previews' && kind !== 'assets') || file.includes('..') || file.includes('/') || file.includes('\\')) {
        return new Response('Forbidden', { status: 403 });
      }
      const db = getDb(projectId);
      const fullPath = kind === 'assets'
        ? path.join(db.folderPath, 'assets', file)
        : path.join(db.folderPath, 'cache', kind, file);
      if (!fs.existsSync(fullPath)) return new Response('Not Found', { status: 404 });
      const buf = fs.readFileSync(fullPath);
      const ext = path.extname(file).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.svg' ? 'image/svg+xml' : 'image/webp';
      return new Response(buf, {
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'private, max-age=3600',
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      return new Response('Error', { status: 500 });
    }
  });
}

function registerIpc(): void {
  ipcMain.handle('project:list', () => {
    return readRegistry()
      .map(summarize)
      .filter((x): x is ProjectSummary => Boolean(x))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  ipcMain.handle('project:create', (_e, rawInput) => {
    const schema = z.object({
      name: z.string().min(1).max(120),
      presetId: z.string(),
      targetSpreads: z.number().int().min(4).max(120),
      dpi: z.number().int().min(72).max(600),
      custom: z
        .object({
          unit: z.enum(['in', 'cm', 'mm']),
          trimWidthMm: z.number().min(50).max(2000),
          trimHeightMm: z.number().min(50).max(2000),
          bleedMm: z.number().min(0).max(50),
          gutterWidthMm: z.number().min(0).max(80),
          safeMarginMm: z.number().min(0).max(80),
        })
        .optional(),
    });
    const input = schema.parse(rawInput);
    const preset = SPREAD_PRESETS.find((p) => p.id === input.presetId) || SPREAD_PRESETS[0];
    const c = input.custom;
    const safeName = input.name.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 48) || 'Album';
    const id = makeId('proj');
    const folderPath = path.join(projectsRoot(), `${safeName}_${id.slice(-5)}.albumproj`);
    const db = new ProjectDatabase(folderPath, id);
    openDbs.set(id, db);

    const trimW = c ? c.trimWidthMm : preset.trimWidthMm;
    const trimH = c ? c.trimHeightMm : preset.trimHeightMm;
    const unit = c ? c.unit : preset.unit;
    const cfg: ProjectConfig = {
      name: input.name,
      status: 'pending',
      unit,
      presetName: c ? `Custom (${Number((trimW / (unit === 'in' ? 25.4 : unit === 'cm' ? 10 : 1)).toFixed(2))} × ${Number((trimH / (unit === 'in' ? 25.4 : unit === 'cm' ? 10 : 1)).toFixed(2))} ${unit})` : preset.name,
      trimWidthMm: trimW,
      trimHeightMm: trimH,
      bleedMm: c ? c.bleedMm : preset.bleedMm,
      gutterWidthMm: c ? c.gutterWidthMm : preset.gutterWidthMm,
      safeMarginMm: c ? c.safeMarginMm : preset.safeMarginMm,
      defaultDpi: input.dpi,
      defaultColorIcc: 'srgb',
      defaultStyleMode: 'fit',
      defaultMarginMm: c ? Math.max(4, c.safeMarginMm) : preset.defaultMarginMm,
      defaultGapMm: preset.defaultGapMm,
      defaultBgHex: '#FFFFFF',
      coverPhotoId: null,
      targetSpreads: input.targetSpreads,
      maxPhotosSpread: 6,
      hoursSavedSeconds: 0,
    };
    db.initConfig(cfg);
    const chapters = ['Preparation', 'Ceremony', 'Portraits', 'Reception'].map((name, i) => ({
      id: makeId('ch'),
      name,
      colorHex: CHAPTER_COLORS[i],
      sortOrder: i,
      targetSpreads: null,
      isLocked: false,
    }));
    const spread = createEmptySpread(cfg, chapters[0].id);
    db.saveMutableState(cfg, chapters, [spread]);

    const reg = readRegistry();
    reg.unshift({ id, folderPath, name: cfg.name, updatedAt: new Date().toISOString() });
    writeRegistry(reg);
    return db.getFullState();
  });

  ipcMain.handle('project:createDemo', async () => {
    const preset = SPREAD_PRESETS[0];
    const id = makeId('proj');
    const folderPath = path.join(projectsRoot(), `Demo_Tuscany_${id.slice(-5)}.albumproj`);
    const originalsDir = path.join(folderPath, 'demo-originals');
    fs.mkdirSync(originalsDir, { recursive: true });
    const db = new ProjectDatabase(folderPath, id);
    openDbs.set(id, db);

    const cfg: ProjectConfig = {
      name: 'Elena & Marcus — Tuscany',
      status: 'editing',
      unit: preset.unit,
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
      targetSpreads: 6,
      maxPhotosSpread: 4,
      hoursSavedSeconds: 0,
    };
    db.initConfig(cfg);

    const chNames = ['Preparation', 'Ceremony', 'Portraits', 'Reception'];
    const chapters = chNames.map((name, i) => ({
      id: makeId('ch'),
      name,
      colorHex: CHAPTER_COLORS[i],
      sortOrder: i,
      targetSpreads: null,
      isLocked: false,
    }));
    const chMap = new Map(chapters.map((c) => [c.name, c.id]));

    const shots = [
      { ch: 'Preparation', t: 'Bridal Dress', w: 1600, h: 2400, c1: '#f4ede4', c2: '#8d7462', ts: '2026-11-14T10:15:00', fav: true, r: 5 },
      { ch: 'Preparation', t: 'Wedding Rings', w: 2400, h: 1600, c1: '#2d2520', c2: '#e8cfa4', ts: '2026-11-14T10:22:00', fav: false, r: 4 },
      { ch: 'Preparation', t: 'Bouquet Detail', w: 1600, h: 2000, c1: '#eef2eb', c2: '#d8a69e', ts: '2026-11-14T10:29:00', fav: false, r: 4 },
      { ch: 'Preparation', t: 'Invitation Suite', w: 1800, h: 1800, c1: '#ebe6de', c2: '#5a5047', ts: '2026-11-14T10:36:00', fav: false, r: 3 },
      { ch: 'Ceremony', t: 'Cathedral Aisle', w: 2400, h: 1600, c1: '#e8dfd3', c2: '#4d3e34', ts: '2026-11-14T14:00:00', fav: true, r: 5 },
      { ch: 'Ceremony', t: 'Walking Down', w: 1600, h: 2400, c1: '#dce3ea', c2: '#2c343d', ts: '2026-11-14T14:12:00', fav: false, r: 4 },
      { ch: 'Ceremony', t: 'Exchanging Vows', w: 2400, h: 1600, c1: '#f0d6c2', c2: '#5e3c32', ts: '2026-11-14T14:24:00', fav: true, r: 5 },
      { ch: 'Ceremony', t: 'First Kiss', w: 2560, h: 1440, c1: '#f5e7d0', c2: '#4a3525', ts: '2026-11-14T14:35:00', fav: true, r: 5 },
      { ch: 'Portraits', t: 'Golden Hour Walk', w: 2400, h: 1600, c1: '#f7d3a8', c2: '#422c26', ts: '2026-11-14T16:20:00', fav: true, r: 5 },
      { ch: 'Portraits', t: 'Veil Breeze', w: 1600, h: 2400, c1: '#f2ece7', c2: '#544a44', ts: '2026-11-14T16:31:00', fav: false, r: 5 },
      { ch: 'Portraits', t: 'Courtyard Arch', w: 1600, h: 2000, c1: '#dfe6e0', c2: '#334039', ts: '2026-11-14T16:40:00', fav: false, r: 4 },
      { ch: 'Portraits', t: 'Estate Panorama', w: 2560, h: 1440, c1: '#e3d4c3', c2: '#322b29', ts: '2026-11-14T17:05:00', fav: true, r: 5 },
      { ch: 'Reception', t: 'Candlelit Table', w: 2400, h: 1600, c1: '#241c18', c2: '#f2c179', ts: '2026-11-14T19:15:00', fav: false, r: 4 },
      { ch: 'Reception', t: 'Champagne Tower', w: 1600, h: 2400, c1: '#1e1b18', c2: '#f7e4b5', ts: '2026-11-14T19:40:00', fav: true, r: 5 },
      { ch: 'Reception', t: 'First Dance', w: 2400, h: 1600, c1: '#1b1e26', c2: '#e6b87d', ts: '2026-11-14T20:25:00', fav: true, r: 5 },
      { ch: 'Reception', t: 'Sparkler Send-Off', w: 2400, h: 1600, c1: '#12151f', c2: '#ffd485', ts: '2026-11-14T21:18:00', fav: true, r: 5 },
    ];

    db.saveMutableState(cfg, chapters, []);
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const fileName = `${String(i + 1).padStart(2, '0')}_${s.t.replace(/\s+/g, '_')}.jpg`;
      const outPath = path.join(originalsDir, fileName);
      const minD = Math.min(s.w, s.h);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s.w}" height="${s.h}">
        <defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="${s.c1}"/><stop offset="100%" stop-color="${s.c2}"/></linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#g)"/>
        <circle cx="${s.w * 0.5}" cy="${s.h * 0.44}" r="${minD * 0.22}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="${Math.round(minD * 0.015)}"/>
        <text x="50%" y="${s.h - minD * 0.08}" font-family="Georgia, serif" font-size="${Math.round(minD * 0.055)}" fill="rgba(255,255,255,0.9)" text-anchor="middle">${s.t}</text>
        <text x="50%" y="${s.h - minD * 0.035}" font-family="sans-serif" font-size="${Math.round(minD * 0.025)}" fill="rgba(255,255,255,0.65)" text-anchor="middle">${s.ch.toUpperCase()} · ${s.w}×${s.h}</text>
      </svg>`;
      await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile(outPath);

      const photoId = makeId('ph');
      const ing = await ingestImageFile(outPath, path.join(folderPath, 'cache'), photoId);
      db.insertPhoto({
        id: photoId,
        originalPath: outPath,
        filename: fileName,
        fileSize: ing.fileSize,
        mtimeMs: Date.parse(s.ts),
        contentHash: ing.contentHash,
        perceptualHash: ing.perceptualHash,
        widthPx: s.w * 2, // realistic wedding camera print resolution
        heightPx: s.h * 2,
        aspectRatio: s.w / s.h,
        capturedAt: s.ts,
        cameraModel: i % 2 === 0 ? 'Sony A7 IV · 35mm' : 'Sony A7 IV · 85mm',
        blurScore: ing.blurScore,
        status: s.fav ? 'favorite' : 'keep',
        rating: s.r,
        colorLabel: s.fav ? 'amber' : null,
        isFlagged: s.fav,
        selectionRound: 1,
        chapterId: chMap.get(s.ch) ?? chapters[0].id,
        isMissing: false,
        duplicateGroup: null,
        importedAt: new Date().toISOString(),
      });
    }

    const reg = readRegistry();
    reg.unshift({ id, folderPath, name: cfg.name, updatedAt: new Date().toISOString() });
    writeRegistry(reg);
    return db.getFullState();
  });

  ipcMain.handle('project:open', (_e, projectId: string) => getDb(projectId).getFullState());

  ipcMain.handle('project:delete', (_e, projectId: string) => {
    const db = openDbs.get(projectId);
    const reg = readRegistry();
    const entry = reg.find((e) => e.id === projectId);
    if (db) {
      db.close();
      openDbs.delete(projectId);
    }
    // Remove from registry first so UI stays clean even if Windows briefly locks a thumbnail
    writeRegistry(reg.filter((e) => e.id !== projectId));
    if (entry && fs.existsSync(entry.folderPath)) {
      try {
        fs.rmSync(entry.folderPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
      } catch (err) {
        console.warn('Folder delete partially locked on Windows (removed from registry):', entry.folderPath, err);
      }
    }
  });

  ipcMain.handle('project:rename', (_e, projectId: string, name: string) => {
    const db = getDb(projectId);
    const st = db.getFullState();
    const cleanName = name.trim() || st.config.name;
    st.config.name = cleanName;
    db.saveMutableState(st.config, st.chapters, st.spreads);
    const reg = readRegistry().map((entry) =>
      entry.id === projectId ? { ...entry, name: cleanName, updatedAt: new Date().toISOString() } : entry
    );
    writeRegistry(reg);
  });

  ipcMain.handle('project:duplicate', (_e, projectId: string) => {
    const reg = readRegistry();
    const src = reg.find((e) => e.id === projectId);
    if (!src) throw new Error('Source project missing');

    // Checkpoint source DB cleanly before duplicating so WAL frames are never torn/lost
    const srcDb = getDb(projectId);
    try {
      srcDb.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Safe fallback
    }

    const newId = makeId('proj');
    const destPath = path.join(projectsRoot(), `Copy_${newId.slice(-8)}.albumproj`);
    fs.mkdirSync(destPath, { recursive: true });

    // Copy cache/assets cleanly, and create a fresh consistent SQLite file via VACUUM INTO
    const srcCache = path.join(src.folderPath, 'cache');
    if (fs.existsSync(srcCache)) fs.cpSync(srcCache, path.join(destPath, 'cache'), { recursive: true });
    const srcAssets = path.join(src.folderPath, 'assets');
    if (fs.existsSync(srcAssets)) fs.cpSync(srcAssets, path.join(destPath, 'assets'), { recursive: true });
    const srcDemo = path.join(src.folderPath, 'demo-originals');
    if (fs.existsSync(srcDemo)) fs.cpSync(srcDemo, path.join(destPath, 'demo-originals'), { recursive: true });

    const destSql = path.join(destPath, 'project.sqlite');
    srcDb.db.exec(`VACUUM INTO '${destSql.replace(/'/g, "''")}'`);

    // Force unique project_id BEFORE writing manifest or caching DB instance
    const db = new ProjectDatabase(destPath, newId, true);
    const st = db.getFullState();
    st.config.name = `${st.config.name} (Copy)`;
    db.saveMutableState(st.config, st.chapters, st.spreads);
    openDbs.set(newId, db);

    const entry = { id: newId, folderPath: destPath, name: st.config.name, updatedAt: new Date().toISOString(), isDemo: false };
    reg.unshift(entry);
    writeRegistry(reg);
    return summarize(entry)!;
  });

  ipcMain.handle('project:backup', (_e, projectId: string) => getDb(projectId).createBackupCopy());
  ipcMain.handle('project:verifyIntegrity', (_e, projectId: string) => getDb(projectId).verifyIntegrity());

  ipcMain.handle('album:saveState', (_e, projectId: string, config, chapters, spreads) => {
    const db = getDb(projectId);
    const res = db.saveMutableState(config, chapters, spreads);
    // Keep registry display name/timestamp synced strictly by immutable project ID
    const reg = readRegistry();
    let changed = false;
    const updatedReg = reg.map((entry) => {
      if (entry.id !== projectId) return entry;
      if (entry.name !== config.name) changed = true;
      return { ...entry, name: config.name, updatedAt: res.savedAt };
    });
    if (changed) writeRegistry(updatedReg);
    return res;
  });

  ipcMain.handle('photos:cancelImport', () => {
    importCancelRequested = true;
  });

  ipcMain.handle('photos:import', async (_e, projectId: string, chapterId: string | null) => {
    const res = await dialog.showOpenDialog({
      title: 'Import Wedding Photographs',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'] }],
    });
    if (res.canceled || !res.filePaths.length) return { added: [], skipped: 0, cancelled: false };

    importCancelRequested = false;
    const db = getDb(projectId);
    const st = db.getFullState();
    const targetCh = chapterId || (st.chapters[0] && st.chapters[0].id) || null;
    const total = res.filePaths.length;
    const added = [];
    let skipped = 0;

    mainWindow?.webContents.send('photos:progress', {
      current: 0,
      total,
      filename: path.basename(res.filePaths[0]),
      skipped: 0,
    });

    for (let i = 0; i < total; i++) {
      if (importCancelRequested) break;
      const filePath = res.filePaths[i];
      const fname = path.basename(filePath);
      mainWindow?.webContents.send('photos:progress', {
        current: i,
        total,
        filename: fname,
        skipped,
      });

      try {
        const photoId = makeId('ph');
        const ing = await ingestImageFile(filePath, path.join(db.folderPath, 'cache'), photoId);
        const rec = {
          id: photoId,
          originalPath: filePath,
          filename: fname,
          fileSize: ing.fileSize,
          mtimeMs: ing.mtimeMs,
          contentHash: ing.contentHash,
          perceptualHash: ing.perceptualHash,
          widthPx: ing.widthPx,
          heightPx: ing.heightPx,
          aspectRatio: ing.aspectRatio,
          capturedAt: ing.capturedAt,
          cameraModel: ing.cameraModel,
          blurScore: ing.blurScore,
          status: 'unreviewed' as const,
          rating: 0,
          colorLabel: null,
          isFlagged: false,
          selectionRound: 1,
          chapterId: targetCh,
          isMissing: false,
          duplicateGroup: null,
          importedAt: new Date().toISOString(),
        };
        db.insertPhoto(rec);
        added.push({ ...rec, thumbUrl: db.mediaUrl('thumbs', photoId), previewUrl: db.mediaUrl('previews', photoId) });
      } catch (err) {
        skipped += 1;
        console.error('Skipped unreadable image:', filePath, err);
      }

      mainWindow?.webContents.send('photos:progress', {
        current: i + 1,
        total,
        filename: fname,
        skipped,
      });
    }

    db.writeManifest();
    const cancelled = importCancelRequested;
    importCancelRequested = false;
    return { added, skipped, cancelled };
  });

  ipcMain.handle('photos:update', (_e, projectId: string, photoId: string, patch) => {
    getDb(projectId).updatePhotoPatch(photoId, patch);
  });

  ipcMain.handle('photos:scanDuplicates', (_e, projectId: string) => {
    const db = getDb(projectId);
    const st = db.getFullState();
    const map = detectDuplicateGroups(st.photos, 7);
    for (const p of st.photos) {
      db.updatePhotoPatch(p.id, { duplicateGroup: map.get(p.id) ?? null });
    }
    const updated = db.getFullState().photos;
    return { groupCount: new Set(map.values()).size, photos: updated };
  });

  ipcMain.handle('album:createSnapshot', (_e, projectId: string, name: string, kind: 'manual' | 'auto' | 'pre_export') => {
    const db = getDb(projectId);
    const st = db.getFullState();
    db.createSnapshot(name, kind, st.spreads, st.chapters);
    return db.listSnapshots(st.spreads);
  });

  ipcMain.handle('album:restoreSpread', (_e, projectId: string, snapshotId: string, spreadId: string) => {
    return getDb(projectId).getSnapshotSpread(snapshotId, spreadId);
  });

  ipcMain.handle('export:pickFolder', async () => {
    const res = await dialog.showOpenDialog({ title: 'Select Export Output Folder', properties: ['openDirectory', 'createDirectory'] });
    return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
  });

  ipcMain.handle('export:validate', (_e, projectId: string, rangeStr: string, dpi: number): ExportValidationResult => {
    const st = getDb(projectId).getFullState();
    const indices = parseSpreadRange(rangeStr, st.spreads.length);
    const blockers: string[] = [];
    const warnings: string[] = [];
    const photosById = new Map(st.photos.map((p) => [p.id, p]));
    const tw = st.config.trimWidthMm;
    const th = st.config.trimHeightMm;
    const safe = st.config.safeMarginMm;

    const globalCounts = new Map<string, number>();
    for (const sp of st.spreads) {
      const vv = sp.variants[sp.activeVariant] || sp.variants[0];
      if (vv) for (const id of getPlacedPhotoIds(vv)) globalCounts.set(id, (globalCounts.get(id) || 0) + 1);
    }

    if (!indices.length) blockers.push('No spreads match the selected page range.');
    for (const idx of indices) {
      const sp = st.spreads[idx];
      const v = sp.variants[sp.activeVariant] || sp.variants[0];
      // Canonical validator — guarantees Export Preflight matches Editor, Style panel & Review modal 100%!
      const rep = analyzeSpreadQuality(sp, v, st.config, photosById, { globalPlacedCounts: globalCounts });
      for (const iss of rep.issues) {
        if (iss.code === 'face_safety_unverified') continue;
        if (iss.severity === 'critical') {
          if (iss.code === 'missing_photo' || iss.code === 'invalid_geometry') {
            blockers.push(`Spread #${idx + 1}: ${iss.message}`);
          } else {
            warnings.push(`Spread #${idx + 1} [CRITICAL]: ${iss.message}`);
          }
        } else if (iss.severity === 'warning') {
          warnings.push(`Spread #${idx + 1}: ${iss.message}`);
        }
      }

      const resolved = resolveVariantElements(st.config, v);
      for (const el of resolved.photos) {
        if (!el.photoId) continue;
        const p = photosById.get(el.photoId);
        if (p && !fs.existsSync(p.originalPath)) {
          blockers.push(`Spread #${idx + 1}: Original missing on disk — ${p.filename}`);
        }
      }
      for (const txt of resolved.texts) {
        if (txt.x < safe || txt.y < safe || txt.x + txt.w > tw - safe || txt.y + txt.h > th - safe) {
          warnings.push(`Spread #${idx + 1}: Text "${txt.text.slice(0, 20)}" outside safe zone.`);
        }
      }
    }

    const unplacedFavs = st.photos.filter((p) => p.status === 'favorite' && !globalCounts.has(p.id)).length;
    if (unplacedFavs > 0) warnings.push(`${unplacedFavs} favorite photo(s) are not placed on any spread.`);

    const pixelWidth = mmToPx(tw + (st.config.bleedMm || 0) * 2, dpi);
    const pixelHeight = mmToPx(th + (st.config.bleedMm || 0) * 2, dpi);
    const criticalCount =
      blockers.length + warnings.filter((w) => w.includes('[CRITICAL]')).length;
    const spreadReports = indices.map((idx) => {
      const sp = st.spreads[idx];
      const v = sp.variants[sp.activeVariant] || sp.variants[0];
      const r = analyzeSpreadQuality(sp, v, st.config, photosById, { globalPlacedCounts: globalCounts });
      return { spreadIndex: idx, spreadId: sp.id, status: r.status, finalScore: r.finalScore, gutterCrossings: r.gutterCrossings };
    });
    return {
      indices,
      blockers,
      warnings,
      pixelWidth,
      pixelHeight,
      megapixels: Number(((pixelWidth * pixelHeight) / 1e6).toFixed(2)),
      criticalCount,
      spreadReports,
    };
  });

  ipcMain.handle('export:cancel', () => {
    exportCancelRequested = true;
  });

  ipcMain.handle('export:start', async (_e, projectId: string, opts: ExportOptions) => {
    const db = getDb(projectId);
    const st = db.getFullState();
    const indices = parseSpreadRange(opts.rangeStr, st.spreads.length);
    const photosById = new Map(st.photos.map((p) => [p.id, p]));
    fs.mkdirSync(opts.outputDir, { recursive: true });
    exportCancelRequested = false;

    db.createSnapshot(`Pre-export (${opts.format.toUpperCase()} @ ${opts.dpi} DPI)`, 'pre_export', st.spreads, st.chapters);

    const pageMode = opts.pageMode || 'spreads';
    const tpl = (opts.filenameTemplate || '{prefix}_{index}').trim();
    const safeProject = st.config.name.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32) || 'album';
    const formatName = (spreadNum: number, pageLabel: string) =>
      tpl
        .replace(/\{project\}/g, safeProject)
        .replace(/\{prefix\}/g, opts.prefix || 'Spread')
        .replace(/\{index\}/g, String(spreadNum).padStart(2, '0'))
        .replace(/\{page\}/g, pageLabel)
        .replace(/\{dpi\}/g, String(opts.dpi));

    const zip = opts.zipOutput ? new JSZip() : null;
    const pdfPages: Array<{ jpegBytes: Buffer; widthMm: number; heightMm: number; bleedMm: number }> = [];
    let exportedCount = 0;

    for (let i = 0; i < indices.length; i++) {
      if (exportCancelRequested) break;
      const idx = indices[i];
      const sp = st.spreads[idx];
      const v = sp.variants[sp.activeVariant] || sp.variants[0];
      mainWindow?.webContents.send('export:progress', {
        current: i,
        total: indices.length,
        message: `Rendering spread ${i + 1} / ${indices.length} @ ${opts.dpi} DPI…`,
      });
      const rendered = await renderSpreadHighRes(st.config, v, photosById, opts.dpi, opts.colorIcc);
      const ext = opts.format === 'jpeg' ? 'jpg' : opts.format;

      if (pageMode === 'pages') {
        const split = await splitSpreadBufferToPages(rendered.buffer, rendered.pixelWidth, rendered.pixelHeight, opts.dpi);
        if (opts.format === 'pdf') {
          pdfPages.push({
            jpegBytes: split.left,
            widthMm: (st.config.trimWidthMm + st.config.bleedMm * 2) / 2,
            heightMm: st.config.trimHeightMm + st.config.bleedMm * 2,
            bleedMm: st.config.bleedMm,
          });
          pdfPages.push({
            jpegBytes: split.right,
            widthMm: (st.config.trimWidthMm + st.config.bleedMm * 2) / 2,
            heightMm: st.config.trimHeightMm + st.config.bleedMm * 2,
            bleedMm: st.config.bleedMm,
          });
        } else {
          const leftBuf = await convertBufferFormat(split.left, opts.format, opts.quality, opts.dpi);
          const rightBuf = await convertBufferFormat(split.right, opts.format, opts.quality, opts.dpi);
          const nameL = `${formatName(idx + 1, 'L')}_p${String(idx * 2 + 1).padStart(2, '0')}.${ext}`;
          const nameR = `${formatName(idx + 1, 'R')}_p${String(idx * 2 + 2).padStart(2, '0')}.${ext}`;
          if (zip) {
            zip.file(nameL, leftBuf);
            zip.file(nameR, rightBuf);
          } else {
            fs.writeFileSync(path.join(opts.outputDir, nameL), leftBuf);
            fs.writeFileSync(path.join(opts.outputDir, nameR), rightBuf);
          }
        }
        exportedCount += 2;
      } else {
        if (opts.format === 'pdf') {
          pdfPages.push({
            jpegBytes: rendered.buffer,
            widthMm: st.config.trimWidthMm + st.config.bleedMm * 2,
            heightMm: st.config.trimHeightMm + st.config.bleedMm * 2,
            bleedMm: st.config.bleedMm,
          });
        } else {
          const outBuf = await convertBufferFormat(rendered.buffer, opts.format, opts.quality, opts.dpi);
          const fname = `${formatName(idx + 1, 'spread')}.${ext}`;
          if (zip) zip.file(fname, outBuf);
          else fs.writeFileSync(path.join(opts.outputDir, fname), outBuf);
        }
        exportedCount += 1;
      }
    }

    if (!exportCancelRequested && opts.format === 'pdf' && pdfPages.length) {
      const pdfBytes = await buildPrintPdf(pdfPages, st.config.name);
      const pdfName = `${opts.prefix || safeProject}_${pageMode === 'pages' ? 'pages' : 'spreads'}.pdf`;
      if (zip) zip.file(pdfName, Buffer.from(pdfBytes));
      else fs.writeFileSync(path.join(opts.outputDir, pdfName), pdfBytes);
    }

    if (!exportCancelRequested && zip) {
      mainWindow?.webContents.send('export:progress', {
        current: indices.length,
        total: indices.length,
        message: 'Packaging complete album ZIP archive…',
      });
      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 5 } });
      fs.writeFileSync(path.join(opts.outputDir, `${opts.prefix || safeProject}_album.zip`), zipBuf);
    }

    if (!exportCancelRequested) {
      db.recordExportJob({
        id: makeId('exp'),
        outputDir: opts.outputDir,
        format: opts.format,
        dpi: opts.dpi,
        colorIcc: opts.colorIcc,
        spreadRange: opts.rangeStr,
        status: 'completed',
        createdAt: new Date().toISOString(),
      });
      st.config.status = 'exported';
      db.saveMutableState(st.config, st.chapters, st.spreads);
    }

    mainWindow?.webContents.send('export:progress', {
      current: exportCancelRequested ? 0 : indices.length,
      total: indices.length,
      message: exportCancelRequested ? 'Export cancelled' : `Exported ${exportedCount} file(s) to ${opts.outputDir}`,
    });
    return { exportedCount, outputDir: opts.outputDir, cancelled: exportCancelRequested };
  });

  // ─── Missing Photo Detection & Relinking ───────────────────────────────────
  ipcMain.handle('photos:checkMissing', (_e, projectId: string) => {
    const db = getDb(projectId);
    const st = db.getFullState();
    const missingIds: string[] = [];
    for (const p of st.photos) {
      const exists = fs.existsSync(p.originalPath);
      if (!exists !== p.isMissing) db.updatePhotoPatch(p.id, { isMissing: !exists });
      if (!exists) missingIds.push(p.id);
    }
    return { missingIds, total: st.photos.length };
  });

  ipcMain.handle('photos:relinkFolder', async (_e, projectId: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Folder Containing Moved Original Photos',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { relinked: 0, photos: [] };
    const rootDir = res.filePaths[0];
    const db = getDb(projectId);
    const st = db.getFullState();
    const fileIndex = new Map<string, string>();
    const walk = (dir: string, depth = 0) => {
      if (depth > 4) return;
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full, depth + 1);
        else fileIndex.set(ent.name.toLowerCase(), full);
      }
    };
    walk(rootDir);
    let relinked = 0;
    for (const p of st.photos) {
      if (!fs.existsSync(p.originalPath)) {
        const found = fileIndex.get(p.filename.toLowerCase());
        if (found) {
          db.updatePhotoPatch(p.id, { originalPath: found, isMissing: false });
          relinked += 1;
        }
      }
    }
    return { relinked, photos: db.getFullState().photos };
  });

  // ─── Import Custom PNG / Sanitized SVG Decoration ─────────────────────────
  ipcMain.handle('assets:importDecoration', async (_e, projectId: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Transparent PNG or SVG Decoration',
      filters: [{ name: 'Decorations', extensions: ['png', 'svg'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const src = res.filePaths[0];
    const ext = path.extname(src).toLowerCase();
    const name = path.basename(src, ext);
    if (ext === '.svg') {
      const raw = fs.readFileSync(src, 'utf-8');
      const clean = sanitizeSvgMarkup(raw);
      if (!clean) throw new Error('Invalid or unsafe SVG file.');
      return { kind: 'svg' as const, name, svgMarkup: clean };
    }
    const db = getDb(projectId);
    const assetsDir = path.join(db.folderPath, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const fname = `${makeId('deco')}.png`;
    const dest = path.join(assetsDir, fname);
    fs.copyFileSync(src, dest);
    return {
      kind: 'png' as const,
      name,
      imagePath: dest,
      mediaUrl: `media://${encodeURIComponent(projectId)}/assets/${encodeURIComponent(fname)}`,
    };
  });

  // ─── Custom Presets & Saved Styles ────────────────────────────────────────
  ipcMain.handle('presets:saveCustom', (_e, projectId: string, preset: CustomPresetRecord) => {
    const db = getDb(projectId);
    db.upsertCustomPreset(preset);
    return db.listCustomPresets();
  });

  ipcMain.handle('presets:deleteCustom', (_e, projectId: string, presetId: string) => {
    const db = getDb(projectId);
    db.deleteCustomPreset(presetId);
    return db.listCustomPresets();
  });

  ipcMain.handle('presets:exportJson', async (_e, projectId: string) => {
    const db = getDb(projectId);
    const custom = db.listCustomPresets();
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export Custom Layout Presets',
      defaultPath: 'custom-layout-presets.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, JSON.stringify(custom, null, 2), 'utf-8');
    return res.filePath;
  });

  ipcMain.handle('presets:importJson', async (_e, projectId: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Custom Layout Presets JSON',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const raw = fs.readFileSync(res.filePaths[0], 'utf-8');
    const parsed = parseCustomPresetsJson(raw);
    const db = getDb(projectId);
    for (const p of parsed) {
      db.upsertCustomPreset({ ...p, isCustom: true, createdAt: new Date().toISOString() });
    }
    return { imported: parsed.length, customPresets: db.listCustomPresets() };
  });

  ipcMain.handle('styles:save', (_e, projectId: string, style: SavedStyleRecord) => {
    const db = getDb(projectId);
    db.upsertSavedStyle(style);
    return db.listSavedStyles();
  });

  ipcMain.handle('styles:delete', (_e, projectId: string, styleId: string) => {
    const db = getDb(projectId);
    db.deleteSavedStyle(styleId);
    return db.listSavedStyles();
  });

  // ─── Phased PSD Import ────────────────────────────────────────────────────
  ipcMain.handle('psd:import', async (_e, projectId: string, useRasterFallback = true) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Layered Photoshop Document (.psd)',
      filters: [{ name: 'Photoshop PSD', extensions: ['psd'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const db = getDb(projectId);
    const st = db.getFullState();
    const assetsDir = path.join(db.folderPath, 'assets');
    const out = await importPsdAsSpreadElements(res.filePaths[0], assetsDir, st.config, useRasterFallback);
    return out;
  });

  // ─── Offline Client Proofing Bundle ───────────────────────────────────────
  ipcMain.handle('proofing:export', async (_e, projectId: string, password?: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose Output Folder for Offline Proofing Bundle',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const db = getDb(projectId);
    const st = db.getFullState();
    const outDir = path.join(res.filePaths[0], `${st.config.name.replace(/[^a-z0-9_-]+/gi, '_')}_Proof`);
    const result = await buildOfflineProofingBundle(st.config, st.spreads, st.photos, {
      outputDir: outDir,
      password,
      dpi: 80,
      existingComments: st.proofComments,
    });
    return result;
  });

  ipcMain.handle('proofing:importComments', async (_e, projectId: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Client Proofing Feedback JSON',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8'));
    const list: ProofCommentRecord[] = Array.isArray(raw?.comments) ? raw.comments : [];
    const db = getDb(projectId);
    for (const c of list) {
      if (c && c.id && c.spreadId && c.body) db.upsertProofComment(c);
    }
    return { imported: list.length, comments: db.listProofComments() };
  });

  ipcMain.handle('proofing:saveComment', (_e, projectId: string, comment: ProofCommentRecord) => {
    const db = getDb(projectId);
    db.upsertProofComment(comment);
    return db.listProofComments();
  });

  ipcMain.handle('proofing:deleteComment', (_e, projectId: string, commentId: string) => {
    const db = getDb(projectId);
    db.deleteProofComment(commentId);
    return db.listProofComments();
  });

  // ─── Portable Project Archive Export ──────────────────────────────────────
  ipcMain.handle('project:exportPortable', async (_e, projectId: string) => {
    const db = getDb(projectId);
    const st = db.getFullState();
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export Portable Project Backup (.zip)',
      defaultPath: `${st.config.name.replace(/[^a-z0-9_-]+/gi, '_')}_portable.zip`,
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return null;
    const backupSql = db.createBackupCopy();
    const zip = new JSZip();
    zip.file('project.sqlite', fs.readFileSync(backupSql));
    const mfPath = path.join(db.folderPath, 'manifest.json');
    if (fs.existsSync(mfPath)) zip.file('manifest.json', fs.readFileSync(mfPath));
    const assetsDir = path.join(db.folderPath, 'assets');
    if (fs.existsSync(assetsDir)) {
      for (const f of fs.readdirSync(assetsDir)) {
        const fp = path.join(assetsDir, f);
        if (fs.statSync(fp).isFile()) zip.file(`assets/${f}`, fs.readFileSync(fp));
      }
    }
    const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    fs.writeFileSync(res.filePath, out);
    return res.filePath;
  });

  // ─── Demo Asset Collections & Sample Photo Import ─────────────────────────
  ipcMain.handle('demo:getManifest', () => ({
    manifest: getDemoManifest(),
    statuses: getDemoCollectionStatuses(demoCacheRoot()),
  }));

  ipcMain.handle('demo:cancel', () => {
    cancelActiveDemoDownload();
  });

  ipcMain.handle('demo:clearCache', () => {
    const res = clearDemoCache(demoCacheRoot());
    return { ...res, statuses: getDemoCollectionStatuses(demoCacheRoot()) };
  });

  ipcMain.handle('demo:reset', () => {
    const reg = readRegistry();
    const demoEntries = reg.filter((e) => e.isDemo);
    for (const entry of demoEntries) {
      const db = openDbs.get(entry.id);
      if (db) {
        db.close();
        openDbs.delete(entry.id);
      }
      if (fs.existsSync(entry.folderPath)) {
        try {
          fs.rmSync(entry.folderPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
        } catch {
          // Ignore transient lock
        }
      }
    }
    writeRegistry(reg.filter((e) => !e.isDemo));
    return { removed: demoEntries.length };
  });

  ipcMain.handle('demo:start', async (_e, rawInput) => {
    const input = z
      .object({
        collectionId: z.string().min(1),
        mode: z.enum(['explore', 'ready_made']),
      })
      .parse(rawInput);

    const col = getCollectionById(input.collectionId);
    if (!col) throw new Error(`Unknown demo collection: ${input.collectionId}`);

    const dl = await downloadDemoCollection(input.collectionId, demoCacheRoot(), (ev) => {
      mainWindow?.webContents.send('demo:progress', ev);
    });

    const preset = SPREAD_PRESETS[0]; // 12 × 36 panoramic flush-mount
    const id = makeId('proj');
    const safeName = `Demo_${col.id}_${id.slice(-5)}`;
    const folderPath = path.join(demoProjectsRoot(), `${safeName}.albumproj`);
    const db = new ProjectDatabase(folderPath, id);
    openDbs.set(id, db);

    const cfg: ProjectConfig = {
      name: `${col.name} (Demo)`,
      status: input.mode === 'ready_made' ? 'editing' : 'selecting',
      unit: preset.unit,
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
      targetSpreads: input.mode === 'ready_made' ? 9 : 10,
      maxPhotosSpread: 5,
      hoursSavedSeconds: 0,
    };
    db.initConfig(cfg);

    const chapterNames = ['Highlights', 'Moments', 'Portraits', 'Finale'];
    const chapters = chapterNames.map((name, i) => ({
      id: makeId('ch'),
      name,
      colorHex: CHAPTER_COLORS[i],
      sortOrder: i,
      targetSpreads: null,
      isLocked: false,
    }));
    db.saveMutableState(cfg, chapters, []);

    const ingestedPhotos = [];
    for (let i = 0; i < dl.files.length; i++) {
      const { path: fp, asset } = dl.files[i];
      mainWindow?.webContents.send('demo:progress', {
        collectionId: col.id,
        phase: 'importing',
        current: i + 1,
        total: dl.files.length,
        bytesDownloaded: 0,
        totalBytes: 0,
        speedBps: 0,
        message: `Generating thumbnails ${i + 1} / ${dl.files.length}: ${asset.title}`,
      });
      try {
        const photoId = makeId('ph');
        const ing = await ingestImageFile(fp, path.join(folderPath, 'cache'), photoId);
        const rec = {
          id: photoId,
          originalPath: fp,
          filename: asset.filename,
          fileSize: ing.fileSize,
          mtimeMs: ing.mtimeMs,
          contentHash: ing.contentHash,
          perceptualHash: ing.perceptualHash,
          widthPx: ing.widthPx,
          heightPx: ing.heightPx,
          aspectRatio: ing.aspectRatio,
          capturedAt: new Date(Date.now() - (dl.files.length - i) * 60000).toISOString(),
          cameraModel: `${asset.photographer} · ${asset.license}`,
          blurScore: ing.blurScore,
          status: (i % 3 === 0 ? 'favorite' : 'keep') as 'favorite' | 'keep',
          rating: i % 3 === 0 ? 5 : 4,
          colorLabel: i % 3 === 0 ? 'amber' : null,
          isFlagged: i % 3 === 0,
          selectionRound: 1,
          chapterId: chapters[Math.min(chapters.length - 1, Math.floor((i / dl.files.length) * chapters.length))].id,
          isMissing: false,
          duplicateGroup: null,
          importedAt: new Date().toISOString(),
        };
        db.insertPhoto(rec);
        ingestedPhotos.push({ ...rec, thumbUrl: db.mediaUrl('thumbs', photoId), previewUrl: db.mediaUrl('previews', photoId) });
      } catch (err) {
        console.warn('Demo ingest skipped:', fp, err);
      }
    }

    mainWindow?.webContents.send('demo:progress', {
      collectionId: col.id,
      phase: 'building',
      current: dl.files.length,
      total: dl.files.length,
      bytesDownloaded: 0,
      totalBytes: 0,
      speedBps: 0,
      message: input.mode === 'ready_made' ? 'Designing 9 showcase spreads…' : 'Preparing blank editor workspace…',
    });

    const spreads =
      input.mode === 'ready_made'
        ? buildReadyMadeDemoSpreads(col.name, cfg, ingestedPhotos, chapters.map((c) => c.id))
        : [createEmptySpread(cfg, chapters[0].id)];

    if (ingestedPhotos[0]) cfg.coverPhotoId = ingestedPhotos[0].id;
    db.saveMutableState(cfg, chapters, spreads);

    const reg = readRegistry();
    reg.unshift({ id, folderPath, name: cfg.name, updatedAt: new Date().toISOString(), isDemo: true });
    writeRegistry(reg);

    mainWindow?.webContents.send('demo:progress', {
      collectionId: col.id,
      phase: 'done',
      current: dl.files.length,
      total: dl.files.length,
      bytesDownloaded: 0,
      totalBytes: 0,
      speedBps: 0,
      message: `Ready! Opened ${col.name}`,
    });
    return { state: db.getFullState(), skipped: dl.skipped };
  });

  ipcMain.handle('demo:importIntoProject', async (_e, rawInput) => {
    const input = z.object({ projectId: z.string(), collectionId: z.string() }).parse(rawInput);
    const col = getCollectionById(input.collectionId);
    if (!col) throw new Error(`Unknown demo collection: ${input.collectionId}`);
    const db = getDb(input.projectId);
    const st = db.getFullState();
    const defaultChapterId = st.chapters[0]?.id ?? null;

    const dl = await downloadDemoCollection(input.collectionId, demoCacheRoot(), (ev) => {
      mainWindow?.webContents.send('demo:progress', ev);
    });

    const added = [];
    let skipped = dl.skipped;
    for (let i = 0; i < dl.files.length; i++) {
      const { path: fp, asset } = dl.files[i];
      mainWindow?.webContents.send('demo:progress', {
        collectionId: col.id,
        phase: 'importing',
        current: i + 1,
        total: dl.files.length,
        bytesDownloaded: 0,
        totalBytes: 0,
        speedBps: 0,
        message: `Importing ${i + 1} / ${dl.files.length} into "${st.config.name}"…`,
      });
      try {
        const photoId = makeId('ph');
        const ing = await ingestImageFile(fp, path.join(db.folderPath, 'cache'), photoId);
        const rec = {
          id: photoId,
          originalPath: fp,
          filename: asset.filename,
          fileSize: ing.fileSize,
          mtimeMs: ing.mtimeMs,
          contentHash: ing.contentHash,
          perceptualHash: ing.perceptualHash,
          widthPx: ing.widthPx,
          heightPx: ing.heightPx,
          aspectRatio: ing.aspectRatio,
          capturedAt: new Date(Date.now() - (dl.files.length - i) * 60000).toISOString(),
          cameraModel: `${asset.photographer} · ${asset.license}`,
          blurScore: ing.blurScore,
          status: 'unreviewed' as const,
          rating: 0,
          colorLabel: null,
          isFlagged: false,
          selectionRound: 1,
          chapterId: defaultChapterId,
          isMissing: false,
          duplicateGroup: null,
          importedAt: new Date().toISOString(),
        };
        db.insertPhoto(rec);
        added.push({ ...rec, thumbUrl: db.mediaUrl('thumbs', photoId), previewUrl: db.mediaUrl('previews', photoId) });
      } catch {
        skipped += 1;
      }
    }
    db.writeManifest();
    mainWindow?.webContents.send('demo:progress', {
      collectionId: col.id,
      phase: 'done',
      current: dl.files.length,
      total: dl.files.length,
      bytesDownloaded: 0,
      totalBytes: 0,
      speedBps: 0,
      message: `Imported ${added.length} sample photo(s)`,
    });
    return { added, skipped };
  });

  ipcMain.handle('project:saveDemoAsPersonal', (_e, projectId: string) => {
    const reg = readRegistry();
    const srcEntry = reg.find((e) => e.id === projectId);
    if (!srcEntry) throw new Error('Project not found');
    const srcDb = getDb(projectId);
    try { srcDb.db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } catch { /* ignore */ }
    const newId = makeId('proj');
    const cleanTitle = srcEntry.name.replace(/\s*\(Demo\)$/i, '').trim() || 'My Album';
    const destFolder = path.join(projectsRoot(), `${cleanTitle.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40)}_${newId.slice(-8)}.albumproj`);
    fs.mkdirSync(destFolder, { recursive: true });
    for (const sub of ['cache', 'assets', 'demo-originals']) {
      const sp = path.join(srcEntry.folderPath, sub);
      if (fs.existsSync(sp)) fs.cpSync(sp, path.join(destFolder, sub), { recursive: true });
    }
    srcDb.db.exec(`VACUUM INTO '${path.join(destFolder, 'project.sqlite').replace(/'/g, "''")}'`);
    const destDb = new ProjectDatabase(destFolder, newId, true);
    const cfg = destDb.getConfig();
    cfg.name = cleanTitle;
    const st = destDb.getFullState();
    destDb.saveMutableState(cfg, st.chapters, st.spreads);
    openDbs.set(newId, destDb);
    reg.unshift({ id: newId, folderPath: destFolder, name: cleanTitle, updatedAt: new Date().toISOString(), isDemo: false });
    writeRegistry(reg);
    return summarize(reg[0]);
  });

  ipcMain.handle('system:openPath', async (_e, targetPath: string) => {
    await shell.openPath(targetPath);
  });
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../build/icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    title: 'PixThari — Weave your memories.',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#101215',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Custom menu prevents Electron's default Edit->Undo/Redo role from swallowing Ctrl+Z/Ctrl+Y
  const menu = Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [{ role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => mainWindow?.webContents.send('menu:undo'),
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: () => mainWindow?.webContents.send('menu:redo'),
        },
        {
          label: 'Redo (Y)',
          accelerator: 'CmdOrCtrl+Y',
          visible: false,
          click: () => mainWindow?.webContents.send('menu:redo'),
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About PixThari',
          click: () => {
            dialog.showMessageBox(mainWindow!, {
              type: 'info',
              title: 'About PixThari',
              message: `PixThari v${app.getVersion()}`,
              detail:
                'Weave your memories.\nநினைவுகளை அழகாய் நெய்வோம்.\n\nA free, open-source professional photo album designer.\nLicense: MIT\nGitHub: https://github.com/aravindarts/PixThari',
            });
          },
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  setupMediaProtocol();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  for (const db of openDbs.values()) db.close();
  openDbs.clear();
  if (process.platform !== 'darwin') app.quit();
});
