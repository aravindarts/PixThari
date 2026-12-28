/**
 * Independent Demo Asset Download & Cache Service
 * - Zero dependency on editor UI or personal project data
 * - Streams high-res CC0 / Public Domain / CC BY / CC BY-SA photos from src/shared/demoManifest.json
 * - Atomic temp-file writes (.part -> rename) so cancelled downloads never leave corrupt images
 * - Real-time progress (count, bytes, speed B/s), retries, cancellation & offline error handling
 * - Instant offline reuse once cached locally under userData/demo-cache/
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DemoCollectionManifest,
  DemoCollectionStatus,
  DemoManifest,
  DemoPhotoAsset,
  DemoPhotoProvenance,
  DemoProgressEvent,
} from '../src/shared/demoTypes';
import demoManifestRaw from '../src/shared/demoManifest.json';

const USER_AGENT = 'PixThari/1.0 (https://github.com/aravindarts/PixThari; open-source album designer)';
const SHA1_HEX_RE = /^[a-f0-9]{40}$/i;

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

/**
 * Immutable content-addressed cache key for a demo asset.
 * Never relies solely on sequential filenames like `indian-wedding_02.jpg`,
 * preventing manifest reordering from silently remapping stale cached images.
 */
export function getAssetCacheKey(asset: DemoPhotoAsset): string {
  const ext = path.extname(asset.filename || '').toLowerCase() || '.jpg';
  const safeExt = /^\.(jpe?g|png|webp)$/i.test(ext) ? ext : '.jpg';
  if (asset.sha1 && SHA1_HEX_RE.test(asset.sha1)) {
    return `sha1_${asset.sha1.toLowerCase()}${safeExt}`;
  }
  // Fallback when SHA-1 is absent: hash sourceUrl so reordering still cannot collide
  const urlHash = crypto.createHash('sha256').update(asset.sourceUrl || asset.url || asset.id).digest('hex').slice(0, 24);
  return `unverified_${urlHash}${safeExt}`;
}

export function computeFileHashes(filePath: string): { sha1: string; sha256: string; size: number } {
  const buf = fs.readFileSync(filePath);
  return {
    sha1: crypto.createHash('sha1').update(buf).digest('hex'),
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    size: buf.byteLength,
  };
}

export function hasRequiredAttribution(asset: DemoPhotoAsset): boolean {
  return Boolean(
    asset.title?.trim() &&
    asset.photographer?.trim() &&
    asset.license?.trim() &&
    asset.sourceUrl?.startsWith('https://') &&
    asset.url?.startsWith('https://')
  );
}

export function buildAttributionText(asset: DemoPhotoAsset): string {
  return `"${asset.title}" by ${asset.photographer} (${asset.license}) — ${asset.sourceUrl}`;
}

function readProvenanceIndex(colDir: string): Record<string, DemoPhotoProvenance> {
  const p = path.join(colDir, 'provenance.json');
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8')) as Record<string, DemoPhotoProvenance>;
  } catch {
    return {};
  }
}

function writeProvenanceIndex(colDir: string, index: Record<string, DemoPhotoProvenance>): void {
  const p = path.join(colDir, 'provenance.json');
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(index, null, 2), 'utf-8');
  fs.renameSync(tmp, p);
}

export type CacheResolution =
  | { status: 'verified'; path: string; cacheKey: string; hashes: { sha1: string; sha256: string; size: number }; migratedFromLegacy?: boolean }
  | { status: 'mismatch'; expectedSha1: string; actualSha1: string; path: string }
  | { status: 'unverified'; reason: string; cacheKey: string }
  | { status: 'missing'; cacheKey: string };

/**
 * Resolve and cryptographically verify a cached demo asset.
 * - Content-addressed `sha1_<hash>.jpg` is checked first.
 * - Legacy sequential filename is ONLY reused if its SHA-1 matches `asset.sha1` verbatim.
 * - Existing stale files are never deleted or silently remapped.
 */
