# Local-First Architecture, SQLite Schema & Implementation Roadmap

This document specifies the **desktop architecture, database schema, IPC surface, export pipeline, crash-recovery design, and implementation phases** for our offline-only wedding album application.

---

## 1. System Architecture (Local-First Electron)

No backend server, no accounts, no cloud APIs, and no telemetry. All state lives on the user's machine.

```mermaid
flowchart TD
    subgraph Renderer["Renderer Process (React + TS + Konva + Zustand)"]
        UI["Workspace Shell & Inspector"]
        Canvas["Konva Spread Canvas (thumbnails/previews)"]
        Store["Zustand Store + Command History"]
        LE_R["layout-engine (pure TS, live drag/shuffle)"]
    end

    subgraph Main["Main Process (Node.js + Electron)"]
        IPC["Typed IPC Router"]
        DB["SQLite (better-sqlite3, WAL mode)"]
        FS["Project Folder & Backup Manager"]
        Pool["Worker Thread Pool"]
    end

    subgraph Workers["Background Worker Threads"]
        W_Ingest["Ingest: Sharp thumbnails, EXIF, SHA-256"]
        W_CV["Analysis: dHash dedupe, Laplacian blur, faces"]
        W_Auto["Auto-Generate: DP pagination + scoring"]
        W_Export["Export: Sharp high-res composite + ICC + PDF-lib"]
    end

    UI <--> Store
    Canvas <--> Store
    Store <--> LE_R
    Store <--> IPC
    IPC <--> DB
    IPC <--> FS
    IPC <--> Pool
    Pool --> W_Ingest
    Pool --> W_CV
    Pool --> W_Auto
    Pool --> W_Export
```

### Security & Sandbox Baseline

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` on all `BrowserWindow` instances.
- Expose a narrow, typed `window.albumApi` bridge via `preload.ts` using explicit IPC channels (no raw `fs` or `exec` pass-through).
- Custom `media://` protocol handler in Main serves cached thumbnails/previews strictly from the active project's cache directory (blocks arbitrary path traversal).

---

## 2. On-Disk Project Storage Layout

Each wedding album is a self-contained **project folder** (easy to copy to an external drive or NAS):

```text
MyWedding.albumproj/
├── project.sqlite             # Single source of truth (WAL mode)
├── project.sqlite-wal         # Transient crash-safe write-ahead log
├── project.sqlite-shm
├── manifest.json              # Lightweight summary (name, coverId, updatedAt, schemaVersion)
├── cache/
│   ├── thumbs/                # 400px long-edge WebP (grid, timeline, filmstrip)
│   │   └── <photoId>.webp
│   ├── previews/              # 2048px long-edge WebP (Konva canvas editing)
│   │   └── <photoId>.webp
│   └── spreads/               # Optional cached rendered timeline thumbnails
│       └── <spreadId>_v<rev>.webp
└── backups/                   # Rolling automatic snapshots (e.g. last 10)
    └── 2026-12-27_22-10-00.sqlite.gz
```

**Original photographs stay where the user keeps them** (never copied inside `.albumproj` by default). Every photo stores:
- `original_path` (absolute path) + optional `relative_hint` (helps relink whole folders when moving drives)
- `file_size`, `mtime_ms`, and `content_hash` (fast partial hash + full SHA-256 computed in background)
  - *NAS clock-skew tolerance:* Only mark an original as modified/re-render cache when `file_size` changes **or** `content_hash` differs — never blindly on `mtime_ms` alone!

---

## 3. SQLite Schema (`project.sqlite`)

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Keys: schema_version, app_version, last_opened_at, hours_saved_seconds

