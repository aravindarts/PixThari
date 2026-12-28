import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Link2,
  Lock,
  Magnet,
  Maximize2,
  Pipette,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Type,
  Unlink2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getActiveSpread, getActiveVariant, useAlbumStore } from '../store/useAlbumStore';
import { computePhotoEffectiveDpi, getPlacedPhotoIds, resolveVariantElements } from '../../shared/layoutEngine';
import { BG_SWATCHES, TEXT_PRESETS, formatLength, mmToUnit, unitToMm } from '../../shared/units';
import { computePresetFramesMm, getPresetById } from '../../shared/layoutPresets';
import { getSpreadContentBoxes } from '../../shared/layoutEngine';
import { analyzeSpreadQuality } from '../../shared/layoutQuality';
import { BLEND_MODE_OPTIONS, DEFAULT_ADJUSTMENTS, DEFAULT_SHADOW, MASK_OPTIONS, PHOTO_EFFECT_PRESETS, mergeAdjustments } from '../../shared/photoEffects';
import { FONT_OPTIONS } from '../../shared/typography';
import { SpreadCanvas } from './SpreadCanvas';
import { LayoutPresetsDropdown } from './LayoutPresetsDropdown';
import { CreativeToolbar, type CreativeTab } from './CreativeToolbar';
import { LayersPanel } from './LayersPanel';
import type { BlendMode, DecorationElement, FitMode, FreePhotoElement, MaskShape, PhotoAdjustments, PhotoEffectKind, ShapeElement, TextElement } from '../../shared/types';

function useBoxSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 600, h: 400 });
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setSize({ w: r.width, h: r.height });
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export function EditorView() {
  const store = useAlbumStore();
  const {
    project, leftTab, setLeftTab, rightTab, setRightTab, poolFilter, setPoolFilter,
    activeChapterFilter, setActiveChapterFilter, selectedElId, selectedPhotoId, selectElement,
    showBleed, showSafe, showGutter, showGrid, snapEnabled, setSnapEnabled, pageViewMode, setPageViewMode,
    canvasZoom, setCanvasZoom, copiedStyle,
    toggleGuide, setWorkspaceOpen, shuffleActiveSpread,
    toggleEditorMode, applyGlobalSheetSplit, addPhotoToActiveSpread,
    swapOrReorderActiveSpread, swapFramePhotos, clearOrRemoveSelectedElement, reflowActivePresetMarginsOrGap,
    addTextBox, addSpread, setModal,
    selectOrCreateVariant, toggleSpreadLock, setSheetSplit, createSnapshot, restoreSpreadFromSnapshot, mutate,
    reorderSpreads, duplicateSpread, applyBackground, applyMaskToScope, applyEffectToScope,
    addShapeElement, addDecorationElement, importCustomDecoration, duplicateElement,
    toggleElementVisible, toggleElementLock, renameElement, moveLayerZ,
    copyPhotoStyle, pastePhotoStyle, saveCurrentStyle, applySavedStyle, resetSelectedPhotoStyle,
    checkMissingPhotos, relinkMissingFolder, applyTheme, addTypographyPreset,
  } = store;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageSize = useBoxSize(stageRef);
  const [snapName, setSnapName] = useState('');
  const [photoSearch, setPhotoSearch] = useState('');
  const [photoGridCols, setPhotoGridCols] = useState<2 | 3>(2);
  const [photoQuickFilter, setPhotoQuickFilter] = useState<'none' | 'fav' | 'dup'>('none');
  const [creativeTab, setCreativeTab] = useState<CreativeTab | null>(null);
  const [dragSpreadIdx, setDragSpreadIdx] = useState<number | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);

  if (!project) return null;
  const spread = getActiveSpread(store);
  const variant = getActiveVariant(spread);
  const unit = project.config.unit;

  const usageCounts = new Map<string, number>();
  for (const sp of project.spreads) {
    const vv = getActiveVariant(sp);
    if (vv) for (const id of getPlacedPhotoIds(vv)) usageCounts.set(id, (usageCounts.get(id) || 0) + 1);
  }
  const usedIds = new Set<string>(usageCounts.keys());
  const unusedCount = project.photos.filter((p) => !usedIds.has(p.id) && p.status !== 'reject').length;
  const reusedCount = Array.from(usageCounts.values()).filter((c) => c > 1).length;
  const unassignedChCount = project.photos.filter((p) => !p.chapterId && p.status !== 'reject').length;
  const missingCount = project.photos.filter((p) => p.isMissing).length;

  const resolved = spread && variant
    ? resolveVariantElements(project.config, variant)
    : { photos: [], texts: [], shapes: [], decorations: [] };
  const selText = resolved.texts.find((t) => t.id === selectedElId);
  const selShape = resolved.shapes.find((s) => s.id === selectedElId);
  const selDeco = resolved.decorations.find((d) => d.id === selectedElId);
  const selPhotoEl = resolved.photos.find((p) => p.id === selectedElId || (selectedPhotoId && p.photoId === selectedPhotoId));
  const selPhoto = selPhotoEl?.photoId ? project.photos.find((p) => p.id === selPhotoEl.photoId) : null;
  const activePreset = variant?.activePresetId ? getPresetById(variant.activePresetId) : null;
  const liveQuality = spread && variant
    ? analyzeSpreadQuality(spread, variant, project.config, new Map(project.photos.map((p) => [p.id, p])))
    : null;

  const halfW = project.config.trimWidthMm / 2;
  const gHalf = (project.config.gutterWidthMm || 0) / 2;
  const creaseCrossingCount = resolved.photos.filter(
    (el) => el.x < halfW + gHalf && el.x + el.w > halfW - gHalf
  ).length;

  const updateElement = (
    elId: string,
    patch: Partial<FreePhotoElement> & Partial<TextElement> & Partial<ShapeElement> & Partial<DecorationElement>,
    coalesceKey?: string
  ) => {
    if (!spread) return;
    mutate(
      'Edit Element',
      (draft) => {
        const sp = draft.spreads.find((s) => s.id === spread.id);
        const vv = sp ? getActiveVariant(sp) : null;
        if (!vv) return;
        let el = vv.elements.find((e) => e.id === elId);
        // Auto-promote to free mode if editing reactive photo-only creative props
        if (!el && vv.editorMode === 'reactive' && selPhotoEl && selPhotoEl.id === elId) {
          const res = resolveVariantElements(draft.config, vv);
          vv.editorMode = 'free';
          vv.elements = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
          el = vv.elements.find((e) => e.id === elId);
        }
        if (el) Object.assign(el, patch);
      },
      coalesceKey
    );
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-[264px_1fr_292px] grid-rows-[1fr_144px]">
      {/* Left Rail */}
      <aside className="bg-panel border-r border-line flex flex-col min-h-0">
        <div className="flex border-b border-line shrink-0">
          <button onClick={() => setLeftTab('chapters')} className={`flex-1 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${leftTab === 'chapters' ? 'border-accent text-fg' : 'border-transparent text-muted'}`}>
            Chapters ({project.chapters.length})
          </button>
          <button onClick={() => setLeftTab('photos')} className={`flex-1 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${leftTab === 'photos' ? 'border-accent text-fg' : 'border-transparent text-muted'}`}>
            Unused ({unusedCount})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
          {leftTab === 'chapters' ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Story Sections</span>
                <button
                  onClick={() => setModal({ kind: 'addChapter' })}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-elevated border border-line text-[11px] hover:bg-hover cursor-pointer"
                ><Plus size={11} /> Add</button>
              </div>
              {activeChapterFilter && (
                <button onClick={() => setActiveChapterFilter(null)} className="text-left text-[11px] text-accent hover:underline cursor-pointer">× Clear chapter filter</button>
              )}
              {project.chapters.map((ch) => {
                const phC = project.photos.filter((p) => p.chapterId === ch.id && p.status !== 'reject').length;
                const spC = project.spreads.filter((s) => s.chapterId === ch.id).length;
                return (
                  <div
                    key={ch.id}
                    onClick={() => setActiveChapterFilter(activeChapterFilter === ch.id ? null : ch.id)}
                    style={{ borderLeftColor: ch.colorHex }}
                    className={`border border-line border-l-4 rounded-md p-2 cursor-pointer transition ${activeChapterFilter === ch.id ? 'bg-amber-500/12 border-amber-500/50' : 'bg-elevated hover:bg-hover'}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <strong className="text-xs truncate">{ch.name}</strong>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          mutate('Toggle Chapter Lock', (d) => {
                            const target = d.chapters.find((x) => x.id === ch.id);
                            if (target) target.isLocked = !target.isLocked;
                          });
                        }}
                        className="p-0.5 rounded hover:bg-hover text-muted cursor-pointer"
                      >
                        {ch.isLocked ? <Lock size={12} className="text-accent" /> : <Unlock size={12} />}
                      </button>
                    </div>
                    <div className="text-[11px] text-dim mt-1">{phC} photos · {spC} spreads</div>
                  </div>
                );
              })}
            </>
          ) : (
            (() => {
              const filteredCh = activeChapterFilter
                ? project.chapters.find((c) => c.id === activeChapterFilter)
                : null;
              const q = photoSearch.trim().toLowerCase();
              const trayPhotos = project.photos
                .filter((p) => p.status !== 'reject')
                .filter((p) => !activeChapterFilter || p.chapterId === activeChapterFilter)
                .filter((p) => !q || p.filename.toLowerCase().includes(q))
                .filter((p) => (photoQuickFilter === 'fav' ? p.status === 'favorite' : photoQuickFilter === 'dup' ? Boolean(p.duplicateGroup) : true))
                .filter((p) => (poolFilter === 'unused' ? !usedIds.has(p.id) : poolFilter === 'used' ? usedIds.has(p.id) : true));
              return (
                <>
                  <div className="relative">
                    <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      value={photoSearch}
                      onChange={(e) => setPhotoSearch(e.target.value)}
                      placeholder="Search photos…"
                      className="w-full bg-app border border-line rounded pl-7 pr-2 py-1 text-[11px] outline-none focus:border-accent"
                    />
                  </div>
                  <div className="flex bg-app border border-line rounded p-0.5 text-[11px]">
                    {(['unused', 'used', 'all'] as const).map((f) => (
                      <button key={f} onClick={() => setPoolFilter(f)} className={`flex-1 py-1 rounded capitalize cursor-pointer ${poolFilter === f ? 'bg-elevated text-accent font-medium' : 'text-muted'}`}>
                        {f === 'unused' ? `Unused (${unusedCount})` : f}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-1 text-[9.5px] text-dim mono">
                    <span>Total {project.photos.length}</span>
                    <span>Placed {usedIds.size}</span>
                    <span>Unused {unusedCount}</span>
                    {reusedCount > 0 && <span className="text-amber-400">Reused {reusedCount}</span>}
                    {unassignedChCount > 0 && <span>No Ch {unassignedChCount}</span>}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setPhotoQuickFilter(photoQuickFilter === 'fav' ? 'none' : 'fav')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${photoQuickFilter === 'fav' ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-line text-muted'}`}>★ Fav</button>
                      <button onClick={() => setPhotoQuickFilter(photoQuickFilter === 'dup' ? 'none' : 'dup')} className={`px-1.5 py-0.5 rounded border cursor-pointer ${photoQuickFilter === 'dup' ? 'border-red-500/60 bg-red-500/15 text-red-300' : 'border-line text-muted'}`}>Dups</button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setPhotoGridCols(photoGridCols === 2 ? 3 : 2)} className="px-1.5 py-0.5 rounded border border-line text-muted hover:text-fg cursor-pointer" title="Toggle thumbnail density">
                        {photoGridCols === 2 ? 'Lg' : 'Sm'}
                      </button>
                      <button onClick={checkMissingPhotos} className={`px-1.5 py-0.5 rounded border cursor-pointer ${missingCount > 0 ? 'border-red-500/60 text-red-300' : 'border-line text-muted hover:text-fg'}`} title="Verify original files on disk">
                        {missingCount > 0 ? `Missing (${missingCount})` : 'Check'}
                      </button>
                      {missingCount > 0 && (
                        <button onClick={relinkMissingFolder} className="px-1.5 py-0.5 rounded border border-amber-500/60 text-amber-300 cursor-pointer">Relink</button>
                      )}
                    </div>
                  </div>
                  {filteredCh && (
                    <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-amber-500/12 border border-amber-500/35 text-[11px]">
                      <span className="truncate text-amber-300">Chapter: <strong>{filteredCh.name}</strong></span>
                      <button onClick={() => setActiveChapterFilter(null)} className="shrink-0 text-amber-200 hover:underline font-medium cursor-pointer">
                        × Clear
                      </button>
                    </div>
                  )}
                  {trayPhotos.length === 0 ? (
                    <div className="border border-dashed border-line-strong rounded-lg p-4 text-center text-[11px] text-muted flex flex-col gap-2">
                      <span>
                        {filteredCh
                          ? `No ${poolFilter} photos in "${filteredCh.name}".`
                          : poolFilter === 'unused'
                          ? 'All non-rejected photos are already placed.'
                          : 'No photos match this filter.'}
                      </span>
                      {filteredCh && unusedCount > 0 && (
                        <button
                          onClick={() => setActiveChapterFilter(null)}
                          className="px-2.5 py-1 rounded bg-accent text-neutral-950 font-semibold cursor-pointer"
                        >
                          Show All {unusedCount} Unused Photos
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className={`grid gap-1.5 ${photoGridCols === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                      {trayPhotos.map((p) => {
                        const uses = usageCounts.get(p.id) || 0;
                        return (
                          <div
                            key={p.id}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData('text/album-photo-id', p.id)}
                            onClick={() => addPhotoToActiveSpread(p)}
                            title={`${p.filename}${uses > 0 ? ` · used ${uses}×` : ''} — click or drag onto any frame`}
                            className={`relative aspect-[4/3] rounded overflow-hidden border bg-canvas cursor-grab hover:border-accent ${p.isMissing ? 'border-red-500' : 'border-line'} ${uses > 0 ? 'opacity-65' : ''}`}
                          >
                            <img src={p.thumbUrl} alt={p.filename} className="w-full h-full object-cover" loading="lazy" />
                            {uses > 0 && <span className="absolute top-1 left-1 px-1 rounded bg-black/75 text-emerald-300 text-[9px] font-bold mono">{uses}×</span>}
                            {p.duplicateGroup && <span className="absolute top-1 left-1 px-1 rounded bg-red-600/90 text-white text-[8px] font-bold" style={uses > 0 ? { left: 26 } : undefined}>DUP</span>}
                            {p.status === 'favorite' && <span className="absolute top-1 right-1 px-1 rounded bg-accent text-neutral-950 text-[9px] font-bold">★</span>}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1 py-0.5 text-[9px] text-white truncate">{p.filename}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      </aside>

      {/* Center Canvas */}
      <section className="bg-canvas flex flex-col min-w-0 min-h-0 relative">
        <div className="h-10 bg-panel border-b border-line px-2.5 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
          {spread && variant ? (
            <>
              <div className="flex items-center gap-1.5">
                <div className="flex bg-app border border-line rounded p-0.5">
                  {(['reactive', 'free'] as const).map((m) => (
                    <button key={m} onClick={() => toggleEditorMode(m)} className={`px-2.5 py-0.5 rounded text-[11px] font-medium capitalize cursor-pointer ${variant.editorMode === m ? 'bg-elevated text-accent' : 'text-muted'}`}>
                      {m}
                    </button>
                  ))}
                </div>
                <button onClick={() => setWorkspaceOpen(true)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-elevated border border-line hover:bg-hover text-[11px] cursor-pointer">
                  <Maximize2 size={11} /> Workspace
                </button>
                <button onClick={shuffleActiveSpread} disabled={spread.isLocked || variant.editorMode === 'free'} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-elevated border border-line hover:bg-hover text-[11px] disabled:opacity-40 cursor-pointer">
                  <Shuffle size={11} /> Shuffle (R)
                </button>
                <LayoutPresetsDropdown />
                <div className="flex bg-app border border-line rounded p-0.5">
                  {[0, 1, 2].map((i) => (
                    <button key={i} onClick={() => selectOrCreateVariant(i)} className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${spread.activeVariant === i ? 'bg-elevated text-accent font-semibold' : spread.variants[i] ? 'text-muted' : 'text-dim opacity-60'}`}>
                      V{i + 1}{spread.variants[i] ? '' : '+'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <div className="flex bg-app border border-line rounded p-0.5 text-[10px]">
                  {(['spread', 'left', 'right'] as const).map((vm) => (
                    <button key={vm} onClick={() => setPageViewMode(vm)} className={`px-1.5 py-0.5 rounded cursor-pointer ${pageViewMode === vm ? 'bg-elevated text-accent font-semibold' : 'text-muted'}`}>
                      {vm === 'spread' ? '1|2' : vm === 'left' ? 'P1' : 'P2'}
                    </button>
                  ))}
                </div>
                <button onClick={() => setCanvasZoom(canvasZoom - 0.15)} className="p-1 rounded hover:bg-hover text-muted cursor-pointer" title="Zoom out"><ZoomOut size={12} /></button>
                <button onClick={() => setCanvasZoom(1)} className="px-1 text-[10px] mono text-muted hover:text-fg cursor-pointer" title="Reset canvas zoom">{Math.round(canvasZoom * 100)}%</button>
                <button onClick={() => setCanvasZoom(canvasZoom + 0.15)} className="p-1 rounded hover:bg-hover text-muted cursor-pointer" title="Zoom in"><ZoomIn size={12} /></button>
                <button onClick={() => toggleGuide('grid')} className={`p-1 rounded cursor-pointer ${showGrid ? 'text-indigo-300 bg-indigo-500/15' : 'text-muted hover:bg-hover'}`} title="Toggle grid overlay"><Grid size={12} /></button>
                <button onClick={() => setSnapEnabled(!snapEnabled)} className={`p-1 rounded cursor-pointer ${snapEnabled ? 'text-amber-400 bg-amber-500/12' : 'text-muted hover:bg-hover'}`} title="Toggle smart snap guides"><Magnet size={12} /></button>
                <button onClick={() => addTextBox('title')} disabled={spread.isLocked} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-elevated border border-line hover:bg-hover text-[11px] cursor-pointer disabled:opacity-40"><Type size={11} /> Text</button>
                <button onClick={() => toggleSpreadLock(spread.id)} title="Lock / unlock spread (Ctrl+Shift+L)" className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${spread.isLocked ? 'bg-amber-500/15 border-accent text-accent' : 'bg-elevated border-line hover:bg-hover'}`}>
                  {spread.isLocked ? <Lock size={11} /> : <Unlock size={11} />} {spread.isLocked ? 'Locked' : 'Lock'}
                </button>
                <button onClick={() => toggleGuide('bleed')} className={`px-2 py-1 rounded text-[11px] cursor-pointer ${showBleed ? 'text-accent bg-amber-500/12' : 'text-muted hover:bg-hover'}`}>Bleed</button>
                <button onClick={() => toggleGuide('safe')} className={`px-2 py-1 rounded text-[11px] cursor-pointer ${showSafe ? 'text-emerald-400 bg-emerald-500/12' : 'text-muted hover:bg-hover'}`}>Safe</button>
                <button onClick={() => toggleGuide('gutter')} className={`px-2 py-1 rounded text-[11px] cursor-pointer ${showGutter ? 'text-indigo-300 bg-indigo-500/15' : 'text-muted hover:bg-hover'}`}>Gutter</button>
                <button onClick={() => setModal({ kind: 'confirmDeleteSpread', spreadId: spread.id, spreadLabel: `Spread #${project.spreads.findIndex((s) => s.id === spread.id) + 1}` })} className="p-1 rounded hover:bg-red-500/15 text-muted hover:text-red-400 cursor-pointer" title="Delete spread"><Trash2 size={13} /></button>
              </div>
            </>
          ) : (
            <button onClick={() => addSpread('spread')} className="px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs cursor-pointer">+ Add Spread</button>
          )}
        </div>

        <div
          ref={stageRef}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => ctxMenu && setCtxMenu(null)}
          onContextMenu={(e) => {
            if (!selPhotoEl && !selText && !selShape && !selDeco) return;
            e.preventDefault();
            setCtxMenu({ x: Math.min(window.innerWidth - 200, e.clientX), y: Math.min(window.innerHeight - 280, e.clientY) });
          }}
          onDrop={(e) => {
            e.preventDefault();
            const pid = e.dataTransfer.getData('text/album-photo-id');
            const ph = pid ? project.photos.find((p) => p.id === pid) : null;
            if (ph) addPhotoToActiveSpread(ph);
          }}
          className="flex-1 relative overflow-hidden flex items-center justify-center"
        >
          {ctxMenu && spread && variant && (
            <div
              style={{ left: ctxMenu.x, top: ctxMenu.y }}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[120] w-48 bg-panel border border-line-strong rounded-lg shadow-2xl py-1 text-xs flex flex-col"
            >
              {selPhotoEl && (
                <>
                  <button onClick={() => { updateElement(selPhotoEl.id, { fitMode: 'fit', cropPanY: 0, cropZoom: 1 }); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Fit Entire Photo</button>
                  <button onClick={() => { updateElement(selPhotoEl.id, { fitMode: 'fill' }); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Fill Frame</button>
                  <button onClick={() => { updateElement(selPhotoEl.id, { mask: 'none' }); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Remove Mask</button>
                  <button onClick={() => { copyPhotoStyle(); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Copy Style</button>
                  <button onClick={() => { pastePhotoStyle(); setCtxMenu(null); }} disabled={!copiedStyle} className="px-3 py-1.5 text-left hover:bg-hover disabled:opacity-40 cursor-pointer">Paste Style</button>
                  <button onClick={() => { resetSelectedPhotoStyle(); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Reset Style</button>
                  <button onClick={() => { setLeftTab('photos'); setPoolFilter('all'); if (selPhoto) setPhotoSearch(selPhoto.filename); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Find in Photo Library</button>
                  <div className="h-px bg-line my-1" />
                </>
              )}
              {selectedElId && (
                <>
                  <button onClick={() => { toggleElementLock(selectedElId); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Toggle Lock</button>
                  <button onClick={() => { duplicateElement(selectedElId); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-hover cursor-pointer">Duplicate Element</button>
                  <button onClick={() => { clearOrRemoveSelectedElement(); setCtxMenu(null); }} className="px-3 py-1.5 text-left hover:bg-red-500/20 text-red-400 cursor-pointer">Clear / Delete</button>
                </>
              )}
            </div>
          )}
          {creaseCrossingCount > 0 && spread && variant && !spread.isLocked && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-lg bg-red-950/92 border border-red-500/60 text-red-100 text-xs flex items-center gap-2.5 shadow-xl backdrop-blur">
              <span>⚠ {creaseCrossingCount} photo{creaseCrossingCount > 1 ? 's' : ''} cross{creaseCrossingCount === 1 ? 'es' : ''} the center gutter</span>
              <button
                onClick={() => setSheetSplit(true)}
                className="px-2 py-0.5 rounded bg-red-500 text-white font-semibold hover:bg-red-400 cursor-pointer"
              >
                Split Page 1 | 2
              </button>
              <button
                onClick={() => applyGlobalSheetSplit(true)}
                className="px-2 py-0.5 rounded bg-white/10 border border-white/20 hover:bg-white/20 cursor-pointer"
              >
                Fix All Spreads
              </button>
            </div>
          )}
          {spread && variant && (
            <SpreadCanvas
              config={project.config}
              spread={spread}
              variant={variant}
              photos={project.photos}
              width={stageSize.w}
              height={stageSize.h}
              zoom={canvasZoom}
              interactive
              pageViewMode={pageViewMode}
              showBleed={showBleed}
              showSafe={showSafe}
              showGutter={showGutter}
              showGrid={showGrid}
              snapEnabled={snapEnabled}
              selectedElId={selectedElId}
              selectedPhotoId={selectedPhotoId}
              onSelect={selectElement}
              onUpdateElement={updateElement}
              onSwapOrReorder={swapOrReorderActiveSpread}
              onSwapFramePhotos={swapFramePhotos}
            />
          )}
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-neutral-950/85 border border-white/10 text-[11px] text-neutral-200 mono flex items-center gap-3 pointer-events-none backdrop-blur">
            <span>{formatLength(project.config.trimWidthMm, unit)} × {formatLength(project.config.trimHeightMm, unit)}</span>
            {variant && <span className="uppercase">{variant.editorMode}</span>}
            {variant && <span className="uppercase">{variant.styleMode}</span>}
            {activePreset && <span className="text-amber-300">PRESET: {activePreset.name}</span>}
            {liveQuality && (
              <button
                onClick={() => store.setAlbumHealthOpen(true)}
                className={`pointer-events-auto cursor-pointer hover:underline ${
                  liveQuality.status === 'invalid' ? 'text-red-400 font-semibold' : liveQuality.status === 'warning' ? 'text-amber-300' : 'text-emerald-400'
                }`}
                title={`L ${liveQuality.leftPageCoveragePct}% · R ${liveQuality.rightPageCoveragePct}% · Total ${liveQuality.totalCoveragePct}% — click for full breakdown`}
              >
                {liveQuality.status === 'invalid' ? 'INVALID ' : ''}Score {liveQuality.finalScore}
              </button>
            )}
            {spread?.isLocked && <span className="text-amber-400">LOCKED</span>}
          </div>
        </div>

        {/* Bottom Creative Studio Toolbar */}
        <CreativeToolbar
          activeTab={creativeTab}
          onTabChange={setCreativeTab}
          onApplyBackground={applyBackground}
          onApplyMask={applyMaskToScope}
          onApplyEffect={applyEffectToScope}
          onAddDecoration={addDecorationElement}
          onImportDecoration={importCustomDecoration}
          onAddShape={addShapeElement}
          onAddTextPreset={addTypographyPreset}
          onApplyTheme={applyTheme}
          onApplySavedStyle={applySavedStyle}
          onCopyStyle={copyPhotoStyle}
          onPasteStyle={pastePhotoStyle}
          onSaveStyle={saveCurrentStyle}
          hasCopiedStyle={Boolean(copiedStyle)}
        />
      </section>

      {/* Right Inspector */}
      <aside className="bg-panel border-l border-line flex flex-col min-h-0">
        <div className="flex border-b border-line shrink-0">
          {(['style', 'element', 'layers', 'versions'] as const).map((t) => (
            <button key={t} onClick={() => setRightTab(t)} className={`flex-1 py-2.5 text-xs font-medium capitalize border-b-2 cursor-pointer ${rightTab === t ? 'border-accent text-fg' : 'border-transparent text-muted'}`}>
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2.5">
          {rightTab === 'style' && spread && variant && (
            <>
              <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Margins &amp; Gap ({unit})</span>
                  <button onClick={() => mutate('Toggle Link Margins', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.marginsLinked = !v.marginsLinked; })} className="text-[11px] text-accent inline-flex items-center gap-1 cursor-pointer">
                    {variant.marginsLinked ? <><Link2 size={11} /> Linked</> : <><Unlink2 size={11} /> Unlinked</>}
                  </button>
                </div>
                {variant.marginsLinked ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="text-[10px] text-dim uppercase">Margin
                      <input type="number" step="0.1" value={Number(mmToUnit(variant.margins.full.top, unit).toFixed(2))} onChange={(e) => {
                        const mm = Math.max(0, unitToMm(Number(e.target.value) || 0, unit));
                        mutate('Margin', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.margins.full = v.margins.left = v.margins.right = { top: mm, right: mm, bottom: mm, left: mm }; });
                        reflowActivePresetMarginsOrGap();
                      }} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
                    </label>
                    <label className="text-[10px] text-dim uppercase">Gap
                      <input type="number" step="0.05" value={Number(mmToUnit(variant.gapMm, unit).toFixed(2))} onChange={(e) => {
                        const mm = Math.max(0, unitToMm(Number(e.target.value) || 0, unit));
                        mutate('Gap', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.gapMm = mm; });
                        reflowActivePresetMarginsOrGap();
                      }} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
                    </label>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1">
                    {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                      <label key={side} className="text-[9px] text-dim uppercase">{side[0]}
                        <input type="number" step="0.1" value={Number(mmToUnit(variant.margins.full[side], unit).toFixed(1))} onChange={(e) => {
                          const mm = Math.max(0, unitToMm(Number(e.target.value) || 0, unit));
                          mutate('Margin Side', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.margins.full[side] = mm; });
                          reflowActivePresetMarginsOrGap();
                        }} className="mt-0.5 w-full bg-app border border-line rounded px-1 py-1 text-fg mono text-[11px]" />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                <div className="text-[10px] uppercase tracking-wider text-dim font-semibold">Background</div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {BG_SWATCHES.map((hex) => (
                    <button key={hex} onClick={() => mutate('BG Color', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.bgHex = hex; })} style={{ background: hex }} className={`w-5 h-5 rounded border-2 cursor-pointer ${variant.bgHex.toLowerCase() === hex.toLowerCase() ? 'border-accent scale-110' : 'border-line-strong'}`} />
                  ))}
                  <label
                    title={`Custom background color (${variant.bgHex.toUpperCase()})`}
                    className="relative w-5 h-5 rounded border border-line-strong hover:border-accent cursor-pointer flex items-center justify-center overflow-hidden"
                    style={{ background: 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)' }}
                  >
                    <span className="w-3.5 h-3.5 rounded-xs bg-panel/90 flex items-center justify-center text-fg">
                      <Pipette size={9} />
                    </span>
                    <input type="color" value={variant.bgHex} onChange={(e) => mutate('BG Color', (d) => { const v = getActiveVariant(d.spreads.find((x) => x.id === spread.id) || null); if (v) v.bgHex = e.target.value; })} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </label>
                </div>
              </div>

              {liveQuality && (
                <div className={`border rounded-lg p-2.5 flex flex-col gap-1.5 ${
                  liveQuality.status === 'invalid' ? 'bg-red-950/25 border-red-500/45' : liveQuality.status === 'warning' ? 'bg-amber-950/20 border-amber-500/40' : 'bg-elevated border-line'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Spread Quality</span>
                    <strong className={`mono ${
                      liveQuality.status === 'invalid' ? 'text-red-400' : liveQuality.status === 'warning' ? 'text-amber-400' : 'text-emerald-400'
                    }`}>
                      {liveQuality.finalScore} / 100 · {liveQuality.status.toUpperCase()}
                    </strong>
                  </div>
                  <div className="h-1.5 rounded-full bg-app overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        liveQuality.status === 'invalid' ? 'bg-red-500' : liveQuality.status === 'warning' ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, liveQuality.finalScore)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 text-[10px] text-dim mono gap-0.5 pt-0.5">
                    <span>Left: {liveQuality.leftPageCoveragePct}%</span>
                    <span>Right: {liveQuality.rightPageCoveragePct}%</span>
                    <span>Comp: {liveQuality.components.composition}</span>
                    <span>Face: Unverified</span>
                  </div>
                  {liveQuality.issues.filter((i) => i.severity === 'critical').map((iss, idx) => (
                    <div key={idx} className="text-[10px] text-red-300 leading-tight">• {iss.message}</div>
                  ))}
                  {liveQuality.status !== 'valid' && (
                    <button
                      onClick={() => store.setAlbumHealthOpen(true)}
                      className="mt-0.5 w-full py-1 rounded bg-app border border-line hover:border-accent text-[10px] font-medium cursor-pointer"
                    >
                      Review &amp; Fix Issues
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {rightTab === 'element' && spread && variant && (
            selText ? (
              <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Text Overlay</span>
                  <button onClick={clearOrRemoveSelectedElement} className="text-red-400 text-[11px] hover:underline cursor-pointer">Delete</button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(TEXT_PRESETS) as Array<'title' | 'caption' | 'quote'>).map((k) => (
                    <button key={k} onClick={() => updateElement(selText.id, { fontFamily: TEXT_PRESETS[k].fontFamily, fontSizeMm: TEXT_PRESETS[k].fontSizeMm, color: TEXT_PRESETS[k].color, align: TEXT_PRESETS[k].align })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[11px] cursor-pointer">
                      {TEXT_PRESETS[k].label}
                    </button>
                  ))}
                </div>
                <textarea rows={3} value={selText.text} onChange={(e) => updateElement(selText.id, { text: e.target.value })} className="w-full bg-app border border-line rounded p-1.5 text-xs outline-none focus:border-accent" />
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="text-[10px] text-dim uppercase">Font Size (mm)
                    <input type="number" step="0.5" value={selText.fontSizeMm} onChange={(e) => updateElement(selText.id, { fontSizeMm: Math.max(2, Number(e.target.value) || 8) })} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
                  </label>
                  <label className="text-[10px] text-dim uppercase">Color
                    <label
                      title={`Text color (${selText.color.toUpperCase()})`}
                      className="mt-0.5 w-full h-7 bg-app border border-line hover:border-accent rounded px-2 flex items-center justify-between cursor-pointer relative overflow-hidden"
                    >
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-xs border border-line-strong" style={{ background: selText.color }} />
                        <span className="mono text-[11px] text-fg">{selText.color.toUpperCase()}</span>
                      </span>
                      <Pipette size={12} className="text-muted" />
                      <input type="color" value={selText.color} onChange={(e) => updateElement(selText.id, { color: e.target.value })} className="absolute inset-0 opacity-0 cursor-pointer" />
                    </label>
                  </label>
                </div>
                <label className="text-[10px] text-dim uppercase">Font Family (Tamil / Latin)
                  <select
                    value={selText.fontFamily}
                    onChange={(e) => updateElement(selText.id, { fontFamily: e.target.value })}
                    className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-xs text-fg normal-case"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.family}>{f.label}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Spacing</span>
                  <input
                    type="range" min={-2} max={10} step={0.2}
                    value={selText.letterSpacing ?? 0}
                    onChange={(e) => updateElement(selText.id, { letterSpacing: Number(e.target.value) }, `ls:${selText.id}`)}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="w-9 text-right mono">{(selText.letterSpacing ?? 0).toFixed(1)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  <button
                    onClick={() => updateElement(selText.id, { fontWeight: selText.fontWeight === '700' ? '400' : '700' })}
                    className={`flex-1 py-1 rounded border cursor-pointer font-bold ${selText.fontWeight === '700' ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                  >
                    Bold
                  </button>
                  <button
                    onClick={() => updateElement(selText.id, { fontStyle: selText.fontStyle === 'italic' ? 'normal' : 'italic' })}
                    className={`flex-1 py-1 rounded border cursor-pointer italic ${selText.fontStyle === 'italic' ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                  >
                    Italic
                  </button>
                  <button
                    onClick={() => updateElement(selText.id, { align: 'left' })}
                    className={`px-2 py-1 rounded border cursor-pointer ${selText.align === 'left' ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                  >L</button>
                  <button
                    onClick={() => updateElement(selText.id, { align: 'center' })}
                    className={`px-2 py-1 rounded border cursor-pointer ${selText.align === 'center' ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                  >C</button>
                  <button
                    onClick={() => updateElement(selText.id, { align: 'right' })}
                    className={`px-2 py-1 rounded border cursor-pointer ${selText.align === 'right' ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                  >R</button>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Line H</span>
                  <input
                    type="range" min={0.8} max={2.5} step={0.05}
                    value={selText.lineHeight ?? 1.25}
                    onChange={(e) => updateElement(selText.id, { lineHeight: Number(e.target.value) }, `lh:${selText.id}`)}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="w-9 text-right mono">{(selText.lineHeight ?? 1.25).toFixed(2)}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Opacity</span>
                  <input
                    type="range" min={10} max={100}
                    value={Math.round((selText.opacity ?? 1) * 100)}
                    onChange={(e) => updateElement(selText.id, { opacity: Number(e.target.value) / 100 }, `top:${selText.id}`)}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="w-9 text-right mono">{Math.round((selText.opacity ?? 1) * 100)}%</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Rotate</span>
                  <input
                    type="range" min={-45} max={45} step={0.5}
                    value={selText.rotation || 0}
                    onChange={(e) => updateElement(selText.id, { rotation: Number(e.target.value) }, `trot:${selText.id}`)}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="w-9 text-right mono">{(selText.rotation || 0).toFixed(0)}°</span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  {(['none', 'uppercase', 'lowercase', 'capitalize'] as const).map((tr) => (
                    <button
                      key={tr}
                      onClick={() => updateElement(selText.id, { textTransform: tr })}
                      className={`py-0.5 rounded border cursor-pointer ${(selText.textTransform || 'none') === tr ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                    >
                      {tr === 'none' ? 'Aa' : tr === 'uppercase' ? 'AA' : tr === 'lowercase' ? 'aa' : 'Title'}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between text-[10px] text-dim cursor-pointer">
                  <span>Text Drop Shadow</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selText.shadow?.enabled)}
                    onChange={(e) => updateElement(selText.id, { shadow: { ...(selText.shadow || DEFAULT_SHADOW), blurMm: selText.shadow?.blurMm ?? 3, offsetYMm: selText.shadow?.offsetYMm ?? 1.5, enabled: e.target.checked } })}
                    className="accent-amber-500"
                  />
                </label>
              </div>
            ) : selPhotoEl && selPhoto ? (
              <>
                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Selected Photo</span>
                    <button onClick={clearOrRemoveSelectedElement} className="text-red-400 text-[11px] hover:underline cursor-pointer">{variant.activePresetId ? 'Clear Slot' : 'Remove'}</button>
                  </div>
                  <div className="text-xs font-semibold truncate">{selPhoto.filename}</div>
                  {(() => {
                    const eff = Math.round(computePhotoEffectiveDpi(selPhoto, selPhotoEl.w) / Math.max(1, selPhotoEl.cropZoom ?? 1));
                    return <span className={`self-start px-2 py-0.5 text-[10px] rounded-full font-semibold mono ${eff >= 250 ? 'bg-emerald-500/15 text-emerald-400' : eff >= 180 ? 'bg-amber-500/15 text-amber-400' : 'bg-red-500/15 text-red-400'}`}>Eff. {eff} DPI</span>;
                  })()}
                  {variant.editorMode === 'free' && (
                    <div className="text-[10px] text-dim pt-0.5">Tip: Hold <strong className="text-muted">Alt + Drag</strong> onto another frame to swap photos.</div>
                  )}
                </div>
                {variant.editorMode === 'free' && (
                  <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Crop &amp; Zoom</span>
                      <button
                        onClick={() => updateElement(selPhotoEl.id, { cropZoom: 1, cropPanX: 0, cropPanY: 0 })}
                        className="text-[10px] text-accent hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                    <label className="text-[10px] text-dim flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span>Zoom</span>
                        <span className="mono text-fg">{Math.round((selPhotoEl.cropZoom ?? 1) * 100)}%</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateElement(selPhotoEl.id, { cropZoom: Number(Math.max(1, (selPhotoEl.cropZoom ?? 1) - 0.15).toFixed(2)) })}
                          className="w-6 h-6 rounded bg-app border border-line hover:bg-hover text-fg font-bold leading-none cursor-pointer"
                          title="Zoom out"
                        >−</button>
                        <input
                          type="range"
                          min={1}
                          max={4}
                          step={0.05}
                          value={selPhotoEl.cropZoom ?? 1}
                          onChange={(e) => updateElement(selPhotoEl.id, { cropZoom: Number(e.target.value) }, `zoom:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <button
                          onClick={() => updateElement(selPhotoEl.id, { cropZoom: Number(Math.min(4, (selPhotoEl.cropZoom ?? 1) + 0.15).toFixed(2)) })}
                          className="w-6 h-6 rounded bg-app border border-line hover:bg-hover text-fg font-bold leading-none cursor-pointer"
                          title="Zoom in"
                        >+</button>
                      </div>
                    </label>
                    <label className="text-[10px] text-dim flex flex-col gap-0.5">
                      <span>Horizontal ({Math.round(((selPhotoEl.cropPanX ?? 0) + 1) * 50)}%)</span>
                      <input type="range" min={-1} max={1} step={0.02} value={selPhotoEl.cropPanX ?? 0} onChange={(e) => updateElement(selPhotoEl.id, { cropPanX: Number(e.target.value) }, `panX:${selPhotoEl.id}`)} className="accent-amber-500" />
                    </label>
                    <label className="text-[10px] text-dim flex flex-col gap-0.5">
                      <span>Vertical ({Math.round(((selPhotoEl.cropPanY ?? 0) + 1) * 50)}%)</span>
                      <input type="range" min={-1} max={1} step={0.02} value={selPhotoEl.cropPanY ?? 0} onChange={(e) => updateElement(selPhotoEl.id, { cropPanY: Number(e.target.value) }, `panY:${selPhotoEl.id}`)} className="accent-amber-500" />
                    </label>
                    <div className="grid grid-cols-4 gap-1 pt-0.5 text-[9.5px]">
                      <button onClick={() => updateElement(selPhotoEl.id, { fitMode: 'fit', cropZoom: 1, cropPanX: 0, cropPanY: 0 })} className="py-1 rounded bg-app border border-line hover:border-accent cursor-pointer" title="Show entire uncropped photo">Fit All</button>
                      <button onClick={() => updateElement(selPhotoEl.id, { fitMode: 'fill' })} className="py-1 rounded bg-app border border-line hover:border-accent cursor-pointer" title="Fill entire frame">Fill</button>
                      <button onClick={() => updateElement(selPhotoEl.id, { cropPanX: 0, cropPanY: 0 })} className="py-1 rounded bg-app border border-line hover:border-accent cursor-pointer" title="Center focal point">Center</button>
                      <button onClick={() => updateElement(selPhotoEl.id, { fitMode: 'fill', cropPanX: 0, cropPanY: -0.65 })} className="py-1 rounded bg-app border border-line hover:border-accent cursor-pointer" title="Bias crop upward to protect heads/faces">Top-Safe</button>
                    </div>
                  </div>
                )}
                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Position &amp; Size ({unit})</span>
                    {variant.editorMode !== 'free' ? (
                      <span className="text-[9px] text-dim uppercase">Switch to Free to drag</span>
                    ) : (
                      <button
                        onClick={() => {
                          if (activePreset) {
                            const box = getSpreadContentBoxes(project.config, { ...variant, sheetSplit: false }).full!;
                            const rects = computePresetFramesMm(activePreset, box, variant.gapMm);
                            const idx = selPhotoEl.slotIndex ?? resolved.photos.findIndex((p) => p.id === selPhotoEl.id);
                            const target = rects[idx];
                            if (target) {
                              updateElement(selPhotoEl.id, { x: target.x, y: target.y, w: target.w, h: target.h, rotation: 0 });
                              return;
                            }
                          }
                          const maxW = project.config.trimWidthMm - variant.margins.full.left - variant.margins.full.right;
                          const maxH = project.config.trimHeightMm - variant.margins.full.top - variant.margins.full.bottom;
                          const ratio = selPhoto ? selPhoto.aspectRatio : selPhotoEl.w / Math.max(1, selPhotoEl.h);
                          let w = maxH * ratio;
                          let h = maxH;
                          if (w > maxW) { w = maxW; h = maxW / ratio; }
                          updateElement(selPhotoEl.id, {
                            x: Number(((project.config.trimWidthMm - w) / 2).toFixed(2)),
                            y: Number(((project.config.trimHeightMm - h) / 2).toFixed(2)),
                            w: Number(w.toFixed(2)),
                            h: Number(h.toFixed(2)),
                            rotation: 0,
                          });
                        }}
                        className="text-[10px] text-accent hover:underline cursor-pointer"
                        title={activePreset ? 'Reset frame to preset slot' : 'Reset frame size, position & rotation'}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  {variant.editorMode === 'free' && (() => {
                    const baseFullW = project.config.trimWidthMm + project.config.bleedMm * 2;
                    const baseFullH = project.config.trimHeightMm + project.config.bleedMm * 2;
                    const curScalePct = Math.round(
                      Math.min(100, Math.max(10, Math.max(selPhotoEl.w / baseFullW, selPhotoEl.h / baseFullH) * 100))
                    );
                    const applyScalePct = (pct: number) => {
                      const clamped = Math.max(10, Math.min(100, pct));
                      const cx = selPhotoEl.x + selPhotoEl.w / 2;
                      const cy = selPhotoEl.y + selPhotoEl.h / 2;
                      const aspect = selPhotoEl.w / Math.max(0.01, selPhotoEl.h);
                      const maxFactor = Math.min(baseFullW / Math.max(0.01, selPhotoEl.w), baseFullH / Math.max(0.01, selPhotoEl.h));
                      const curMax = Math.max(selPhotoEl.w / baseFullW, selPhotoEl.h / baseFullH) * 100;
                      const scaleMul = (clamped / Math.max(1, curMax));
                      let nw = selPhotoEl.w * scaleMul;
                      let nh = selPhotoEl.h * scaleMul;
                      if (nw > baseFullW) { nw = baseFullW; nh = nw / aspect; }
                      if (nh > baseFullH) { nh = baseFullH; nw = nh * aspect; }
                      if (!Number.isFinite(nw) || !Number.isFinite(nh) || maxFactor <= 0) return;
                      updateElement(
                        selPhotoEl.id,
                        {
                          x: Number((cx - nw / 2).toFixed(2)),
                          y: Number((cy - nh / 2).toFixed(2)),
                          w: Number(Math.max(10, nw).toFixed(2)),
                          h: Number(Math.max(10, nh).toFixed(2)),
                        },
                        `shrink:${selPhotoEl.id}`
                      );
                    };
                    return (
                      <div className="flex items-center gap-2 pb-1 border-b border-line/60">
                        <span className="w-10 text-[10px] text-dim uppercase font-semibold">Shrink</span>
                        <button
                          onClick={() => applyScalePct(curScalePct - 5)}
                          className="w-5 h-5 rounded bg-app border border-line hover:bg-hover text-fg font-bold leading-none cursor-pointer"
                          title="Shrink 5%"
                        >−</button>
                        <input
                          type="range"
                          min={15}
                          max={100}
                          step={1}
                          value={curScalePct}
                          onChange={(e) => applyScalePct(Number(e.target.value))}
                          className="flex-1 accent-amber-500"
                        />
                        <button
                          onClick={() => applyScalePct(curScalePct + 5)}
                          className="w-5 h-5 rounded bg-app border border-line hover:bg-hover text-fg font-bold leading-none cursor-pointer"
                          title="Grow 5%"
                        >+</button>
                        <span className="w-9 text-right mono text-[10px] text-fg">{curScalePct}%</span>
                      </div>
                    );
                  })()}
                  {(['x', 'y', 'w', 'h'] as const).map((k) => {
                    const maxMm = k === 'x' || k === 'w' ? project.config.trimWidthMm : project.config.trimHeightMm;
                    const minMm = k === 'w' || k === 'h' ? 10 : -project.config.bleedMm;
                    return (
                      <div key={k} className="flex items-center gap-2">
                        <span className="w-3 text-[10px] text-dim uppercase font-semibold">{k}</span>
                        <input
                          type="range"
                          min={minMm}
                          max={maxMm}
                          step={0.5}
                          disabled={variant.editorMode !== 'free'}
                          value={selPhotoEl[k]}
                          onChange={(e) => updateElement(selPhotoEl.id, { [k]: Number(e.target.value) }, `geo:${selPhotoEl.id}:${k}`)}
                          className="flex-1 accent-amber-500 disabled:opacity-40"
                        />
                        <input
                          type="number"
                          step="0.1"
                          disabled={variant.editorMode !== 'free'}
                          value={Number(mmToUnit(selPhotoEl[k], unit).toFixed(2))}
                          onChange={(e) => updateElement(selPhotoEl.id, { [k]: unitToMm(Number(e.target.value) || 0, unit) })}
                          className="w-[72px] bg-app border border-line rounded px-1.5 py-0.5 text-fg mono text-[11px] disabled:opacity-50 text-right"
                        />
                      </div>
                    );
                  })}
                  {variant.editorMode === 'free' && (
                    <>
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="w-3 text-[10px] text-dim uppercase font-semibold">°</span>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          step={0.5}
                          value={selPhotoEl.rotation || 0}
                          onChange={(e) => updateElement(selPhotoEl.id, { rotation: Number(e.target.value) }, `rot:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <button
                          onClick={() => updateElement(selPhotoEl.id, { rotation: 0 })}
                          className="w-[72px] bg-app border border-line hover:bg-hover rounded px-1.5 py-0.5 text-[10px] mono cursor-pointer"
                          title="Reset rotation"
                        >
                          {(selPhotoEl.rotation || 0).toFixed(1)}°
                        </button>
                      </div>
                      <div className="grid grid-cols-6 gap-1 pt-0.5">
                        <button onClick={() => updateElement(selPhotoEl.id, { x: variant.margins.full.left })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Align Left">⇤</button>
                        <button onClick={() => updateElement(selPhotoEl.id, { x: Number(((project.config.trimWidthMm - selPhotoEl.w) / 2).toFixed(2)) })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Center Horizontally">↔</button>
                        <button onClick={() => updateElement(selPhotoEl.id, { x: Number((project.config.trimWidthMm - variant.margins.full.right - selPhotoEl.w).toFixed(2)) })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Align Right">⇥</button>
                        <button onClick={() => updateElement(selPhotoEl.id, { y: variant.margins.full.top })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Align Top">⤒</button>
                        <button onClick={() => updateElement(selPhotoEl.id, { y: Number(((project.config.trimHeightMm - selPhotoEl.h) / 2).toFixed(2)) })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Center Vertically">↕</button>
                        <button onClick={() => updateElement(selPhotoEl.id, { y: Number((project.config.trimHeightMm - variant.margins.full.bottom - selPhotoEl.h).toFixed(2)) })} className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer" title="Align Bottom">⤓</button>
                      </div>
                      <div className="grid grid-cols-4 gap-1 pt-0.5">
                        <button
                          onClick={() => {
                            const s = project.config.safeMarginMm;
                            updateElement(selPhotoEl.id, {
                              x: Number(s.toFixed(2)),
                              y: Number(s.toFixed(2)),
                              w: Number((project.config.trimWidthMm - s * 2).toFixed(2)),
                              h: Number((project.config.trimHeightMm - s * 2).toFixed(2)),
                              rotation: 0,
                            });
                          }}
                          className="py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25 text-[10px] font-semibold cursor-pointer"
                          title="Shrink all 4 edges cleanly inside the green Safe Zone"
                        >
                          Fit Safe
                        </button>
                        <button
                          onClick={() => {
                            const s = project.config.safeMarginMm;
                            const half = project.config.trimWidthMm / 2;
                            const g = (project.config.gutterWidthMm || 0) / 2;
                            updateElement(selPhotoEl.id, {
                              x: Number(s.toFixed(2)),
                              y: Number(s.toFixed(2)),
                              w: Number((half - s - g).toFixed(2)),
                              h: Number((project.config.trimHeightMm - s * 2).toFixed(2)),
                              rotation: 0,
                            });
                          }}
                          className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer"
                          title="Fit inside Page 1 Safe Zone (left of gutter)"
                        >
                          P1 Safe
                        </button>
                        <button
                          onClick={() => {
                            const s = project.config.safeMarginMm;
                            const half = project.config.trimWidthMm / 2;
                            const g = (project.config.gutterWidthMm || 0) / 2;
                            updateElement(selPhotoEl.id, {
                              x: Number((half + g).toFixed(2)),
                              y: Number(s.toFixed(2)),
                              w: Number((half - s - g).toFixed(2)),
                              h: Number((project.config.trimHeightMm - s * 2).toFixed(2)),
                              rotation: 0,
                            });
                          }}
                          className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer"
                          title="Fit inside Page 2 Safe Zone (right of gutter)"
                        >
                          P2 Safe
                        </button>
                        <button
                          onClick={() => {
                            const b = project.config.bleedMm;
                            updateElement(selPhotoEl.id, {
                              x: Number((-b).toFixed(2)),
                              y: Number((-b).toFixed(2)),
                              w: Number((project.config.trimWidthMm + b * 2).toFixed(2)),
                              h: Number((project.config.trimHeightMm + b * 2).toFixed(2)),
                              rotation: 0,
                            });
                          }}
                          className="py-1 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer"
                          title="Expand to full bleed edge-to-edge"
                        >
                          Bleed
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Border &amp; Corners</span>
                    <button
                      onClick={() => {
                        if (variant.editorMode === 'free') updateElement(selPhotoEl.id, { borderWidthMm: 0, cornerRadiusMm: 0 });
                        else mutate('Reset Border', (d) => { const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null); if (v) v.photoStyles[selPhoto.id] = { ...(v.photoStyles[selPhoto.id] || {}), borderWidthMm: 0, cornerRadiusMm: 0 }; });
                      }}
                      className="text-[10px] text-accent hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] text-dim uppercase">Border</span>
                    <input
                      type="range"
                      min={0}
                      max={15}
                      step={0.5}
                      value={selPhotoEl.borderWidthMm || 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (variant.editorMode === 'free') updateElement(selPhotoEl.id, { borderWidthMm: val }, `bw:${selPhotoEl.id}`);
                        else mutate('Border', (d) => { const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null); if (v) v.photoStyles[selPhoto.id] = { ...(v.photoStyles[selPhoto.id] || {}), borderWidthMm: val }; }, `bw:${selPhoto.id}`);
                      }}
                      className="flex-1 accent-amber-500"
                    />
                    <span className="w-11 text-right mono text-[11px] text-fg">{(selPhotoEl.borderWidthMm || 0).toFixed(1)}mm</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] text-dim uppercase">Radius</span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      step={0.5}
                      value={selPhotoEl.cornerRadiusMm || 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (variant.editorMode === 'free') updateElement(selPhotoEl.id, { cornerRadiusMm: val }, `cr:${selPhotoEl.id}`);
                        else mutate('Corner Radius', (d) => { const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null); if (v) v.photoStyles[selPhoto.id] = { ...(v.photoStyles[selPhoto.id] || {}), cornerRadiusMm: val }; }, `cr:${selPhoto.id}`);
                      }}
                      className="flex-1 accent-amber-500"
                    />
                    <span className="w-11 text-right mono text-[11px] text-fg">{(selPhotoEl.cornerRadiusMm || 0).toFixed(1)}mm</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1">
                      {['#FFFFFF', '#FAF8F5', '#18181B', '#D97706'].map((hex) => (
                        <button
                          key={hex}
                          onClick={() => {
                            if (variant.editorMode === 'free') updateElement(selPhotoEl.id, { borderColor: hex });
                            else mutate('Border Color', (d) => { const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null); if (v) v.photoStyles[selPhoto.id] = { ...(v.photoStyles[selPhoto.id] || {}), borderColor: hex }; });
                          }}
                          style={{ background: hex }}
                          className={`w-4 h-4 rounded border cursor-pointer ${(selPhotoEl.borderColor || '#FFFFFF').toLowerCase() === hex.toLowerCase() ? 'border-accent scale-110' : 'border-line-strong'}`}
                        />
                      ))}
                      <label
                        title={`Custom border color (${(selPhotoEl.borderColor || '#FFFFFF').toUpperCase()})`}
                        className="relative w-4 h-4 rounded border border-line-strong hover:border-accent cursor-pointer flex items-center justify-center overflow-hidden"
                        style={{ background: 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)' }}
                      >
                        <span className="w-2.5 h-2.5 rounded-xs bg-panel/90 flex items-center justify-center text-fg">
                          <Pipette size={7} />
                        </span>
                        <input
                          type="color"
                          value={selPhotoEl.borderColor || '#FFFFFF'}
                          onChange={(e) => {
                            const hex = e.target.value;
                            if (variant.editorMode === 'free') updateElement(selPhotoEl.id, { borderColor: hex });
                            else mutate('Border Color', (d) => { const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null); if (v) v.photoStyles[selPhoto.id] = { ...(v.photoStyles[selPhoto.id] || {}), borderColor: hex }; });
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>
                    <button
                      onClick={() => {
                        const bw = selPhotoEl.borderWidthMm || 0;
                        const cr = selPhotoEl.cornerRadiusMm || 0;
                        const bc = selPhotoEl.borderColor || '#FFFFFF';
                        mutate('Apply Frame Style to Spread', (d) => {
                          const v = getActiveVariant(d.spreads.find((s) => s.id === spread.id) || null);
                          if (!v) return;
                          if (v.editorMode === 'free') {
                            for (const el of v.elements) {
                              if (el.kind === 'photo') {
                                el.borderWidthMm = bw;
                                el.cornerRadiusMm = cr;
                                el.borderColor = bc;
                              }
                            }
                          } else {
                            for (const el of resolved.photos) {
                              if (el.photoId) v.photoStyles[el.photoId] = { borderWidthMm: bw, cornerRadiusMm: cr, borderColor: bc };
                            }
                          }
                        });
                      }}
                      className="px-2 py-0.5 rounded bg-app border border-line hover:bg-hover text-[10px] cursor-pointer"
                    >
                      Apply to All
                    </button>
                  </div>
                </div>

                {/* Pro Studio: Fit / Flip / Opacity / Blend / Style Actions */}
                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Fit, Flip &amp; Style</span>
                    <div className="flex items-center gap-1">
                      <button onClick={copyPhotoStyle} className="px-1.5 py-0.5 rounded bg-app border border-line hover:border-accent text-[9px] cursor-pointer">Copy</button>
                      <button onClick={pastePhotoStyle} disabled={!copiedStyle} className="px-1.5 py-0.5 rounded bg-app border border-line hover:border-accent text-[9px] disabled:opacity-40 cursor-pointer">Paste</button>
                      <button onClick={resetSelectedPhotoStyle} className="px-1.5 py-0.5 rounded bg-app border border-line hover:border-red-400 text-[9px] text-muted hover:text-red-300 cursor-pointer">Reset</button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {(['fill', 'fit', 'stretch'] as FitMode[]).map((fm) => (
                      <button
                        key={fm}
                        onClick={() => updateElement(selPhotoEl.id, { fitMode: fm })}
                        className={`flex-1 py-1 rounded text-[10px] capitalize border cursor-pointer ${(selPhotoEl.fitMode || 'fill') === fm ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 font-semibold' : 'bg-app border-line text-muted'}`}
                      >
                        {fm}
                      </button>
                    ))}
                    <button
                      onClick={() => updateElement(selPhotoEl.id, { flipX: !selPhotoEl.flipX })}
                      title="Flip horizontal"
                      className={`p-1 rounded border cursor-pointer ${selPhotoEl.flipX ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                    >
                      <FlipHorizontal2 size={12} />
                    </button>
                    <button
                      onClick={() => updateElement(selPhotoEl.id, { flipY: !selPhotoEl.flipY })}
                      title="Flip vertical"
                      className={`p-1 rounded border cursor-pointer ${selPhotoEl.flipY ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-app border-line text-muted'}`}
                    >
                      <FlipVertical2 size={12} />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] text-dim uppercase">Opacity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((selPhotoEl.opacity ?? 1) * 100)}
                      onChange={(e) => updateElement(selPhotoEl.id, { opacity: Number(e.target.value) / 100 }, `op:${selPhotoEl.id}`)}
                      className="flex-1 accent-amber-500"
                    />
                    <span className="w-10 text-right mono text-[10px]">{Math.round((selPhotoEl.opacity ?? 1) * 100)}%</span>
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[10px] text-dim uppercase">
                    <span>Blend</span>
                    <select
                      value={selPhotoEl.blendMode || 'normal'}
                      onChange={(e) => updateElement(selPhotoEl.id, { blendMode: e.target.value as BlendMode })}
                      className="bg-app border border-line rounded px-2 py-0.5 text-[11px] text-fg normal-case"
                    >
                      {BLEND_MODE_OPTIONS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="text-[10px] text-dim uppercase">Mask
                      <select
                        value={selPhotoEl.mask || 'none'}
                        onChange={(e) => updateElement(selPhotoEl.id, { mask: e.target.value as MaskShape })}
                        className="mt-0.5 w-full bg-app border border-line rounded px-1.5 py-1 text-[11px] text-fg normal-case"
                      >
                        {MASK_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                      </select>
                    </label>
                    <label className="text-[10px] text-dim uppercase">Effect
                      <select
                        value={selPhotoEl.effect || 'none'}
                        onChange={(e) => applyEffectToScope(e.target.value as PhotoEffectKind, 'selected')}
                        className="mt-0.5 w-full bg-app border border-line rounded px-1.5 py-1 text-[11px] text-fg normal-case"
                      >
                        {PHOTO_EFFECT_PRESETS.map((fx) => <option key={fx.id} value={fx.id}>{fx.label}</option>)}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Drop Shadow */}
                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-1.5">
                  <label className="flex items-center justify-between text-[10px] uppercase tracking-wider text-dim font-semibold cursor-pointer">
                    <span>Drop Shadow</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selPhotoEl.shadow?.enabled)}
                      onChange={(e) =>
                        updateElement(selPhotoEl.id, {
                          shadow: { ...(selPhotoEl.shadow || DEFAULT_SHADOW), enabled: e.target.checked },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                  {selPhotoEl.shadow?.enabled && (
                    <>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-10 text-dim">Blur</span>
                        <input
                          type="range" min={1} max={24} step={0.5}
                          value={selPhotoEl.shadow.blurMm}
                          onChange={(e) => updateElement(selPhotoEl.id, { shadow: { ...selPhotoEl.shadow!, blurMm: Number(e.target.value) } }, `shb:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <span className="w-9 text-right mono">{selPhotoEl.shadow.blurMm.toFixed(0)}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-10 text-dim">Offset X</span>
                        <input
                          type="range" min={-12} max={12} step={0.5}
                          value={selPhotoEl.shadow.offsetXMm}
                          onChange={(e) => updateElement(selPhotoEl.id, { shadow: { ...selPhotoEl.shadow!, offsetXMm: Number(e.target.value) } }, `shx:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <span className="w-9 text-right mono">{selPhotoEl.shadow.offsetXMm.toFixed(1)}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-10 text-dim">Offset Y</span>
                        <input
                          type="range" min={-12} max={16} step={0.5}
                          value={selPhotoEl.shadow.offsetYMm}
                          onChange={(e) => updateElement(selPhotoEl.id, { shadow: { ...selPhotoEl.shadow!, offsetYMm: Number(e.target.value) } }, `shy:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <span className="w-9 text-right mono">{selPhotoEl.shadow.offsetYMm.toFixed(1)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-dim">Color</span>
                        <input
                          type="color"
                          value={selPhotoEl.shadow.color || '#000000'}
                          onChange={(e) => updateElement(selPhotoEl.id, { shadow: { ...selPhotoEl.shadow!, color: e.target.value } })}
                          className="w-8 h-5 rounded cursor-pointer bg-transparent"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-10 text-dim">Alpha</span>
                        <input
                          type="range" min={5} max={90}
                          value={Math.round(selPhotoEl.shadow.opacity * 100)}
                          onChange={(e) => updateElement(selPhotoEl.id, { shadow: { ...selPhotoEl.shadow!, opacity: Number(e.target.value) / 100 } }, `sho:${selPhotoEl.id}`)}
                          className="flex-1 accent-amber-500"
                        />
                        <span className="w-9 text-right mono">{Math.round(selPhotoEl.shadow.opacity * 100)}%</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Non-Destructive Color Adjustments */}
                <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">Color Adjustments</span>
                    <button
                      onClick={() => updateElement(selPhotoEl.id, { adjustments: { ...DEFAULT_ADJUSTMENTS } })}
                      className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  {(() => {
                    const adj = mergeAdjustments(selPhotoEl.adjustments);
                    const sliders: Array<{ key: keyof PhotoAdjustments; label: string; min: number; max: number }> = [
                      { key: 'exposure', label: 'Exposure', min: -80, max: 80 },
                      { key: 'brightness', label: 'Bright', min: -80, max: 80 },
                      { key: 'contrast', label: 'Contrast', min: -80, max: 80 },
                      { key: 'saturation', label: 'Saturate', min: -100, max: 100 },
                      { key: 'temperature', label: 'Temp', min: -100, max: 100 },
                      { key: 'tint', label: 'Tint', min: -100, max: 100 },
                      { key: 'highlights', label: 'Highlts', min: -100, max: 100 },
                      { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
                      { key: 'grayscale', label: 'B & W', min: 0, max: 100 },
                      { key: 'sepia', label: 'Sepia', min: 0, max: 100 },
                      { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
                      { key: 'blur', label: 'Blur', min: 0, max: 16 },
                      { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
                    ];
                    return sliders.map((s) => (
                      <div key={s.key} className="flex items-center gap-1.5 text-[10px]">
                        <span className="w-12 text-dim truncate">{s.label}</span>
                        <input
                          type="range"
                          min={s.min}
                          max={s.max}
                          value={adj[s.key]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            updateElement(selPhotoEl.id, { adjustments: { ...adj, [s.key]: val } }, `adj:${selPhotoEl.id}:${s.key}`);
                          }}
                          className="flex-1 accent-amber-500"
                        />
                        <span className="w-8 text-right mono text-muted">{adj[s.key]}</span>
                      </div>
                    ));
                  })()}
                </div>
              </>
            ) : selPhotoEl && !selPhoto ? (
              <div className="bg-elevated border border-dashed border-accent/60 rounded-lg p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-accent font-semibold">Empty Slot #{(selPhotoEl.slotIndex ?? 0) + 1}</span>
                  <button onClick={clearOrRemoveSelectedElement} className="text-red-400 text-[11px] hover:underline cursor-pointer">Delete Frame</button>
                </div>
                <p className="text-[11px] text-muted">Click or drag any photo from the <strong>Photos</strong> tab on the left to fill this frame.</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="text-[10px] text-dim uppercase">Corner R (mm)
                    <input type="number" min="0" step="0.5" value={selPhotoEl.cornerRadiusMm || 0} onChange={(e) => updateElement(selPhotoEl.id, { cornerRadiusMm: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
                  </label>
                  <label className="text-[10px] text-dim uppercase">Border (mm)
                    <input type="number" min="0" step="0.5" value={selPhotoEl.borderWidthMm || 0} onChange={(e) => updateElement(selPhotoEl.id, { borderWidthMm: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
                  </label>
                </div>
              </div>
            ) : selShape ? (
              <div className="bg-elevated border border-line rounded-lg p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-accent font-semibold">Shape ({selShape.shapeType})</span>
                  <button onClick={clearOrRemoveSelectedElement} className="text-red-400 text-[11px] hover:underline cursor-pointer">Delete</button>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Opacity</span>
                  <input type="range" min={0} max={100} value={Math.round((selShape.opacity ?? 1) * 100)} onChange={(e) => updateElement(selShape.id, { opacity: Number(e.target.value) / 100 }, `sop:${selShape.id}`)} className="flex-1 accent-amber-500" />
                  <span className="w-9 text-right mono">{Math.round((selShape.opacity ?? 1) * 100)}%</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Stroke</span>
                  <input type="range" min={0} max={12} step={0.5} value={selShape.strokeWidthMm} onChange={(e) => updateElement(selShape.id, { strokeWidthMm: Number(e.target.value) }, `ssw:${selShape.id}`)} className="flex-1 accent-amber-500" />
                  <span className="w-9 text-right mono">{selShape.strokeWidthMm.toFixed(1)}</span>
                </div>
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-dim">Fill / Stroke Color</span>
                  <div className="flex items-center gap-2">
                    <input type="color" value={selShape.fill.startsWith('#') ? selShape.fill : '#f59e0b'} onChange={(e) => updateElement(selShape.id, { fill: e.target.value })} className="w-6 h-5 cursor-pointer bg-transparent" />
                    <input type="color" value={selShape.stroke.startsWith('#') ? selShape.stroke : '#c8a054'} onChange={(e) => updateElement(selShape.id, { stroke: e.target.value })} className="w-6 h-5 cursor-pointer bg-transparent" />
                  </div>
                </div>
              </div>
            ) : selDeco ? (
              <div className="bg-elevated border border-line rounded-lg p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-accent font-semibold">Decoration</span>
                  <button onClick={clearOrRemoveSelectedElement} className="text-red-400 text-[11px] hover:underline cursor-pointer">Delete</button>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-dim">Opacity</span>
                  <input type="range" min={0} max={100} value={Math.round((selDeco.opacity ?? 1) * 100)} onChange={(e) => updateElement(selDeco.id, { opacity: Number(e.target.value) / 100 }, `dop:${selDeco.id}`)} className="flex-1 accent-amber-500" />
                  <span className="w-9 text-right mono">{Math.round((selDeco.opacity ?? 1) * 100)}%</span>
                </div>
                {selDeco.svgMarkup && (
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-dim">Ornament Tint</span>
                    <input type="color" value={selDeco.tint || '#c8a054'} onChange={(e) => updateElement(selDeco.id, { tint: e.target.value })} className="w-7 h-5 cursor-pointer bg-transparent" />
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <button onClick={() => updateElement(selDeco.id, { flipX: !selDeco.flipX })} className="flex-1 py-1 rounded bg-app border border-line text-[10px] cursor-pointer">Flip H</button>
                  <button onClick={() => updateElement(selDeco.id, { flipY: !selDeco.flipY })} className="flex-1 py-1 rounded bg-app border border-line text-[10px] cursor-pointer">Flip V</button>
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-line-strong rounded-lg p-5 text-center text-xs text-muted">
                Click any photo, text box, shape, or decoration on the canvas to edit properties, masks, effects &amp; color adjustments.
              </div>
            )
          )}

          {rightTab === 'layers' && spread && variant && (
            <LayersPanel
              config={project.config}
              variant={variant}
              photos={project.photos}
              selectedElId={selectedElId}
              onSelect={selectElement}
              onToggleVisible={toggleElementVisible}
              onToggleLock={toggleElementLock}
              onDuplicate={duplicateElement}
              onDelete={(id) => store.deleteElementById(id)}
              onMoveZ={moveLayerZ}
              onRename={renameElement}
            />
          )}

          {rightTab === 'versions' && (
            <>
              <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-2">
                <div className="text-[10px] uppercase tracking-wider text-dim font-semibold">Create Snapshot</div>
                <div className="flex gap-1.5">
                  <input value={snapName} onChange={(e) => setSnapName(e.target.value)} placeholder="e.g. Before reception tweaks" className="flex-1 bg-app border border-line rounded px-2 py-1 text-xs outline-none focus:border-accent" />
                  <button onClick={() => { createSnapshot(snapName.trim()); setSnapName(''); }} className="px-2.5 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs cursor-pointer">Save</button>
                </div>
              </div>
              {project.snapshots.map((snap) => (
                <div key={snap.id} className="bg-elevated border border-line rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <strong className="text-xs truncate">{snap.name}</strong>
                    <span className="px-1.5 py-0.5 text-[9px] uppercase rounded bg-app border border-line text-muted">{snap.kind}</span>
                  </div>
                  <div className="text-[10px] text-dim mono">{snap.createdAt.replace('T', ' ').slice(0, 19)} · {snap.spreadCount} spreads</div>
                  {(snap.diffs || []).slice(0, 6).map((d) => (
                    <div key={d.spreadId} className="flex items-center justify-between text-[11px]">
                      <span className="truncate"><span className={`px-1 py-0.2 rounded text-[9px] uppercase mr-1 ${d.status === 'changed' ? 'bg-amber-500/20 text-amber-400' : d.status === 'removed' ? 'bg-red-500/20 text-red-400' : 'bg-indigo-500/20 text-indigo-300'}`}>{d.status}</span>{d.label}</span>
                      {d.canRestore && <button onClick={() => restoreSpreadFromSnapshot(snap.id, d.spreadId)} className="px-2 py-0.5 rounded bg-app border border-line hover:border-accent text-[10px] cursor-pointer">Restore</button>}
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </aside>

      {/* Bottom Timeline */}
      <footer className="col-span-3 bg-panel border-t border-line px-3 py-2 flex items-center gap-2.5 overflow-x-auto">
        {project.spreads.map((sp, i) => {
          const vv = getActiveVariant(sp)!;
          const ch = project.chapters.find((c) => c.id === sp.chapterId);
          return (
            <div
              key={sp.id}
              draggable
              onDragStart={() => setDragSpreadIdx(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragSpreadIdx !== null && dragSpreadIdx !== i) reorderSpreads(dragSpreadIdx, i);
                setDragSpreadIdx(null);
              }}
              onClick={() => store.setActiveSpread(sp.id)}
              className={`group relative shrink-0 w-[156px] p-1 rounded-lg border-2 cursor-pointer transition ${sp.id === spread?.id ? 'border-accent bg-amber-500/12' : 'border-transparent hover:bg-elevated'}`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  duplicateSpread(sp.id);
                }}
                title={`Duplicate Spread #${i + 1}`}
                className="absolute -top-1.5 right-4 z-10 w-5 h-5 rounded-full bg-elevated border border-line text-fg text-[10px] items-center justify-center shadow hidden group-hover:flex hover:border-accent cursor-pointer"
              >
                <Copy size={9} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  store.deleteSpread(sp.id);
                }}
                title={`Delete Spread #${i + 1}`}
                className="absolute -top-1.5 -right-1.5 z-10 w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-bold leading-none items-center justify-center shadow hidden group-hover:flex hover:bg-red-500 cursor-pointer"
              >
                ×
              </button>
              <div className="h-[74px] bg-canvas rounded overflow-hidden flex items-center justify-center pointer-events-none">
                <SpreadCanvas config={project.config} spread={sp} variant={vv} photos={project.photos} width={144} height={70} padding={4} thumbMode showBleed={false} showSafe={false} showGutter />
              </div>
              <div className="h-1 rounded-full mt-1" style={{ background: ch?.colorHex || '#52525b' }} />
              <div className="flex items-center justify-between text-[10px] text-muted mono mt-0.5 px-0.5">
                <span>{String(i + 1).padStart(2, '0')} {sp.kind === 'blank' ? 'BLANK' : ''}</span>
                <span>{sp.isLocked ? '🔒' : ''}{sp.variants.length > 1 ? ` V${sp.activeVariant + 1}` : ''}</span>
              </div>
            </div>
          );
        })}
        <div className="flex flex-col gap-1 shrink-0">
          <button onClick={() => addSpread('spread')} className="px-2.5 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">+ Spread</button>
          <button onClick={() => addSpread('blank')} className="px-2.5 py-1 rounded hover:bg-hover text-xs text-muted cursor-pointer">+ Blank</button>
        </div>
      </footer>
    </div>
  );
}