export function resolveVerifiedCachedAsset(colDir: string, asset: DemoPhotoAsset): CacheResolution {
  const cacheKey = getAssetCacheKey(asset);
  const expectedSha1 = asset.sha1 && SHA1_HEX_RE.test(asset.sha1) ? asset.sha1.toLowerCase() : null;
  if (!expectedSha1) {
    return { status: 'unverified', reason: 'Manifest entry lacks a valid SHA-1 content hash', cacheKey };
  }
  if (!hasRequiredAttribution(asset)) {
    return { status: 'unverified', reason: 'Manifest entry is missing required attribution metadata', cacheKey };
  }

  const addressedPath = path.join(colDir, cacheKey);
  if (fs.existsSync(addressedPath)) {
    const hashes = computeFileHashes(addressedPath);
    if (hashes.size > 1024 && hashes.sha1 === expectedSha1) {
      return { status: 'verified', path: addressedPath, cacheKey, hashes };
    }
    return { status: 'mismatch', expectedSha1, actualSha1: hashes.sha1, path: addressedPath };
  }

  // Safe migration check for legacy sequential filename cache
  if (asset.filename) {
    const legacyPath = path.join(colDir, asset.filename);
    if (fs.existsSync(legacyPath)) {
      try {
        const hashes = computeFileHashes(legacyPath);
        if (hashes.size > 1024 && hashes.sha1 === expectedSha1) {
          fs.copyFileSync(legacyPath, addressedPath);
          return { status: 'verified', path: addressedPath, cacheKey, hashes, migratedFromLegacy: true };
        }
        return { status: 'mismatch', expectedSha1, actualSha1: hashes.sha1, path: legacyPath };
      } catch {
        // Ignore unreadable legacy file
      }
    }
  }

  return { status: 'missing', cacheKey };
}