CREATE TABLE project_config (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  name                TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','selecting','editing','ready','exported')),
  unit                TEXT NOT NULL DEFAULT 'in'
                        CHECK (unit IN ('in','cm','mm','px')),
  preset_name         TEXT,
  trim_width_mm       REAL NOT NULL,
  trim_height_mm      REAL NOT NULL,
  bleed_mm            REAL NOT NULL DEFAULT 3.175,
  gutter_width_mm     REAL NOT NULL DEFAULT 12.7,
  safe_margin_mm      REAL NOT NULL DEFAULT 12.7,
  default_dpi         INTEGER NOT NULL DEFAULT 300,
  default_color_icc   TEXT NOT NULL DEFAULT 'srgb', -- srgb | adobergb | prophoto | path
  default_style_mode  TEXT NOT NULL DEFAULT 'fit'
                        CHECK (default_style_mode IN ('fit','expand')),
  default_margin_mm   REAL NOT NULL DEFAULT 15.0,
  default_gap_mm      REAL NOT NULL DEFAULT 4.0,
  default_bg_hex      TEXT NOT NULL DEFAULT '#FFFFFF',
  cover_photo_id      TEXT,
  target_spreads      INTEGER NOT NULL DEFAULT 30,
  max_photos_spread   INTEGER NOT NULL DEFAULT 6,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE TABLE photos (
  id                TEXT PRIMARY KEY,          -- UUIDv7
  original_path     TEXT NOT NULL,
  filename          TEXT NOT NULL,
  file_size         INTEGER NOT NULL,
  mtime_ms          INTEGER NOT NULL,
  content_hash      TEXT,                      -- SHA-256 (nullable until worker finishes)
  perceptual_hash   TEXT,                      -- 64-bit dHash hex for duplicate detection
  width_px          INTEGER NOT NULL,          -- EXIF-oriented pixel width
  height_px         INTEGER NOT NULL,          -- EXIF-oriented pixel height
  aspect_ratio      REAL NOT NULL,             -- width_px / height_px
  captured_at       TEXT,                      -- ISO-8601 EXIF DateTimeOriginal
  camera_model      TEXT,
  color_space       TEXT,
  exif_json         TEXT,
  blur_score        REAL,                      -- Laplacian variance (lower = blurrier)
  faces_json        TEXT,                      -- Optional cached MediaPipe face boxes [0..1]
  status            TEXT NOT NULL DEFAULT 'unreviewed'
                      CHECK (status IN ('unreviewed','keep','reject','favorite')),
  rating            INTEGER NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  color_label       TEXT,                      -- red | yellow | green | blue | purple | null
  is_flagged        INTEGER NOT NULL DEFAULT 0,
  selection_round   INTEGER NOT NULL DEFAULT 0,
  chapter_id        TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  is_missing        INTEGER NOT NULL DEFAULT 0,
  thumb_ready       INTEGER NOT NULL DEFAULT 0,
  preview_ready     INTEGER NOT NULL DEFAULT 0,
  duplicate_group   TEXT,
  notes             TEXT,
  imported_at       TEXT NOT NULL
);
CREATE INDEX idx_photos_chapter ON photos(chapter_id);
CREATE INDEX idx_photos_status ON photos(status, selection_round);
CREATE INDEX idx_photos_captured ON photos(captured_at);
CREATE INDEX idx_photos_dhash ON photos(perceptual_hash);

CREATE TABLE selection_rounds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  round_num   INTEGER NOT NULL UNIQUE,
  name        TEXT NOT NULL,                   -- e.g. "Round 1: First Pass", "Round 2: Top 150"
  target_max  INTEGER,
  created_at  TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE chapters (
  id             TEXT PRIMARY KEY,             -- UUIDv7
  name           TEXT NOT NULL,                -- e.g. "Preparation", "Ceremony"
  color_hex      TEXT NOT NULL,
  sort_order     INTEGER NOT NULL,
  target_spreads INTEGER,                      -- nullable = auto proportional
  min_spreads    INTEGER,
  max_spreads    INTEGER,
  is_locked      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL
);

CREATE TABLE spreads (
  id               TEXT PRIMARY KEY,           -- UUIDv7
  chapter_id       TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  sort_order       INTEGER NOT NULL,
  kind             TEXT NOT NULL DEFAULT 'spread'
                     CHECK (kind IN ('spread','blank','cover')),
  active_variant   INTEGER NOT NULL DEFAULT 0, -- 0..2 (up to 3 variants per spread)
  is_locked        INTEGER NOT NULL DEFAULT 0,
  notes            TEXT,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_spreads_order ON spreads(sort_order);

CREATE TABLE spread_variants (
  id                 TEXT PRIMARY KEY,         -- UUIDv7
  spread_id          TEXT NOT NULL REFERENCES spreads(id) ON DELETE CASCADE,
  variant_index      INTEGER NOT NULL CHECK (variant_index BETWEEN 0 AND 2),
  label              TEXT,                     -- optional "Hero option", etc.
  editor_mode        TEXT NOT NULL DEFAULT 'reactive'
                       CHECK (editor_mode IN ('reactive','free')),
  style_mode         TEXT NOT NULL DEFAULT 'fit'
                       CHECK (style_mode IN ('fit','expand')),
  sheet_split        INTEGER NOT NULL DEFAULT 0,
  margins_linked     INTEGER NOT NULL DEFAULT 1,
  -- JSON: { full: {t,r,b,l}, left?: {t,r,b,l}, right?: {t,r,b,l} }
  margins_json       TEXT NOT NULL,
  gap_mm             REAL NOT NULL,
  bg_hex             TEXT NOT NULL DEFAULT '#FFFFFF',
  bg_texture_path    TEXT,                     -- optional local paper texture overlay (Phase 2)
  shuffle_seed       INTEGER NOT NULL DEFAULT 0,
  -- Reactive tree(s) JSON: { full?: LayoutNode, left?: LayoutNode, right?: LayoutNode }
  layout_tree_json   TEXT,
  -- Free-mode / overlay elements JSON (photos in free mode + text boxes in either mode)
  elements_json      TEXT NOT NULL DEFAULT '[]',
  layout_score       REAL,
  revision           INTEGER NOT NULL DEFAULT 1,
  updated_at         TEXT NOT NULL,
  UNIQUE (spread_id, variant_index)
);

-- Denormalized join table for O(1) Used/Unused queries & referential safety
CREATE TABLE spread_photo_refs (
  spread_id     TEXT NOT NULL REFERENCES spreads(id) ON DELETE CASCADE,
  variant_index INTEGER NOT NULL,
  photo_id      TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  PRIMARY KEY (spread_id, variant_index, photo_id)
);
CREATE INDEX idx_spr_photo ON spread_photo_refs(photo_id);

-- Immutable album snapshots powering the Versions tab & spread-level Restore
CREATE TABLE snapshots (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,                -- e.g. "v1 Auto Draft", "Before Reception Re-edit"
  kind           TEXT NOT NULL CHECK (kind IN ('manual','auto','pre_export')),
  spreads_digest TEXT NOT NULL,                -- JSON map: { spreadId: contentHash } for instant diffing
  payload_json   TEXT NOT NULL,                -- Compressed/serialized chapters + spreads + variants
  created_at     TEXT NOT NULL
);

CREATE TABLE export_jobs (
  id             TEXT PRIMARY KEY,
  snapshot_id    TEXT REFERENCES snapshots(id) ON DELETE SET NULL,
  output_dir     TEXT NOT NULL,
  format         TEXT NOT NULL CHECK (format IN ('jpeg','png','tiff','pdf')),
  dpi            INTEGER NOT NULL,
  color_icc      TEXT NOT NULL,
  filename_tpl   TEXT NOT NULL,
  spread_range   TEXT NOT NULL,                -- e.g. "all" or "1-12,15"
  status         TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled')),
  progress_json  TEXT,
  warnings_json  TEXT,
  error_text     TEXT,
  started_at     TEXT,
  finished_at    TEXT
);

CREATE TABLE presets (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,                 -- e.g. "12×36 Flush-Mount (0.125" bleed)"
  category      TEXT NOT NULL CHECK (category IN ('spread','chapter')),
  payload_json  TEXT NOT NULL,
  is_builtin    INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL
);
```

### Entity Relationships

```mermaid
erDiagram
    CHAPTERS ||--o{ PHOTOS : contains
    CHAPTERS ||--o{ SPREADS : groups
    SPREADS ||--|{ SPREAD_VARIANTS : has_up_to_3
    SPREAD_VARIANTS ||--o{ SPREAD_PHOTO_REFS : tracks
    PHOTOS ||--o{ SPREAD_PHOTO_REFS : placed_in
    SNAPSHOTS ||--o{ EXPORT_JOBS : archived_for
```

---

## 4. Typed IPC Contract (Main ↔ Renderer)

All commands are validated with `zod` schemas in Main:

| Namespace | Key Commands | Notes |
| --- | --- | --- |
| `project.*` | `listRecent`, `create`, `open`, `duplicate`, `updateConfig`, `backup`, `restore`, `relinkFolder` | Emits `project:recoveryAvailable` if unclean exit marker found |
| `photos.*` | `importFiles`, `importFolder`, `list`, `setStatus`, `setChapter`, `relink`, `rescanMissing`, `getDuplicates`, `startAnalysis` | Streams progress events (`photos:ingestProgress`, `photos:thumbReady`) |
| `chapters.*` | `create`, `update`, `reorder`, `delete`, `suggestFromTimestamps`, `applyPreset` | Timestamp gap heuristic suggests boundaries without forcing them |
| `album.*` | `loadState`, `applyMutation`, `autoGenerate`, `applyGlobalStyle`, `createSnapshot`, `listSnapshots`, `diffSnapshot`, `restoreSpreadFromSnapshot` | `applyMutation` writes batched changes atomically inside a single SQLite transaction |
| `export.*` | `validate`, `start`, `cancel`, `openOutputFolder` | `validate` always runs pre-flight checks before `start` proceeds |
| `system.*` | `pickFiles`, `pickFolder`, `listFonts`, `getDiskSpace`, `getTheme` | Local fonts enumerated asynchronously so startup stays snappy |

---

## 5. Undo / Redo & Crash Recovery

- **Command pattern in Zustand:** Every user action produces a reversible `{ label, forwardOps[], backwardOps[], ts }` command capped at 100 entries in memory.
- **Single-undo global changes:** Applying `Expand/Fit`, `Sheet Split`, `Margin/Gap`, or `Auto-Generate` wraps every affected unlocked spread mutation into **one** command group.
- **Atomic persistence:** Every committed command writes to SQLite (`WAL` mode) on a `150 ms` debounce (or immediately on blur / before export / before close).
- **Unclean-exit guard:** On open, write `meta.session_active = '1'`. On clean quit, flip to `'0'`. If a project opens with `'1'`, prompt to continue from the WAL-recovered state or inspect the latest rolling backup in `backups/`.

---

## 6. High-Resolution Export Pipeline

```mermaid
sequenceDiagram
    participant U as User / UI
    participant M as Main Process
    participant V as Pre-Export Validator
    participant W as Export Worker (Sharp + PDF-lib)

    U->>M: export.validate(options)
    M->>V: Check originals, hash drift, DPI, safe/gutter, disk space
    V-->>U: ValidationReport (blockers[] + warnings[])
    U->>M: export.start(options)
    M->>M: Create 'pre_export' snapshot
    loop For each selected spread (1 at a time to bound RAM)
        M->>W: Render spread spec @ target DPI
        W->>W: Read originals (EXIF rotate, optional face-safe crop)
        W->>W: Resize with Lanczos3 to exact target px
        W->>W: Composite onto bleed canvas (bg + photos + rasterized text SVG)
        W->>W: Convert/embed ICC profile (sRGB default)
        W-->>M: Write JPEG / PNG / TIFF or append PDF page
    end
    M-->>U: Export complete + summary + open folder link
```

### Memory Budget Strategy (38.88 MP+ spreads)

At `36 × 12 in @ 300 DPI` (`10,800 × 3,600 px`), one raw RGBA buffer is **~155 MB**. To avoid crashing on 8 GB machines:
- Process **strictly one spread at a time** (bounded concurrency = 1; Sharp libvips cache trimmed via `sharp.cache({ memory: 256 })`).
- Stream/write each finished spread to disk immediately before decoding the next spread's originals.
- Downscale oversized 60 MP originals directly into their target slot pixel dimensions using Sharp's shrink-on-load (never hold 6 full 60 MP bitmaps in RAM simultaneously).
- Rasterize Free Mode text layers cleanly via SVG/Pango (Phase 1) with exact font metric parity against the Konva canvas; defer editable live-layer PSD/IDML export to Phase 2.

---

## 7. Performance Targets

| Scenario | Target |
| --- | --- |
| Cold app launch to Dashboard | `< 1.5 s` |
| Import 500 wedding JPEGs (progressive thumbnails) | First grid paint `< 2 s`; all 400 px thumbs `< 25 s` |
| Auto-Generate 40-spread / 180-photo album | `< 150 ms` |
| Shuffle single spread | `< 10 ms` |
| Konva canvas drag/pan/zoom on 6-photo spread | `60 fps` (using 2048 px previews, never originals) |
| Timeline scroll with 60 spreads | `60 fps` (virtualized window) |
| Export 40-spread `12×36"` @ 300 DPI JPEG | `< 90 s` on modern SSD, peak RSS `< 1.5 GB` |

---

## 8. Testing Strategy

- **Unit tests (Vitest):**
  - `packages/layout-engine`: all 9 invariants from [LAYOUT_ENGINE.md](LAYOUT_ENGINE.md#8-unit-test-verification-vectors) including property-based randomized trees.
  - `packages/core`: unit conversions, filename template expansion, pre-export validator, snapshot structural diffing, timestamp chapter-clustering heuristic, undo/redo command groups.
- **Integration tests (Vitest + temp SQLite):**
  - Full project lifecycle: create → import fixture images → selection rounds → auto-generate → mutate → undo/redo → snapshot restore → export `12×36" @ 150 DPI` sample spread and verify exact output pixel dimensions & ICC header with Sharp.
- **E2E tests (Playwright for Electron):**
  - Launch app → create project → import sample photos → triage 3 photos → generate draft → lock spread 1 → global style change (`Expand` → Undo) → export dry-run.

---

## 9. Implementation Roadmap

| Phase | Deliverable | Exit / Acceptance Criteria |
| --- | --- | --- |
| **0. Spec** *(current)* | [REA.md](REA.md), [LAYOUT_ENGINE.md](LAYOUT_ENGINE.md), [ARCHITECTURE_AND_SCHEMA.md](ARCHITECTURE_AND_SCHEMA.md) | User sign-off on scope & open trade-offs below |
| **1. Shell & Persistence** | Electron + React + Tailwind + TS monorepo (`packages/layout-engine`, `apps/desktop`), SQLite WAL schema, Project Dashboard, theme & unit preferences | Create/reopen/duplicate/backup a project offline; clean IPC types |
| **2. Photos, Selection & Chapters** | Progressive Sharp ingest worker, `media://` protocol, missing-file relink, swipe/keyboard selection rounds, dHash dedupe + blur score, chapter manager + timestamp auto-suggest | Import 500 photos smoothly; triage into rounds; Unused/Shortlisted/Rejected filters persist across restart |
| **3. Reactive Layout Engine** | Pure TS slice-tree solver, affine gap-aware exact math, archetypes, scoring, DP chapter pagination, shuffle seeds, locked spreads/chapters | 100% of Vitest invariants pass; 40-spread auto-gen `< 150 ms` |
| **4. Dual Editor (Konva)** | Automatic & Manual modes, drag/swap/insert/remove, Expand/Fit, Sheet Split, link/unlink margins, up to 3 variants/spread, Free Mode + `T` text + `X/Y/W/H`, undo/redo, Versions tab restore | Complete an entire multi-chapter wedding draft comfortably; single-undo global changes work |
| **5. Preview & Production Export** | Full-screen preview, pre-export validator, Sharp high-res JPEG/PNG/TIFF + ICC + PDF-lib spread export, NAS-safe change detection | Export sample `36×12" @ 300 DPI` spread = exact `10,800 × 3,600 px` (plus bleed) with valid sRGB ICC |
| **6. Hardening & Phase-2 Polish** | Large-library profiling, crash recovery drill, cover/spine spread option, optional MediaPipe face-aware crop, optional PSD/IDML export | Memory stays bounded; clean recovery after forced kill |

---

## 10. Open Trade-Offs to Confirm Before Scaffolding

1. **Workspace layout:** Start with a clean single-repo workspace inside PixThari, or build a **web-only Layout Engine Playground first** so you can visually test compositions in seconds before wiring Electron + Sharp?
2. **Phase-1 export scope:** Confirm **JPEG + PNG + TIFF + PDF** for Phase 1, deferring **layered PSD & IDML** until Phase 2.
3. **Optional CV (MediaPipe):** Confirm **deferring MediaPipe face detection** to Phase 2 (keeping Laplacian blur + dHash duplicate detection lightweight in pure Node/Sharp for Phase 1).
4. **Target default album preset:** Confirm your wedding album's target size (e.g. `12×36"` / `12×24"` / `10×20"` / `30×60 cm`), bleed, and DPI so we seed it as the default built-in preset.
