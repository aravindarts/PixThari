# Baseline Snapshot — `v0.5.0-backup`

- **Date:** 2026-12-28
- **Git Commit:** `9534d73` (`feat: initial PixThari v1.0.0 release (rebranded, offline-first album designer)`)
- **Backup Tag:** `v0.5.0-backup` (annotated tag pointing to `9534d73` on `master`)
- **Previous Tag:** `backup-v1.0.0` (preserved intact on `9534d73`)
- **Active Upgrade Branch:** `feature/pro-studio-upgrade` (branched from `9534d73`; `master` untouched)
- **Remote:** `https://github.com/aravindarts/PixThari.git` (`master` synced; feature branch kept local until approved)

> **Branding note:** Current codebase is branded **PixThari** (`pixthari`). Confirmation is requested before any potential rename to **AlbumForge**; no branding changes have been made in this baseline.

## Runtime & Build Verification

| Check | Status | Details |
| --- | --- | --- |
| Node.js / npm | Verified | Node `26.15.1` LTS, npm `11.21.3` |
| TypeScript (`tsconfig.json` + `tsconfig.node.json`) | Passing | `0` errors (`strict` mode) |
| Production build (`npm run build`) | Passing | `dist/index.html`, `dist/assets/index-*.js`, `dist-electron/main.js`, `dist-electron/preload.cjs` |
| Unit tests (`npm test`) | Passing | `14 / 14` tests (`layoutPresets.test.ts`: 4, `layoutEngine.test.ts`: 10) |
| `.gitignore` safety audit | Verified | Excludes `node_modules/`, `dist/`, `dist-electron/`, `release/`, `out/`, `*.albumproj/`, `*.sqlite*`, `*.db`, `demo-originals/`, `cache/`, `backups/`, `projects-registry.json`, `pixthari-registry.json`, `docs/REA.md`, `.env*`, keys/certs |

## Currently Working Features

1. **Desktop shell & security (`electron/main.ts`, `electron/preload.ts`):**
   - Electron `45.8.2` with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
   - `zod`-validated IPC router (`window.albumApi`), custom `media://` protocol serving cached WebP thumbnails/previews with `Access-Control-Allow-Origin: *`.
   - Custom application menu (`File / Edit / View / Help`) forwarding `menu:undo` / `menu:redo` reliably before renderer `keydown`.
2. **Local SQLite persistence (`electron/db.ts`):**
   - Built-in `node:sqlite` (`DatabaseSync`, WAL mode) — zero native C++ build step.
   - Safe column migration for `active_preset_id` on `spread_variants`.
   - Snapshot versioning with per-spread diff/restore (`snapshots` table) and `VACUUM INTO` backup copies.
3. **Photo ingest & triage (`electron/imaging.ts`, `SelectionView.tsx`):**
   - Sharp/libvips pipeline (`sharp.cache` capped at 256 MB) generating 400px/2048px WebP cache, SHA-256 content hash, 64-bit `dHash` duplicate grouping (`<= 7` bits Union-Find), Laplacian blur score.
   - Streaming import progress (`photos:progress`) with cancellation and per-file `try/catch`.
   - Swipe Triage & Grid View with full-screen Lightbox Preview and keyboard shortcuts (`←`/`→`, `Space` keep, `X` reject, `↑` favorite, `1–5` rating).
4. **Reactive layout engine & visual presets (`src/shared/layoutEngine.ts`, `src/shared/layoutPresets.ts`):**
   - Exact zero-crop affine solver (`W = pH + q`) with safe gap-halving fallback and DP chapter pagination.
   - 56 unique data-driven layout presets across 1–7 and 8+ photo counts with scrollable 4-column SVG dropdown, keyboard navigation (`L`, `Alt+0–8`, `Shift+L`, `1–9`, Arrows, `[`/`]`, `Alt+R`/`Alt+Shift+R`), mirroring, and undo history.
   - Default `sheetSplit: true` preventing photos from crossing the center crease, plus live red gutter-overlap banner (`Split Page 1 | 2` / `Fix All Spreads`).
