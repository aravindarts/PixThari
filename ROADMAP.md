# PixThari — Product Roadmap

> **PixThari — Weave your memories.**  
> Free, open-source, offline-first professional photo album design software.

This roadmap lists features that are **intentionally postponed** from the current production release so every visible control in PixThari stays complete, reliable, and free of placeholder UI.

---

## Future Release — Print Production & Interoperability

- **PSD Import & Export:** Full layered Adobe Photoshop (`.psd`) round-trip import and export (existing experimental parser code in `electron/psdImport.ts` is preserved internally and hidden from the production toolbar until validated).
- **Native PSD Smart Objects:** Non-destructive embedded smart-object editing and transform linking.
- **Photoshop Layer-Style Compatibility:** Accurate rendering/editing of PS drop shadows, bevel/emboss, inner/outer glow, stroke, and adjustment layers.
- **Advanced ICC-Based CMYK Conversion:** True ICC profile-managed RGB → CMYK soft-proofing and separation export validated against commercial print-lab rips. *(Current production exports render in sRGB / Display-P3 RGB directly from original source files.)*

## Future Release — Optional Self-Hosted Collaboration

- **Online Client Proofing Portal:** Optional self-hosted web app for live browser review across devices.
- **Password-Protected Online Album Sharing:** Encrypted, token-scoped links for sharing album drafts online.
- **Real-Time Client Comments & Approval Workflow:** Threaded comments, change requests, and formal sign-off synced back to the desktop project. *(An offline, self-contained HTML proof exporter remains available for local/manual review.)*

## Future Release — Studio Automation

- **Auto Signature Book Generation:** Dedicated guest/signature book spread layouts with clean writing zones and subtle prompts.
- **Local Neural Face-Aware Smart Cropping:** Optional bundled ONNX/MediaPipe face-detection worker to automatically keep faces centered inside crop frames with zero cloud dependency.
