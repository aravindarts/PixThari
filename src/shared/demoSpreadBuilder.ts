/**
 * Ready-Made Demo Album Builder
 * Constructs 9 cohesive, professionally styled spreads demonstrating:
 * - Full-page hero photographs
 * - Different layout presets (1, 2, 3, 4 photo compositions)
 * - Image cropping & zoom
 * - Solid, gradient, and procedural texture backgrounds
 * - Borders & soft drop shadows
 * - Editorial text overlays
 * - Creative photo effects (Polaroid, Vintage, Floating, Photo Corners, Film Strip)
 * - Vector masks (arch, rounded)
 * - Double-page spreads
 * Uses ONLY implemented PixThari features.
 */

import type {
  BackgroundSpec,
  DecorationElement,
  FreePhotoElement,
  PhotoRecord,
  ProjectConfig,
  SpreadRecord,
  TextElement,
} from './types';
import { computePresetFramesMm, getPresetById } from './layoutPresets';
import { DECORATION_ASSETS } from './decorations';
import { makeId } from './units';

function makeBaseSpread(
  config: ProjectConfig,
  chapterId: string | null,
  presetId: string | null,
  bg: BackgroundSpec,
  elements: Array<FreePhotoElement | TextElement | DecorationElement>
): SpreadRecord {
  const m = config.defaultMarginMm;
  return {
    id: makeId('sp'),
    chapterId,
    sortOrder: 0,
    kind: 'spread',
    activeVariant: 0,
    isLocked: false,
    updatedAt: new Date().toISOString(),
    variants: [
      {
        id: makeId('var'),
        variantIndex: 0,
        label: 'V1',
        editorMode: 'free',
        styleMode: 'fit',
        sheetSplit: true,
        marginsLinked: true,
        margins: {
          full: { top: m, right: m, bottom: m, left: m },
          left: { top: m, right: Math.max(m, 12), bottom: m, left: m },
          right: { top: m, right: m, bottom: m, left: Math.max(m, 12) },
        },
        gapMm: config.defaultGapMm,
        bgHex: bg.color,
        background: bg,
        shuffleSeed: 0,
        trees: { full: null, left: null, right: null },
        elements,
        photoStyles: {},
        activePresetId: presetId,
        layoutScore: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

function photoEl(
  photo: PhotoRecord | undefined,
  rect: { x: number; y: number; w: number; h: number },
  slotIndex: number,
  extra: Partial<FreePhotoElement> = {}
): FreePhotoElement {
  return {
    id: makeId('el'),
    kind: 'photo',
    photoId: photo?.id ?? null,
    slotIndex,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    rotation: 0,
    borderWidthMm: 0,
    borderColor: '#FFFFFF',
    cornerRadiusMm: 0,
    crop: null,
    cropZoom: 1,
    cropPanX: 0,
    cropPanY: 0,
    opacity: 1,
    visible: true,
    ...extra,
  };
}

function textEl(
  text: string,
  rect: { x: number; y: number; w: number; h: number },
  extra: Partial<TextElement> = {}
): TextElement {
  return {
    id: makeId('txt'),
    kind: 'text',
    text,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    fontFamily: 'Georgia, serif',
    fontSizeMm: 12,
    fontWeight: '400',
    align: 'center',
    color: '#1F2329',
    rotation: 0,
    lineHeight: 1.25,
    visible: true,
    ...extra,
  };
}

export function buildReadyMadeDemoSpreads(
  collectionName: string,
  config: ProjectConfig,
  photos: PhotoRecord[],
  chapterIds: string[]
): SpreadRecord[] {
  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const m = Math.max(12, config.defaultMarginMm);
  const safeBox = { x: m, y: m, w: tw - m * 2, h: th - m * 2 };
  const gap = Math.max(3, config.defaultGapMm);
  const pick = (i: number) => photos[i % Math.max(1, photos.length)];
  const ch = (i: number) => chapterIds[i % chapterIds.length] || null;

  const spreads: SpreadRecord[] = [];
  let cursor = 0;

  // Spread 1: Full-Bleed Hero Opening w/ Editorial Title & Botanical Ornament
  const dividerAsset = DECORATION_ASSETS.find((d) => d.id === 'deco-floral-divider');
  spreads.push(
    makeBaseSpread(
      config,
      ch(0),
      '1-full-hero',
      { kind: 'solid', color: '#0C0D10' },
      [
        photoEl(pick(cursor++), { x: 0, y: 0, w: tw, h: th }, 0, {
          adjustments: { contrast: 8, vignette: 35, brightness: -10 },
        }),
        textEl(collectionName, { x: tw * 0.15, y: th * 0.36, w: tw * 0.7, h: th * 0.18 }, {
          fontSizeMm: Math.max(18, th * 0.085),
          color: '#FAF8F5',
          fontWeight: '700',
          bgColor: 'rgba(12,13,16,0.42)',
        }),
        textEl('Weave your memories. · Demo Album Showcase', { x: tw * 0.2, y: th * 0.56, w: tw * 0.6, h: th * 0.09 }, {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSizeMm: Math.max(6, th * 0.025),
          color: '#F59E0B',
          bgColor: 'rgba(12,13,16,0.42)',
        }),
        ...(dividerAsset
          ? [
              {
                id: makeId('deco'),
                kind: 'decoration' as const,
                name: dividerAsset.name,
                assetId: dividerAsset.id,
                svgMarkup: dividerAsset.svgMarkup,
                tint: '#F59E0B',
                x: tw * 0.35,
                y: th * 0.66,
                w: tw * 0.3,
                h: th * 0.06,
                rotation: 0,
                opacity: 0.9,
                visible: true,
              },
            ]
          : []),
      ]
    )
  );

  // Spread 2: Balanced Side-by-Side (Double-Page Split) with Soft Borders & Shadows
  const p2 = getPresetById('2-split-50')!;
  const r2 = computePresetFramesMm(p2, safeBox, Math.max(12, gap * 2));
  spreads.push(
    makeBaseSpread(
      config,
      ch(0),
      p2.id,
      { kind: 'linear-gradient', color: '#FAF6F0', color2: '#E7D8C3', angle: 135 },
      r2.map((rect, i) =>
        photoEl(pick(cursor++), rect, i, {
          borderWidthMm: 3,
          borderColor: '#FFFFFF',
          shadow: { enabled: true, color: '#000000', blurMm: 8, offsetXMm: 0, offsetYMm: 3, opacity: 0.26 },
        })
      )
    )
  );

  // Spread 3: Hero Left + Stacked Pair (Preset 3-hero-left) w/ Fine Linen Texture
  const p3 = getPresetById('3-hero-left')!;
  const r3 = computePresetFramesMm(p3, safeBox, gap + 2);
  spreads.push(
    makeBaseSpread(
      config,
      ch(1),
      p3.id,
      { kind: 'texture', color: '#FAF7F2', color2: '#DDD5C7', textureId: 'fine-linen' },
      r3.map((rect, i) =>
        photoEl(pick(cursor++), rect, i, {
          cornerRadiusMm: i === 0 ? 0 : 2,
          effect: i === 0 ? 'floating' : 'none',
          shadow: i === 0 ? { enabled: true, color: '#000000', blurMm: 10, offsetXMm: 0, offsetYMm: 4, opacity: 0.3 } : undefined,
        })
      )
    )
  );

  // Spread 4: Creative Polaroid & Hanging Memories on Warm Sandstone Gradient
  spreads.push(
    makeBaseSpread(
      config,
      ch(1),
      null,
      { kind: 'linear-gradient', color: '#EFE7DC', color2: '#C9B59C', angle: 180 },
      [
        photoEl(pick(cursor++), { x: tw * 0.08, y: th * 0.14, w: tw * 0.24, h: th * 0.72 }, 0, {
          effect: 'polaroid',
          borderWidthMm: 3.5,
          borderColor: '#FAF8F5',
          rotation: -3,
          shadow: { enabled: true, color: '#000000', blurMm: 9, offsetXMm: 1, offsetYMm: 4, opacity: 0.32 },
        }),
        photoEl(pick(cursor++), { x: tw * 0.38, y: th * 0.1, w: tw * 0.24, h: th * 0.74 }, 1, {
          effect: 'hanging',
          borderWidthMm: 3.5,
          borderColor: '#FFFFFF',
          rotation: 1.5,
          shadow: { enabled: true, color: '#000000', blurMm: 10, offsetXMm: 0, offsetYMm: 4, opacity: 0.34 },
        }),
        photoEl(pick(cursor++), { x: tw * 0.68, y: th * 0.16, w: tw * 0.24, h: th * 0.7 }, 2, {
          effect: 'photo-corners',
          borderWidthMm: 2.5,
          borderColor: '#FAF8F5',
          rotation: 3.5,
          shadow: { enabled: true, color: '#000000', blurMm: 7, offsetXMm: 0, offsetYMm: 3, opacity: 0.28 },
        }),
      ]
    )
  );

  // Spread 5: Classic 2×2 Grid (Preset 4-grid-2x2) with Archival Double Rule
  const p4 = getPresetById('4-grid-2x2')!;
  const r4 = computePresetFramesMm(p4, { x: m + 6, y: m + 6, w: tw - (m + 6) * 2, h: th - (m + 6) * 2 }, gap + 3);
  spreads.push(
    makeBaseSpread(
      config,
      ch(1),
      p4.id,
      { kind: 'texture', color: '#FAF8F5', color2: '#B8A07E', textureId: 'archival-frame' },
      r4.map((rect, i) =>
        photoEl(pick(cursor++), rect, i, {
          borderWidthMm: 2,
          borderColor: '#FFFFFF',
          cornerRadiusMm: 2,
          cropZoom: i === 0 ? 1.15 : 1,
        })
      )
    )
  );

  // Spread 6: Monochrome Fine-Art Feature + Quote (Dark Obsidian Background)
  spreads.push(
    makeBaseSpread(
      config,
      ch(2),
      '2-hero-left-65',
      { kind: 'radial-gradient', color: '#272930', color2: '#0E0F12' },
      [
        photoEl(pick(cursor++), { x: m, y: m, w: tw * 0.56 - m, h: th - m * 2 }, 0, {
          adjustments: { grayscale: 100, contrast: 18, vignette: 24 },
          effect: 'floating',
          shadow: { enabled: true, color: '#000000', blurMm: 14, offsetXMm: 0, offsetYMm: 6, opacity: 0.55 },
        }),
        textEl('“Every photograph holds a quiet story waiting to be told.”', { x: tw * 0.6, y: th * 0.34, w: tw * 0.34, h: th * 0.24 }, {
          fontSizeMm: Math.max(8, th * 0.036),
          fontStyle: 'italic',
          color: '#E5E7EB',
        }),
        textEl('BLACK & WHITE EDITORIAL STUDY', { x: tw * 0.6, y: th * 0.58, w: tw * 0.34, h: th * 0.07 }, {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSizeMm: Math.max(4.5, th * 0.016),
          color: '#F59E0B',
        }),
      ]
    )
  );

  // Spread 7: Arch Mask Portrait Feature + Vintage Companion
  spreads.push(
    makeBaseSpread(
      config,
      ch(2),
      null,
      { kind: 'linear-gradient', color: '#FDF2F0', color2: '#E9CFCB', angle: 120 },
      [
        photoEl(pick(cursor++), { x: tw * 0.09, y: th * 0.09, w: tw * 0.32, h: th * 0.82 }, 0, {
          mask: 'arch',
          borderWidthMm: 2,
          borderColor: '#FFFFFF',
          shadow: { enabled: true, color: '#000000', blurMm: 9, offsetXMm: 0, offsetYMm: 3, opacity: 0.24 },
        }),
        photoEl(pick(cursor++), { x: tw * 0.54, y: th * 0.14, w: tw * 0.36, h: th * 0.72 }, 1, {
          effect: 'vintage',
          borderWidthMm: 4,
          borderColor: '#F1E8D6',
          adjustments: { sepia: 32, contrast: 8, temperature: 16, vignette: 26 },
          shadow: { enabled: true, color: '#2b2016', blurMm: 8, offsetXMm: 0, offsetYMm: 3, opacity: 0.3 },
        }),
      ]
    )
  );

  // Spread 8: 35mm Film Strip Panorama (3 Frames)
  const p3t = getPresetById('3-triptych')!;
  const r3t = computePresetFramesMm(p3t, safeBox, gap + 2);
  spreads.push(
    makeBaseSpread(
      config,
      ch(3),
      p3t.id,
      { kind: 'texture', color: '#1B1814', color2: '#D4A24C', textureId: 'gold-bokeh' },
      r3t.map((rect, i) =>
        photoEl(pick(cursor++), rect, i, {
          effect: 'film-strip',
          shadow: { enabled: true, color: '#000000', blurMm: 10, offsetXMm: 0, offsetYMm: 4, opacity: 0.45 },
        })
      )
    )
  );

  // Spread 9: Story Collage (Preset 6-grid-3x2) Closing Spread
  const p6 = getPresetById('6-grid-3x2')!;
  const r6 = computePresetFramesMm(p6, safeBox, gap);
  spreads.push(
    makeBaseSpread(
      config,
      ch(3),
      p6.id,
      { kind: 'solid', color: '#FAF8F5' },
      r6.map((rect, i) =>
        photoEl(pick(cursor++), rect, i, {
          cornerRadiusMm: 1.5,
          borderWidthMm: 1.5,
          borderColor: '#FFFFFF',
        })
      )
    )
  );

  return spreads;
}
