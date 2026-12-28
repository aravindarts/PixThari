import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle as KonvaCircle,
  Ellipse as KonvaEllipse,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Stage,
  Text as KonvaText,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import type {
  BackgroundSpec,
  BlendMode,
  DecorationElement,
  DropZone,
  FreePhotoElement,
  PhotoRecord,
  ProjectConfig,
  ShapeElement,
  SpreadRecord,
  SpreadVariant,
  TextElement,
} from '../../shared/types';
import { resolveVariantElements } from '../../shared/layoutEngine';
import {
  adjustmentsCacheKey,
  applyMaskCanvasClip,
  applyPixelAdjustments,
  buildEffectOverlaySvg,
  hasActiveAdjustments,
} from '../../shared/photoEffects';
import { BACKGROUND_TEXTURES, resolveDecorationSvg, svgToDataUrl } from '../../shared/decorations';
import { getSafeDefaultCropPanY } from '../../shared/layoutQuality';

export interface SpreadMetrics {
  paperX: number;
  paperY: number;
  paperW: number;
  paperH: number;
  trimOriginX: number;
  trimOriginY: number;
  scale: number;
}

// ─── LRU-bounded global image cache for 1,000+ photo albums ──────────────────
const MAX_IMG_CACHE = 320;
const globalImgCache = new Map<string, HTMLImageElement>();
const globalImgPending = new Set<string>();
const globalImgListeners = new Set<() => void>();
let globalImgNotifyQueued = false;

function cacheGet(key: string): HTMLImageElement | undefined {
  const hit = globalImgCache.get(key);
  if (!hit) return undefined;
  globalImgCache.delete(key);
  globalImgCache.set(key, hit);
  return hit;
}

function cacheSet(key: string, img: HTMLImageElement): void {
  if (globalImgCache.has(key)) globalImgCache.delete(key);
  globalImgCache.set(key, img);
  while (globalImgCache.size > MAX_IMG_CACHE) {
    const oldest = globalImgCache.keys().next().value;
    if (oldest) globalImgCache.delete(oldest);
    else break;
  }
}

function notifyImageLoaded() {
  if (globalImgNotifyQueued) return;
  globalImgNotifyQueued = true;
  requestAnimationFrame(() => {
    globalImgNotifyQueued = false;
    for (const cb of globalImgListeners) cb();
  });
}

function loadUrlCached(key: string, primaryUrl: string, fallbackUrl?: string) {
  if (!primaryUrl && !fallbackUrl) return;
  if (globalImgCache.has(key) || globalImgPending.has(key)) return;
  globalImgPending.add(key);
  const attempt = (src: string, canFallback: boolean) => {
    const img = new window.Image();
    img.onload = () => {
      globalImgPending.delete(key);
      cacheSet(key, img);
      notifyImageLoaded();
    };
    img.onerror = () => {
      if (canFallback && fallbackUrl && fallbackUrl !== src) attempt(fallbackUrl, false);
      else globalImgPending.delete(key);
    };
    img.src = src;
  };
  attempt(primaryUrl || fallbackUrl || '', true);
}

// Adjusted canvas cache (offscreen HTMLCanvasElement per photo + adjustment signature)
const MAX_ADJ_CACHE = 96;
const adjustedCanvasCache = new Map<string, HTMLCanvasElement>();

function getAdjustedImageSource(
  baseImg: HTMLImageElement,
  el: FreePhotoElement,
  cachePrefix: string
): HTMLImageElement | HTMLCanvasElement {
  if (!hasActiveAdjustments(el.adjustments)) return baseImg;
  const sig = adjustmentsCacheKey(el.adjustments);
  const key = `${cachePrefix}:${sig}`;
  const hit = adjustedCanvasCache.get(key);
  if (hit) {
    adjustedCanvasCache.delete(key);
    adjustedCanvasCache.set(key, hit);
    return hit;
  }

  const nw = baseImg.naturalWidth || baseImg.width || 1;
  const nh = baseImg.naturalHeight || baseImg.height || 1;
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const cw = Math.max(1, Math.round(nw * scale));
  const ch = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return baseImg;
  if (el.adjustments?.blur && el.adjustments.blur > 0.2) {
    ctx.filter = `blur(${Math.min(16, el.adjustments.blur * 0.8)}px)`;
  }
  ctx.drawImage(baseImg, 0, 0, cw, ch);
  ctx.filter = 'none';
  try {
    const imgData = ctx.getImageData(0, 0, cw, ch);
    applyPixelAdjustments(imgData.data, cw, ch, el.adjustments);
    ctx.putImageData(imgData, 0, 0);
  } catch {
    return baseImg;
  }

  adjustedCanvasCache.set(key, canvas);
  while (adjustedCanvasCache.size > MAX_ADJ_CACHE) {
    const oldest = adjustedCanvasCache.keys().next().value;
    if (oldest) adjustedCanvasCache.delete(oldest);
    else break;
  }
  return canvas;
}

