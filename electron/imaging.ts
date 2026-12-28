/**
 * High-Performance Native Imaging Pipeline (Sharp / libvips)
 * - Progressive thumbnails (400px WebP) & previews (2048px WebP)
 * - Auto-orientation via EXIF, SHA-256 content hash (NAS clock-skew safe)
 * - 64-bit perceptual dHash & Laplacian variance blur score
 * - Bounded-RAM 1-spread-at-a-time full-resolution export (JPEG / PNG / TIFF / PDF input)
 */

import sharp, { type Blend, type OverlayOptions } from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BackgroundSpec,
  BlendMode,
  ColorProfile,
  DecorationElement,
  FreePhotoElement,
  PhotoRecord,
  ProjectConfig,
  ShapeElement,
  SpreadVariant,
  TextElement,
} from '../src/shared/types';
import { resolveVariantElements } from '../src/shared/layoutEngine';
import { mmToPx } from '../src/shared/units';
import {
  applyPixelAdjustments,
  buildEffectOverlaySvg,
  buildMaskSvgMarkup,
  hasActiveAdjustments,
} from '../src/shared/photoEffects';
import { BACKGROUND_TEXTURES, resolveDecorationSvg } from '../src/shared/decorations';
import { getSafeDefaultCropPanY } from '../src/shared/layoutQuality';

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
  const rawText = String(el.text || '');
  const transformed =
    el.textTransform === 'uppercase'
      ? rawText.toUpperCase()
      : el.textTransform === 'lowercase'
      ? rawText.toLowerCase()
      : el.textTransform === 'capitalize'
      ? rawText.replace(/\b\w/g, (ch) => ch.toUpperCase())
      : rawText;
  const lines = transformed.split('\n');
  const anchor = el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'middle';
  const xPos = el.align === 'left' ? 0 : el.align === 'right' ? wPx : wPx / 2;
  const startY = hPx / 2 - (lines.length * lineH) / 2 + fontPx * 0.85;

  const tspans = lines
    .map((line, i) => `<tspan x="${xPos.toFixed(1)}" y="${(startY + i * lineH).toFixed(1)}">${escapeXml(line)}</tspan>`)
    .join('');

  const op = Math.max(0, Math.min(1, el.opacity ?? 1));
  const lsAttr = el.letterSpacing ? ` letter-spacing="${(el.letterSpacing * pxPerMm * 0.25).toFixed(1)}"` : '';
  const styleAttr = el.fontStyle === 'italic' ? ' font-style="italic"' : '';
  const strokeAttr = el.strokeColor && el.strokeWidthMm ? ` stroke="${escapeXml(el.strokeColor)}" stroke-width="${(el.strokeWidthMm * pxPerMm).toFixed(1)}" paint-order="stroke"` : '';
  const hasShadow = Boolean(el.shadow?.enabled);
  const filterDef = hasShadow
    ? `<defs><filter id="tsh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="${((el.shadow!.offsetXMm || 0) * pxPerMm).toFixed(1)}" dy="${((el.shadow!.offsetYMm || 1.5) * pxPerMm).toFixed(1)}" stdDeviation="${Math.max(0.5, (el.shadow!.blurMm || 3) * pxPerMm * 0.5).toFixed(1)}" flood-color="${escapeXml(el.shadow!.color || '#000000')}" flood-opacity="${Math.max(0, Math.min(1, el.shadow!.opacity ?? 0.4)).toFixed(2)}"/></filter></defs>`
    : '';
  const filterAttr = hasShadow ? ' filter="url(#tsh)"' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}" opacity="${op.toFixed(3)}">${filterDef}
    <text font-family="${escapeXml(el.fontFamily)}" font-size="${fontPx.toFixed(1)}" font-weight="${escapeXml(el.fontWeight || '400')}"${styleAttr}${lsAttr}${strokeAttr}${filterAttr} fill="${escapeXml(el.color)}" text-anchor="${anchor}">${tspans}</text>
  </svg>`;
  return Buffer.from(svg);
}

function colorPipelineSpace(icc: ColorProfile): 'srgb' | 'p3' {
  // Sharp ships with built-in sRGB & Display-P3 profiles; keep deterministic ICC embedding
  return icc === 'srgb' ? 'srgb' : 'p3';
}

function mapBlendMode(mode?: BlendMode): Blend {
  if (!mode || mode === 'normal') return 'over';
  if (mode === 'multiply') return 'multiply';
  if (mode === 'screen') return 'screen';
  if (mode === 'overlay') return 'overlay';
  if (mode === 'darken') return 'darken';
  if (mode === 'lighten') return 'lighten';
  if (mode === 'soft-light') return 'soft-light';
  return 'over';
}

function buildBackgroundSvg(bg: BackgroundSpec | null | undefined, fallbackHex: string, w: number, h: number): Buffer | null {
  if (!bg || bg.kind === 'solid') return null;
  if (bg.kind === 'linear-gradient') {
    const rad = ((bg.angle ?? 135) * Math.PI) / 180;
    const x1 = 50 - Math.cos(rad) * 50;
    const y1 = 50 - Math.sin(rad) * 50;
    const x2 = 50 + Math.cos(rad) * 50;
    const y2 = 50 + Math.sin(rad) * 50;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <defs><linearGradient id="lg" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%">
        <stop offset="0%" stop-color="${escapeXml(bg.color || fallbackHex)}"/>
        <stop offset="100%" stop-color="${escapeXml(bg.color2 || bg.color || fallbackHex)}"/>
      </linearGradient></defs>
      <rect width="${w}" height="${h}" fill="url(#lg)"/>
    </svg>`;
    return Buffer.from(svg);
  }
  if (bg.kind === 'radial-gradient') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <defs><radialGradient id="rg" cx="50%" cy="50%" r="65%">
        <stop offset="0%" stop-color="${escapeXml(bg.color || fallbackHex)}"/>
        <stop offset="100%" stop-color="${escapeXml(bg.color2 || bg.color || fallbackHex)}"/>
      </radialGradient></defs>
      <rect width="${w}" height="${h}" fill="url(#rg)"/>
    </svg>`;
    return Buffer.from(svg);
  }
  if (bg.kind === 'texture' && bg.textureId) {
    const tex = BACKGROUND_TEXTURES.find((t) => t.id === bg.textureId);
    if (tex) {
      return Buffer.from(tex.buildSvg(w, h, bg.color || tex.baseColor, bg.color2 || tex.accentColor));
    }
  }
  return null;
}

function buildShapeSvg(el: ShapeElement, wPx: number, hPx: number, pxPerMm: number): Buffer {
  const sw = Math.max(0, (el.strokeWidthMm || 0) * pxPerMm);
  const r = Math.max(0, (el.cornerRadiusMm || 0) * pxPerMm);
  const op = Math.max(0, Math.min(1, el.opacity ?? 1));
  const fill = escapeXml(el.fill || 'none');
  const stroke = escapeXml(el.stroke || 'none');
  let body = '';
  if (el.shapeType === 'circle') {
    const rad = Math.min(wPx, hPx) / 2 - sw / 2;
    body = `<circle cx="${wPx / 2}" cy="${hPx / 2}" r="${Math.max(1, rad)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  } else if (el.shapeType === 'ellipse') {
    body = `<ellipse cx="${wPx / 2}" cy="${hPx / 2}" rx="${Math.max(1, wPx / 2 - sw / 2)}" ry="${Math.max(1, hPx / 2 - sw / 2)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  } else if (el.shapeType === 'line' || el.shapeType === 'divider') {
    body = `<line x1="0" y1="${hPx / 2}" x2="${wPx}" y2="${hPx / 2}" stroke="${stroke !== 'none' ? stroke : fill}" stroke-width="${Math.max(2, sw)}"/>`;
  } else {
    body = `<rect x="${sw / 2}" y="${sw / 2}" width="${Math.max(1, wPx - sw)}" height="${Math.max(1, hPx - sw)}" rx="${r}" fill="${el.shapeType === 'frame' ? 'none' : fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}" opacity="${op.toFixed(3)}">${body}</svg>`);
}

async function applyPhotoElementTransform(
  el: FreePhotoElement,
  p: PhotoRecord,
  wPx: number,
  hPx: number,
  pxPerMm: number
): Promise<Buffer> {
  const srcMeta = await sharp(p.originalPath, { failOn: 'none' }).metadata();
  const isRot = srcMeta.orientation != null && srcMeta.orientation >= 5 && srcMeta.orientation <= 8;
  const iw = (isRot ? srcMeta.height : srcMeta.width) || wPx;
  const ih = (isRot ? srcMeta.width : srcMeta.height) || hPx;
  const imgRatio = iw / ih;
  const frameRatio = wPx / hPx;
  const fitMode = el.fitMode || 'fill';
  const z = Math.max(1, Math.min(4, el.cropZoom ?? 1));

  // Inner image rectangle if Polaroid / bordered
  const borderPx = Math.round((el.borderWidthMm || 0) * pxPerMm);
  const polaroidExtraBottom = el.effect === 'polaroid' ? Math.round(hPx * 0.14) : 0;
  const innerW = Math.max(4, wPx - borderPx * 2);
  const innerH = Math.max(4, hPx - borderPx * 2 - polaroidExtraBottom);

  let pipe = sharp(p.originalPath, { failOn: 'none' }).rotate();

  if (fitMode === 'fill') {
    if (Math.abs(imgRatio - frameRatio) > 0.005 || z > 1.001) {
      const baseW = imgRatio > innerW / innerH ? ih * (innerW / innerH) : iw;
      const baseH = imgRatio > innerW / innerH ? ih : iw / (innerW / innerH);
      const cropW = Math.max(1, Math.round(baseW / z));
      const cropH = Math.max(1, Math.round(baseH / z));
      const maxPanX = Math.max(0, iw - cropW);
      const maxPanY = Math.max(0, ih - cropH);
      const effectivePanY = getSafeDefaultCropPanY(imgRatio, innerW / innerH, el.cropPanY);
      const cropX = Math.round(maxPanX * Math.max(0, Math.min(1, ((el.cropPanX ?? 0) + 1) / 2)));
      const cropY = Math.round(maxPanY * Math.max(0, Math.min(1, (effectivePanY + 1) / 2)));
      pipe = pipe.extract({ left: cropX, top: cropY, width: cropW, height: cropH });
    }
    pipe = pipe.resize(innerW, innerH, { fit: 'fill', kernel: sharp.kernel.lanczos3 });
  } else if (fitMode === 'fit') {
    pipe = pipe.resize(innerW, innerH, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 }, kernel: sharp.kernel.lanczos3 });
  } else {
    pipe = pipe.resize(innerW, innerH, { fit: 'fill', kernel: sharp.kernel.lanczos3 });
  }

  if (el.flipX) pipe = pipe.flop();
  if (el.flipY) pipe = pipe.flip();
  if (el.adjustments?.blur && el.adjustments.blur > 0.2) {
    pipe = pipe.blur(Math.max(0.3, Math.min(100, el.adjustments.blur * (pxPerMm / 2.2))));
  }
  if (el.adjustments?.sharpen && el.adjustments.sharpen > 0) {
    pipe = pipe.sharpen({ sigma: 0.6 + (el.adjustments.sharpen / 100) * 1.6 });
  }

  // Per-pixel color adjustments parity with Konva preview
  let imgBuf: Buffer;
  if (hasActiveAdjustments(el.adjustments)) {
    const rawObj = await pipe.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const clamped = new Uint8ClampedArray(rawObj.data.buffer, rawObj.data.byteOffset, rawObj.data.byteLength);
    applyPixelAdjustments(clamped, rawObj.info.width, rawObj.info.height, el.adjustments);
    imgBuf = await sharp(rawObj.data, { raw: rawObj.info }).png().toBuffer();
  } else {
    imgBuf = await pipe.ensureAlpha().png().toBuffer();
  }

  // Aperture-first masking: when a frame/mat effect (e.g. Polaroid, Vintage, Photo Corners) is active,
  // apply shape masks ONLY to the inner photo aperture so the rectangular outer mat stays intact!
  const hasMatFrame = borderPx > 0 || polaroidExtraBottom > 0 || el.effect === 'polaroid' || el.effect === 'vintage' || el.effect === 'photo-corners' || el.effect === 'double-frame' || el.effect === 'fine-art-border' || el.effect === 'editorial-frame';
  const hasShapeMask = Boolean(el.mask && el.mask !== 'none');

  if (hasMatFrame && hasShapeMask) {
    const innerMaskSvg = buildMaskSvgMarkup(el.mask, 'none', innerW, innerH, Math.round((el.cornerRadiusMm || 0) * pxPerMm), el.id);
    if (innerMaskSvg) {
      imgBuf = await sharp(imgBuf)
        .composite([{ input: Buffer.from(innerMaskSvg), blend: 'dest-in' }])
        .png()
        .toBuffer();
    }
  }

  // Frame backing (for border / Polaroid wide bottom mat)
  let composed: Buffer;
  if (borderPx > 0 || polaroidExtraBottom > 0) {
    composed = await sharp({
      create: {
        width: wPx,
        height: hPx,
        channels: 4,
        background: el.borderColor || '#FFFFFF',
      },
    })
      .composite([{ input: imgBuf, left: borderPx, top: borderPx }])
      .png()
      .toBuffer();
  } else {
    composed = imgBuf;
  }

  // Effect overlay (photo corners, film strip sprockets, hanging brass pin, double frame rule)
  const fxSvg = buildEffectOverlaySvg(el.effect, wPx, hPx);
  if (fxSvg) {
    composed = await sharp(composed)
      .composite([{ input: Buffer.from(fxSvg), left: 0, top: 0 }])
      .png()
      .toBuffer();
  }

  // Outer mask ONLY when there is NO mat frame, OR when torn-paper edge explicitly rips the outer print
  if (!hasMatFrame || el.effect === 'torn-paper') {
    const outerMaskSvg = buildMaskSvgMarkup(
      hasMatFrame ? 'none' : el.mask,
      el.effect,
      wPx,
      hPx,
      Math.round((el.cornerRadiusMm || 0) * pxPerMm),
      el.id
    );
    if (outerMaskSvg) {
      composed = await sharp(composed)
        .composite([{ input: Buffer.from(outerMaskSvg), blend: 'dest-in' }])
        .png()
        .toBuffer();
    }
  } else if ((el.cornerRadiusMm || 0) > 0.5) {
    const matRoundSvg = buildMaskSvgMarkup('rounded', 'none', wPx, hPx, Math.round((el.cornerRadiusMm || 0) * pxPerMm), el.id);
    if (matRoundSvg) {
      composed = await sharp(composed)
        .composite([{ input: Buffer.from(matRoundSvg), blend: 'dest-in' }])
        .png()
        .toBuffer();
    }
  }

  // Element opacity
  const opacity = el.opacity ?? 1;
  if (opacity < 0.995) {
    const raw = await sharp(composed).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < raw.data.length; i += 4) {
      raw.data[i] = Math.round(raw.data[i] * Math.max(0, opacity));
    }
    composed = await sharp(raw.data, { raw: raw.info }).png().toBuffer();
  }

  if (el.rotation) {
    composed = await sharp(composed)
      .rotate(el.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  return composed;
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

  // Background gradient / texture / image
  const bgFallback = variant.background?.color || variant.bgHex || config.defaultBgHex || '#FFFFFF';
  const bgSvg = buildBackgroundSvg(variant.background, bgFallback, canvasW, canvasH);
  if (bgSvg) {
    composites.push({ input: bgSvg, left: 0, top: 0 });
  } else if (variant.background?.kind === 'image' && variant.background.imagePath && fs.existsSync(variant.background.imagePath)) {
    const bgImg = await sharp(variant.background.imagePath, { failOn: 'none' })
      .resize(canvasW, canvasH, { fit: 'cover' })
      .png()
      .toBuffer();
    composites.push({ input: bgImg, left: 0, top: 0 });
  }

  // Photos (respecting visibility, centered rotation & rotated drop shadows matching Konva!)
  for (const el of resolved.photos) {
    if (el.visible === false || !el.photoId) continue;
    const p = photosById.get(el.photoId);
    if (!p || !fs.existsSync(p.originalPath)) continue;

    const wPx = Math.max(1, Math.round(el.w * pxPerMm));
    const hPx = Math.max(1, Math.round(el.h * pxPerMm));
    const left = Math.round((el.x + bleed) * pxPerMm);
    const top = Math.round((el.y + bleed) * pxPerMm);
    const cx = left + wPx / 2;
    const cy = top + hPx / 2;

    // Optional soft drop shadow (rotated around identical center so rotated Polaroids/prints match Konva!)
    if (el.shadow?.enabled) {
      const blurPx = Math.max(1, Math.round((el.shadow.blurMm || 6) * pxPerMm));
      const ox = Math.round((el.shadow.offsetXMm || 0) * pxPerMm);
      const oy = Math.round((el.shadow.offsetYMm || 2) * pxPerMm);
      const shSvg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${wPx + blurPx * 4}" height="${hPx + blurPx * 4}">
          <rect x="${blurPx * 2}" y="${blurPx * 2}" width="${wPx}" height="${hPx}" rx="${Math.round((el.cornerRadiusMm || 0) * pxPerMm)}" fill="${escapeXml(el.shadow.color || '#000000')}" opacity="${Math.max(0, Math.min(1, el.shadow.opacity ?? 0.35)).toFixed(2)}"/>
        </svg>`
      );
      let shPipe = sharp(shSvg).blur(Math.max(0.5, blurPx * 0.6));
      if (el.rotation) shPipe = shPipe.rotate(el.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
      const shRes = await shPipe.png().toBuffer({ resolveWithObject: true });
      composites.push({
        input: shRes.data,
        left: Math.round(cx + ox - shRes.info.width / 2),
        top: Math.round(cy + oy - shRes.info.height / 2),
      });
    }

    const imgBuf = await applyPhotoElementTransform(el, p, wPx, hPx, pxPerMm);
    if (el.rotation) {
      const imgMeta = await sharp(imgBuf).metadata();
      composites.push({
        input: imgBuf,
        left: Math.round(cx - (imgMeta.width || wPx) / 2),
        top: Math.round(cy - (imgMeta.height || hPx) / 2),
        blend: mapBlendMode(el.blendMode),
      });
    } else {
      composites.push({ input: imgBuf, left, top, blend: mapBlendMode(el.blendMode) });
    }
  }

  // Shapes (centered rotation)
  for (const sh of resolved.shapes) {
    if (sh.visible === false) continue;
    const wPx = Math.max(1, Math.round(sh.w * pxPerMm));
    const hPx = Math.max(1, Math.round(sh.h * pxPerMm));
    const left = Math.round((sh.x + bleed) * pxPerMm);
    const top = Math.round((sh.y + bleed) * pxPerMm);
    let buf = buildShapeSvg(sh, wPx, hPx, pxPerMm);
    if (sh.rotation) {
      const rotRes = await sharp(buf).rotate(sh.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
      composites.push({
        input: rotRes.data,
        left: Math.round(left + wPx / 2 - rotRes.info.width / 2),
        top: Math.round(top + hPx / 2 - rotRes.info.height / 2),
        blend: mapBlendMode(sh.blendMode),
      });
    } else {
      composites.push({ input: buf, left, top, blend: mapBlendMode(sh.blendMode) });
    }
  }

  // Decorations (centered rotation)
  for (const dec of resolved.decorations as DecorationElement[]) {
    if (dec.visible === false) continue;
    const wPx = Math.max(1, Math.round(dec.w * pxPerMm));
    const hPx = Math.max(1, Math.round(dec.h * pxPerMm));
    const left = Math.round((dec.x + bleed) * pxPerMm);
    const top = Math.round((dec.y + bleed) * pxPerMm);
    let buf: Buffer | null = null;
    if (dec.svgMarkup) {
      const tinted = resolveDecorationSvg(dec.svgMarkup, dec.tint);
      buf = await sharp(Buffer.from(tinted)).resize(wPx, hPx, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    } else if (dec.imagePath && fs.existsSync(dec.imagePath)) {
      buf = await sharp(dec.imagePath, { failOn: 'none' }).resize(wPx, hPx, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    }
    if (!buf) continue;
    let pipe = sharp(buf);
    if (dec.flipX) pipe = pipe.flop();
    if (dec.flipY) pipe = pipe.flip();
    if (dec.rotation) pipe = pipe.rotate(dec.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
    const decRes = await pipe.png().toBuffer({ resolveWithObject: true });
    composites.push({
      input: decRes.data,
      left: Math.round(left + wPx / 2 - decRes.info.width / 2),
      top: Math.round(top + hPx / 2 - decRes.info.height / 2),
      blend: mapBlendMode(dec.blendMode),
    });
  }

  // Text overlays (centered rotation, opacity, shadow & transform parity!)
  for (const txt of resolved.texts) {
    if (txt.visible === false) continue;
    const wPx = Math.max(1, Math.round(txt.w * pxPerMm));
    const hPx = Math.max(1, Math.round(txt.h * pxPerMm));
    const left = Math.round((txt.x + bleed) * pxPerMm);
    const top = Math.round((txt.y + bleed) * pxPerMm);
    const svg = buildTextSvg(txt, wPx, hPx, pxPerMm);
    if (txt.rotation) {
      const rotRes = await sharp(svg).rotate(txt.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
      composites.push({
        input: rotRes.data,
        left: Math.round(left + wPx / 2 - rotRes.info.width / 2),
        top: Math.round(top + hPx / 2 - rotRes.info.height / 2),
        blend: mapBlendMode(txt.blendMode),
      });
    } else {
      composites.push({ input: svg, left, top, blend: mapBlendMode(txt.blendMode) });
    }
  }

  const outBuf = await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: bgFallback,
    },
  })
    .composite(composites)
    .toColourspace(colorPipelineSpace(colorIcc))
    .withMetadata({ density: dpi })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();

  return { buffer: outBuf, pixelWidth: canvasW, pixelHeight: canvasH };
}

/** Split a rendered spread JPEG into exact left (Page 1) and right (Page 2) halves */
export async function splitSpreadBufferToPages(
  spreadBuf: Buffer,
  pixelWidth: number,
  pixelHeight: number,
  dpi: number
): Promise<{ left: Buffer; right: Buffer; pageWidth: number; pageHeight: number }> {
  const halfW = Math.floor(pixelWidth / 2);
  const [left, right] = await Promise.all([
    sharp(spreadBuf).extract({ left: 0, top: 0, width: halfW, height: pixelHeight }).withMetadata({ density: dpi }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer(),
    sharp(spreadBuf).extract({ left: halfW, top: 0, width: pixelWidth - halfW, height: pixelHeight }).withMetadata({ density: dpi }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer(),
  ]);
  return { left, right, pageWidth: halfW, pageHeight: pixelHeight };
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
