<p align="center">
  <img src="build/icon.svg" width="96" height="96" alt="PixThari Logo" />
</p>

<h1 align="center">PixThari</h1>

<p align="center">
  <strong>Weave your memories.</strong><br />
  <em>நினைவுகளை அழகாய் நெய்வோம்.</em>
</p>

<p align="center">
  A free, open-source professional photo album designer for photographers and creators.<br />
  Design wedding albums, photobooks, and print-ready spreads — 100% offline, local-first, and private.
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-f59e0b" />
  <img alt="Node.js 26 LTS" src="https://img.shields.io/badge/node-26%20LTS-10b981" />
  <img alt="Electron" src="https://img.shields.io/badge/electron-45-6366f1" />
  <img alt="Offline First" src="https://img.shields.io/badge/privacy-100%25%20offline-0ea5e9" />
</p>

---

## Features (Implemented)

- **100% Offline & Local-First:** Projects are stored as self-contained `.albumproj` folders powered by Node's built-in `node:sqlite` (WAL mode). Original photographs are never modified or uploaded.
- **Zero-Crop Reactive Layout Engine:** Pure TypeScript binary slice-tree solver using an exact affine invariant ($W = pH + q$) with constant gaps, editorial archetypes, composition scoring, deterministic **Shuffle (`R`)**, and 1D dynamic-programming multi-chapter pagination respecting locked spreads, locked chapters, and blank spacers.
- **56 Visual Layout Presets:** Scrollable 4-column SVG miniature gallery matching the active album's aspect ratio across `1 Photo` through `8+ Photos` (`symmetrical`, `asymmetrical`, `editorial`, `panoramic`, `mosaic`, and `hero` categories), empty placeholder frames, live margin/gap reflow, and non-destructive cover cropping.
- **Keyboard-First Workflow:** Centralized scoped shortcut manager with full presets navigation, mirroring, cycling, Undo/Redo, and culling shortcuts.
- **Built-In Photo Selection & Culling:**
  - Progressive Sharp import with live progress bar, counter, filename readout, skipped-file handling, and cancel button.
  - **Swipe Triage** and **Grid View** with full-screen **Lightbox Preview**.
  - `dHash` near-duplicate detection (`<= 7` bits Hamming distance), Laplacian blur scoring, star ratings, chapter assignment, and capture-time chapter suggestions.
- **Dual Editor & Precision Tools:**
  - **Reactive Mode** (drag to swap or split edges) & **Free Mode** (Konva Transformer resize/rotate, overlap, sliders for `Shrink`, `X`, `Y`, `W`, `H`, `Rotation`, `Crop & Zoom`, `Border`, `Corner Radius`, quick alignment & `Fit Safe` / `P1 Safe` / `P2 Safe` / `Bleed` buttons).
  - **Workspace Precision Mode** with dynamic rulers, zoom controls, custom guides, and `1 mm` / `10 mm` / `0.1 mm` arrow nudging.
  - Up to **3 layout variants (`V1`, `V2`, `V3`)** per spread and persistent **Text overlays** (`Title`, `Caption`, `Quote` presets).
  - **Page 1 / Page 2 split protection** with live center-gutter overlap warning banner and 1-click **Fix All Spreads**.
- **Version History & Snapshots:** Save named snapshots, inspect spread-level diffs (`new`, `changed`, `moved`, `removed`), and restore individual spreads cleanly.
- **Custom Album Sizes & Pre-Export Validation:** Built-in presets (`12×36"`, `12×24"`, `10×20"`, `10×30"`, `30×60 cm`, `20×30 cm`) plus **Custom Size** (`in` / `cm` / `mm`, bleed, gutter, safe margin), pre-export missing-file/DPI/gutter/safe-zone checks, and bounded-RAM export to **PDF** (`MediaBox` / `TrimBox` / `BleedBox` via `pdf-lib`), **JPEG**, **PNG**, and **TIFF** via Sharp.
- **Dark & Light Studio Themes:** Warm amber accents on neutral dark charcoal (default) or clean light mode.

---

## Keyboard Shortcuts

### Global
| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + Z` | Undo (coalesced for sliders; works inside number/range inputs) |
| `Ctrl/Cmd + Shift + Z` / `Ctrl + Y` | Redo |

### Album Editor & Layout Presets
| Shortcut | Action |
| --- | --- |
| `L` | Toggle **Layout Presets** dropdown |
| `Shift + L` | Filter presets matching active spread's photo count |
| `Alt + 0` | Open **All** presets |
| `Alt + 1` … `Alt + 8` | Filter presets by photo count (`1`–`7`, `8+`) |
| `1` – `9` *(dropdown open)* | Apply preset `1`–`9` in the current tab |
| `Arrow Keys` *(dropdown open)* | Navigate 4-column preset grid |
| `Enter` *(dropdown open)* | Apply focused preset |
| `Escape` *(dropdown open)* | Close dropdown |
| `]` / `[` | Next / previous preset with same photo count |
| `Alt + R` / `Alt + Shift + R` | Mirror layout horizontally / vertically |
| `R` | Shuffle layout (Reactive Mode) |
| `T` | Add text box |
| `Ctrl/Cmd + Shift + L` | Lock / unlock active spread |
| `Delete` / `Backspace` | Clear preset photo / remove element / delete empty spread |

### Photo Selection (Swipe Triage & Grid Lightbox)
| Shortcut | Action |
| --- | --- |
| `→` / `←` | Next / previous photo |
| `Space` | Keep photo & advance |
| `X` | Reject photo & advance |
| `↑` | Favorite photo & advance |
| `1` – `5` | Set star rating |
| `Esc` | Close Grid Lightbox |

---

## Installation & Development

### Requirements
- **Node.js 26 LTS** (uses built-in `node:sqlite`)
- Windows 10+ (64-bit), macOS 13+, or modern Linux

### Run Locally
```bash
git clone https://github.com/aravindarts/PixThari.git
cd PixThari
npm install
npm run dev
```

### Scripts
```bash
npm run dev        # Launch Vite + Electron desktop app
npm run typecheck  # Strict TypeScript checks (renderer + main/preload)
npm test           # Run Vitest unit & math invariant suite
npm run build      # Typecheck + production bundle (dist/ + dist-electron/)
npm run dist       # Package native installer via electron-builder (release/)
```

---

## Tech Stack

- **Shell:** Electron 45 (`contextIsolation`, `sandbox`, custom `media://` protocol)
- **UI & Canvas:** React 19, TypeScript 7, Tailwind CSS v4, Konva / `react-konva`, Zustand
- **Persistence:** Built-in `node:sqlite` (`DatabaseSync`, WAL mode)
- **Imaging & Export:** Sharp (`libvips`), `pdf-lib`, `zod`
- **Testing:** Vitest 5

---

## Roadmap (Not Yet Implemented)

- Adjustable duplicate-detection sensitivity slider (`Strict` / `Normal` / `Loose`) and exact SHA-256 copy filter
- Layered **PSD** & **IDML** (InDesign) export
- Dedicated **Cover & Spine** layout designer (calculated from page count & paper GSM)
- Local paper-texture background overlays
- Optional face-aware auto-cropping (local MediaPipe worker)
- Detached multi-monitor **Chapters** / **Photos** windows
- Project-folder relink UI for moving drives / NAS volumes

---

## Contributing & Security

- See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.
- See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.
- See [CHANGELOG.md](CHANGELOG.md) for release history.

## License

Released under the [MIT License](LICENSE). Third-party notice: Sharp prebuilt binaries dynamically link `libvips` (`LGPL-3.0-or-later`).
