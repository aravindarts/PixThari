# Implementation Plan — Pro Album Studio Upgrade

All development runs on branch **`feature/pro-studio-upgrade`** (base tag **`v0.5.0-backup`**, `9534d73`). `master` remains untouched until explicit user approval.

Every milestone ends with:
1. `npm run build` (`tsc` strict on renderer + node + Vite production build)
2. `npm test` (Vitest unit & regression suite)
3. Clean incremental Git commit on `feature/pro-studio-upgrade`

---

## Phase 1 — Core Studio, Intelligent Layouts, Persistence & Export

### M1.1 Schema v2 & Shared Creative Data Model
- Extend `src/shared/types.ts` with backward-compatible optional fields:
  - Photo adjustments (`brightness`, `contrast`, `saturation`, `exposure`, `temperature`, `tint`, `highlights`, `shadows`, `grayscale`, `sepia`, `vignette`, `blur`, `sharpen`), `fitMode` (`fit` | `fill` | `stretch`), `flipX`, `flipY`, `opacity`, `blendMode`, `shadow`, `mask`, `effect`, `name`, `visible`, `locked`, `groupId`.
  - New element kinds: `shape`, `decoration` (procedural SVG or imported PNG/sanitized SVG).
  - Spread `background` (solid, linear/radial gradient, procedural texture/pattern, image path).
  - `CustomPreset`, `SavedStyle`, `LayerGroup`, `ProofComment`.
- Add idempotent migration runner in `electron/db.ts` (`schema_version = 2`) with tables `custom_presets`, `saved_styles`, `proofing_comments`.
- Add crash-recovery status query + missing photo detection & relink IPC + portable project `.zip` backup/import IPC.

### M1.2 Left Sidebar, Top Toolbar & Canvas Precision
- Top toolbar: autosave status badge, Album Overview toggle, Align/Grid/Snap toggles, Shortcut Reference (`?`) button.
- Left sidebar: photo search, folder/chapter filter, Used / Unused / Favorites / Duplicates filters, photo usage count badge, thumbnail size slider, multi-photo selection, drag-and-drop onto spread.
- Canvas: single-page vs double-page view mode, wheel zoom & middle-drag/space pan, snap-to-grid & snap-to-objects with live smart alignment guides, multi-select (`Shift+Click` + marquee), grid overlay.
- Timeline: drag-and-drop spread reorder, Duplicate spread, Insert spread before/after, chapter color stripe.

### M1.3 Intelligent Layout Engine (1–15 Photos & Custom Presets)
- Expand `src/shared/layoutPresets.ts` to cover **1–15 photos per spread** (keeping all 56 existing presets unchanged and ID-stable!).
- Add `generateAlgorithmicLayout()` in `src/shared/layoutEngine.ts` supporting orientation-aware partitioning, aspect-ratio minimization, prominence weighting, and locked frames.
- Add per-frame/photo lock toggle in editor so Auto-Generate/Shuffle respects locked elements.
- Save custom layout from active spread as reusable preset; import/export custom presets as JSON (with Zod validation).

### M1.4 Print-Ready Export Engine Upgrade
- Add `12 × 30 in` and `8 × 24 in` presets to `SPREAD_PRESETS`, display explicit page-vs-spread dimensions.
- Add export modes: **Complete Spreads** vs **Individual Pages** (left/right split accurately along center trim).
- Add **Complete Album ZIP** export (MIT-licensed `jszip` or `fflate` — license audited).
- Add JPEG quality slider, filename template tokens (`{project}`, `{index}`, `{page}`, `{dpi}`), export cancellation, and explicit RGB/ICC/CMYK documentation note in UI & docs.

### M1.5 Centralized Shortcut Manager & Reference Modal
- Extend `shortcutManager.ts` with `Ctrl+D` (duplicate), `Ctrl+G` / `Ctrl+Shift+G` (group/ungroup), `Ctrl+]` / `Ctrl+[` (z-order), `Ctrl+Shift+C` / `Ctrl+Shift+V` (copy/paste style), `PageUp`/`PageDown` (spread nav), `?` / `Ctrl+/` (searchable shortcut reference modal).

