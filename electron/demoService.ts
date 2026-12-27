/**
 * Independent Demo Asset Download & Cache Service
 * - Zero dependency on editor UI or personal project data
 * - Streams high-res CC0 / Public Domain / CC BY / CC BY-SA photos from src/shared/demoManifest.json
 * - Atomic temp-file writes (.part -> rename) so cancelled downloads never leave corrupt images
 * - Real-time progress (count, bytes, speed B/s), retries, cancellation & offline error handling
 * - Instant offline reuse once cached locally under userData/demo-cache/
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DemoCollectionManifest, DemoCollectionStatus, DemoManifest, DemoProgressEvent } from '../src/shared/demoTypes';
import demoManifestRaw from '../src/shared/demoManifest.json';

const USER_AGENT = 'PixThari/1.0 (https://github.com/aravindarts/PixThari; open-source album designer)';

let activeAbort: AbortController | null = null;

export function getDemoManifest(): DemoManifest {
  return demoManifestRaw as DemoManifest;
}

export function getCollectionById(collectionId: string): DemoCollectionManifest | null {
  return getDemoManifest().collections.find((c) => c.id === collectionId) || null;
}

export function getCollectionCacheDir(cacheRoot: string, collectionId: string): string {
  const safeId = collectionId.replace(/[^a-z0-9_-]/gi, '');
  return path.join(cacheRoot, safeId);
}

export function getDemoCollectionStatuses(cacheRoot: string): DemoCollectionStatus[] {
  const manifest = getDemoManifest();
  return manifest.collections.map((col) => {
    const dir = getCollectionCacheDir(cacheRoot, col.id);
    let cachedCount = 0;
    let cachedBytes = 0;
    for (const p of col.photos) {
      const fp = path.join(dir, p.filename);
      try {
        const st = fs.statSync(fp);
        if (st.size > 1024) {
          cachedCount += 1;
          cachedBytes += st.size;
        }
      } catch {
        // Not downloaded yet
      }
    }
    return {
      id: col.id,
      cachedCount,
      totalCount: col.photoCount,
      cachedBytes,
      isCached: cachedCount === col.photoCount && col.photoCount > 0,
    };
  });
}

export function cancelActiveDemoDownload(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
}

export function clearDemoCache(cacheRoot: string): { freedBytes: number } {
  let freedBytes = 0;
  if (fs.existsSync(cacheRoot)) {
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else {
          try { freedBytes += fs.statSync(full).size; } catch { /* ignore */ }
        }
      }
    };
    walk(cacheRoot);
    fs.rmSync(cacheRoot, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
  return { freedBytes };
}

async function downloadFileWithProgress(
  url: string,
  destPath: string,
  signal: AbortSignal,
  onChunk: (byteLen: number) => void
): Promise<number> {
  const tmpPath = `${destPath}.part`;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal.aborted) throw new Error('Download cancelled');
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} (${res.statusText})`);
      if (!res.body) throw new Error('Empty response body');

      const out = fs.createWriteStream(tmpPath);
      const reader = res.body.getReader();
      let fileBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            out.write(Buffer.from(value));
            fileBytes += value.byteLength;
            onChunk(value.byteLength);
          }
        }
      } finally {
        await new Promise<void>((resolve, reject) => {
          out.end(() => resolve());
          out.on('error', reject);
        });
      }

      if (fileBytes < 1024) {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
        throw new Error('Downloaded file was unexpectedly small');
      }
      fs.renameSync(tmpPath, destPath);
      return fileBytes;
    } catch (err) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      lastErr = err;
      if (signal.aborted) throw new Error('Download cancelled');
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function downloadDemoCollection(
  collectionId: string,
  cacheRoot: string,
  onProgress: (ev: DemoProgressEvent) => void
): Promise<{ files: Array<{ path: string; asset: DemoCollectionManifest['photos'][number] }>; skipped: number }> {
  const col = getCollectionById(collectionId);
  if (!col) throw new Error(`Unknown demo collection: ${collectionId}`);

  cancelActiveDemoDownload();
  const controller = new AbortController();
  activeAbort = controller;

  const colDir = getCollectionCacheDir(cacheRoot, col.id);
  fs.mkdirSync(colDir, { recursive: true });

  const totalBytes = col.estimatedSizeBytes || col.photos.reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
  let bytesDownloaded = 0;
  let skipped = 0;
  const startedAt = Date.now();
  const files: Array<{ path: string; asset: DemoCollectionManifest['photos'][number] }> = [];

  const emit = (phase: DemoProgressEvent['phase'], current: number, message: string) => {
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    onProgress({
      collectionId: col.id,
      phase,
      current,
      total: col.photos.length,
      bytesDownloaded,
      totalBytes: Math.max(totalBytes, bytesDownloaded),
      speedBps: Math.round(bytesDownloaded / elapsedSec),
      message,
    });
  };

  try {
    for (let i = 0; i < col.photos.length; i++) {
      if (controller.signal.aborted) {
        emit('cancelled', i, 'Download cancelled');
        throw new Error('Download cancelled');
      }
      const asset = col.photos[i];
      const destPath = path.join(colDir, asset.filename);

      // Reuse already cached photo offline!
      if (fs.existsSync(destPath)) {
        try {
          const st = fs.statSync(destPath);
          if (st.size > 1024) {
            bytesDownloaded += st.size;
            files.push({ path: destPath, asset });
            emit('downloading', i + 1, `Cached ${i + 1} / ${col.photos.length}: ${asset.title}`);
            continue;
          }
        } catch {
          // Fall through to re-download
        }
      }

      emit('downloading', i, `Downloading ${i + 1} / ${col.photos.length}: ${asset.title}`);
      try {
        await downloadFileWithProgress(asset.url, destPath, controller.signal, (chunkLen) => {
          bytesDownloaded += chunkLen;
          if (chunkLen >= 16384) {
            emit('downloading', i, `Downloading ${i + 1} / ${col.photos.length}: ${asset.title}`);
          }
        });
        files.push({ path: destPath, asset });
      } catch (err) {
        if (controller.signal.aborted) {
          emit('cancelled', i, 'Download cancelled');
          throw new Error('Download cancelled');
        }
        // Individual bad/offline file: track and continue if some succeed, throw if offline on very first file
        skipped += 1;
        console.warn(`Demo photo failed (${asset.url}):`, err);
        if (files.length === 0 && skipped >= 3) {
          const msg = 'Unable to reach demo photo server. Check your internet connection and retry.';
          emit('error', i, msg);
          throw new Error(msg);
        }
      }
    }

    if (files.length === 0) {
      const msg = 'No sample photos could be downloaded. You appear to be offline.';
      emit('error', 0, msg);
      throw new Error(msg);
    }

    return { files, skipped };
  } finally {
    if (activeAbort === controller) activeAbort = null;
  }
}
