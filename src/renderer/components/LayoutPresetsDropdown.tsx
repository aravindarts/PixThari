import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, LayoutGrid, ShieldCheck, Shuffle, AlertTriangle } from 'lucide-react';
import { LAYOUT_PRESETS, PRESET_TABS, classifyCanvasRatio, computePresetFramesMm } from '../../shared/layoutPresets';
import { getPlacedPhotoIds, getSpreadContentBoxes } from '../../shared/layoutEngine';
import { computeCropLoss } from '../../shared/smartLayoutEngine';
import { getSafeDefaultCropPanY } from '../../shared/layoutQuality';
import type { LayoutPreset, PhotoRecord } from '../../shared/types';
import { getActiveSpread, getActiveVariant, useAlbumStore } from '../store/useAlbumStore';

export const PRESET_GRID_COLS = 4;

export type StyleFilterId = 'all' | 'recommended' | 'hero' | 'balanced' | 'editorial' | 'mosaic' | 'minimal' | 'square' | 'panoramic';

const STYLE_FILTERS: Array<{ id: StyleFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'recommended', label: 'Recommended' },
  { id: 'hero', label: 'Hero' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'mosaic', label: 'Mosaic' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'square', label: 'Square' },
  { id: 'panoramic', label: 'Panoramic' },
];

export function getPresetsForTab(tabId: string) {
  const tabDef = PRESET_TABS.find((t) => t.id === tabId) || PRESET_TABS[0];
  const custom = useAlbumStore.getState().project?.customPresets || [];
  return [...custom, ...LAYOUT_PRESETS].filter((p) => tabDef.match(p.photoCount));
}

interface CandidateMeta {
  preset: LayoutPreset;
  avgCropPct: number;
  maxCropPct: number;
  crossesGutter: boolean;
  score: number;
  fillPct: number;
}

function matchesStyleFilter(preset: LayoutPreset, filter: StyleFilterId, activePhotoCount: number): boolean {
  if (filter === 'all') return true;
  if (filter === 'recommended') return preset.photoCount === Math.max(1, activePhotoCount) && !preset.intentionalSingleSided;
  if (filter === 'hero') return preset.category === 'hero';
  if (filter === 'balanced') return preset.category === 'symmetrical' || preset.category === 'asymmetrical';
  if (filter === 'editorial') return preset.category === 'editorial' || preset.category === 'asymmetrical';
  if (filter === 'mosaic') return preset.category === 'mosaic';
  if (filter === 'minimal') return preset.photoCount <= 2;
  if (filter === 'square') return preset.supportedRatios.includes('square');
  if (filter === 'panoramic') return preset.category === 'panoramic' || preset.supportedRatios.includes('panoramic');
  return true;
}