---

## Phase 2 — Creative Studio Features (Album Studio Pro Parity)

### M2.1 Non-Destructive Photo Editing & Effects Parity
- Shared adjustment/filter & mask definitions in `src/shared/photoEffects.ts`.
- Konva preview rendering via offscreen filtered canvas / CSS-equivalent pixel pipeline (cached by adjustment signature for 60 FPS interaction).
- Sharp high-res export pipeline applying identical flip, fit/fill/stretch, opacity, blend mode, color adjustments, masks, shadows, Polaroid/torn/film/vintage/floating frames.
- Unit tests verifying adjustment math, mask SVG generation, and effect configs.

### M2.2 Right Properties Panel, Style Management & Layers Panel
- Refactor right panel into modular `PropertiesPanel.tsx` & `LayersPanel.tsx`.
- Contextual controls for Photo, Text, Shape, Decoration, and Spread styles.
- Copy/Paste Photo Style (selective checklist: borders, shadows, masks, effects, adjustments), Save Custom Style, Apply to Selected / Spread / Album, Reset Style.
- Layers panel: photo/text/shape/bg/decoration/mask/groups, drag-reorder, visibility, lock, duplicate, rename, group/ungroup, Bring Forward/Send Backward/Front/Back.

### M2.3 Bottom Creative Toolbar (Backgrounds, Textures, Masks, Frames, Effects, Decorations, Text, Styles)
- Compact toggleable bottom creative drawer inside `EditorView.tsx`.
- Original procedural SVG decorations (wedding flourishes, corner ornaments, dividers, geometric shapes, minimalist lines), gradients, textures/patterns (paper, linen, subtle gold bokeh, dot grid).
- Import custom transparent PNG & **sanitized SVG** assets (strip `<script>`, event handlers, external URLs).

### M2.4 Album Overview Workspace & Page-Turn Preview
- Dedicated `OverviewView.tsx`: responsive grid of all spreads, drag-reorder, duplicate/delete/add/multi-select, batch background/style application.
- Audit warning badges per spread & project summary: unused photos, duplicate photos, empty frames, low-resolution images (`< 200 DPI`).
- Enhanced Preview modal with optional smooth CSS 3D **page-turn** flip animation.

---

## Phase 3 — PSD Import & Privacy-First Client Proofing

### M3.1 Phased PSD Import (`ag-psd`, MIT)
- Main-process PSD parser inspecting layer tree: raster layers, names, bounds, opacity, visibility, groups, masks, blend modes, text layers.
- Converts supported layers into editable spread elements + cached PNG assets; produces a clear **Compatibility Report** modal and optional **Flatten/Rasterize fallback** for unsupported Photoshop effects (adjustment layers, smart objects, layer styles).

### M3.2 Offline Client Proofing Package
- Exportable self-contained HTML proofing package (embedded low-res optimized spread previews, mobile-responsive viewer, page-by-page comments, change requests, approval status, resolved/unresolved filter, optional Web Crypto SHA-256 password gate, JSON feedback export/import back into PixThari).
- Optional instructions for self-hosting the generated folder on any static server — zero mandatory cloud dependencies.

---

## Phase 4 — Performance, Testing, Accessibility & Release Prep

- Windowed/virtualized photo grid and sidebar thumbnails for 1,000+ photos; LRU image cache cap in `SpreadCanvas.tsx`.
- Vite manual chunk splitting to eliminate large-bundle warnings.
- Additional unit tests covering migrations, layout generator (1–15 photos), photo effects, SVG sanitization, proofing export, and PSD parser fallback.
- `CODE_OF_CONDUCT.md`, `.github/workflows/ci.yml` (typecheck + Vitest + build), updated `README.md` / `CHANGELOG.md` / `docs/ARCHITECTURE_AND_SCHEMA.md` with honest feature status tracker.
- Full third-party dependency license re-audit before any release/merge.