function useLoadedImages(
  photos: PhotoRecord[],
  decorations: DecorationElement[],
  bg: BackgroundSpec | null | undefined,
  mode: 'thumb' | 'preview'
): Map<string, HTMLImageElement> {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    globalImgListeners.add(bump);
    return () => { globalImgListeners.delete(bump); };
  }, []);

  useEffect(() => {
    for (const p of photos) {
      const primaryUrl = mode === 'thumb' ? p.thumbUrl : p.previewUrl;
      loadUrlCached(`${p.id}:${mode}`, primaryUrl || p.thumbUrl, p.thumbUrl);
    }
    for (const d of decorations) {
      if (d.svgMarkup) {
        const tinted = resolveDecorationSvg(d.svgMarkup, d.tint);
        loadUrlCached(`deco:${d.id}:${d.tint || ''}`, svgToDataUrl(tinted));
      } else if (d.imagePath) {
        // Resolve media URL if asset is stored in project assets/
        const src = d.imagePath.startsWith('media://') || d.imagePath.startsWith('data:') ? d.imagePath : '';
        if (src) loadUrlCached(`deco:${d.id}`, src);
      }
    }
    if (bg?.kind === 'texture' && bg.textureId) {
      const tex = BACKGROUND_TEXTURES.find((t) => t.id === bg.textureId);
      if (tex) {
        const svg = tex.buildSvg(800, 400, bg.color || tex.baseColor, bg.color2 || tex.accentColor);
        loadUrlCached(`bg:${bg.textureId}:${bg.color || ''}:${bg.color2 || ''}`, svgToDataUrl(svg));
      }
    }
  }, [photos, decorations, bg, mode]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(globalImgCache), [tick]);
}

function useEffectOverlayImage(effect: FreePhotoElement['effect'], w: number, h: number): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const svg = buildEffectOverlaySvg(effect, Math.max(40, Math.round(w)), Math.max(40, Math.round(h)));
    if (!svg) { setImg(null); return; }
    const url = svgToDataUrl(svg);
    const el = new window.Image();
    el.onload = () => setImg(el);
    el.src = url;
  }, [effect, Math.round(w / 10), Math.round(h / 10)]);
  return img;
}

function EffectOverlayNode({ effect, w, h }: { effect: FreePhotoElement['effect']; w: number; h: number }) {
  const img = useEffectOverlayImage(effect, w, h);
  if (!img) return null;
  return <KonvaImage image={img} width={w} height={h} listening={false} />;
}

function mapCanvasBlend(mode?: BlendMode): GlobalCompositeOperation {
  if (!mode || mode === 'normal') return 'source-over';
  return mode as GlobalCompositeOperation;
}

function computeCoverCrop(img: HTMLImageElement, frameW: number, frameH: number, panX = 0, panY?: number, zoom = 1) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih || frameW <= 0 || frameH <= 0) return undefined;
  const ir = iw / ih;
  const fr = frameW / frameH;
  const z = Math.max(1, Math.min(4, zoom || 1));
  if (Math.abs(ir - fr) < 0.005 && z <= 1.001) return undefined;
  const baseW = ir > fr ? ih * fr : iw;
  const baseH = ir > fr ? ih : iw / fr;
  const cw = baseW / z;
  const ch = baseH / z;
  const maxX = Math.max(0, iw - cw);
  const maxY = Math.max(0, ih - ch);
  // Headroom-safe vertical bias (-0.55) prevents slicing heads when user hasn't manually panned
  const effectivePanY = getSafeDefaultCropPanY(ir, fr, panY);
  return {
    x: maxX * Math.max(0, Math.min(1, (panX + 1) / 2)),
    y: maxY * Math.max(0, Math.min(1, (effectivePanY + 1) / 2)),
    width: cw,
    height: ch,
  };
}

function computeFitRect(img: HTMLImageElement, frameW: number, frameH: number): { x: number; y: number; w: number; h: number } {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const s = Math.min(frameW / iw, frameH / ih);
  const w = iw * s;
  const h = ih * s;
  return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h };
}

interface SpreadCanvasProps {
  config: ProjectConfig;
  spread: SpreadRecord;
  variant: SpreadVariant;
  photos: PhotoRecord[];
  width: number;
  height: number;
  padding?: number;
  zoom?: number;
  interactive?: boolean;
  thumbMode?: boolean;
  pageViewMode?: 'spread' | 'left' | 'right';
  showBleed?: boolean;
  showSafe?: boolean;
  showGutter?: boolean;
  showGrid?: boolean;
  snapEnabled?: boolean;
  customGuides?: Array<{ axis: 'x' | 'y'; pos: number }>;
  selectedElId?: string | null;
  selectedPhotoId?: string | null;
  onSelect?: (elId: string | null, photoId?: string | null) => void;
  onUpdateElement?: (
    elId: string,
    patch: Partial<FreePhotoElement> & Partial<TextElement> & Partial<ShapeElement> & Partial<DecorationElement>
  ) => void;
  onSwapOrReorder?: (sourcePhotoId: string, targetPhotoId: string, zone: DropZone) => void;
  onSwapFramePhotos?: (elIdA: string, elIdB: string) => void;
  onMetrics?: (m: SpreadMetrics) => void;
}