export function getDemoCollectionStatuses(cacheRoot: string, manifestOverride?: DemoManifest): DemoCollectionStatus[] {
  const manifest = manifestOverride || getDemoManifest();
  return manifest.collections.map((col) => {
    const dir = getCollectionCacheDir(cacheRoot, col.id);
    let cachedCount = 0;
    let cachedBytes = 0;
    let unverifiedCount = 0;
    let mismatchCount = 0;
    for (const p of col.photos) {
      const res = resolveVerifiedCachedAsset(dir, p);
      if (res.status === 'verified') {
        cachedCount += 1;
        cachedBytes += res.hashes.size;
      } else if (res.status === 'mismatch') {
        mismatchCount += 1;
      } else if (res.status === 'unverified') {
        unverifiedCount += 1;
      }
    }
    return {
      id: col.id,
      cachedCount,
      totalCount: col.photoCount,
      cachedBytes,
      isCached: cachedCount === col.photoCount && col.photoCount > 0 && mismatchCount === 0 && unverifiedCount === 0,
      unverifiedCount,
      mismatchCount,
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
): Promise<{ files: Array<{ path: string; asset: DemoCollectionManifest['photos'][number]; provenance: DemoPhotoProvenance }>; skipped: number }> {
  const manifest = getDemoManifest();
  const col = getCollectionById(collectionId);
  if (!col) throw new Error(`Unknown demo collection: ${collectionId}`);

  cancelActiveDemoDownload();
  const controller = new AbortController();
  activeAbort = controller;

  const colDir = getCollectionCacheDir(cacheRoot, col.id);
  fs.mkdirSync(colDir, { recursive: true });
  const provenanceIndex = readProvenanceIndex(colDir);

  const totalBytes = col.estimatedSizeBytes || col.photos.reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
  let bytesDownloaded = 0;
  let skipped = 0;
  const startedAt = Date.now();
  const files: Array<{ path: string; asset: DemoCollectionManifest['photos'][number]; provenance: DemoPhotoProvenance }> = [];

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
      if (!hasRequiredAttribution(asset)) {
        skipped += 1;
        console.warn(`Skipped unverified demo asset (missing attribution): ${asset.id}`);
        continue;
      }

      const expectedSha1 = asset.sha1 && SHA1_HEX_RE.test(asset.sha1) ? asset.sha1.toLowerCase() : null;
      const cacheKey = getAssetCacheKey(asset);
      const destPath = path.join(colDir, cacheKey);

      // Strictly reuse only cryptographically verified cached assets (never stale filename collisions!)
      const check = resolveVerifiedCachedAsset(colDir, asset);
      if (check.status === 'verified') {
        const prov: DemoPhotoProvenance = {
          assetId: asset.id,
          cacheKey: check.cacheKey,
          title: asset.title,
          sourceUrl: asset.sourceUrl,
          originalUrl: asset.url,
          photographer: asset.photographer,
          license: asset.license,
          licenseUrl: asset.licenseUrl,
          attribution: buildAttributionText(asset),
          sha1: check.hashes.sha1,
          sha256: check.hashes.sha256,
          manifestVersion: manifest.schemaVersion,
          verified: true,
          verifiedAt: new Date().toISOString(),
          fileSizeBytes: check.hashes.size,
        };
        provenanceIndex[check.cacheKey] = prov;
        bytesDownloaded += check.hashes.size;
        files.push({ path: check.path, asset, provenance: prov });
        emit('downloading', i + 1, `Verified offline ${i + 1} / ${col.photos.length}: ${asset.title}`);
        continue;
      }
      if (check.status === 'mismatch') {
        console.warn(`Cache collision/hash mismatch for ${asset.id}: expected ${check.expectedSha1}, got ${check.actualSha1} at ${check.path}`);
      }

      emit('downloading', i, `Downloading ${i + 1} / ${col.photos.length}: ${asset.title}`);
      try {
        await downloadFileWithProgress(asset.url, destPath, controller.signal, (chunkLen) => {
          bytesDownloaded += chunkLen;
          if (chunkLen >= 16384) {
            emit('downloading', i, `Downloading ${i + 1} / ${col.photos.length}: ${asset.title}`);
          }
        });
        const hashes = computeFileHashes(destPath);
        if (expectedSha1 && hashes.sha1 !== expectedSha1) {
          // Do not present mismatched content as verified!
          try { fs.unlinkSync(destPath); } catch { /* ignore */ }
          throw new Error(`SHA-1 verification failed for ${asset.title} (expected ${expectedSha1}, got ${hashes.sha1})`);
        }
        const prov: DemoPhotoProvenance = {
          assetId: asset.id,
          cacheKey,
          title: asset.title,
          sourceUrl: asset.sourceUrl,
          originalUrl: asset.url,
          photographer: asset.photographer,
          license: asset.license,
          licenseUrl: asset.licenseUrl,
          attribution: buildAttributionText(asset),
          sha1: hashes.sha1,
          sha256: hashes.sha256,
          manifestVersion: manifest.schemaVersion,
          verified: Boolean(expectedSha1),
          verifiedAt: new Date().toISOString(),
          fileSizeBytes: hashes.size,
        };
        provenanceIndex[cacheKey] = prov;
        files.push({ path: destPath, asset, provenance: prov });
      } catch (err) {
        if (controller.signal.aborted) {
          emit('cancelled', i, 'Download cancelled');
          throw new Error('Download cancelled');
        }
        skipped += 1;
        console.warn(`Demo photo failed (${asset.url}):`, err);
        if (files.length === 0 && skipped >= 3) {
          const msg = 'Unable to verify or download demo photos. Check your internet connection and retry.';
          emit('error', i, msg);
          throw new Error(msg);
        }
      }
    }

    writeProvenanceIndex(colDir, provenanceIndex);
    if (files.length === 0) {
      const msg = 'No verified sample photos could be loaded. You appear to be offline or the manifest has no valid entries.';
      emit('error', 0, msg);
      throw new Error(msg);
    }

    return { files, skipped };
  } finally {
    if (activeAbort === controller) activeAbort = null;
  }
}
