/**
 * High-Performance Native Imaging Pipeline (Sharp / libvips)
 * - Progressive thumbnails (400px WebP) & previews (2048px WebP)
 * - Auto-orientation via EXIF, SHA-256 content hash (NAS clock-skew safe)
 * - 64-bit perceptual dHash & Laplacian variance blur score
 * - Bounded-RAM 1-spread-at-a-time full-resolution export (JPEG / PNG / TIFF / PDF input)
 */

import sharp, { type OverlayOptions } from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ColorProfile, PhotoRecord, ProjectConfig, SpreadVariant, TextElement } from '../src/shared/types';
import { resolveVariantElements } from '../src/shared/layoutEngine';
import { mmToPx } from '../src/shared/units';

// Keep libvips memory bounded on 8 GB laptops
sharp.cache({ memory: 256, files: 20, items: 64 });

export interface IngestedMetadata {
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  fileSize: number;
  mtimeMs: number;
  contentHash: string;
  perceptualHash: string;
  blurScore: number;
  capturedAt: string | null;
  cameraModel: string | null;
}

export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function computeDHashSharp(inputPath: string): Promise<string> {
  const { data } = await sharp(inputPath)
    .rotate()
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

async function computeBlurScoreSharp(inputPath: string): Promise<number> {
  const { data, info } = await sharp(inputPath)
    .rotate()
    .grayscale()
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = data[idx - w] + data[idx + w] + data[idx - 1] + data[idx + 1] - 4 * data[idx];
      sum += lap;
      sumSq += lap * lap;
      n += 1;
    }
  }
  if (!n) return 100;
  const mean = sum / n;
  return Number(Math.max(0, sumSq / n - mean * mean).toFixed(1));
}