5. **Manual & freeform editor (`EditorView.tsx`, `SpreadCanvas.tsx`, `useAlbumStore.ts`):**
   - Konva canvas with shared `globalImgCache`, non-destructive crop zoom & pan, border/corner radius controls with styled `Pipette` color pickers, alignment buttons, Shrink slider, `Fit Safe` / `P1 Safe` / `P2 Safe` / `Bleed`, rotation, text overlays, `Alt+Drag` photo swap, `V1/V2/V3+` variants, undo/redo with 700 ms `coalesceKey` merging.
   - Custom project sizes (`50–2000 mm`) and in-app confirmation/rename modals (zero native `confirm`/`prompt`).
6. **Print export (`electron/imaging.ts`, `electron/pdfExport.ts`):**
   - Full-resolution 1-spread-at-a-time rendering from original photos (JPEG, PNG, TIFF, multi-page PDF with `MediaBox`/`TrimBox`/`BleedBox`).
   - Empty-frame-safe validation (`export:validate`) and `srgb` / `p3` pipeline selection.

## Known Limitations & Issues at Baseline

- **Left sidebar:** No photo search box, folder grouping, thumbnail size slider, multi-photo selection, or explicit photo usage-count badge.
- **Layout presets:** Capped at 56 presets; no 9–15 photo presets, no custom user-saved presets, no JSON import/export, no per-frame/photo locking inside a spread.
- **Photo editing & effects:** No flip H/V, fit/fill/stretch modes, opacity, blend modes, shadows, non-destructive color adjustments (brightness/contrast/saturation/exposure/temperature/tint/highlights/shadows/B&W/sepia/vignette/blur/sharpen), masks, or creative photo effects (Polaroid, torn edge, film strip, vintage, etc.).
- **Layers & creative studio:** No dedicated Layers panel, grouping/ungrouping, shape/decoration/background texture layers, bottom creative toolbar, or reusable Style copy/paste/save system.
- **Album overview:** No dedicated multi-spread overview grid with batch actions, audit warnings, or flipbook/page-turn preview.
- **Export:** No individual-page split export (`Page 1` & `Page 2` separately), no ZIP archive export, no `12×30` or `8×24` preset built in, no configurable filename template, no CMYK/ICC profile embedding beyond Sharp sRGB/P3.
- **Persistence & recovery:** No dedicated missing-photo relink UI, no crash-recovery prompt reading `session_active = '1'`, no portable `.albumproj` export/import.
- **PSD import & proofing:** Not implemented.
- **Performance & OSS polish:** Photo grid/sidebar not virtualized for thousands of images; no searchable keyboard shortcut reference modal; no `CODE_OF_CONDUCT.md` or GitHub Actions CI workflow.
- **Build chunk warning:** Renderer bundle is `714 kB` (`> 500 kB` Vite notice; code splitting can reduce startup load).

## Local Application Data & Files Requiring Separate Backup

These files live **outside Git** and must be backed up manually before major tests or upgrades:

1. **Active album projects:** `%USERPROFILE%\Documents\PixThari Projects\*.albumproj\`
   - Each `.albumproj` directory contains `project.sqlite`, `project.sqlite-wal`, `manifest.json`, `cache/`, `backups/`, and (for demo projects) `demo-originals/`.
2. **Legacy album projects (if present):** `%USERPROFILE%\Documents\AlbumTeller Projects\*.albumproj\`
3. **Application project registries:**
   - `%APPDATA%\pixthari\pixthari-registry.json`
   - Legacy `%APPDATA%\albumteller-local\projects-registry.json` (or `%APPDATA%\Electron\` when run in dev mode)
4. **Original user photographs:** Stored in-place at their original disk folders (`photos.original_path`). The app never modifies originals, so keep standard off-site backups of your photo archives.
5. **Local research notes:** `docs/REA.md` (gitignored, local only).

## Compatibility Guarantee

All schema changes on `feature/pro-studio-upgrade` must be **additive migrations** guarded by `PRAGMA user_version` / `schema_version` or safe `ALTER TABLE`, ensuring existing `.albumproj` v1 SQLite databases open with zero data loss.
