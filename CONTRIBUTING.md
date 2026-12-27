# Contributing to PixThari

Thank you for helping weave better memories with **PixThari**!

## Development Setup

1. Install **Node.js 26 LTS** (required for built-in `node:sqlite`).
2. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/aravindarts/PixThari.git
   cd PixThari
   npm install
   ```
3. Run the desktop app in development mode:
   ```bash
   npm run dev
   ```

## Before Opening a Pull Request

Please verify that all checks pass locally:

```bash
npm run typecheck
npm test
npm run build
```

### Guidelines
- Keep changes focused and minimal.
- Never commit personal photos, `.albumproj` project folders, SQLite databases, API keys, or credentials.
- Any changes to layout geometry (`src/shared/layoutEngine.ts` or `src/shared/layoutPresets.ts`) must include or pass Vitest invariant tests (zero overlap, `[0..1]` bounds, exact aspect ratios, exact gaps).
- Match the existing dark/amber studio UI design and centralized shortcut system (`src/renderer/utils/shortcutManager.ts`).
- Report issues clearly with OS, Node version, and steps to reproduce.
