# Feature Gap Analysis — Pro Album Studio Upgrade

This document audits the current codebase (`v0.5.0-backup`, commit `9534d73`) against publicly observable workflows of **AlbumTeller** (`https://albumteller.com/`) and **Album Studio Pro** (`https://albumstudiopro.com/` / `.in`). All implementation is strictly **clean-room**: no proprietary code, templates, branding, or commercial assets are copied.

## Status Legend

- **Done** — Implemented, functional, and verified in production build/tests.
- **Partial** — Core foundation exists; specific capabilities requested are missing or need hardening.
- **Missing** — Not yet implemented.

---

## 1. Research Summary (Album Studio Pro — Clean-Room Functional Reference)

Publicly documented workflows of Album Studio Pro emphasize high-volume studio speed and creative polish beyond pure minimal grid layouts:

- **Format flexibility:** Panoramic flush-mount spreads (`12×36`, `12×30`, `12×24`, `10×30`, `8×24` in) with bleed/gutter/safe guides.
- **Creative studio toolkit:** Backgrounds (solids, gradients, textures, image backgrounds), frames/borders, shadows, decorative overlays/ornaments (PNG/SVG), and artistic masks (rounded, circle, ellipse, heart, soft-edge, brush/torn-paper).
- **Non-destructive photo styling & color correction:** Fit/fill/stretch, flip, opacity, blend modes, exposure/brightness/contrast/saturation/temperature/tint/highlights/shadows, B&W/sepia/vignette/blur/sharpen.
- **Layer stack & reusable styles:** Named layer management, visibility/lock/z-order/groups, copy-paste styles across photos/spreads/album.
- **Spread overview & client proofing:** Multi-spread overview grid with audit warnings, interactive page-turn/flipbook preview, offline/shareable proofing approvals & comments.
- **PSD ecosystem:** Phased layered `.psd` import with compatibility reporting and rasterized fallback.

---

## 2. Module-by-Module Audit

