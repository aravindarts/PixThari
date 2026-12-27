import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Image as KonvaImage, Layer, Line, Rect as KonvaRect, Stage, Text as KonvaText, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { DropZone, FreePhotoElement, PhotoRecord, ProjectConfig, SpreadRecord, SpreadVariant, TextElement } from '../../shared/types';
import { resolveVariantElements } from '../../shared/layoutEngine';

export interface SpreadMetrics {
  paperX: number;
  paperY: number;
  paperW: number;
  paperH: number;
  trimOriginX: number;
  trimOriginY: number;
  scale: number;
}

const globalImgCache = new Map<string, HTMLImageElement>();
const globalImgPending = new Set<string>();
const globalImgListeners = new Set<() => void>();
let globalImgNotifyQueued = false;

function notifyImageLoaded() {
  if (globalImgNotifyQueued) return;
  globalImgNotifyQueued = true;
  requestAnimationFrame(() => {
    globalImgNotifyQueued = false;
    for (const cb of globalImgListeners) cb();
  });
}

function useLoadedImages(photos: PhotoRecord[], mode: 'thumb' | 'preview'): Map<string, HTMLImageElement> {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    globalImgListeners.add(bump);
    return () => { globalImgListeners.delete(bump); };
  }, []);

  useEffect(() => {
    for (const p of photos) {
      const primaryUrl = mode === 'thumb' ? p.thumbUrl : p.previewUrl;
      const fallbackUrl = p.thumbUrl;
      if (!primaryUrl && !fallbackUrl) continue;
      const key = `${p.id}:${mode}`;
      if (globalImgCache.has(key) || globalImgPending.has(key)) continue;

      globalImgPending.add(key);
      const load = (src: string, canFallback: boolean) => {
        const img = new window.Image();
        img.onload = () => {
          globalImgPending.delete(key);
          globalImgCache.set(key, img);
          notifyImageLoaded();
        };
        img.onerror = () => {
          if (canFallback && fallbackUrl && fallbackUrl !== src) {
            load(fallbackUrl, false);
          } else {
            globalImgPending.delete(key);
          }
        };
        img.src = src;
      };
      load(primaryUrl || fallbackUrl, true);
    }
  }, [photos, mode]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(globalImgCache), [tick]);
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
  showBleed?: boolean;
  showSafe?: boolean;
  showGutter?: boolean;
  customGuides?: Array<{ axis: 'x' | 'y'; pos: number }>;
  selectedElId?: string | null;
  selectedPhotoId?: string | null;
  onSelect?: (elId: string | null, photoId?: string | null) => void;
  onUpdateElement?: (elId: string, patch: Partial<FreePhotoElement> & Partial<TextElement>) => void;
  onSwapOrReorder?: (sourcePhotoId: string, targetPhotoId: string, zone: DropZone) => void;
  onSwapFramePhotos?: (elIdA: string, elIdB: string) => void;
  onMetrics?: (m: SpreadMetrics) => void;
}

/** Compute non-destructive cover-crop window (image pixels) preserving aspect ratio with zoom & pan */
function computeCoverCrop(img: HTMLImageElement, frameW: number, frameH: number, panX = 0, panY = 0, zoom = 1) {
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
  const x = maxX * Math.max(0, Math.min(1, (panX + 1) / 2));
  const y = maxY * Math.max(0, Math.min(1, (panY + 1) / 2));
  return { x, y, width: cw, height: ch };
}