export function hammingHex(h1: string, h2: string): number {
  if (!h1 || !h2 || h1.length !== h2.length) return 999;
  let dist = 0;
  for (let i = 0; i < h1.length; i++) {
    let x = parseInt(h1[i], 16) ^ parseInt(h2[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function detectDuplicateGroups(photos: PhotoRecord[], maxDist = 7): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    if (!parent.has(x)) parent.set(x, x);
    const p = parent.get(x)!;
    if (p !== x) parent.set(x, find(p));
    return parent.get(x)!;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const valid = photos.filter((p) => p.perceptualHash);
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      if (hammingHex(valid[i].perceptualHash!, valid[j].perceptualHash!) <= maxDist) {
        union(valid[i].id, valid[j].id);
      }
    }
  }
  const buckets = new Map<string, string[]>();
  for (const p of valid) {
    const r = find(p.id);
    if (!buckets.has(r)) buckets.set(r, []);
    buckets.get(r)!.push(p.id);
  }
  const out = new Map<string, string>();
  let idx = 1;
  for (const members of buckets.values()) {
    if (members.length > 1) {
      const gid = `dup_${idx++}`;
      for (const id of members) out.set(id, gid);
    }
  }
  return out;
}

export async function ingestImageFile(
  filePath: string,
  cacheRoot: string,
  photoId: string
): Promise<IngestedMetadata> {
  const stat = fs.statSync(filePath);
  const meta = await sharp(filePath, { failOn: 'none' }).metadata();
  const isRotated = meta.orientation != null && meta.orientation >= 5 && meta.orientation <= 8;
  const widthPx = (isRotated ? meta.height : meta.width) || 1;
  const heightPx = (isRotated ? meta.width : meta.height) || 1;

  const thumbPath = path.join(cacheRoot, 'thumbs', `${photoId}.webp`);
  const previewPath = path.join(cacheRoot, 'previews', `${photoId}.webp`);

  await Promise.all([
    sharp(filePath, { failOn: 'none' }).rotate().resize(400, 400, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(thumbPath),
    sharp(filePath, { failOn: 'none' }).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(previewPath),
  ]);

  const [contentHash, perceptualHash, blurScore] = await Promise.all([
    sha256File(filePath),
    computeDHashSharp(thumbPath),
    computeBlurScoreSharp(thumbPath),
  ]);

  return {
    widthPx,
    heightPx,
    aspectRatio: widthPx / Math.max(1, heightPx),
    fileSize: stat.size,
    mtimeMs: stat.mtimeMs,
    contentHash,
    perceptualHash,
    blurScore,
    capturedAt: new Date(stat.mtimeMs).toISOString(),
    cameraModel: null,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildTextSvg(el: TextElement, wPx: number, hPx: number, pxPerMm: number): Buffer {
  const fontPx = Math.max(8, el.fontSizeMm * pxPerMm);
  const lineH = fontPx * (el.lineHeight ?? 1.28);
  const lines = String(el.text || '').split('\n');
  const anchor = el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'middle';
  const xPos = el.align === 'left' ? 0 : el.align === 'right' ? wPx : wPx / 2;
  const startY = hPx / 2 - (lines.length * lineH) / 2 + fontPx * 0.85;

  const tspans = lines
    .map((line, i) => `<tspan x="${xPos.toFixed(1)}" y="${(startY + i * lineH).toFixed(1)}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}">
    <text font-family="${escapeXml(el.fontFamily)}" font-size="${fontPx.toFixed(1)}" font-weight="${escapeXml(el.fontWeight || '400')}" fill="${escapeXml(el.color)}" text-anchor="${anchor}">${tspans}</text>
  </svg>`;
  return Buffer.from(svg);
}

function colorPipelineSpace(icc: ColorProfile): 'srgb' | 'p3' {
  // Sharp ships with built-in sRGB & Display-P3 profiles; keep deterministic ICC embedding
  return icc === 'srgb' ? 'srgb' : 'p3';
}

export async function renderSpreadHighRes(
  config: ProjectConfig,
  variant: SpreadVariant,
  photosById: Map<string, PhotoRecord>,
  dpi: number,
  colorIcc: ColorProfile
): Promise<{ buffer: Buffer; pixelWidth: number; pixelHeight: number }> {
  const bleed = config.bleedMm || 0;
  const fullW = config.trimWidthMm + bleed * 2;
  const fullH = config.trimHeightMm + bleed * 2;
  const canvasW = mmToPx(fullW, dpi);
  const canvasH = mmToPx(fullH, dpi);
  const pxPerMm = dpi / 25.4;

  const resolved = resolveVariantElements(config, variant);
  const composites: OverlayOptions[] = [];

  for (const el of resolved.photos) {
    if (!el.photoId) continue; // skip empty preset placeholder frame
    const p = photosById.get(el.photoId);
    if (!p || !fs.existsSync(p.originalPath)) continue;

    const wPx = Math.max(1, Math.round(el.w * pxPerMm));
    const hPx = Math.max(1, Math.round(el.h * pxPerMm));
    const left = Math.round((el.x + bleed) * pxPerMm);
    const top = Math.round((el.y + bleed) * pxPerMm);

    // Non-destructive zoom + pan-aware cover crop using exact source dimensions
    const srcMeta = await sharp(p.originalPath, { failOn: 'none' }).metadata();
    const isRot = srcMeta.orientation != null && srcMeta.orientation >= 5 && srcMeta.orientation <= 8;
    const iw = (isRot ? srcMeta.height : srcMeta.width) || wPx;
    const ih = (isRot ? srcMeta.width : srcMeta.height) || hPx;
    const imgRatio = iw / ih;
    const frameRatio = wPx / hPx;
    const z = Math.max(1, Math.min(4, el.cropZoom ?? 1));

    let pipe = sharp(p.originalPath, { failOn: 'none' }).rotate();
    if (Math.abs(imgRatio - frameRatio) > 0.005 || z > 1.001) {
      const baseW = imgRatio > frameRatio ? ih * frameRatio : iw;
      const baseH = imgRatio > frameRatio ? ih : iw / frameRatio;
      const cropW = Math.max(1, Math.round(baseW / z));
      const cropH = Math.max(1, Math.round(baseH / z));
      const maxPanX = Math.max(0, iw - cropW);
      const maxPanY = Math.max(0, ih - cropH);
      const cropX = Math.round(maxPanX * Math.max(0, Math.min(1, ((el.cropPanX ?? 0) + 1) / 2)));
      const cropY = Math.round(maxPanY * Math.max(0, Math.min(1, ((el.cropPanY ?? 0) + 1) / 2)));
      pipe = pipe.extract({ left: cropX, top: cropY, width: cropW, height: cropH });
    }
    pipe = pipe.resize(wPx, hPx, { fit: 'fill', kernel: sharp.kernel.lanczos3 });
    if (el.rotation) {
      pipe = pipe.rotate(el.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
    }
    const imgBuf = await pipe.png().toBuffer();
    composites.push({ input: imgBuf, left, top });
  }

  for (const txt of resolved.texts) {
    const wPx = Math.max(1, Math.round(txt.w * pxPerMm));
    const hPx = Math.max(1, Math.round(txt.h * pxPerMm));
    const left = Math.round((txt.x + bleed) * pxPerMm);
    const top = Math.round((txt.y + bleed) * pxPerMm);
    const svg = buildTextSvg(txt, wPx, hPx, pxPerMm);
    composites.push({ input: svg, left, top });
  }

  const outBuf = await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: variant.bgHex || config.defaultBgHex || '#FFFFFF',
    },
  })
    .composite(composites)
    .toColourspace(colorPipelineSpace(colorIcc))
    .withMetadata({ density: dpi })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();

  return { buffer: outBuf, pixelWidth: canvasW, pixelHeight: canvasH };
}

export async function convertBufferFormat(
  jpegBuf: Buffer,
  format: 'jpeg' | 'png' | 'tiff',
  quality: number,
  dpi: number
): Promise<Buffer> {
  if (format === 'jpeg') {
    if (quality >= 0.94) return jpegBuf;
    return sharp(jpegBuf).withMetadata({ density: dpi }).jpeg({ quality: Math.round(quality * 100), chromaSubsampling: '4:4:4' }).toBuffer();
  }
  if (format === 'png') {
    return sharp(jpegBuf).withMetadata({ density: dpi }).png({ compressionLevel: 6 }).toBuffer();
  }
  return sharp(jpegBuf).withMetadata({ density: dpi }).tiff({ compression: 'lzw' }).toBuffer();
}
