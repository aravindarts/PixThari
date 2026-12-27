# Security Policy

## Local-First Privacy Model

PixThari is designed as an **offline-only desktop application**:
- No user accounts, telemetry, analytics, or cloud uploads.
- Original photographs stay untouched on disk.
- Electron renderer windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- Cached thumbnails/previews are served through a restricted `media://` protocol handler that validates paths against traversal.
- IPC payloads are validated using `zod` schemas in the main process.

## Reporting a Vulnerability

If you discover a security vulnerability in PixThari, please report it privately rather than opening a public issue:
- Open a GitHub Security Advisory at [https://github.com/aravindarts/PixThari/security/advisories](https://github.com/aravindarts/PixThari/security/advisories).

Please include steps to reproduce, your OS and Node/Electron version, and any relevant proof of concept. We aim to acknowledge reports promptly.
