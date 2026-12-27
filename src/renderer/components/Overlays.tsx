import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getActiveSpread, getActiveVariant, useAlbumStore } from '../store/useAlbumStore';
import { SpreadCanvas, type SpreadMetrics } from './SpreadCanvas';
import { mmToUnit } from '../../shared/units';

export function WorkspaceOverlay() {
  const store = useAlbumStore();
  const { project, workspaceOpen, setWorkspaceOpen, selectedElId, selectedPhotoId, selectElement, mutate } = store;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 900, h: 600 });
  const [zoom, setZoom] = useState(1);
  const [guides, setGuides] = useState<Array<{ axis: 'x' | 'y'; pos: number }>>([]);
  const [metrics, setMetrics] = useState<SpreadMetrics | null>(null);

  useEffect(() => {
    if (!workspaceOpen || !stageRef.current) return;
    const ro = new ResizeObserver((es) => {
      const r = es[0]?.contentRect;
      if (r) setSize({ w: r.width, h: r.height });
    });
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, [workspaceOpen]);

  useEffect(() => {
    if (!workspaceOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWorkspaceOpen(false);
      if (!selectedElId || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      e.preventDefault();
      mutate('Nudge Element', (d) => {
        const sp = d.spreads.find((s) => s.id === store.activeSpreadId);
        const vv = sp ? getActiveVariant(sp) : null;
        const el = vv?.elements.find((x) => x.id === selectedElId);
        if (!el) return;
        if (e.key === 'ArrowLeft') el.x = Number((el.x - step).toFixed(2));
        if (e.key === 'ArrowRight') el.x = Number((el.x + step).toFixed(2));
        if (e.key === 'ArrowUp') el.y = Number((el.y - step).toFixed(2));
        if (e.key === 'ArrowDown') el.y = Number((el.y + step).toFixed(2));
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspaceOpen, selectedElId, mutate, setWorkspaceOpen, store.activeSpreadId]);

  if (!workspaceOpen || !project) return null;
  const spread = getActiveSpread(store);
  const variant = getActiveVariant(spread);
  if (!spread || !variant) return null;
  const unit = project.config.unit;
  const stepMm = unit === 'in' ? 25.4 : 50;

  return (
    <div className="fixed inset-0 z-[80] bg-canvas flex flex-col">
      <div className="h-12 bg-panel border-b border-line px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <strong className="text-sm">Workspace Precision Mode</strong>
          <span className="text-[11px] text-dim mono">Arrows = 1mm · Shift = 10mm · Alt = 0.1mm</span>
        </div>
        <div className="flex items-center gap-1.5">
          {[0.75, 1, 1.6].map((z) => (
            <button key={z} onClick={() => setZoom(z)} className={`px-2 py-1 rounded text-xs cursor-pointer ${zoom === z ? 'bg-amber-500/15 text-accent border border-accent' : 'bg-elevated border border-line'}`}>
              {z === 1 ? 'Fit' : `${Math.round(z * 100)}%`}
            </button>
          ))}
          <button onClick={() => setGuides((g) => [...g, { axis: 'x', pos: project.config.trimWidthMm / 2 }])} className="px-2 py-1 rounded bg-elevated border border-line text-xs cursor-pointer">+ V Guide</button>
          <button onClick={() => setGuides((g) => [...g, { axis: 'y', pos: project.config.trimHeightMm / 2 }])} className="px-2 py-1 rounded bg-elevated border border-line text-xs cursor-pointer">+ H Guide</button>
          <button onClick={() => setGuides([])} className="px-2 py-1 rounded text-xs text-muted hover:bg-hover cursor-pointer">Clear</button>
          <button onClick={() => setWorkspaceOpen(false)} className="px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs cursor-pointer">Done</button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-[28px_1fr] grid-rows-[22px_1fr]">
        <div className="bg-panel border-r border-b border-line" />
        <div className="bg-panel border-b border-line relative overflow-hidden">
          {metrics && Array.from({ length: Math.floor(project.config.trimWidthMm / stepMm) + 1 }, (_, i) => i * stepMm).map((mm) => (
            <span key={mm} style={{ left: metrics.trimOriginX + mm * metrics.scale }} className="absolute top-0 bottom-0 border-l border-line-strong text-[9px] text-dim pl-0.5 mono">
              {Math.round(mmToUnit(mm, unit))}
            </span>
          ))}
        </div>
        <div className="bg-panel border-r border-line relative overflow-hidden">
          {metrics && Array.from({ length: Math.floor(project.config.trimHeightMm / stepMm) + 1 }, (_, i) => i * stepMm).map((mm) => (
            <span key={mm} style={{ top: metrics.trimOriginY + mm * metrics.scale }} className="absolute left-0 right-0 border-t border-line-strong text-[9px] text-dim pl-0.5 mono">
              {Math.round(mmToUnit(mm, unit))}
            </span>
          ))}
        </div>
        <div ref={stageRef} className="relative overflow-hidden bg-neutral-950">
          <SpreadCanvas
            config={project.config}
            spread={spread}
            variant={variant}
            photos={project.photos}
            width={size.w}
            height={size.h}
            zoom={zoom}
            interactive
            showBleed
            showSafe
            showGutter
            customGuides={guides}
            selectedElId={selectedElId}
            selectedPhotoId={selectedPhotoId}
            onSelect={selectElement}
            onMetrics={setMetrics}
          />
        </div>
      </div>
    </div>
  );
}

export function PreviewOverlay() {
  const store = useAlbumStore();
  const { project, previewOpen, setPreviewOpen, setActiveSpread } = store;
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 900, h: 600 });
  const [flipEnabled, setFlipEnabled] = useState(true);
  const [flipDir, setFlipDir] = useState<'next' | 'prev' | null>(null);

  useEffect(() => {
    if (!previewOpen || !ref.current) return;
    const ro = new ResizeObserver((es) => {
      const r = es[0]?.contentRect;
      if (r) setSize({ w: r.width, h: r.height });
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [previewOpen]);

  const go = (targetId: string, dir: 'next' | 'prev') => {
    if (flipEnabled) {
      setFlipDir(dir);
      setTimeout(() => {
        setActiveSpread(targetId);
        setFlipDir(null);
      }, 150);
    } else {
      setActiveSpread(targetId);
    }
  };

  useEffect(() => {
    if (!previewOpen || !project) return;
    const onKey = (e: KeyboardEvent) => {
      const idx = Math.max(0, project.spreads.findIndex((s) => s.id === store.activeSpreadId));
      if (e.key === 'Escape') setPreviewOpen(false);
      else if (e.key === 'ArrowRight' && idx < project.spreads.length - 1) go(project.spreads[idx + 1].id, 'next');
      else if (e.key === 'ArrowLeft' && idx > 0) go(project.spreads[idx - 1].id, 'prev');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, project, store.activeSpreadId, setPreviewOpen, flipEnabled]);

  if (!previewOpen || !project) return null;
  const idx = Math.max(0, project.spreads.findIndex((s) => s.id === store.activeSpreadId));
  const spread = project.spreads[idx];
  const variant = getActiveVariant(spread);

  return (
    <div className="fixed inset-0 z-[90] bg-neutral-950 flex flex-col">
      <div className="h-12 bg-panel border-b border-line px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <strong className="text-sm">{project.config.name}</strong>
          <span className="mono text-xs text-muted">Spread {idx + 1} / {project.spreads.length}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFlipEnabled(!flipEnabled)}
            className={`px-2.5 py-1 rounded border text-xs cursor-pointer ${flipEnabled ? 'bg-amber-500/15 border-amber-500/50 text-amber-300' : 'bg-elevated border-line text-muted'}`}
          >
            Page Turn: {flipEnabled ? 'ON' : 'OFF'}
          </button>
          <button disabled={idx <= 0} onClick={() => go(project.spreads[idx - 1].id, 'prev')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-elevated border border-line disabled:opacity-40 cursor-pointer"><ChevronLeft size={14} /> Prev</button>
          <button disabled={idx >= project.spreads.length - 1} onClick={() => go(project.spreads[idx + 1].id, 'next')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-elevated border border-line disabled:opacity-40 cursor-pointer">Next <ChevronRight size={14} /></button>
          <button onClick={() => setPreviewOpen(false)} className="inline-flex items-center gap-1 px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs cursor-pointer"><X size={13} /> Exit</button>
        </div>
      </div>
      <div
        ref={ref}
        className="flex-1 relative overflow-hidden"
        style={{ perspective: '1600px' }}
      >
        <div
          className="w-full h-full transition-transform duration-200 ease-out"
          style={{
            transform: flipDir === 'next' ? 'rotateY(-14deg) scale(0.97)' : flipDir === 'prev' ? 'rotateY(14deg) scale(0.97)' : 'rotateY(0deg) scale(1)',
            opacity: flipDir ? 0.65 : 1,
          }}
        >
          {spread && variant && (
            <SpreadCanvas config={project.config} spread={spread} variant={variant} photos={project.photos} width={size.w} height={size.h} padding={44} showBleed={false} showSafe={false} showGutter />
          )}
        </div>
      </div>
    </div>
  );
}
