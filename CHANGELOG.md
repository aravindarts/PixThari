# Changelog

All notable changes to **PixThari** are documented in this file.

## [1.0.0] - 2026-12-28

### Added
- Rebranded application as **PixThari** (*Weave your memories.* / *நினைவுகளை அழகாய் நெய்வோம்.*) with original weaving-loom & photographic-grid SVG logo and PNG icons (`build/icon.svg`, `build/icon.png`).
- Added in-app **About PixThari** modal and native Help menu dialog.
- Seamless local compatibility preserving existing saved projects registry during rebrand.
- Open-source documentation: `LICENSE` (MIT), `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md`.
- Core local-first desktop app built on **Node.js 26 LTS**, **Electron 45**, **React 19**, **TypeScript 7**, **Tailwind CSS v4**, **Konva 10 / react-konva 19**, **Zustand 5**, built-in **`node:sqlite`**, **Sharp 0.35**, **pdf-lib**, **zod**, and **Vitest 5**.
- Exact zero-crop **Reactive Layout Engine** (`W = pH + q` affine binary slice-tree solver) with constant sibling gaps, editorial archetypes, composition scoring, deterministic **Shuffle (`R`)**, and 1D DP multi-chapter pagination respecting locked spreads, locked chapters, and blank spacers.
- **56 Visual Layout Presets** in a scrollable 4-column SVG dropdown gallery (`All`, `1`–`7`, `8+` photo counts) with empty placeholder frames, live margin/gap reflow, non-destructive cover cropping, crop pan & zoom (`100%–400%`), `Alt+Drag` frame swapping, and horizontal/vertical mirroring.
- Centralized, scoped **Keyboard Shortcut Manager** (`L`, `Shift+L`, `Alt+0..8`, `1–9`, Arrow keys, `Enter`, `Escape`, `[` / `]`, `Alt+R`, `Alt+Shift+R`, `Ctrl+Shift+L`, `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`).
- Progressive photo import with live progress bar, counter, filename readout, skipped-file handling, cancel button, tolerant Sharp decoding, `dHash` duplicate grouping, and Laplacian blur scoring.
- **Swipe Triage** (`→`/`←` nav, `Space` keep, `X` reject, `↑` favorite, `1–5` stars) and **Grid View** with full-screen **Lightbox Preview**.
- **Page 1 / Page 2 split protection** by default with live center-gutter overlap warning banner and 1-click **Fix All Spreads**.
- Studio inspector sliders for `Shrink`, `X`, `Y`, `W`, `H`, `Rotation`, `Zoom`, `Pan X/Y`, `Border`, `Corner Radius`, quick alignment, `Fit Safe` / `P1 Safe` / `P2 Safe` / `Bleed`, and custom `Pipette` color pickers.
- **Custom Size** album creation (`in` / `cm` / `mm` with bleed, gutter, safe margin, and live megapixel calculation).
- **Workspace Precision Mode** (rulers, zoom, guides, arrow nudging), **Book Preview**, **Version History** snapshots with spread diffs and restore, and bounded-RAM **PDF / JPEG / PNG / TIFF** export.
- Custom Electron menu ensuring `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` reliably trigger app undo/redo with 700 ms slider coalescing.
- In-app styled confirmation/input modals replacing all native browser `confirm()`/`prompt()` dialogs.
