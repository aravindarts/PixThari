import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Copy,
  Eye,
  Grid2x2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { SpreadCanvas } from './SpreadCanvas';
import { computePhotoEffectiveDpi, getPlacedPhotoIds, resolveVariantElements } from '../../shared/layoutEngine';
import { BG_SWATCHES } from '../../shared/units';

export function OverviewView() {
  const {
    project,
    activeSpreadId,
    setActiveSpread,
    setView,
    addSpread,
    duplicateSpread,
    reorderSpreads,
    setModal,
    setPreviewOpen,
    mutate,
  } = useAlbumStore();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const audit = useMemo(() => {
    if (!project) return { unused: 0, dups: 0, perSpread: new Map<string, string[]>() };
    const placedAll = new Set<string>();
    const photoMap = new Map(project.photos.map((p) => [p.id, p]));
    const perSpread = new Map<string, string[]>();

    for (const sp of project.spreads) {
      const v = sp.variants[sp.activeVariant] || sp.variants[0];
      const warnings: string[] = [];
      const res = resolveVariantElements(project.config, v);
      let emptyCount = 0;
      let lowResCount = 0;
      let dupCount = 0;
      for (const el of res.photos) {
        if (!el.photoId) { emptyCount++; continue; }
        placedAll.add(el.photoId);
        const ph = photoMap.get(el.photoId);
        if (!ph) continue;
        if (ph.duplicateGroup) dupCount++;
        if (computePhotoEffectiveDpi(ph, el.w) < 200) lowResCount++;
      }
      if (emptyCount > 0) warnings.push(`${emptyCount} empty`);
      if (lowResCount > 0) warnings.push(`${lowResCount} low-res`);
      if (dupCount > 0) warnings.push(`${dupCount} dup`);
      perSpread.set(sp.id, warnings);
    }

    const unused = project.photos.filter((p) => p.status !== 'reject' && !placedAll.has(p.id)).length;
    const dups = project.photos.filter((p) => Boolean(p.duplicateGroup)).length;
    return { unused, dups, perSpread };
  }, [project]);

  if (!project) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const applyBatchBg = (hex: string) => {
    if (!selectedIds.length) return;
    mutate('Batch background', (d) => {
      for (const sp of d.spreads) {
        if (!selectedIds.includes(sp.id) || sp.isLocked) continue;
        const v = sp.variants[sp.activeVariant] || sp.variants[0];
        v.bgHex = hex;
        v.background = { kind: 'solid', color: hex };
      }
    });
  };

  const ratio = project.config.trimWidthMm / Math.max(1, project.config.trimHeightMm);
  const thumbW = 240;
  const thumbH = Math.max(90, Math.round(thumbW / ratio));

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-app">
      {/* Overview Toolbar */}
      <div className="px-4 py-2.5 bg-panel border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-semibold text-sm">
            <Grid2x2 size={15} className="text-accent" />
            Album Overview ({project.spreads.length} spreads)
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-elevated border border-line text-muted">
              Unused photos: <strong className={audit.unused > 0 ? 'text-amber-400' : 'text-emerald-400'}>{audit.unused}</strong>
            </span>
            {audit.dups > 0 && (
              <span className="px-2 py-0.5 rounded bg-red-500/12 border border-red-500/40 text-red-400">
                {audit.dups} duplicate(s) flagged
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedIds.length > 0 && (
            <div className="flex items-center gap-1.5 bg-elevated border border-line rounded-md px-2 py-1">
              <span className="text-[11px] text-amber-400 font-medium">{selectedIds.length} selected</span>
              {BG_SWATCHES.slice(0, 5).map((hex) => (
                <button
                  key={hex}
                  onClick={() => applyBatchBg(hex)}
                  className="w-4 h-4 rounded-sm border border-line cursor-pointer"
                  style={{ background: hex }}
                  title={`Apply ${hex} to selected spreads`}
                />
              ))}
              <button onClick={() => setSelectedIds([])} className="text-[10px] text-muted hover:text-fg ml-1 cursor-pointer">Clear</button>
            </div>
          )}
          <button onClick={() => addSpread('spread')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">
            <Plus size={13} /> Add Spread
          </button>
          <button onClick={() => setPreviewOpen(true)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">
            <Eye size={13} /> Flipbook Preview
          </button>
        </div>
      </div>

      {/* Responsive Spread Grid */}
      <div className="flex-1 overflow-auto p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {project.spreads.map((sp, idx) => {
            const v = sp.variants[sp.activeVariant] || sp.variants[0];
            const isSel = selectedIds.includes(sp.id);
            const isActive = sp.id === activeSpreadId;
            const warns = audit.perSpread.get(sp.id) || [];
            const photoCount = getPlacedPhotoIds(v).length;

            return (
              <div
                key={sp.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) reorderSpreads(dragIdx, idx);
                  setDragIdx(null);
                }}
                onDoubleClick={() => { setActiveSpread(sp.id); setView('editor'); }}
                className={`group rounded-xl border bg-panel overflow-hidden transition flex flex-col ${
                  isSel ? 'border-amber-400 ring-1 ring-amber-400/50' : isActive ? 'border-indigo-500/70' : 'border-line hover:border-amber-500/50'
                }`}
              >
                <div className="p-2 flex items-center justify-between border-b border-line text-[11px]">
                  <div className="flex items-center gap-2">
                    <button onClick={() => toggleSelect(sp.id)} className="cursor-pointer text-muted hover:text-amber-400">
                      <CheckSquare size={13} className={isSel ? 'text-amber-400' : ''} />
                    </button>
                    <span className="font-semibold">Spread #{idx + 1}</span>
                    <span className="text-muted">{photoCount} photo{photoCount === 1 ? '' : 's'}</span>
                    {sp.isLocked && <Lock size={11} className="text-amber-400" />}
                  </div>
                  <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100">
                    <button onClick={() => duplicateSpread(sp.id)} title="Duplicate spread" className="p-1 rounded hover:bg-hover cursor-pointer"><Copy size={12} /></button>
                    <button
                      onClick={() => setModal({ kind: 'confirmDeleteSpread', spreadId: sp.id, spreadLabel: `Spread #${idx + 1}` })}
                      title="Delete spread"
                      className="p-1 rounded hover:bg-red-500/20 text-muted hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div
                  className="p-3 bg-app/70 flex items-center justify-center cursor-pointer"
                  onClick={() => { setActiveSpread(sp.id); setView('editor'); }}
                >
                  <SpreadCanvas
                    config={project.config}
                    spread={sp}
                    variant={v}
                    photos={project.photos}
                    width={thumbW}
                    height={thumbH}
                    padding={4}
                    thumbMode
                    showBleed={false}
                    showSafe={false}
                  />
                </div>

                {warns.length > 0 && (
                  <div className="px-2.5 py-1.5 border-t border-line bg-amber-500/10 text-[10px] text-amber-300 flex items-center gap-1">
                    <AlertTriangle size={11} />
                    <span>{warns.join(' · ')}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
