/**
 * Built-in node:sqlite (DatabaseSync, WAL mode) Local Project Database
 * Mirrors docs/ARCHITECTURE_AND_SCHEMA.md with zero native C++ addon builds.
 */

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ChapterRecord,
  CustomPresetRecord,
  ExportJobRecord,
  PhotoRecord,
  ProjectConfig,
  ProjectState,
  ProofCommentRecord,
  SavedStyleRecord,
  SnapshotDiffItem,
  SnapshotRecord,
  SpreadRecord,
  SpreadVariant,
} from '../src/shared/types';
import { getPlacedPhotoIds } from '../src/shared/layoutEngine';
import { makeId } from '../src/shared/units';

export interface RegistryEntry {
  id: string;
  folderPath: string;
  name: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface SaveStateResult {
  revision: number;
  savedAt: string;
  missingMediaRefs: string[];
}

export interface ProjectIntegrityReport {
  ok: boolean;
  sqliteIntegrity: string;
  revision: number;
  missingMediaRefs: string[];
  backupFiles: string[];
}

function writeFileAtomicSync(targetPath: string, data: string): void {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, data, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_config (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  name                TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending',
  unit                TEXT NOT NULL DEFAULT 'in',
  preset_name         TEXT NOT NULL,
  trim_width_mm       REAL NOT NULL,
  trim_height_mm      REAL NOT NULL,
  bleed_mm            REAL NOT NULL,
  gutter_width_mm     REAL NOT NULL,
  safe_margin_mm      REAL NOT NULL,
  default_dpi         INTEGER NOT NULL DEFAULT 300,
  default_color_icc   TEXT NOT NULL DEFAULT 'srgb',
  default_style_mode  TEXT NOT NULL DEFAULT 'fit',
  default_margin_mm   REAL NOT NULL DEFAULT 15.0,
  default_gap_mm      REAL NOT NULL DEFAULT 4.0,
  default_bg_hex      TEXT NOT NULL DEFAULT '#FFFFFF',
  cover_photo_id      TEXT,
  target_spreads      INTEGER NOT NULL DEFAULT 20,
  max_photos_spread   INTEGER NOT NULL DEFAULT 6,
  hours_saved_seconds INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  color_hex      TEXT NOT NULL,
  sort_order     INTEGER NOT NULL,
  target_spreads INTEGER,
  is_locked      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
  id                TEXT PRIMARY KEY,
  original_path     TEXT NOT NULL,
  filename          TEXT NOT NULL,
  file_size         INTEGER NOT NULL,
  mtime_ms          INTEGER NOT NULL,
  content_hash      TEXT,
  perceptual_hash   TEXT,
  width_px          INTEGER NOT NULL,
  height_px         INTEGER NOT NULL,
  aspect_ratio      REAL NOT NULL,
  captured_at       TEXT,
  camera_model      TEXT,
  blur_score        REAL,
  status            TEXT NOT NULL DEFAULT 'unreviewed',
  rating            INTEGER NOT NULL DEFAULT 0,
  color_label       TEXT,
  is_flagged        INTEGER NOT NULL DEFAULT 0,
  selection_round   INTEGER NOT NULL DEFAULT 1,
  chapter_id        TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  is_missing        INTEGER NOT NULL DEFAULT 0,
  duplicate_group   TEXT,
  imported_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spreads (
  id               TEXT PRIMARY KEY,
  chapter_id       TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  sort_order       INTEGER NOT NULL,
  kind             TEXT NOT NULL DEFAULT 'spread',
  active_variant   INTEGER NOT NULL DEFAULT 0,
  is_locked        INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spread_variants (
  id                 TEXT PRIMARY KEY,
  spread_id          TEXT NOT NULL REFERENCES spreads(id) ON DELETE CASCADE,
  variant_index      INTEGER NOT NULL,
  label              TEXT NOT NULL,
  editor_mode        TEXT NOT NULL DEFAULT 'reactive',
  style_mode         TEXT NOT NULL DEFAULT 'fit',
  sheet_split        INTEGER NOT NULL DEFAULT 0,
  margins_linked     INTEGER NOT NULL DEFAULT 1,
  margins_json       TEXT NOT NULL,
  gap_mm             REAL NOT NULL,
  bg_hex             TEXT NOT NULL DEFAULT '#FFFFFF',
  shuffle_seed       INTEGER NOT NULL DEFAULT 0,
  trees_json         TEXT NOT NULL,
  elements_json      TEXT NOT NULL DEFAULT '[]',
  photo_styles_json  TEXT NOT NULL DEFAULT '{}',
  layout_score_json  TEXT,
  revision           INTEGER NOT NULL DEFAULT 1,
  updated_at         TEXT NOT NULL,
  UNIQUE (spread_id, variant_index)
);

CREATE TABLE IF NOT EXISTS spread_photo_refs (
  spread_id     TEXT NOT NULL REFERENCES spreads(id) ON DELETE CASCADE,
  variant_index INTEGER NOT NULL,
  photo_id      TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  PRIMARY KEY (spread_id, variant_index, photo_id)
);

CREATE TABLE IF NOT EXISTS snapshots (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL,
  spreads_digest TEXT NOT NULL,
  payload_json   TEXT NOT NULL,
  created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id             TEXT PRIMARY KEY,
  output_dir     TEXT NOT NULL,
  format         TEXT NOT NULL,
  dpi            INTEGER NOT NULL,
  color_icc      TEXT NOT NULL,
  spread_range   TEXT NOT NULL,
  status         TEXT NOT NULL,
  created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_presets (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  photo_count       INTEGER NOT NULL,
  category          TEXT NOT NULL,
  frames_json       TEXT NOT NULL,
  supported_ratios  TEXT NOT NULL,
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_styles (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proofing_comments (
  id          TEXT PRIMARY KEY,
  spread_id   TEXT NOT NULL,
  author      TEXT NOT NULL,
  body        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'comment',
  resolved    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);
`;

export function spreadDigest(sp: SpreadRecord): string {
  const v = sp.variants[sp.activeVariant] || sp.variants[0];
  return JSON.stringify({ k: sp.kind, c: sp.chapterId, l: sp.isLocked, v });
}

export class ProjectDatabase {
  public readonly db: DatabaseSync;
  public readonly folderPath: string;
  public projectId: string;
  public readonly recoveredFromCrash: boolean;

  constructor(folderPath: string, projectId?: string, forceProjectId = false) {
    this.folderPath = folderPath;
    fs.mkdirSync(path.join(folderPath, 'cache', 'thumbs'), { recursive: true });
    fs.mkdirSync(path.join(folderPath, 'cache', 'previews'), { recursive: true });
    fs.mkdirSync(path.join(folderPath, 'backups'), { recursive: true });

    const dbPath = path.join(folderPath, 'project.sqlite');
    this.db = new DatabaseSync(dbPath);
    this.db.exec(SCHEMA_SQL);
    // Safe additive migrations for existing v1 projects
    try {
      this.db.exec(`ALTER TABLE spread_variants ADD COLUMN active_preset_id TEXT`);
    } catch {
      // Column already exists
    }
    try {
      this.db.exec(`ALTER TABLE spread_variants ADD COLUMN background_json TEXT`);
    } catch {
      // Column already exists
    }

    const prevSession = this.db.prepare(`SELECT value FROM meta WHERE key = 'session_active'`).get() as { value: string } | undefined;
    this.recoveredFromCrash = prevSession?.value === '1';

    const existingId = this.db.prepare(`SELECT value FROM meta WHERE key = 'project_id'`).get() as { value: string } | undefined;
    if (forceProjectId && projectId) {
      this.projectId = projectId;
      this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('project_id', ?)`).run(this.projectId);
    } else if (existingId) {
      this.projectId = existingId.value;
    } else {
      this.projectId = projectId || makeId('proj');
      this.db.prepare(`INSERT INTO meta (key, value) VALUES ('project_id', ?)`).run(this.projectId);
    }
    this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '2')`).run();
    this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('session_active', '1')`).run();
  }

  public initConfig(config: ProjectConfig): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT OR REPLACE INTO project_config (
          id, name, status, unit, preset_name, trim_width_mm, trim_height_mm, bleed_mm,
          gutter_width_mm, safe_margin_mm, default_dpi, default_color_icc, default_style_mode,
          default_margin_mm, default_gap_mm, default_bg_hex, cover_photo_id,
          target_spreads, max_photos_spread, hours_saved_seconds, created_at, updated_at
        ) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        config.name,
        config.status,
        config.unit,
        config.presetName,
        config.trimWidthMm,
        config.trimHeightMm,
        config.bleedMm,
        config.gutterWidthMm,
        config.safeMarginMm,
        config.defaultDpi,
        config.defaultColorIcc,
        config.defaultStyleMode,
        config.defaultMarginMm,
        config.defaultGapMm,
        config.defaultBgHex,
        config.coverPhotoId,
        config.targetSpreads,
        config.maxPhotosSpread,
        config.hoursSavedSeconds || 0,
        now,
        now
      );
    this.writeManifest();
  }

  public getConfig(): ProjectConfig {
    const r = this.db.prepare(`SELECT * FROM project_config WHERE id = 1`).get() as Record<string, any>;
    return {
      name: r.name,
      status: r.status,
      unit: r.unit,
      presetName: r.preset_name,
      trimWidthMm: r.trim_width_mm,
      trimHeightMm: r.trim_height_mm,
      bleedMm: r.bleed_mm,
      gutterWidthMm: r.gutter_width_mm,
      safeMarginMm: r.safe_margin_mm,
      defaultDpi: r.default_dpi,
      defaultColorIcc: r.default_color_icc,
      defaultStyleMode: r.default_style_mode,
      defaultMarginMm: r.default_margin_mm,
      defaultGapMm: r.default_gap_mm,
      defaultBgHex: r.default_bg_hex,
      coverPhotoId: r.cover_photo_id,
      targetSpreads: r.target_spreads,
      maxPhotosSpread: r.max_photos_spread,
      hoursSavedSeconds: r.hours_saved_seconds || 0,
    };
  }

  public mediaUrl(kind: 'thumbs' | 'previews', photoId: string): string {
    return `media://${encodeURIComponent(this.projectId)}/${kind}/${encodeURIComponent(photoId)}.webp`;
  }

  public getFullState(): ProjectState {
    const config = this.getConfig();
    const chapters = (this.db.prepare(`SELECT * FROM chapters ORDER BY sort_order ASC`).all() as any[]).map(
      (c): ChapterRecord => ({
        id: c.id,
        name: c.name,
        colorHex: c.color_hex,
        sortOrder: c.sort_order,
        targetSpreads: c.target_spreads,
        isLocked: Boolean(c.is_locked),
      })
    );

    const photos = (this.db.prepare(`SELECT * FROM photos ORDER BY captured_at ASC, filename ASC`).all() as any[]).map(
      (p): PhotoRecord => ({
        id: p.id,
        originalPath: p.original_path,
        filename: p.filename,
        fileSize: p.file_size,
        mtimeMs: p.mtime_ms,
        contentHash: p.content_hash,
        perceptualHash: p.perceptual_hash,
        widthPx: p.width_px,
        heightPx: p.height_px,
        aspectRatio: p.aspect_ratio,
        capturedAt: p.captured_at,
        cameraModel: p.camera_model,
        blurScore: p.blur_score,
        status: p.status,
        rating: p.rating,
        colorLabel: p.color_label,
        isFlagged: Boolean(p.is_flagged),
        selectionRound: p.selection_round,
        chapterId: p.chapter_id,
        isMissing: Boolean(p.is_missing),
        duplicateGroup: p.duplicate_group,
        thumbUrl: this.mediaUrl('thumbs', p.id),
        previewUrl: this.mediaUrl('previews', p.id),
        importedAt: p.imported_at,
      })
    );

    const spreadRows = this.db.prepare(`SELECT * FROM spreads ORDER BY sort_order ASC`).all() as any[];
    const varRows = this.db.prepare(`SELECT * FROM spread_variants ORDER BY variant_index ASC`).all() as any[];
    const varsBySpread = new Map<string, SpreadVariant[]>();
    for (const v of varRows) {
      if (!varsBySpread.has(v.spread_id)) varsBySpread.set(v.spread_id, []);
      varsBySpread.get(v.spread_id)!.push({
        id: v.id,
        variantIndex: v.variant_index,
        label: v.label,
        editorMode: v.editor_mode,
        styleMode: v.style_mode,
        sheetSplit: Boolean(v.sheet_split),
        marginsLinked: Boolean(v.margins_linked),
        margins: JSON.parse(v.margins_json),
        gapMm: v.gap_mm,
        bgHex: v.bg_hex,
        shuffleSeed: v.shuffle_seed,
        trees: JSON.parse(v.trees_json),
        elements: JSON.parse(v.elements_json),
        photoStyles: JSON.parse(v.photo_styles_json || '{}'),
        background: v.background_json ? JSON.parse(v.background_json) : null,
        activePresetId: v.active_preset_id ?? null,
        layoutScore: v.layout_score_json ? JSON.parse(v.layout_score_json) : null,
        revision: v.revision,
        updatedAt: v.updated_at,
      });
    }

    const spreads: SpreadRecord[] = spreadRows.map((s) => ({
      id: s.id,
      chapterId: s.chapter_id,
      sortOrder: s.sort_order,
      kind: s.kind,
      activeVariant: s.active_variant,
      isLocked: Boolean(s.is_locked),
      variants: varsBySpread.get(s.id) || [],
      updatedAt: s.updated_at,
    }));

    const snapshots = this.listSnapshots(spreads);
    const exportJobs = (this.db.prepare(`SELECT * FROM export_jobs ORDER BY created_at DESC LIMIT 20`).all() as any[]).map(
      (j): ExportJobRecord => ({
        id: j.id,
        outputDir: j.output_dir,
        format: j.format,
        dpi: j.dpi,
        colorIcc: j.color_icc,
        spreadRange: j.spread_range,
        status: j.status,
        createdAt: j.created_at,
      })
    );

    return {
      id: this.projectId,
      folderPath: this.folderPath,
      config,
      chapters,
      photos,
      spreads,
      snapshots,
      exportJobs,
      customPresets: this.listCustomPresets(),
      savedStyles: this.listSavedStyles(),
      proofComments: this.listProofComments(),
      recoveredFromCrash: this.recoveredFromCrash,
    };
  }

  public listCustomPresets(): CustomPresetRecord[] {
    return (this.db.prepare(`SELECT * FROM custom_presets ORDER BY created_at DESC`).all() as any[]).map((r) => ({
      id: r.id,
      name: r.name,
      photoCount: r.photo_count,
      category: r.category,
      frames: JSON.parse(r.frames_json),
      supportedRatios: JSON.parse(r.supported_ratios),
      isCustom: true,
      createdAt: r.created_at,
    }));
  }

  public upsertCustomPreset(p: CustomPresetRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO custom_presets (id, name, photo_count, category, frames_json, supported_ratios, created_at)
         VALUES (?,?,?,?,?,?,?)`
      )
      .run(p.id, p.name, p.photoCount, p.category, JSON.stringify(p.frames), JSON.stringify(p.supportedRatios), p.createdAt);
  }

  public deleteCustomPreset(id: string): void {
    this.db.prepare(`DELETE FROM custom_presets WHERE id = ?`).run(id);
  }

  public listSavedStyles(): SavedStyleRecord[] {
    return (this.db.prepare(`SELECT * FROM saved_styles ORDER BY created_at DESC`).all() as any[]).map((r) => ({
      id: r.id,
      name: r.name,
      payload: JSON.parse(r.payload_json),
      createdAt: r.created_at,
    }));
  }

  public upsertSavedStyle(s: SavedStyleRecord): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO saved_styles (id, name, payload_json, created_at) VALUES (?,?,?,?)`)
      .run(s.id, s.name, JSON.stringify(s.payload), s.createdAt);
  }

  public deleteSavedStyle(id: string): void {
    this.db.prepare(`DELETE FROM saved_styles WHERE id = ?`).run(id);
  }

  public listProofComments(): ProofCommentRecord[] {
    return (this.db.prepare(`SELECT * FROM proofing_comments ORDER BY created_at ASC`).all() as any[]).map((r) => ({
      id: r.id,
      spreadId: r.spread_id,
      author: r.author,
      body: r.body,
      kind: r.kind,
      resolved: Boolean(r.resolved),
      createdAt: r.created_at,
    }));
  }

  public upsertProofComment(c: ProofCommentRecord): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO proofing_comments (id, spread_id, author, body, kind, resolved, created_at) VALUES (?,?,?,?,?,?,?)`)
      .run(c.id, c.spreadId, c.author, c.body, c.kind, c.resolved ? 1 : 0, c.createdAt);
  }

  public deleteProofComment(id: string): void {
    this.db.prepare(`DELETE FROM proofing_comments WHERE id = ?`).run(id);
  }

  public saveMutableState(config: ProjectConfig, chapters: ChapterRecord[], spreads: SpreadRecord[]): SaveStateResult {
    const now = new Date().toISOString();
    const missingMediaRefs: string[] = [];
    let revision = 1;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prevRevRow = this.db.prepare(`SELECT value FROM meta WHERE key = 'save_revision'`).get() as { value: string } | undefined;
      revision = (prevRevRow ? Number(prevRevRow.value) || 0 : 0) + 1;

      this.db
        .prepare(
          `UPDATE project_config SET
            name=?, status=?, unit=?, preset_name=?, trim_width_mm=?, trim_height_mm=?,
            bleed_mm=?, gutter_width_mm=?, safe_margin_mm=?, default_dpi=?, default_color_icc=?,
            default_style_mode=?, default_margin_mm=?, default_gap_mm=?, default_bg_hex=?,
            cover_photo_id=?, target_spreads=?, max_photos_spread=?, hours_saved_seconds=?, updated_at=?
           WHERE id = 1`
        )
        .run(
          config.name, config.status, config.unit, config.presetName, config.trimWidthMm,
          config.trimHeightMm, config.bleedMm, config.gutterWidthMm, config.safeMarginMm,
          config.defaultDpi, config.defaultColorIcc, config.defaultStyleMode, config.defaultMarginMm,
          config.defaultGapMm, config.defaultBgHex, config.coverPhotoId, config.targetSpreads,
          config.maxPhotosSpread, config.hoursSavedSeconds || 0, now
        );

      // Upsert chapters cleanly without cascading photo deletions
      const existingCh = new Set((this.db.prepare(`SELECT id FROM chapters`).all() as any[]).map((r) => r.id));
      const keepCh = new Set(chapters.map((c) => c.id));
      for (const oldId of existingCh) {
        if (!keepCh.has(oldId)) this.db.prepare(`DELETE FROM chapters WHERE id = ?`).run(oldId);
      }
      const upsertCh = this.db.prepare(
        `INSERT OR REPLACE INTO chapters (id, name, color_hex, sort_order, target_spreads, is_locked, created_at)
         VALUES (?,?,?,?,?,?, COALESCE((SELECT created_at FROM chapters WHERE id=?), ?))`
      );
      chapters.forEach((c, idx) => {
        upsertCh.run(c.id, c.name, c.colorHex, idx, c.targetSpreads, c.isLocked ? 1 : 0, c.id, now);
      });

      // Replace spreads, variants & photo refs atomically
      this.db.exec(`DELETE FROM spread_photo_refs; DELETE FROM spread_variants; DELETE FROM spreads;`);
      const insSpread = this.db.prepare(
        `INSERT INTO spreads (id, chapter_id, sort_order, kind, active_variant, is_locked, updated_at) VALUES (?,?,?,?,?,?,?)`
      );
      const insVar = this.db.prepare(
        `INSERT INTO spread_variants (
          id, spread_id, variant_index, label, editor_mode, style_mode, sheet_split, margins_linked,
          margins_json, gap_mm, bg_hex, shuffle_seed, trees_json, elements_json, photo_styles_json,
          background_json, active_preset_id, layout_score_json, revision, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      );
      const insRef = this.db.prepare(
        `INSERT OR IGNORE INTO spread_photo_refs (spread_id, variant_index, photo_id) VALUES (?,?,?)`
      );

      const knownPhotos = new Set((this.db.prepare(`SELECT id FROM photos`).all() as any[]).map((r) => r.id));

      spreads.forEach((sp, idx) => {
        insSpread.run(sp.id, sp.chapterId, idx, sp.kind, sp.activeVariant, sp.isLocked ? 1 : 0, now);
        for (const v of sp.variants) {
          insVar.run(
            v.id, sp.id, v.variantIndex, v.label, v.editorMode, v.styleMode,
            v.sheetSplit ? 1 : 0, v.marginsLinked ? 1 : 0,
            JSON.stringify(v.margins), v.gapMm, v.bgHex, v.shuffleSeed || 0,
            JSON.stringify(v.trees), JSON.stringify(v.elements), JSON.stringify(v.photoStyles || {}),
            v.background ? JSON.stringify(v.background) : null,
            v.activePresetId ?? null, v.layoutScore ? JSON.stringify(v.layoutScore) : null, v.revision || 1, now
          );
          for (const pid of getPlacedPhotoIds(v)) {
            if (knownPhotos.has(pid)) insRef.run(sp.id, v.variantIndex, pid);
            else if (!missingMediaRefs.includes(pid)) missingMediaRefs.push(pid);
          }
        }
      });

      this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('save_revision', ?)`).run(String(revision));
      this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('last_saved_at', ?)`).run(now);
      this.db.exec('COMMIT');
      this.writeManifest();
      return { revision, savedAt: now, missingMediaRefs };
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw err;
    }
  }

  public insertPhoto(p: Omit<PhotoRecord, 'thumbUrl' | 'previewUrl'>): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO photos (
          id, original_path, filename, file_size, mtime_ms, content_hash, perceptual_hash,
          width_px, height_px, aspect_ratio, captured_at, camera_model, blur_score,
          status, rating, color_label, is_flagged, selection_round, chapter_id,
          is_missing, duplicate_group, imported_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        p.id, p.originalPath, p.filename, p.fileSize, p.mtimeMs, p.contentHash, p.perceptualHash,
        p.widthPx, p.heightPx, p.aspectRatio, p.capturedAt, p.cameraModel, p.blurScore,
        p.status, p.rating, p.colorLabel, p.isFlagged ? 1 : 0, p.selectionRound, p.chapterId,
        p.isMissing ? 1 : 0, p.duplicateGroup, p.importedAt
      );
  }

  public updatePhotoPatch(photoId: string, patch: Partial<PhotoRecord>): void {
    const map: Record<string, string> = {
      status: 'status',
      rating: 'rating',
      colorLabel: 'color_label',
      chapterId: 'chapter_id',
      duplicateGroup: 'duplicate_group',
      isMissing: 'is_missing',
      originalPath: 'original_path',
    };
    const sets: string[] = [];
    const vals: any[] = [];
    for (const [k, col] of Object.entries(map)) {
      if (k in patch) {
        sets.push(`${col} = ?`);
        const v = (patch as any)[k];
        vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
      }
    }
    if ('isFlagged' in patch) {
      sets.push(`is_flagged = ?`);
      vals.push(patch.isFlagged ? 1 : 0);
    }
    if (!sets.length) return;
    vals.push(photoId);
    this.db.prepare(`UPDATE photos SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
  }

  public createSnapshot(name: string, kind: 'manual' | 'auto' | 'pre_export', spreads: SpreadRecord[], chapters: ChapterRecord[]): SnapshotRecord {
    const id = makeId('snap');
    const createdAt = new Date().toISOString();
    const digests: Record<string, string> = {};
    for (const sp of spreads) digests[sp.id] = spreadDigest(sp);
    this.db
      .prepare(`INSERT INTO snapshots (id, name, kind, spreads_digest, payload_json, created_at) VALUES (?,?,?,?,?,?)`)
      .run(id, name, kind, JSON.stringify(digests), JSON.stringify({ spreads, chapters }), createdAt);
    return { id, name, kind, spreadCount: spreads.length, createdAt, diffs: [] };
  }

  public listSnapshots(currentSpreads: SpreadRecord[]): SnapshotRecord[] {
    const rows = this.db.prepare(`SELECT * FROM snapshots ORDER BY created_at DESC LIMIT 30`).all() as any[];
    const curById = new Map(currentSpreads.map((s, i) => [s.id, { sp: s, idx: i, d: spreadDigest(s) }]));
    return rows.map((r) => {
      const payload = JSON.parse(r.payload_json) as { spreads: SpreadRecord[] };
      const digests = JSON.parse(r.spreads_digest) as Record<string, string>;
      const snapById = new Map(payload.spreads.map((s, i) => [s.id, { sp: s, idx: i, d: digests[s.id] || spreadDigest(s) }]));
      const diffs: SnapshotDiffItem[] = [];
      for (const [id, info] of snapById.entries()) {
        const cur = curById.get(id);
        if (!cur) diffs.push({ spreadId: id, status: 'removed', label: `Spread #${info.idx + 1}`, canRestore: true });
        else if (cur.d !== info.d) diffs.push({ spreadId: id, status: 'changed', label: `Spread #${cur.idx + 1}`, canRestore: true });
        else if (cur.idx !== info.idx) diffs.push({ spreadId: id, status: 'moved', label: `Spread #${cur.idx + 1} (was #${info.idx + 1})`, canRestore: true });
      }
      for (const [id, info] of curById.entries()) {
        if (!snapById.has(id)) diffs.push({ spreadId: id, status: 'new', label: `Spread #${info.idx + 1}`, canRestore: false });
      }
      return { id: r.id, name: r.name, kind: r.kind, spreadCount: payload.spreads.length, createdAt: r.created_at, diffs };
    });
  }

  public getSnapshotSpread(snapshotId: string, spreadId: string): SpreadRecord | null {
    const row = this.db.prepare(`SELECT payload_json FROM snapshots WHERE id = ?`).get(snapshotId) as { payload_json: string } | undefined;
    if (!row) return null;
    const payload = JSON.parse(row.payload_json) as { spreads: SpreadRecord[] };
    return payload.spreads.find((s) => s.id === spreadId) || null;
  }

  public recordExportJob(job: ExportJobRecord): void {
    this.db
      .prepare(`INSERT INTO export_jobs (id, output_dir, format, dpi, color_icc, spread_range, status, created_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(job.id, job.outputDir, job.format, job.dpi, job.colorIcc, job.spreadRange, job.status, job.createdAt);
  }

  public createBackupCopy(prefix = ''): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = path.join(this.folderPath, 'backups', `${prefix}${stamp}.sqlite`);
    this.db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    return dest;
  }

  public saveRollingRecoveryBackup(maxKeep = 5): string | null {
    try {
      const dest = this.createBackupCopy('auto-');
      const backupsDir = path.join(this.folderPath, 'backups');
      const autoFiles = fs
        .readdirSync(backupsDir)
        .filter((f) => f.startsWith('auto-') && f.endsWith('.sqlite'))
        .sort()
        .reverse();
      for (const stale of autoFiles.slice(maxKeep)) {
        try {
          fs.unlinkSync(path.join(backupsDir, stale));
        } catch {
          // Ignore transient lock
        }
      }
      return dest;
    } catch {
      return null;
    }
  }

  public verifyIntegrity(): ProjectIntegrityReport {
    const chk = this.db.prepare(`PRAGMA integrity_check`).get() as Record<string, string> | undefined;
    const sqliteIntegrity = chk ? Object.values(chk)[0] : 'unknown';
    const revRow = this.db.prepare(`SELECT value FROM meta WHERE key = 'save_revision'`).get() as { value: string } | undefined;
    const revision = revRow ? Number(revRow.value) || 0 : 0;
    const st = this.getFullState();
    const known = new Set(st.photos.map((p) => p.id));
    const missingMediaRefs: string[] = [];
    for (const sp of st.spreads) {
      for (const v of sp.variants) {
        for (const pid of getPlacedPhotoIds(v)) {
          if (!known.has(pid) && !missingMediaRefs.includes(pid)) missingMediaRefs.push(pid);
        }
      }
    }
    const backupsDir = path.join(this.folderPath, 'backups');
    const backupFiles = fs.existsSync(backupsDir)
      ? fs.readdirSync(backupsDir).filter((f) => f.endsWith('.sqlite')).sort().reverse()
      : [];
    return {
      ok: sqliteIntegrity === 'ok' && missingMediaRefs.length === 0,
      sqliteIntegrity,
      revision,
      missingMediaRefs,
      backupFiles,
    };
  }

  public writeManifest(): void {
    const cfg = this.getConfig();
    const photoCount = (this.db.prepare(`SELECT COUNT(*) AS c FROM photos`).get() as { c: number }).c;
    const spreadCount = (this.db.prepare(`SELECT COUNT(*) AS c FROM spreads`).get() as { c: number }).c;
    const revRow = this.db.prepare(`SELECT value FROM meta WHERE key = 'save_revision'`).get() as { value: string } | undefined;
    const manifest = {
      id: this.projectId,
      schemaVersion: 2,
      saveRevision: revRow ? Number(revRow.value) || 0 : 0,
      name: cfg.name,
      status: cfg.status,
      unit: cfg.unit,
      trimWidthMm: cfg.trimWidthMm,
      trimHeightMm: cfg.trimHeightMm,
      defaultDpi: cfg.defaultDpi,
      photoCount,
      spreadCount,
      hoursSavedSeconds: cfg.hoursSavedSeconds || 0,
      updatedAt: new Date().toISOString(),
    };
    writeFileAtomicSync(path.join(this.folderPath, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }

  public close(): void {
    try {
      this.db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('session_active', '0')`).run();
      this.db.close();
    } catch {
      // Ignore already closed
    }
  }
}