---

## Progress Tracker

| Milestone | Status | Notes |
| --- | --- | --- |
| Backup & `v0.5.0-backup` + `BASELINE.md` | Completed | Annotated tag on `9534d73`, branch `feature/pro-studio-upgrade` |
| Research, `FEATURE_GAP_ANALYSIS.md`, `IMPLEMENTATION_PLAN.md` | Completed | Clean-room functional audit committed (`6392c68`) |
| M1.1 Schema v2 & persistence/recovery | Completed | `custom_presets`, `saved_styles`, `proofing_comments`, crash recovery flag, missing-photo check & relink, portable ZIP backup |
| M1.2 Toolbar, sidebar, canvas snap/zoom, timeline reorder | Completed | Search, fav/dup filters, usage count badges, thumb density, `1|2`/`P1`/`P2`, grid, smart snap guides, canvas zoom, timeline drag-reorder & duplicate |
| M1.3 Layout engine 1–15 photos & custom presets | Completed | Expanded to **70 verified non-overlapping presets** covering **1–15 photos**, save custom preset from spread, JSON import/export |
| M1.4 Print export (pages/spreads, ZIP, presets, quality) | Completed | `12×30` & `8×24` presets, spreads vs L/R split pages, ZIP archive export, JPEG quality slider, filename template, cancel export, RGB/CMYK note |
| M1.5 Shortcut manager & reference modal | Completed | Searchable `?`/`Ctrl+/` modal + `Ctrl+D`, `Ctrl+]`/`[`, `Ctrl+Shift+C`/`V`, `PageUp`/`PageDown`, `Ctrl+Shift+P` |
| M2.1 Photo editing & effects engine (Konva + Sharp parity) | Completed | Shared `photoEffects.ts`: Fit/Fill/Stretch, Flip H/V, opacity, blend modes, shadows, 8 masks, 8 creative effects, 13 color adjustments |
| M2.2 Properties, style management & layers panel | Completed | `LayersPanel.tsx` (visibility/lock/rename/duplicate/z-order/delete), Copy/Paste/Save/Reset Style, selective scope apply |
| M2.3 Bottom creative toolbar & sanitized SVG import | Completed | `CreativeToolbar.tsx` + `decorations.ts`: solids, 12 gradients, 6 procedural textures, 12 wedding/editorial SVGs, shapes, PNG/sanitized SVG import |
| M2.4 Album overview & page-turn preview | Completed | `OverviewView.tsx` (grid, drag-reorder, multi-select batch bg, unused/dup/empty/low-res warnings) + 3D page-turn flip preview |
| M3.1 PSD import w/ compatibility report | Completed | `electron/psdImport.ts` (`ag-psd`, MIT): raster/text/opacity/visibility/blend/groups + Compatibility Report modal + flattened fallback |
| M3.2 Offline client proofing export | Completed | `electron/proofingExport.ts`: mobile-friendly HTML proof, comments/change requests/approval, resolved filter, optional SHA-256 password, JSON import/export |
| M4 Tests, CI, docs & license audit | Completed | `tests/photoEffects.test.ts`, `CODE_OF_CONDUCT.md`, `.github/workflows/ci.yml`, externalized main deps, license re-audit |

### Honestly Documented Pending Enhancements (Future Releases)
- True CMYK ICC RIP conversion inside Sharp (documented in UI; exports are sRGB / Display-P3 RGB).
- Windowed/virtualized DOM list for 5,000+ simultaneous photo thumbnails (LRU canvas image cache cap of 320 decoded images is active).
- Explicit multi-object group/ungroup UI drag tree in `LayersPanel` (element `groupId` field is persisted in schema v2 and PSD groups).
- Full Photoshop Smart Object / Adjustment Layer / Layer Style native editing (currently reported cleanly with optional rasterized fallback).