export function SpreadCanvas({
  config, spread, variant, photos, width, height, padding = 28, zoom = 1,
  interactive = false, thumbMode = false, pageViewMode = 'spread',
  showBleed = true, showSafe = true, showGutter = true, showGrid = false, snapEnabled = true,
  customGuides = [], selectedElId = null, selectedPhotoId = null,
  onSelect, onUpdateElement, onSwapOrReorder, onSwapFramePhotos, onMetrics,
}: SpreadCanvasProps) {
  const resolved = useMemo(() => resolveVariantElements(config, variant), [config, variant]);
  const modeKey = thumbMode ? 'thumb' : 'preview';
  const imageMap = useLoadedImages(photos, resolved.decorations, variant.background, modeKey);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const selectedNodeRef = useRef<Konva.Node | null>(null);
  const [hoverDrop, setHoverDrop] = useState<{ photoId: string; zone: DropZone } | null>(null);
  const [hoverSwapElId, setHoverSwapElId] = useState<string | null>(null);
  const [dragSourcePhotoId, setDragSourcePhotoId] = useState<string | null>(null);
  const [altSwapSourceElId, setAltSwapSourceElId] = useState<string | null>(null);
  const [smartGuides, setSmartGuides] = useState<Array<{ axis: 'x' | 'y'; pos: number }>>([]);

  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const bleed = showBleed ? config.bleedMm : 0;
  const viewW = pageViewMode === 'spread' ? tw : tw / 2;
  const viewOffsetX = pageViewMode === 'right' ? tw / 2 : 0;
  const fullW = viewW + bleed * 2;
  const fullH = th + bleed * 2;

  const scale = useMemo(() => {
    const availW = Math.max(10, width - padding * 2);
    const availH = Math.max(10, height - padding * 2);
    return Math.min(availW / fullW, availH / fullH) * zoom;
  }, [width, height, padding, fullW, fullH, zoom]);

  const paperW = fullW * scale;
  const paperH = fullH * scale;
  const paperX = (width - paperW) / 2;
  const paperY = (height - paperH) / 2;
  const trimOriginX = paperX + bleed * scale - viewOffsetX * scale;
  const trimOriginY = paperY + bleed * scale;

  useEffect(() => {
    onMetrics?.({ paperX, paperY, paperW, paperH, trimOriginX, trimOriginY, scale });
  }, [paperX, paperY, paperW, paperH, trimOriginX, trimOriginY, scale, onMetrics]);

  useEffect(() => {
    if (!interactive || !transformerRef.current) return;
    if (selectedNodeRef.current && selectedElId) {
      transformerRef.current.nodes([selectedNodeRef.current]);
      transformerRef.current.forceUpdate();
      transformerRef.current.getLayer()?.batchDraw();
    } else {
      transformerRef.current.nodes([]);
    }
  }, [interactive, selectedElId, variant.editorMode, resolved.photos, resolved.texts, resolved.shapes, resolved.decorations]);

  const detectZone = (mx: number, my: number): { photoId: string; zone: DropZone } | null => {
    for (let i = resolved.photos.length - 1; i >= 0; i--) {
      const p = resolved.photos[i];
      if (!p.photoId || p.visible === false) continue;
      if (mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h) {
        const rx = (mx - p.x) / p.w;
        const ry = (my - p.y) / p.h;
        let zone: DropZone = 'center';
        if (rx < 0.22) zone = 'left';
        else if (rx > 0.78) zone = 'right';
        else if (ry < 0.22) zone = 'top';
        else if (ry > 0.78) zone = 'bottom';
        return { photoId: p.photoId, zone };
      }
    }
    return null;
  };

  const detectFrameEl = (mx: number, my: number): string | null => {
    for (let i = resolved.photos.length - 1; i >= 0; i--) {
      const p = resolved.photos[i];
      if (p.visible === false) continue;
      if (mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h) return p.id;
    }
    return null;
  };

  /** Compute snap targets & smart alignment guides in mm */
  const applySmartSnap = (elId: string, rawX: number, rawY: number, elW: number, elH: number) => {
    if (!snapEnabled) return { x: rawX, y: rawY, guides: [] as Array<{ axis: 'x' | 'y'; pos: number }> };
    const thresh = Math.max(2, 6 / Math.max(0.1, scale));
    const snapXTargets = [0, tw / 4, tw / 2, (tw * 3) / 4, tw, config.safeMarginMm, tw - config.safeMarginMm];
    const snapYTargets = [0, th / 2, th, config.safeMarginMm, th - config.safeMarginMm];

    for (const p of resolved.photos) {
      if (p.id === elId || p.visible === false) continue;
      snapXTargets.push(p.x, p.x + p.w / 2, p.x + p.w);
      snapYTargets.push(p.y, p.y + p.h / 2, p.y + p.h);
    }

    let x = rawX;
    let y = rawY;
    const guides: Array<{ axis: 'x' | 'y'; pos: number }> = [];

    const xChecks = [
      { edge: rawX, off: 0 },
      { edge: rawX + elW / 2, off: elW / 2 },
      { edge: rawX + elW, off: elW },
    ];
    for (const chk of xChecks) {
      const hit = snapXTargets.find((t) => Math.abs(chk.edge - t) <= thresh);
      if (hit !== undefined) {
        x = hit - chk.off;
        guides.push({ axis: 'x', pos: hit });
        break;
      }
    }

    const yChecks = [
      { edge: rawY, off: 0 },
      { edge: rawY + elH / 2, off: elH / 2 },
      { edge: rawY + elH, off: elH },
    ];
    for (const chk of yChecks) {
      const hit = snapYTargets.find((t) => Math.abs(chk.edge - t) <= thresh);
      if (hit !== undefined) {
        y = hit - chk.off;
        guides.push({ axis: 'y', pos: hit });
        break;
      }
    }

    if (showGrid && !guides.some((g) => g.axis === 'x')) x = Math.round(x / 10) * 10;
    if (showGrid && !guides.some((g) => g.axis === 'y')) y = Math.round(y / 10) * 10;
    return { x, y, guides };
  };

  // Resolve spread background fill props for Konva
  const bgSpec = variant.background;
  const bgBase = bgSpec?.color || variant.bgHex || config.defaultBgHex || '#FFFFFF';
  const bgTexImg = bgSpec?.kind === 'texture' && bgSpec.textureId
    ? imageMap.get(`bg:${bgSpec.textureId}:${bgSpec.color || ''}:${bgSpec.color2 || ''}`)
    : undefined;

  const linearGradProps = useMemo(() => {
    if (bgSpec?.kind !== 'linear-gradient') return null;
    const rad = ((bgSpec.angle ?? 135) * Math.PI) / 180;
    const cx = paperW / 2;
    const cy = paperH / 2;
    const r = Math.hypot(cx, cy);
    return {
      fillLinearGradientStartPoint: { x: cx - Math.cos(rad) * r * 0.7, y: cy - Math.sin(rad) * r * 0.7 },
      fillLinearGradientEndPoint: { x: cx + Math.cos(rad) * r * 0.7, y: cy + Math.sin(rad) * r * 0.7 },
      fillLinearGradientColorStops: [0, bgSpec.color || bgBase, 1, bgSpec.color2 || bgBase],
    };
  }, [bgSpec, bgBase, paperW, paperH]);

  const radialGradProps = useMemo(() => {
    if (bgSpec?.kind !== 'radial-gradient') return null;
    const cx = paperW / 2;
    const cy = paperH / 2;
    const r = Math.max(paperW, paperH) * 0.6;
    return {
      fillRadialGradientStartPoint: { x: cx, y: cy },
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndPoint: { x: cx, y: cy },
      fillRadialGradientEndRadius: r,
      fillRadialGradientColorStops: [0, bgSpec.color || bgBase, 1, bgSpec.color2 || bgBase],
    };
  }, [bgSpec, bgBase, paperW, paperH]);

  // Grid overlay lines (10 mm or 25 mm steps)
  const gridStepMm = tw > 500 ? 25 : 15;
  const gridLines = useMemo(() => {
    if (!showGrid || thumbMode) return [];
    const lines: number[][] = [];
    for (let x = gridStepMm; x < tw; x += gridStepMm) {
      lines.push([trimOriginX + x * scale, trimOriginY, trimOriginX + x * scale, trimOriginY + th * scale]);
    }
    for (let y = gridStepMm; y < th; y += gridStepMm) {
      lines.push([trimOriginX, trimOriginY + y * scale, trimOriginX + tw * scale, trimOriginY + y * scale]);
    }
    return lines;
  }, [showGrid, thumbMode, tw, th, gridStepMm, trimOriginX, trimOriginY, scale]);

  return (
    <Stage
      width={Math.max(10, Math.floor(width))}
      height={Math.max(10, Math.floor(height))}
      onMouseDown={(e) => {
        if (!interactive) return;
        if (e.target === e.target.getStage() || e.target.name() === 'paper-bg') {
          onSelect?.(null, null);
        }
      }}
      onMouseMove={(e) => {
        const pos = e.target.getStage()?.getPointerPosition();
        if (!pos) return;
        const mx = (pos.x - trimOriginX) / scale;
        const my = (pos.y - trimOriginY) / scale;
        if (altSwapSourceElId) {
          const hitEl = detectFrameEl(mx, my);
          setHoverSwapElId(hitEl && hitEl !== altSwapSourceElId ? hitEl : null);
          return;
        }
        if (!dragSourcePhotoId) return;
        const hit = detectZone(mx, my);
        setHoverDrop(hit && hit.photoId !== dragSourcePhotoId ? hit : null);
      }}
      onMouseUp={() => {
        if (altSwapSourceElId && hoverSwapElId && onSwapFramePhotos) {
          onSwapFramePhotos(altSwapSourceElId, hoverSwapElId);
        }
        if (dragSourcePhotoId && hoverDrop && onSwapOrReorder) {
          onSwapOrReorder(dragSourcePhotoId, hoverDrop.photoId, hoverDrop.zone);
        }
        setAltSwapSourceElId(null);
        setHoverSwapElId(null);
        setDragSourcePhotoId(null);
        setHoverDrop(null);
        setSmartGuides([]);
      }}
    >
      <Layer>
        {/* Spread Paper Base */}
        <KonvaRect
          name="paper-bg"
          x={paperX}
          y={paperY}
          width={paperW}
          height={paperH}
          fill={linearGradProps || radialGradProps ? undefined : bgBase}
          {...(linearGradProps || {})}
          {...(radialGradProps || {})}
          shadowColor="rgba(0,0,0,0.45)"
          shadowBlur={thumbMode ? 6 : 28}
          shadowOffsetY={thumbMode ? 2 : 10}
        />

        {bgTexImg && (
          <KonvaImage
            name="paper-bg"
            image={bgTexImg}
            x={paperX}
            y={paperY}
            width={paperW}
            height={paperH}
            opacity={bgSpec?.opacity ?? 1}
          />
        )}

        {/* Blank spread indicator */}
        {!thumbMode && spread.kind === 'blank' && !resolved.photos.length && !resolved.texts.length && !resolved.shapes.length && (
          <KonvaText
            x={paperX}
            y={paperY + paperH / 2 - 8}
            width={paperW}
            text="BLANK SPREAD"
            align="center"
            fontSize={Math.max(11, scale * 12)}
            fill="rgba(120,126,138,0.45)"
          />
        )}

        {/* Clipped Paper Content */}
        <Group clipX={paperX} clipY={paperY} clipWidth={paperW} clipHeight={paperH}>
          {/* Photo Frames */}
          {resolved.photos.map((el, idx) => {
            if (el.visible === false) return null;
            const rawImg = el.photoId ? cacheGet(`${el.photoId}:${modeKey}`) || imageMap.get(`${el.photoId}:${modeKey}`) : undefined;
            const imgSrc = rawImg && el.photoId ? getAdjustedImageSource(rawImg, el, `${el.photoId}:${modeKey}`) : undefined;
            const x = trimOriginX + el.x * scale;
            const y = trimOriginY + el.y * scale;
            const w = el.w * scale;
            const h = el.h * scale;
            const isPlaceholder = !el.photoId;
            const isSelected = interactive && (selectedElId ? selectedElId === el.id : Boolean(selectedPhotoId && el.photoId && selectedPhotoId === el.photoId));
            const isFree = variant.editorMode === 'free';
            const showDrop = Boolean(el.photoId && hoverDrop?.photoId === el.photoId);
            const showSwapTarget = hoverSwapElId === el.id;

            const borderPx = (el.borderWidthMm || 0) * scale;
            const polaroidBottom = el.effect === 'polaroid' ? h * 0.14 : 0;
            const innerX = borderPx;
            const innerY = borderPx;
            const innerW = Math.max(2, w - borderPx * 2);
            const innerH = Math.max(2, h - borderPx * 2 - polaroidBottom);

            const fitMode = el.fitMode || 'fill';
            const coverCrop = rawImg && fitMode === 'fill'
              ? computeCoverCrop(rawImg, innerW, innerH, el.cropPanX ?? 0, el.cropPanY, el.cropZoom ?? 1)
              : undefined;
            const fitRect = rawImg && fitMode === 'fit' ? computeFitRect(rawImg, innerW, innerH) : null;
            const hasShadow = Boolean(el.shadow?.enabled);

            return (
              <Group
                key={el.id}
                x={x + w / 2}
                y={y + h / 2}
                offsetX={w / 2}
                offsetY={h / 2}
                width={w}
                height={h}
                rotation={el.rotation || 0}
                opacity={el.opacity ?? 1}
                globalCompositeOperation={mapCanvasBlend(el.blendMode)}
                draggable={interactive && isFree && !spread.isLocked && !el.locked && !altSwapSourceElId}
                ref={(node) => { if (isSelected && isFree) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(el.id, el.photoId); }}
                onMouseDown={(e) => {
                  if (!interactive) return;
                  e.cancelBubble = true;
                  onSelect?.(el.id, el.photoId);
                  if (isFree && !spread.isLocked && !el.locked && e.evt.altKey) {
                    setAltSwapSourceElId(el.id);
                  } else if (!isFree && !spread.isLocked && !el.locked && el.photoId) {
                    setDragSourcePhotoId(el.photoId);
                  }
                }}
                onDragMove={(e) => {
                  if (!isFree || !snapEnabled) return;
                  const rawX = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const rawY = (e.target.y() - h / 2 - trimOriginY) / scale;
                  const sn = applySmartSnap(el.id, rawX, rawY, el.w, el.h);
                  e.target.x(trimOriginX + sn.x * scale + w / 2);
                  e.target.y(trimOriginY + sn.y * scale + h / 2);
                  setSmartGuides(sn.guides);
                }}
                onDragEnd={(e) => {
                  setSmartGuides([]);
                  if (!isFree || !onUpdateElement) return;
                  const nx = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const ny = (e.target.y() - h / 2 - trimOriginY) / scale;
                  onUpdateElement(el.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
                }}
                onTransformEnd={(e) => {
                  if (!isFree || !onUpdateElement) return;
                  const node = e.target;
                  const sx = node.scaleX();
                  const sy = node.scaleY();
                  node.scaleX(1);
                  node.scaleY(1);
                  const nw = Math.max(10, (w * sx) / scale);
                  const nh = Math.max(10, (h * sy) / scale);
                  const nx = (node.x() - (w * sx) / 2 - trimOriginX) / scale;
                  const ny = (node.y() - (h * sy) / 2 - trimOriginY) / scale;
                  onUpdateElement(el.id, {
                    x: Number(nx.toFixed(2)),
                    y: Number(ny.toFixed(2)),
                    w: Number(nw.toFixed(2)),
                    h: Number(nh.toFixed(2)),
                    rotation: Number(node.rotation().toFixed(1)),
                  });
                }}
              >
                {/* Drop shadow backing */}
                {hasShadow && !isPlaceholder && (
                  <KonvaRect
                    width={w}
                    height={h}
                    cornerRadius={(el.cornerRadiusMm || 0) * scale}
                    fill={el.borderWidthMm || polaroidBottom > 0 ? el.borderColor || '#FFFFFF' : '#000000'}
                    shadowColor={el.shadow?.color || '#000000'}
                    shadowBlur={(el.shadow?.blurMm ?? 6) * scale}
                    shadowOffsetX={(el.shadow?.offsetXMm ?? 0) * scale}
                    shadowOffsetY={(el.shadow?.offsetYMm ?? 2.5) * scale}
                    shadowOpacity={el.shadow?.opacity ?? 0.35}
                    listening={false}
                  />
                )}

                {isPlaceholder ? (
                  <>
                    <KonvaRect
                      width={w}
                      height={h}
                      fill={isSelected ? 'rgba(245,158,11,0.12)' : 'rgba(148,163,184,0.18)'}
                      stroke={isSelected ? '#f59e0b' : 'rgba(100,116,139,0.55)'}
                      strokeWidth={isSelected ? 2 : 1.5}
                      dash={[6, 4]}
                      cornerRadius={(el.cornerRadiusMm || 0) * scale}
                    />
                    {!thumbMode && (
                      <KonvaText
                        width={w}
                        height={h}
                        text={`+  ${(el.slotIndex ?? idx) + 1}`}
                        align="center"
                        verticalAlign="middle"
                        fontSize={Math.max(11, Math.min(22, Math.min(w, h) * 0.2))}
                        fontStyle="bold"
                        fill={isSelected ? '#f59e0b' : 'rgba(100,116,139,0.72)'}
                        listening={false}
                      />
                    )}
                  </>
                ) : imgSrc && rawImg ? (
                  (() => {
                    const hasMat =
                      borderPx > 0 ||
                      polaroidBottom > 0 ||
                      el.effect === 'polaroid' ||
                      el.effect === 'vintage' ||
                      el.effect === 'photo-corners' ||
                      el.effect === 'double-frame' ||
                      el.effect === 'fine-art-border' ||
                      el.effect === 'editorial-frame';
                    const hasApertureClip = Boolean(el.mask && el.mask !== 'none' && el.mask !== 'soft-edge');
                    return (
                      <Group
                        clipFunc={
                          el.effect === 'torn-paper' || (!hasMat && hasApertureClip)
                            ? (ctx) => applyMaskCanvasClip(ctx as unknown as CanvasRenderingContext2D, hasMat ? 'none' : el.mask, el.effect, w, h, (el.cornerRadiusMm || 0) * scale, el.id)
                            : undefined
                        }
                      >
                        {/* Outer rectangular mat / border stays intact when a mask is applied! */}
                        {(borderPx > 0 || polaroidBottom > 0) && (
                          <KonvaRect
                            width={w}
                            height={h}
                            fill={el.borderColor || '#FFFFFF'}
                            cornerRadius={(el.cornerRadiusMm || 0) * scale}
                          />
                        )}
                        {/* Inner photo aperture receives the shape mask cleanly */}
                        <Group
                          x={innerX}
                          y={innerY}
                          clipFunc={
                            hasMat && hasApertureClip
                              ? (ctx) => applyMaskCanvasClip(ctx as unknown as CanvasRenderingContext2D, el.mask, 'none', innerW, innerH, (el.cornerRadiusMm || 0) * scale, el.id)
                              : undefined
                          }
                        >
                          <KonvaImage
                            image={imgSrc}
                            x={(fitRect ? fitRect.x : 0) + (el.flipX ? (fitRect ? fitRect.w : innerW) : 0)}
                            y={(fitRect ? fitRect.y : 0) + (el.flipY ? (fitRect ? fitRect.h : innerH) : 0)}
                            width={fitRect ? fitRect.w : innerW}
                            height={fitRect ? fitRect.h : innerH}
                            scaleX={el.flipX ? -1 : 1}
                            scaleY={el.flipY ? -1 : 1}
                            crop={coverCrop}
                            cornerRadius={hasApertureClip || el.effect === 'torn-paper' ? 0 : (el.cornerRadiusMm || 0) * scale}
                          />
                        </Group>
                        {/* Soft-edge vignette fade overlay */}
                        {el.mask === 'soft-edge' && (
                          <KonvaRect
                            width={w}
                            height={h}
                            fillRadialGradientStartPoint={{ x: w / 2, y: h / 2 }}
                            fillRadialGradientStartRadius={Math.min(w, h) * 0.24}
                            fillRadialGradientEndPoint={{ x: w / 2, y: h / 2 }}
                            fillRadialGradientEndRadius={Math.hypot(w, h) * 0.52}
                            fillRadialGradientColorStops={[0, 'rgba(255,255,255,0)', 0.72, 'rgba(255,255,255,0.2)', 1, bgBase]}
                            listening={false}
                          />
                        )}
                        {/* Effect overlay (photo corners, film strip sprockets, hanging brass pin, double frame rule) */}
                        {el.effect && el.effect !== 'none' && (
                          <EffectOverlayNode effect={el.effect} w={w} h={h} />
                        )}
                      </Group>
                    );
                  })()
                ) : (
                  <KonvaRect width={w} height={h} fill="#e5e7eb" cornerRadius={(el.cornerRadiusMm || 0) * scale} />
                )}

                {el.locked && interactive && !thumbMode && (
                  <KonvaRect x={w - 18} y={4} width={14} height={14} cornerRadius={3} fill="rgba(15,23,42,0.72)" stroke="#f59e0b" strokeWidth={1} listening={false} />
                )}
                {isSelected && !isFree && (
                  <KonvaRect width={w} height={h} stroke="#f59e0b" strokeWidth={2.5} listening={false} />
                )}
                {showSwapTarget && (
                  <KonvaRect width={w} height={h} fill="rgba(99,102,241,0.28)" stroke="#6366f1" strokeWidth={3} listening={false} />
                )}
                {showDrop && hoverDrop && (
                  <KonvaRect
                    x={hoverDrop.zone === 'right' ? w * 0.74 : 0}
                    y={hoverDrop.zone === 'bottom' ? h * 0.74 : 0}
                    width={hoverDrop.zone === 'left' || hoverDrop.zone === 'right' ? w * 0.26 : w}
                    height={hoverDrop.zone === 'top' || hoverDrop.zone === 'bottom' ? h * 0.26 : h}
                    fill="rgba(245,158,11,0.28)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    listening={false}
                  />
                )}
              </Group>
            );
          })}

          {/* Shape Elements */}
          {resolved.shapes.map((sh) => {
            if (sh.visible === false) return null;
            const x = trimOriginX + sh.x * scale;
            const y = trimOriginY + sh.y * scale;
            const w = sh.w * scale;
            const h = sh.h * scale;
            const isSelected = interactive && selectedElId === sh.id;
            return (
              <Group
                key={sh.id}
                x={x + w / 2}
                y={y + h / 2}
                offsetX={w / 2}
                offsetY={h / 2}
                width={w}
                height={h}
                rotation={sh.rotation || 0}
                opacity={sh.opacity ?? 1}
                globalCompositeOperation={mapCanvasBlend(sh.blendMode)}
                draggable={interactive && !spread.isLocked && !sh.locked}
                ref={(node) => { if (isSelected) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(sh.id, null); }}
                onDragEnd={(e) => {
                  const nx = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const ny = (e.target.y() - h / 2 - trimOriginY) / scale;
                  onUpdateElement?.(sh.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
                }}
              >
                {sh.shapeType === 'circle' ? (
                  <KonvaCircle x={w / 2} y={h / 2} radius={Math.min(w, h) / 2} fill={sh.fill} stroke={sh.stroke} strokeWidth={sh.strokeWidthMm * scale} />
                ) : sh.shapeType === 'ellipse' ? (
                  <KonvaEllipse x={w / 2} y={h / 2} radiusX={w / 2} radiusY={h / 2} fill={sh.fill} stroke={sh.stroke} strokeWidth={sh.strokeWidthMm * scale} />
                ) : sh.shapeType === 'line' || sh.shapeType === 'divider' ? (
                  <Line points={[0, h / 2, w, h / 2]} stroke={sh.stroke !== 'none' ? sh.stroke : sh.fill} strokeWidth={Math.max(1.5, sh.strokeWidthMm * scale)} />
                ) : (
                  <KonvaRect width={w} height={h} fill={sh.shapeType === 'frame' ? 'transparent' : sh.fill} stroke={sh.stroke} strokeWidth={sh.strokeWidthMm * scale} cornerRadius={(sh.cornerRadiusMm || 0) * scale} />
                )}
                {isSelected && <KonvaRect width={w} height={h} stroke="#6366f1" strokeWidth={1.5} dash={[4, 3]} listening={false} />}
              </Group>
            );
          })}

          {/* Decoration Elements */}
          {resolved.decorations.map((dec) => {
            if (dec.visible === false) return null;
            const key = dec.svgMarkup ? `deco:${dec.id}:${dec.tint || ''}` : `deco:${dec.id}`;
            const img = imageMap.get(key);
            const x = trimOriginX + dec.x * scale;
            const y = trimOriginY + dec.y * scale;
            const w = dec.w * scale;
            const h = dec.h * scale;
            const isSelected = interactive && selectedElId === dec.id;
            return (
              <Group
                key={dec.id}
                x={x + w / 2}
                y={y + h / 2}
                offsetX={w / 2}
                offsetY={h / 2}
                width={w}
                height={h}
                rotation={dec.rotation || 0}
                opacity={dec.opacity ?? 1}
                globalCompositeOperation={mapCanvasBlend(dec.blendMode)}
                draggable={interactive && !spread.isLocked && !dec.locked}
                ref={(node) => { if (isSelected) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(dec.id, null); }}
                onDragEnd={(e) => {
                  const nx = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const ny = (e.target.y() - h / 2 - trimOriginY) / scale;
                  onUpdateElement?.(dec.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
                }}
              >
                {img ? (
                  <KonvaImage
                    image={img}
                    x={dec.flipX ? w : 0}
                    y={dec.flipY ? h : 0}
                    width={w}
                    height={h}
                    scaleX={dec.flipX ? -1 : 1}
                    scaleY={dec.flipY ? -1 : 1}
                  />
                ) : (
                  <KonvaRect width={w} height={h} fill="rgba(245,158,11,0.1)" stroke="#f59e0b" strokeWidth={1} dash={[3, 3]} />
                )}
                {isSelected && <KonvaRect width={w} height={h} stroke="#6366f1" strokeWidth={1.5} dash={[4, 3]} listening={false} />}
              </Group>
            );
          })}

          {/* Text overlays persist in both Reactive & Free modes */}
          {resolved.texts.map((t) => {
            if (t.visible === false) return null;
            const x = trimOriginX + t.x * scale;
            const y = trimOriginY + t.y * scale;
            const w = t.w * scale;
            const h = t.h * scale;
            const isSelected = interactive && selectedElId === t.id;
            return (
              <Group
                key={t.id}
                x={x + w / 2}
                y={y + h / 2}
                offsetX={w / 2}
                offsetY={h / 2}
                width={w}
                height={h}
                rotation={t.rotation || 0}
                opacity={t.opacity ?? 1}
                draggable={interactive && !spread.isLocked && !t.locked}
                ref={(node) => { if (isSelected) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(t.id, null); }}
                onDragEnd={(e) => {
                  const nx = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const ny = (e.target.y() - h / 2 - trimOriginY) / scale;
                  onUpdateElement?.(t.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
                }}
              >
                {t.bgColor && <KonvaRect width={w} height={h} fill={t.bgColor} cornerRadius={3} />}
                <KonvaText
                  width={w}
                  height={h}
                  text={
                    t.textTransform === 'uppercase'
                      ? t.text.toUpperCase()
                      : t.textTransform === 'lowercase'
                      ? t.text.toLowerCase()
                      : t.textTransform === 'capitalize'
                      ? t.text.replace(/\b\w/g, (ch) => ch.toUpperCase())
                      : t.text
                  }
                  fontFamily={t.fontFamily}
                  fontSize={Math.max(4, t.fontSizeMm * scale)}
                  fontStyle={`${t.fontStyle === 'italic' ? 'italic ' : ''}${t.fontWeight === '700' || t.fontWeight === '600' ? 'bold' : 'normal'}`.trim()}
                  align={t.align}
                  verticalAlign="middle"
                  fill={t.color}
                  stroke={t.strokeColor && t.strokeWidthMm ? t.strokeColor : undefined}
                  strokeWidth={t.strokeColor && t.strokeWidthMm ? t.strokeWidthMm * scale : 0}
                  letterSpacing={t.letterSpacing ? t.letterSpacing * scale * 0.25 : 0}
                  lineHeight={t.lineHeight ?? 1.25}
                  shadowEnabled={Boolean(t.shadow?.enabled)}
                  shadowColor={t.shadow?.color || '#000000'}
                  shadowBlur={(t.shadow?.blurMm ?? 3) * scale}
                  shadowOffsetX={(t.shadow?.offsetXMm ?? 0) * scale}
                  shadowOffsetY={(t.shadow?.offsetYMm ?? 1.5) * scale}
                  shadowOpacity={t.shadow?.opacity ?? 0.4}
                />
                {isSelected && (
                  <KonvaRect width={w} height={h} stroke="#6366f1" strokeWidth={1.5} dash={[4, 3]} listening={false} />
                )}
              </Group>
            );
          })}
        </Group>

        {/* Grid overlay */}
        {gridLines.map((pts, i) => (
          <Line key={`gr_${i}`} points={pts} stroke="rgba(99,102,241,0.18)" strokeWidth={1} listening={false} />
        ))}

        {/* Print & safety guides (never rendered in export) */}
        {!thumbMode && showBleed && bleed > 0 && (
          <KonvaRect x={paperX + bleed * scale} y={paperY + bleed * scale} width={viewW * scale} height={th * scale} stroke="rgba(239,68,68,0.65)" strokeWidth={1} dash={[5, 4]} listening={false} />
        )}
        {!thumbMode && showSafe && config.safeMarginMm > 0 && pageViewMode === 'spread' && (
          <KonvaRect
            x={trimOriginX + config.safeMarginMm * scale}
            y={trimOriginY + config.safeMarginMm * scale}
            width={Math.max(0, (tw - config.safeMarginMm * 2) * scale)}
            height={Math.max(0, (th - config.safeMarginMm * 2) * scale)}
            stroke="rgba(16,185,129,0.5)"
            strokeWidth={1}
            dash={[4, 4]}
            listening={false}
          />
        )}
        {showGutter && pageViewMode === 'spread' && (
          <>
            {!thumbMode && config.gutterWidthMm > 0 && (
              <KonvaRect
                x={trimOriginX + ((tw - config.gutterWidthMm) / 2) * scale}
                y={paperY}
                width={config.gutterWidthMm * scale}
                height={paperH}
                fill="rgba(15,23,42,0.08)"
                listening={false}
              />
            )}
            <Line
              points={[trimOriginX + (tw / 2) * scale, paperY, trimOriginX + (tw / 2) * scale, paperY + paperH]}
              stroke="rgba(30,41,59,0.45)"
              strokeWidth={1}
              dash={[6, 4]}
              listening={false}
            />
          </>
        )}

        {/* Smart Alignment Snap Guides */}
        {smartGuides.map((g, i) => (
          <Line
            key={`sg_${i}`}
            points={
              g.axis === 'x'
                ? [trimOriginX + g.pos * scale, paperY, trimOriginX + g.pos * scale, paperY + paperH]
                : [paperX, trimOriginY + g.pos * scale, paperX + paperW, trimOriginY + g.pos * scale]
            }
            stroke="#f59e0b"
            strokeWidth={1.25}
            dash={[3, 2]}
            listening={false}
          />
        ))}

        {/* Workspace custom guides */}
        {customGuides.map((g, i) => (
          <Line
            key={i}
            points={
              g.axis === 'x'
                ? [trimOriginX + g.pos * scale, 0, trimOriginX + g.pos * scale, height]
                : [0, trimOriginY + g.pos * scale, width, trimOriginY + g.pos * scale]
            }
            stroke="#38bdf8"
            strokeWidth={1}
            listening={false}
          />
        ))}

        {/* Free-mode Transformer */}
        {interactive && (variant.editorMode === 'free' || resolved.texts.some((t) => t.id === selectedElId) || resolved.shapes.some((s) => s.id === selectedElId) || resolved.decorations.some((d) => d.id === selectedElId)) && (
          <Transformer ref={transformerRef} rotateEnabled keepRatio={false} borderStroke="#f59e0b" anchorStroke="#f59e0b" anchorFill="#fff" anchorSize={8} />
        )}
      </Layer>
    </Stage>
  );
}
