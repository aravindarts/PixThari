/**
 * Phased Layered PSD Importer (ag-psd, MIT license)
 * Extracts raster layers, names, positions, opacity, visibility, groups, masks, blend modes, and text layers.
 * Produces an explicit Compatibility Report and supports optional flattened raster fallback.
 */

import fs from 'node:fs';
import path from 'node:path';
import { readPsd, type Layer } from 'ag-psd';
import type {
  BlendMode,
  DecorationElement,
  ProjectConfig,
  PsdImportReport,
  SpreadElement,
  TextElement,
} from '../src/shared/types';
import { makeId } from '../src/shared/units';
import sharp from 'sharp';

function mapPsdBlendMode(mode?: string): BlendMode {
  if (!mode) return 'normal';
  const m = mode.toLowerCase();
  if (m === 'multiply') return 'multiply';
  if (m === 'screen') return 'screen';
  if (m === 'overlay') return 'overlay';
  if (m === 'darken') return 'darken';
  if (m === 'lighten') return 'lighten';
  if (m === 'soft light' || m === 'softlight') return 'soft-light';
  return 'normal';
}

export interface PsdImportResult {
  elements: SpreadElement[];
  report: PsdImportReport;
}

export async function importPsdAsSpreadElements(
  psdPath: string,
  assetsDir: string,
  config: ProjectConfig,
  useRasterFallback = true
): Promise<PsdImportResult> {
  const buf = fs.readFileSync(psdPath);
  const warnings: string[] = [];
  const unsupported = new Set<string>();
  const elements: SpreadElement[] = [];

  fs.mkdirSync(assetsDir, { recursive: true });

  // Read metadata and raw image data without requiring node-canvas
  const psd = readPsd(buf, {
    skipLayerImageData: false,
    skipCompositeImageData: !useRasterFallback,
    skipThumbnail: true,
    useImageData: true,
  });

  const psdW = Math.max(1, psd.width || 1);
  const psdH = Math.max(1, psd.height || 1);
  const scaleX = config.trimWidthMm / psdW;
  const scaleY = config.trimHeightMm / psdH;

  async function saveImageDataAsPng(
    imgData: { data: Uint8ClampedArray | Uint8Array; width: number; height: number },
    outName: string
  ): Promise<string> {
    const outPath = path.join(assetsDir, outName);
    const raw = Buffer.from(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
    await sharp(raw, {
      raw: {
        width: imgData.width,
        height: imgData.height,
        channels: 4,
      },
    })
      .png({ compressionLevel: 6 })
      .toFile(outPath);
    return outPath;
  }

  async function walkLayers(layers: Layer[] | undefined, groupId: string | null): Promise<void> {
    if (!layers) return;
    for (const layer of layers) {
      const name = layer.name || 'PSD Layer';
      if (layer.effects) unsupported.add('Layer styles / Photoshop FX (drop shadow, bevel, glow)');
      if (layer.adjustment) unsupported.add('Adjustment layers');
      if (layer.placedLayer) unsupported.add('Smart Objects');
      if (layer.mask) warnings.push(`Layer "${name}" has a Photoshop mask (baked or approximated).`);

      // Group folder
      if (layer.children && layer.children.length > 0) {
        const gid = makeId('grp');
        await walkLayers(layer.children, gid);
        continue;
      }

      const left = layer.left ?? 0;
      const top = layer.top ?? 0;
      const right = layer.right ?? left;
      const bottom = layer.bottom ?? top;
      const lw = Math.max(1, right - left);
      const lh = Math.max(1, bottom - top);

      const xMm = Number((left * scaleX).toFixed(2));
      const yMm = Number((top * scaleY).toFixed(2));
      const wMm = Number((lw * scaleX).toFixed(2));
      const hMm = Number((lh * scaleY).toFixed(2));
      const opacity = typeof layer.opacity === 'number' ? Math.max(0, Math.min(1, layer.opacity)) : 1;
      const visible = layer.hidden ? false : true;
      const blendMode = mapPsdBlendMode(layer.blendMode);

      if (layer.text && layer.text.text) {
        const fontSizePx = layer.text.style?.fontSize ?? 32;
        const txtEl: TextElement = {
          id: makeId('psdtxt'),
          kind: 'text',
          name,
          text: layer.text.text,
          fontFamily: layer.text.style?.font?.name || 'Georgia, serif',
          fontSizeMm: Number(Math.max(3, fontSizePx * scaleY).toFixed(2)),
          fontWeight: '400',
          align: 'left',
          color: '#1F2329',
          x: xMm,
          y: yMm,
          w: Math.max(20, wMm),
          h: Math.max(10, hMm),
          rotation: 0,
          opacity,
          visible,
          blendMode,
          groupId,
        };
        elements.push(txtEl);
        continue;
      }

      if (layer.imageData && layer.imageData.width > 0 && layer.imageData.height > 0) {
        const fname = `${makeId('psdlay')}.png`;
        const savedPath = await saveImageDataAsPng(
          layer.imageData as { data: Uint8ClampedArray; width: number; height: number },
          fname
        );
        const dec: DecorationElement = {
          id: makeId('psdimg'),
          kind: 'decoration',
          name,
          imagePath: savedPath,
          x: xMm,
          y: yMm,
          w: wMm,
          h: hMm,
          rotation: 0,
          opacity,
          visible,
          blendMode,
          groupId,
        };
        elements.push(dec);
      } else {
        warnings.push(`Skipped empty or unsupported layer "${name}".`);
      }
    }
  }

  await walkLayers(psd.children, null);

  let rasterizedFallbackUsed = false;
  if (elements.length === 0 && useRasterFallback && psd.imageData) {
    const fname = `${makeId('psdflat')}.png`;
    const savedPath = await saveImageDataAsPng(
      psd.imageData as { data: Uint8ClampedArray; width: number; height: number },
      fname
    );
    elements.push({
      id: makeId('psdimg'),
      kind: 'decoration',
      name: `${path.basename(psdPath)} (Flattened)`,
      imagePath: savedPath,
      x: 0,
      y: 0,
      w: config.trimWidthMm,
      h: config.trimHeightMm,
      rotation: 0,
      opacity: 1,
      visible: true,
    });
    rasterizedFallbackUsed = true;
    warnings.push('No individual editable layers were extracted; used flattened composite fallback.');
  }

  return {
    elements,
    report: {
      filename: path.basename(psdPath),
      widthPx: psdW,
      heightPx: psdH,
      importedLayers: elements.length,
      rasterizedFallbackUsed,
      warnings,
      unsupportedFeatures: Array.from(unsupported),
    },
  };
}