export function LayoutPresetsDropdown() {
  const store = useAlbumStore();
  const {
    project,
    presetsOpen,
    presetsTab,
    presetsFocusIdx,
    setPresetsOpen,
    setPresetsTab,
    setPresetsFocusIdx,
    togglePresetsDropdown,
    applyLayoutPreset,
    saveActiveSpreadAsPreset,
    exportCustomPresetsJson,
    importCustomPresetsJson,
    toast,
  } = store;

  const [hoverId, setHoverId] = useState<string | null>(null);
  const [styleFilter, setStyleFilter] = useState<StyleFilterId>('all');
  const [strictOnly, setStrictOnly] = useState(true);
  const [preserveCrops, setPreserveCrops] = useState(true);
  const [assignmentSeed, setAssignmentSeed] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!presetsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [presetsOpen, setPresetsOpen]);

  const spread = getActiveSpread(store);
  const variant = getActiveVariant(spread);
  const activePresetId = variant?.activePresetId ?? null;

  const canvasRatio = useMemo(() => {
    if (!project) return 2;
    return project.config.trimWidthMm / Math.max(1, project.config.trimHeightMm);
  }, [project]);

  const ratioClass = project
    ? classifyCanvasRatio(project.config.trimWidthMm, project.config.trimHeightMm)
    : 'panoramic';

  // Actual photos placed on the current spread (with Shuffle seed applied consistently to preview & apply!)
  const orderedPhotos: PhotoRecord[] = useMemo(() => {
    if (!project || !variant) return [];
    const byId = new Map(project.photos.map((p) => [p.id, p]));
    const ids = getPlacedPhotoIds(variant);
    const shifted =
      assignmentSeed > 0 && ids.length > 1
        ? ids.map((_, i) => ids[(i + assignmentSeed) % ids.length])
        : ids;
    return shifted.map((id) => byId.get(id)).filter((p): p is PhotoRecord => Boolean(p));
  }, [project, variant, assignmentSeed]);

  const candidates: CandidateMeta[] = useMemo(() => {
    if (!project || !variant) return [];
    const custom = project.customPresets || [];
    const tabDef = PRESET_TABS.find((t) => t.id === presetsTab) || PRESET_TABS[0];
    const box = getSpreadContentBoxes(project.config, { ...variant, sheetSplit: false }).full!;
    const tw = project.config.trimWidthMm;
    const th = project.config.trimHeightMm;
    const halfW = tw / 2;
    const gHalf = (project.config.gutterWidthMm || 0) / 2;

    return [...custom, ...LAYOUT_PRESETS]
      .filter((p) => tabDef.match(p.photoCount))
      .filter((p) => matchesStyleFilter(p, styleFilter, orderedPhotos.length))
      .map((preset) => {
        const frames = computePresetFramesMm(preset, box, variant.gapMm);
        const crossesGutter = frames.some((fr) => fr.x < halfW + gHalf && fr.x + fr.w > halfW - gHalf);
        let cropSum = 0;
        let maxCrop = 0;
        let placed = 0;
        let frameArea = 0;
        frames.forEach((fr, i) => {
          frameArea += fr.w * fr.h;
          const ph = orderedPhotos[i];
          if (!ph) return;
          const loss = computeCropLoss(ph.aspectRatio, fr.w / Math.max(1, fr.h));
          cropSum += loss;
          if (loss > maxCrop) maxCrop = loss;
          placed += 1;
        });
        const avgCrop = placed ? cropSum / placed : 0;
        const fillRatio = Math.min(1, frameArea / Math.max(1, tw * th));
        let score = 68 + fillRatio * 26 - avgCrop * 48 - (crossesGutter ? 24 : 0);
        if (maxCrop > 0.52 || (strictOnly && crossesGutter)) score = Math.min(score, 49);
        return {
          preset,
          avgCropPct: Math.round(avgCrop * 100),
          maxCropPct: Math.round(maxCrop * 100),
          crossesGutter,
          score: Number(Math.max(0, Math.min(100, score)).toFixed(0)),
          fillPct: Math.round(fillRatio * 100),
        };
      })
      .filter((c) => (!strictOnly ? true : !c.crossesGutter || c.preset.photoCount === 1))
      .sort((a, b) => {
        if (styleFilter === 'recommended') return b.score - a.score;
        return 0;
      });
  }, [project, variant, presetsTab, styleFilter, strictOnly, orderedPhotos]);

  useEffect(() => {
    if (!presetsOpen) return;
    const el = itemRefs.current[presetsFocusIdx];
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [presetsOpen, presetsFocusIdx, presetsTab]);

  const previewH = Math.max(46, Math.min(84, Math.round(146 / canvasRatio)));
  const hovered = hoverId
    ? candidates.find((c) => c.preset.id === hoverId)
    : candidates[presetsFocusIdx] || null;

  const tabHint = (id: string) => (id === 'all' ? 'Alt+0' : id === '8+' ? 'Alt+8' : `Alt+${id}`);

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={togglePresetsDropdown}
        disabled={!spread || spread.isLocked}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition cursor-pointer disabled:opacity-40 ${
          presetsOpen || activePresetId
            ? 'bg-amber-500/15 border-accent text-accent'
            : 'bg-elevated border-line hover:bg-hover text-fg'
        }`}
        title="Smart Layout Studio (L) · Shift+L Match Spread · [ / ] Cycle"
      >
        <LayoutGrid size={12} />
        <span>Layout Studio</span>
        <span className="text-[9px] px-1 rounded bg-black/25 text-muted mono">L</span>
      </button>

      {presetsOpen && project && variant && (
        <div
          className="fixed z-[90] mt-2 w-[760px] max-w-[95vw] bg-panel border border-line-strong rounded-xl shadow-2xl overflow-hidden flex flex-col"
          style={{
            top: rootRef.current ? rootRef.current.getBoundingClientRect().bottom : 88,
            left: Math.min(
              window.innerWidth - 776,
              Math.max(12, rootRef.current ? rootRef.current.getBoundingClientRect().left : 120)
            ),
          }}
        >
          {/* Header: Photo Count Tabs + Style Categories + Options */}
          <div className="px-3.5 pt-3 pb-2 border-b border-line bg-panel flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <LayoutGrid size={14} className="text-accent" />
                <span className="text-xs font-semibold">Smart Layout Studio</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-elevated border border-line text-muted mono">
                  {candidates.length} layouts · {orderedPhotos.length} photo{orderedPhotos.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px]">
                <label className="inline-flex items-center gap-1 cursor-pointer text-muted hover:text-fg">
                  <input type="checkbox" checked={strictOnly} onChange={(e) => setStrictOnly(e.target.checked)} className="accent-amber-500" />
                  <span>Gutter-Safe Only</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer text-muted hover:text-fg">
                  <input type="checkbox" checked={preserveCrops} onChange={(e) => setPreserveCrops(e.target.checked)} className="accent-amber-500" />
                  <span>Keep Crops</span>
                </label>
                <button
                  onClick={() => setAssignmentSeed((s) => s + 1)}
                  disabled={orderedPhotos.length < 2}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-elevated border border-line hover:border-accent disabled:opacity-40 cursor-pointer"
                  title="Shuffle photo assignments across frames"
                >
                  <Shuffle size={10} /> Shuffle
                </button>
              </div>
            </div>

            {/* Style Categories */}
            <div className="flex items-center gap-1 overflow-x-auto">
              {STYLE_FILTERS.map((sf) => (
                <button
                  key={sf.id}
                  onClick={() => { setStyleFilter(sf.id); setPresetsFocusIdx(0); }}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap transition cursor-pointer border ${
                    styleFilter === sf.id
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-app border-line text-muted hover:text-fg'
                  }`}
                >
                  {sf.label}
                </button>
              ))}
            </div>

            {/* Photo Count Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {PRESET_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPresetsTab(t.id)}
                  className={`flex flex-col items-center px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap transition cursor-pointer ${
                    presetsTab === t.id
                      ? 'bg-accent text-neutral-950 font-semibold'
                      : 'bg-elevated text-muted hover:text-fg hover:bg-hover'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className={`text-[8px] mono leading-tight ${presetsTab === t.id ? 'text-neutral-900/75' : 'text-dim'}`}>
                    {tabHint(t.id)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable 4-Column Actual-Photo Preview Gallery */}
          <div className="p-3 grid grid-cols-4 gap-2.5 max-h-[410px] overflow-y-auto bg-app/70">
            {candidates.length === 0 ? (
              <div className="col-span-4 py-10 text-center text-xs text-muted border border-dashed border-line-strong rounded-lg">
                No layouts match this filter. Try disabling <strong>Gutter-Safe Only</strong> or switching categories.
              </div>
            ) : (
              candidates.map((cand, idx) => {
                const { preset, avgCropPct, crossesGutter, score } = cand;
                const isSelected = preset.id === activePresetId;
                const isFocused = idx === presetsFocusIdx;
                const isMatch = preset.supportedRatios.includes(ratioClass);
                const padPct = 5;

                return (
                  <button
                    key={preset.id}
                    ref={(el) => { itemRefs.current[idx] = el; }}
                    onMouseEnter={() => {
                      setHoverId(preset.id);
                      setPresetsFocusIdx(idx);
                    }}
                    onMouseLeave={() => setHoverId(null)}
                    onClick={() => {
                      applyLayoutPreset(preset, {
                        silent: true,
                        preserveManualCrops: preserveCrops,
                        assignmentSeed,
                        strictPage: !crossesGutter,
                      });
                      toast(`${preset.name} — ${idx + 1} of ${candidates.length} layouts`, 'ok');
                      setPresetsOpen(false);
                    }}
                    title={idx < 9 ? `${preset.name} (${idx + 1})` : preset.name}
                    className={`group relative flex flex-col gap-1 p-1.5 rounded-lg border text-left transition cursor-pointer ${
                      isFocused
                        ? 'bg-amber-500/15 border-accent ring-2 ring-accent/70 shadow-lg shadow-amber-500/10'
                        : isSelected
                        ? 'bg-amber-500/10 border-accent/80 ring-1 ring-accent/50'
                        : 'bg-panel border-line hover:border-line-strong hover:bg-elevated'
                    } ${isMatch ? '' : 'opacity-80 hover:opacity-100'}`}
                  >
                    {idx < 9 && (
                      <span
                        className={`absolute top-1 left-1 z-10 w-4 h-4 rounded text-[9px] font-bold mono flex items-center justify-center shadow ${
                          isFocused ? 'bg-accent text-neutral-950' : 'bg-neutral-950/75 text-neutral-200 border border-white/15'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    )}

                    {isSelected && (
                      <span className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 rounded-full bg-emerald-500 text-neutral-950 flex items-center justify-center shadow">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}

                    {/* Actual-photo HTML miniature matching spread bg, margins, gutter & crop */}
                    <div
                      className="relative w-full rounded-xs overflow-hidden shadow-inner border border-black/15"
                      style={{ height: previewH, background: variant.bgHex || '#FAF8F5' }}
                    >
                      <div className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-black/25 z-10 pointer-events-none" />
                      {preset.frames.map((nf, fIdx) => {
                        const ph = orderedPhotos[fIdx];
                        const innerW = 100 - padPct * 2;
                        const innerH = 100 - padPct * 2;
                        const gapPct = 1.4;
                        const left = padPct + nf.x * innerW + (nf.x > 1e-4 ? gapPct / 2 : 0);
                        const top = padPct + nf.y * innerH + (nf.y > 1e-4 ? gapPct / 2 : 0);
                        const width = Math.max(2, nf.w * innerW - (nf.x > 1e-4 ? gapPct / 2 : 0) - (nf.x + nf.w < 1 - 1e-4 ? gapPct / 2 : 0));
                        const height = Math.max(2, nf.h * innerH - (nf.y > 1e-4 ? gapPct / 2 : 0) - (nf.y + nf.h < 1 - 1e-4 ? gapPct / 2 : 0));
                        const frameAspect = (width * canvasRatio) / Math.max(1, height);
                        const panY = ph ? getSafeDefaultCropPanY(ph.aspectRatio, frameAspect) : 0;
                        const posY = Math.round(((panY + 1) / 2) * 100);

                        return (
                          <div
                            key={fIdx}
                            className="absolute overflow-hidden rounded-[1.5px] bg-slate-400/50"
                            style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
                          >
                            {ph ? (
                              <img
                                src={ph.thumbUrl}
                                alt={ph.filename}
                                loading="lazy"
                                className="w-full h-full object-cover"
                                style={{ objectPosition: `50% ${posY}%` }}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[7px] font-semibold text-white/90">
                                {fIdx + 1}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-1 px-0.5">
                      <span className="text-[10px] font-medium truncate text-fg/90">{preset.name}</span>
                      <span className="text-[9px] text-dim mono shrink-0">{preset.photoCount}p</span>
                    </div>
                    <div className="flex items-center justify-between gap-1 px-0.5 text-[8.5px] mono">
                      <span className={crossesGutter ? 'text-amber-400 inline-flex items-center gap-0.5' : 'text-emerald-400 inline-flex items-center gap-0.5'}>
                        {crossesGutter ? <><AlertTriangle size={8} /> Fold</> : <><ShieldCheck size={8} /> Safe</>}
                      </span>
                      <span className="text-dim">crop {avgCropPct}%</span>
                      <span className={score >= 75 ? 'text-emerald-300 font-semibold' : score >= 55 ? 'text-amber-300' : 'text-red-300'}>
                        {score}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer with honest metrics & Keyboard Navigation */}
          <div className="px-3.5 py-2 border-t border-line bg-panel flex flex-col gap-1 text-[10px] text-muted">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {hovered ? (
                <span>
                  <strong className="text-fg">{hovered.preset.name}</strong> · {hovered.preset.photoCount} photo{hovered.preset.photoCount > 1 ? 's' : ''} ·{' '}
                  <span className="capitalize text-accent">{hovered.preset.category}</span> ·{' '}
                  <span className="mono">avg crop {hovered.avgCropPct}% · max {hovered.maxCropPct}% · fill {hovered.fillPct}% · face safety: unverified</span>
                </span>
              ) : (
                <span>Hover or arrow-select a layout to inspect details</span>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => saveActiveSpreadAsPreset(`Custom ${(project?.spreads.length || 1)}`)}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  + Save Current
                </button>
                <button
                  onClick={importCustomPresetsJson}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  Import JSON
                </button>
                <button
                  onClick={exportCustomPresetsJson}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  Export JSON
                </button>
              </div>
            </div>
            <div className="text-dim mono flex flex-wrap gap-x-2.5 gap-y-0.5">
              <span><b className="text-muted">1–9</b> Apply</span>
              <span><b className="text-muted">Arrows</b> Navigate</span>
              <span><b className="text-muted">Enter</b> Select</span>
              <span><b className="text-muted">[ ]</b> Cycle</span>
              <span><b className="text-muted">Alt+R</b> Mirror H</span>
              <span><b className="text-muted">Esc</b> Close</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