| # | Area / Capability | Status | Current Code Location | Gap & Target Implementation |
| --- | --- | --- | --- | --- |
| **1** | **Top Toolbar** | Partial | `src/renderer/components/TopBar.tsx`, `EditorView.tsx` | Missing: explicit Save/Autosave indicator, Album Overview button, Quick Shortcut Help (`?`), Align/Grid/Snap toggles in editor toolbar. |
| **2** | **Left Sidebar (Photos & Chapters)** | Partial | `src/renderer/components/EditorView.tsx` | Missing: Photo search, folder navigation/filter, Used/Unused/Favorites/Duplicates filters, photo usage-count badge, thumbnail size slider, multi-photo selection, drag-and-drop placement polish. |
| **3** | **Center Canvas** | Partial | `src/renderer/components/SpreadCanvas.tsx` | Has zoom/pan-crop, guides (bleed/safe/gutter), resize/rotate Transformer, `Alt+Drag` swap. Missing: Single-page vs double-page view mode, multi-object selection, snap-to-grid, snap-to-objects, live smart alignment guides, wheel/pinch canvas zoom + spacebar pan, canvas grid overlay. |
| **4** | **Right Properties Panel** | Partial | `src/renderer/components/EditorView.tsx` | Has Crop/Zoom/Pan, Shrink, X/Y/W/H, Rotation, Align, Fit/Bleed, Border/Radius, Pipette color pickers. Missing: Opacity, Blend modes, Drop shadow, Mask selector, Photo effects controls, Color adjustments sliders, Fit/Fill/Stretch, Flip H/V, selective Style actions, Text styling (bold/italic/line-height/bg/opacity/shadow). |
| **5** | **Bottom Creative Toolbar** | Missing | `EditorView.tsx` | Add compact contextual drawer/strip with: Backgrounds, Textures, Masks, Frames, Photo Effects, Decorations, Text, Saved Styles. |
| **6** | **Bottom Spread Timeline** | Partial | `EditorView.tsx` | Has thumbnails, navigation, add/blank, hover `×` delete. Missing: Drag-and-drop spread reordering, Duplicate spread, Insert spread before/after, chapter color badges, multi-select spread actions. |
| **7** | **Intelligent Layout Engine** | Partial | `src/shared/layoutEngine.ts`, `src/shared/layoutPresets.ts` | Has 56 presets (1–8+), exact zero-crop affine solver, DP pagination, shuffle, mirror, keyboard shortcuts. Missing: Presets up to **1–15 photos**, algorithmic layout generator for arbitrary photo count/aspect ratios, lock individual photo frames before regeneration, save custom layouts as reusable presets, import/export custom presets as JSON. |
| **8** | **Advanced Photo Editing** | Partial | `SpreadCanvas.tsx`, `electron/imaging.ts` | Has non-destructive cover crop zoom/pan + rotation. Missing: Flip H/V, Fit/Fill/Stretch, Brightness, Contrast, Saturation, Exposure, Temperature, Tint, Highlights, Shadows, B&W, Sepia, Vignette, Blur, Sharpen — with **Konva preview + Sharp export parity**. |
| **9** | **Photo Effects Engine** | Missing | (New `src/shared/photoEffects.ts`) | Reusable non-destructive effects: Polaroid frame, ripped-paper edge, hanging photo, staggered frame, photo corners, film strip, vintage frame, floating shadow, rounded, circle/ellipse/heart/soft-edge masks; apply to single / selected / spread / album. |
| **10** | **Layers & Object Management** | Missing | (New `LayersPanel.tsx`) | Dedicated Layers tab covering photo, text, shape, background, decorative, mask, and group items. Drag-reorder, visibility, lock, duplicate, rename, group/ungroup, Bring Forward/Send Backward/Front/Back. |
| **11** | **Backgrounds & Decorations** | Partial | `EditorView.tsx`, `SpreadCanvas.tsx` | Only solid `bgHex` exists. Add gradients, procedural textures/patterns (linen, paper, subtle gold bokeh, vignette, geometric), image backgrounds, original procedural SVG ornaments/shapes/lines/borders, and transparent PNG + sanitized SVG asset import. |
| **12** | **Style Management** | Missing | (New `useAlbumStore.ts` + UI) | Copy/paste photo style, save custom style presets, selective property application (borders, shadows, masks, effects, color adjustments), apply to selected / spread / album, reset style. |
| **13** | **Album Overview Workspace** | Missing | (New `OverviewView.tsx`) | Full responsive grid of all spreads, drag-reorder, duplicate/delete/add/multi-select, batch background/style, warnings (unused photos, duplicates, empty frames, low-res), realistic page-turn preview animation. |
| **14** | **PSD Import** | Missing | (New `electron/psdImport.ts`) | Evaluate MIT-licensed `ag-psd` library; phased import of raster layers, names, positions, opacity, visibility, groups, masks, blend modes, text layers, plus compatibility report & rasterized fallback. |
| **15** | **Print-Ready Export** | Partial | `electron/imaging.ts`, `electron/pdfExport.ts`, `Modals.tsx` | Has JPEG/PNG/TIFF/PDF, bleed/trim/media boxes, DPI, original-photo rendering, empty-frame skip. Missing: Individual-page split export vs full spreads, complete album ZIP export, `12×30` & `8×24` presets, filename template, JPEG quality control in UI, explicit page-vs-spread dimensions display, ICC/RGB/CMYK documentation, export cancellation. |
| **16** | **Client Proofing & Approval** | Missing | (New `electron/proofingExport.ts`) | Offline exportable HTML/JSON self-contained proofing bundle: mobile-friendly spread viewer, page comments, change requests, approval toggle, resolved/unresolved filters, optional SHA-256 password gate — zero mandatory cloud. |
| **17** | **Persistence & Recovery** | Partial | `electron/db.ts`, `electron/main.ts` | Has SQLite WAL, snapshots, `VACUUM INTO` backups. Missing: Explicit schema migration runner (`schema_version` v2+), crash-recovery banner when `session_active = '1'`, missing-photo scan & relink UI, portable `.albumproj` export/import (archive). |
| **18** | **Performance Optimization** | Partial | `SelectionView.tsx`, `EditorView.tsx`, `SpreadCanvas.tsx` | Has Sharp cache cap & shared `globalImgCache`. Missing: Virtualized/windowed photo lists for 1,000+ photos, canvas image LRU eviction, cancellation for long exports, Vite manual chunk splitting (`< 500 kB`). |
| **19** | **Keyboard Shortcuts** | Partial | `src/renderer/utils/shortcutManager.ts` | Centralized priority manager working well for Layout Presets & Swipe. Missing: Searchable shortcut reference modal (`?` / `Ctrl+/`), shortcuts for duplicate (`Ctrl+D`), group/ungroup (`Ctrl+G`/`Ctrl+Shift+G`), layer order (`Ctrl+]`/`Ctrl+[`), copy/paste style (`Ctrl+Shift+C`/`Ctrl+Shift+V`), spread nav (`PageUp`/`PageDown`), preview (`F5` or `Shift+P`). |
| **20** | **Open-Source Release & CI** | Partial | Root docs | Has `LICENSE`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`. Missing: `CODE_OF_CONDUCT.md`, `.github/workflows/ci.yml` (typecheck + tests + build), updated feature matrix & license re-audit after new packages. |

---

## 3. Architectural Bottlenecks Identified

1. **Monolithic `EditorView.tsx` & `useAlbumStore.ts`:** `useAlbumStore.ts` is ~1,360 lines and `EditorView.tsx` will bloat further if creative tools, layers, and photo adjustments are appended directly. Extract clean modules (`PropertiesPanel.tsx`, `CreativeToolbar.tsx`, `LayersPanel.tsx`, `OverviewView.tsx`, `ShortcutHelpModal.tsx`, `photoEffects.ts`, `colorAdjust.ts`, `decorations.ts`).
2. **Konva ↔ Sharp rendering parity:** Right now both `SpreadCanvas.tsx` and `electron/imaging.ts` implement cover-crop math independently. Unifying adjustment math, masks, borders, shadows, flip/fit/fill/stretch, and decorative SVG overlays into shared pure helpers in `src/shared/` prevents preview-vs-print drift.
3. **Unbounded renderer image cache (`globalImgCache`):** For albums with 2,000+ photos, keeping every `HTMLImageElement` decoded forever causes RAM growth. Add an LRU cap while retaining thumbnails currently visible.
4. **Database schema evolution:** Add versioned idempotent migrations in `electron/db.ts` (`schema_version = 2`) storing custom layout presets, saved styles, spread backgrounds/decorations/shapes/groups, and proofing comments — while loading v1 databases seamlessly with defaults.