export function SpreadCanvas({
  config, spread, variant, photos, width, height, padding = 28, zoom = 1,
  interactive = false, thumbMode = false, showBleed = true, showSafe = true, showGutter = true,
  customGuides = [], selectedElId = null, selectedPhotoId = null,
  onSelect, onUpdateElement, onSwapOrReorder, onSwapFramePhotos, onMetrics,
}: SpreadCanvasProps) {
  const imageMap = useLoadedImages(photos, thumbMode ? 'thumb' : 'preview');
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const selectedNodeRef = useRef<Konva.Node | null>(null);
  const [hoverDrop, setHoverDrop] = useState<{ photoId: string; zone: DropZone } | null>(null);
  const [hoverSwapElId, setHoverSwapElId] = useState<string | null>(null);
  const [dragSourcePhotoId, setDragSourcePhotoId] = useState<string | null>(null);
  const [altSwapSourceElId, setAltSwapSourceElId] = useState<string | null>(null);

  const tw = config.trimWidthMm;
  const th = config.trimHeightMm;
  const bleed = showBleed ? config.bleedMm : 0;
  const fullW = tw + bleed * 2;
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
  const trimOriginX = paperX + bleed * scale;
  const trimOriginY = paperY + bleed * scale;

  useEffect(() => {
    onMetrics?.({ paperX, paperY, paperW, paperH, trimOriginX, trimOriginY, scale });
  }, [paperX, paperY, paperW, paperH, trimOriginX, trimOriginY, scale, onMetrics]);

  const resolved = useMemo(() => resolveVariantElements(config, variant), [config, variant]);

  useEffect(() => {
    if (!interactive || !transformerRef.current) return;
    if (selectedNodeRef.current && selectedElId) {
      transformerRef.current.nodes([selectedNodeRef.current]);
      transformerRef.current.forceUpdate();
      transformerRef.current.getLayer()?.batchDraw();
    } else {
      transformerRef.current.nodes([]);
    }
  }, [interactive, selectedElId, variant.editorMode, resolved.photos, resolved.texts]);

  const modeKey = thumbMode ? 'thumb' : 'preview';

  const detectZone = (mx: number, my: number): { photoId: string; zone: DropZone } | null => {
    for (let i = resolved.photos.length - 1; i >= 0; i--) {
      const p = resolved.photos[i];
      if (!p.photoId) continue;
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
      if (mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h) return p.id;
    }
    return null;
  };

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
      }}
    >
      <Layer>
        {/* Spread Paper with subtle studio shadow */}
        <KonvaRect
          name="paper-bg"
          x={paperX}
          y={paperY}
          width={paperW}
          height={paperH}
          fill={variant.bgHex || config.defaultBgHex || '#FFFFFF'}
          shadowColor="rgba(0,0,0,0.45)"
          shadowBlur={thumbMode ? 6 : 28}
          shadowOffsetY={thumbMode ? 2 : 10}
        />

        {/* Blank spread indicator */}
        {!thumbMode && spread.kind === 'blank' && !resolved.photos.length && !resolved.texts.length && (
          <KonvaText
            x={trimOriginX}
            y={trimOriginY + (th * scale) / 2 - 8}
            width={tw * scale}
            text="BLANK SPREAD"
            align="center"
            fontSize={Math.max(11, scale * 12)}
            fill="rgba(120,126,138,0.45)"
          />
        )}

        {/* Clipped Paper Content */}
        <Group clipX={paperX} clipY={paperY} clipWidth={paperW} clipHeight={paperH}>
          {resolved.photos.map((el, idx) => {
            const img = el.photoId ? imageMap.get(`${el.photoId}:${modeKey}`) : undefined;
            const x = trimOriginX + el.x * scale;
            const y = trimOriginY + el.y * scale;
            const w = el.w * scale;
            const h = el.h * scale;
            const isPlaceholder = !el.photoId;
            const isSelected = interactive && (selectedElId ? selectedElId === el.id : Boolean(selectedPhotoId && el.photoId && selectedPhotoId === el.photoId));
            const isFree = variant.editorMode === 'free';
            const showDrop = Boolean(el.photoId && hoverDrop?.photoId === el.photoId);
            const showSwapTarget = hoverSwapElId === el.id;
            const coverCrop = img ? computeCoverCrop(img, el.w, el.h, el.cropPanX ?? 0, el.cropPanY ?? 0, el.cropZoom ?? 1) : undefined;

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
                draggable={interactive && isFree && !spread.isLocked && !altSwapSourceElId}
                ref={(node) => { if (isSelected && isFree) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(el.id, el.photoId); }}
                onMouseDown={(e) => {
                  if (!interactive) return;
                  e.cancelBubble = true;
                  onSelect?.(el.id, el.photoId);
                  if (isFree && !spread.isLocked && e.evt.altKey) {
                    setAltSwapSourceElId(el.id);
                  } else if (!isFree && !spread.isLocked && el.photoId) {
                    setDragSourcePhotoId(el.photoId);
                  }
                }}
                onDragEnd={(e) => {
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
                ) : img ? (
                  <KonvaImage
                    image={img}
                    width={w}
                    height={h}
                    crop={coverCrop}
                    cornerRadius={(el.cornerRadiusMm || 0) * scale}
                    stroke={el.borderWidthMm ? el.borderColor : undefined}
                    strokeWidth={el.borderWidthMm ? el.borderWidthMm * scale : 0}
                  />
                ) : (
                  <KonvaRect width={w} height={h} fill="#e5e7eb" cornerRadius={(el.cornerRadiusMm || 0) * scale} />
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

          {/* Text overlays persist in both Reactive & Free modes */}
          {resolved.texts.map((t) => {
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
                draggable={interactive && !spread.isLocked}
                ref={(node) => { if (isSelected) selectedNodeRef.current = node; }}
                onClick={(e) => { e.cancelBubble = true; onSelect?.(t.id, null); }}
                onDragEnd={(e) => {
                  const nx = (e.target.x() - w / 2 - trimOriginX) / scale;
                  const ny = (e.target.y() - h / 2 - trimOriginY) / scale;
                  onUpdateElement?.(t.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
                }}
              >
                <KonvaText
                  width={w}
                  height={h}
                  text={t.text}
                  fontFamily={t.fontFamily}
                  fontSize={Math.max(4, t.fontSizeMm * scale)}
                  fontStyle={t.fontWeight === '700' ? 'bold' : 'normal'}
                  align={t.align}
                  verticalAlign="middle"
                  fill={t.color}
                  lineHeight={t.lineHeight ?? 1.25}
                />
                {isSelected && (
                  <KonvaRect width={w} height={h} stroke="#6366f1" strokeWidth={1.5} dash={[4, 3]} listening={false} />
                )}
              </Group>
            );
          })}
        </Group>

        {/* Print & safety guides (never rendered in export) */}
        {!thumbMode && showBleed && bleed > 0 && (
          <KonvaRect x={trimOriginX} y={trimOriginY} width={tw * scale} height={th * scale} stroke="rgba(239,68,68,0.65)" strokeWidth={1} dash={[5, 4]} listening={false} />
        )}
        {!thumbMode && showSafe && config.safeMarginMm > 0 && (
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
        {showGutter && (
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
        {interactive && variant.editorMode === 'free' && (
          <Transformer ref={transformerRef} rotateEnabled keepRatio={false} borderStroke="#f59e0b" anchorStroke="#f59e0b" anchorFill="#fff" anchorSize={8} />
        )}
      </Layer>
    </Stage>
  );
}
