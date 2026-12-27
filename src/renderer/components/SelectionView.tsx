import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, ScanSearch, Sparkles, Star, X } from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { clamp } from '../../shared/units';
import type { PhotoRecord, PhotoStatus } from '../../shared/types';

function suggestChapters(photos: PhotoRecord[], gapMinutes = 35) {
  const dated = photos
    .filter((p) => p.capturedAt)
    .sort((a, b) => Date.parse(a.capturedAt!) - Date.parse(b.capturedAt!));
  if (!dated.length) return [];
  const groups: PhotoRecord[][] = [[dated[0]]];
  for (let i = 1; i < dated.length; i++) {
    const dtMin = (Date.parse(dated[i].capturedAt!) - Date.parse(dated[i - 1].capturedAt!)) / 60000;
    if (dtMin >= gapMinutes) groups.push([dated[i]]);
    else groups[groups.length - 1].push(dated[i]);
  }
  const names = ['Preparation', 'First Look', 'Ceremony', 'Portraits', 'Cocktail Hour', 'Reception', 'After Party'];
  return groups.map((g, i) => ({ name: names[i] || `Section ${i + 1}`, photoIds: g.map((p) => p.id) }));
}

export function SelectionView() {
  const { project, importPhotos, setDemoModalMode, updatePhoto, scanDuplicates, applySuggestedChapters, setModal } = useAlbumStore();
  const [mode, setMode] = useState<'swipe' | 'grid'>('swipe');
  const [filter, setFilter] = useState<'all' | 'unreviewed' | 'favorite' | 'keep' | 'reject' | 'blurry' | 'duplicates'>('all');
  const [sortKey, setSortKey] = useState<'capturedAt' | 'mtimeMs' | 'rating' | 'filename' | 'blurScore' | 'aspectRatio'>('capturedAt');
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(120);

  const list = useMemo(() => {
    if (!project) return [];
    let rows = project.photos.slice();
    if (filter === 'unreviewed') rows = rows.filter((p) => p.status === 'unreviewed');
    else if (filter === 'favorite') rows = rows.filter((p) => p.status === 'favorite');
    else if (filter === 'keep') rows = rows.filter((p) => p.status === 'keep' || p.status === 'favorite');
    else if (filter === 'reject') rows = rows.filter((p) => p.status === 'reject');
    else if (filter === 'blurry') rows = rows.filter((p) => (p.blurScore ?? 100) < 60);
    else if (filter === 'duplicates') rows = rows.filter((p) => Boolean(p.duplicateGroup));

    rows.sort((a, b) => {
      if (sortKey === 'rating' || sortKey === 'aspectRatio') return (b[sortKey] || 0) - (a[sortKey] || 0);
      if (sortKey === 'blurScore') return (a.blurScore ?? 0) - (b.blurScore ?? 0);
      if (sortKey === 'mtimeMs') return (a.mtimeMs || 0) - (b.mtimeMs || 0);
      return String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
    });
    return rows;
  }, [project, filter, sortKey]);

  const current = list[clamp(index, 0, Math.max(0, list.length - 1))];

  useEffect(() => {
    if ((mode !== 'swipe' && !lightboxOpen) || !current) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape' && lightboxOpen) {
        setLightboxOpen(false);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex((i) => Math.min(list.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        updatePhoto(current.id, { status: 'keep' });
        setIndex((i) => Math.min(list.length - 1, i + 1));
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        updatePhoto(current.id, { status: 'reject' });
        setIndex((i) => Math.min(list.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updatePhoto(current.id, { status: 'favorite' });
        setIndex((i) => Math.min(list.length - 1, i + 1));
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        updatePhoto(current.id, { rating: Number(e.key) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, lightboxOpen, current, list.length, updatePhoto]);

  if (!project) return null;
  const favCount = project.photos.filter((p) => p.status === 'favorite').length;
  const keepCount = project.photos.filter((p) => p.status === 'keep').length;
  const dupCount = project.photos.filter((p) => p.duplicateGroup).length;
  const blurCount = project.photos.filter((p) => (p.blurScore ?? 100) < 60).length;

  const triage = (status: PhotoStatus) => {
    if (!current) return;
    updatePhoto(current.id, { status });
    if (index < list.length - 1) setIndex(index + 1);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-4 py-2 bg-panel border-b border-line flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="flex bg-app border border-line rounded-md p-0.5 gap-0.5">
            {(['swipe', 'grid'] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${mode === m ? 'bg-elevated text-accent' : 'text-muted'}`}>
                {m === 'swipe' ? 'Swipe Triage' : 'Grid View'}
              </button>
            ))}
          </div>
          <select value={filter} onChange={(e) => { setFilter(e.target.value as typeof filter); setIndex(0); }} className="bg-app border border-line rounded px-2 py-1 text-xs outline-none">
            <option value="all">All ({project.photos.length})</option>
            <option value="unreviewed">Unreviewed</option>
            <option value="favorite">Favorites ({favCount})</option>
            <option value="keep">Shortlisted ({favCount + keepCount})</option>
            <option value="reject">Rejected</option>
            <option value="blurry">Soft/Blurry ({blurCount})</option>
            <option value="duplicates">Duplicates ({dupCount})</option>
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as typeof sortKey)} className="bg-app border border-line rounded px-2 py-1 text-xs outline-none">
            <option value="capturedAt">Sort: Date Taken (EXIF)</option>
            <option value="mtimeMs">Sort: File Date</option>
            <option value="rating">Sort: Star Rating</option>
            <option value="filename">Sort: Filename</option>
            <option value="blurScore">Sort: Sharpness</option>
            <option value="aspectRatio">Sort: Aspect Ratio</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={scanDuplicates} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">
            <ScanSearch size={13} /> Scan Duplicates
          </button>
          <button
            onClick={() => {
              const groups = suggestChapters(project.photos, 35);
              if (groups.length) applySuggestedChapters(groups);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer"
          >
            <Sparkles size={13} /> Suggest Chapters
          </button>
          <button onClick={() => setDemoModalMode('import')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-elevated border border-amber-500/40 text-amber-300 hover:bg-hover text-xs cursor-pointer">
            <Sparkles size={13} /> Import Sample Photos
          </button>
          <button onClick={importPhotos} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">
            <Plus size={13} /> Import
          </button>
          <button onClick={() => setModal({ kind: 'autoGen' })} className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">
            Build Album →
          </button>
        </div>
      </div>

      {!list.length ? (
        <div className="flex-1 bg-canvas flex flex-col items-center justify-center p-8 text-center">
          <div className="border border-dashed border-line-strong rounded-xl p-10">
            <p className="text-muted mb-4">No photos match this filter.</p>
            <button onClick={importPhotos} className="px-4 py-2 rounded-lg bg-accent text-neutral-950 font-semibold cursor-pointer">Import Wedding Photos</button>
          </div>
        </div>
      ) : mode === 'swipe' && current ? (
        <div className="flex-1 min-h-0 bg-canvas flex flex-col items-center justify-center gap-3 p-4">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="mono text-muted">{index + 1} / {list.length}</span>
            <strong className="text-fg">{current.filename}</strong>
            <span className={`px-2 py-0.5 text-[10px] uppercase font-semibold rounded-full border ${
              current.status === 'favorite' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
              current.status === 'keep' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
              current.status === 'reject' ? 'bg-red-500/15 text-red-400 border-red-500/30' :
              'bg-elevated text-muted border-line'
            }`}>{current.status}</span>
            {current.duplicateGroup && <span className="px-2 py-0.5 text-[10px] uppercase rounded-full bg-red-500/20 text-red-400">{current.duplicateGroup}</span>}
            {(current.blurScore ?? 100) < 60 && <span className="px-2 py-0.5 text-[10px] uppercase rounded-full bg-amber-500/20 text-amber-400">Soft ({current.blurScore})</span>}
          </div>

          <div className="flex-1 min-h-0 max-w-[82vw] flex items-center justify-center rounded-xl overflow-hidden border border-line-strong bg-black shadow-2xl">
            <img src={current.previewUrl} alt={current.filename} className="max-h-full max-w-full object-contain" />
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-center">
            <button onClick={() => setIndex(Math.max(0, index - 1))} title="Previous (←)" className="px-2.5 py-1.5 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer"><ChevronLeft size={14} /></button>
            <button onClick={() => triage('reject')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-elevated border border-red-500/40 text-red-400 hover:bg-red-500/15 text-xs font-medium cursor-pointer"><X size={13} /> Reject (X)</button>
            <button onClick={() => triage('keep')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-elevated border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/15 text-xs font-medium cursor-pointer"><Check size={13} /> Keep (Space)</button>
            <button onClick={() => triage('favorite')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-accent text-neutral-950 hover:bg-amber-400 text-xs font-semibold cursor-pointer"><Star size={13} /> Favorite (↑)</button>
            <button onClick={() => setIndex(Math.min(list.length - 1, index + 1))} title="Next (→)" className="px-2.5 py-1.5 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer"><ChevronRight size={14} /></button>

            <div className="flex items-center gap-0.5 ml-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => updatePhoto(current.id, { rating: n })} className={`p-0.5 cursor-pointer ${current.rating >= n ? 'text-amber-400' : 'text-dim'}`}>
                  <Star size={14} fill={current.rating >= n ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>

            <select
              value={current.chapterId || ''}
              onChange={(e) => updatePhoto(current.id, { chapterId: e.target.value || null })}
              className="bg-panel border border-line rounded px-2 py-1 text-xs outline-none ml-1"
            >
              {project.chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="text-[11px] text-dim mono">
            {current.widthPx}×{current.heightPx} px · {current.capturedAt?.replace('T', ' ').slice(0, 19) || 'No EXIF date'} · Sharpness {current.blurScore ?? '—'}
          </div>
        </div>
      ) : (
        <div
          className="flex-1 overflow-y-auto bg-canvas p-4 grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] auto-rows-max gap-3"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 420 && visibleCount < list.length) {
              setVisibleCount((c) => Math.min(list.length, c + 120));
            }
          }}
        >
          {list.slice(0, visibleCount).map((p, idx) => {
            const ch = project.chapters.find((c) => c.id === p.chapterId);
            return (
              <div
                key={p.id}
                className={`bg-panel rounded-lg overflow-hidden border-2 flex flex-col shrink-0 ${
                  p.status === 'favorite' ? 'border-accent' : p.status === 'keep' ? 'border-emerald-500' : p.status === 'reject' ? 'border-red-500/60 opacity-55' : 'border-line'
                }`}
              >
                <div
                  onClick={() => { setIndex(idx); setLightboxOpen(true); }}
                  title="Click to preview full photo"
                  className="aspect-[4/3] w-full shrink-0 bg-canvas relative overflow-hidden cursor-zoom-in group"
                >
                  <img src={p.thumbUrl} alt={p.filename} className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-150" loading="lazy" />
                  {p.duplicateGroup && <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] rounded bg-red-600/90 text-white font-semibold">{p.duplicateGroup}</span>}
                  {(p.blurScore ?? 100) < 60 && <span className="absolute top-1 right-1 px-1.5 py-0.5 text-[9px] rounded bg-amber-500 text-neutral-950 font-semibold">Soft</span>}
                </div>
                <div className="p-2 flex flex-col gap-1.5 text-[11px]">
                  <div className="font-medium truncate">{p.filename}</div>
                  <div className="flex items-center justify-between text-dim">
                    <span className="text-amber-400">{p.rating ? '★'.repeat(p.rating) : '—'}</span>
                    {ch && <span style={{ color: ch.colorHex }}>{ch.name}</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button onClick={() => updatePhoto(p.id, { status: 'reject' })} className={`py-0.5 rounded text-[11px] border cursor-pointer ${p.status === 'reject' ? 'border-red-500 text-red-400 bg-red-500/15' : 'border-line bg-elevated'}`}>✕</button>
                    <button onClick={() => updatePhoto(p.id, { status: 'keep' })} className={`py-0.5 rounded text-[11px] border cursor-pointer ${p.status === 'keep' ? 'border-emerald-500 text-emerald-400 bg-emerald-500/15' : 'border-line bg-elevated'}`}>✓</button>
                    <button onClick={() => updatePhoto(p.id, { status: 'favorite' })} className={`py-0.5 rounded text-[11px] border cursor-pointer ${p.status === 'favorite' ? 'border-accent bg-accent text-neutral-950 font-bold' : 'border-line bg-elevated'}`}>★</button>
                  </div>
                </div>
              </div>
            );
          })}
          {visibleCount < list.length && (
            <div className="col-span-full py-4 text-center">
              <button
                onClick={() => setVisibleCount((c) => Math.min(list.length, c + 160))}
                className="px-4 py-1.5 rounded-lg bg-elevated border border-line hover:border-accent text-xs cursor-pointer"
              >
                Showing {visibleCount} of {list.length} photos — Load More
              </button>
            </div>
          )}
        </div>
      )}

      {/* Full-screen Lightbox Preview from Grid View */}
      {lightboxOpen && current && (
        <div
          className="fixed inset-0 z-[110] bg-black/92 backdrop-blur-xs flex flex-col p-5 gap-3"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="flex items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2.5 text-xs">
              <span className="mono text-muted">{index + 1} / {list.length}</span>
              <strong className="text-fg">{current.filename}</strong>
              <span className={`px-2 py-0.5 text-[10px] uppercase font-semibold rounded-full border ${
                current.status === 'favorite' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
                current.status === 'keep' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
                current.status === 'reject' ? 'bg-red-500/15 text-red-400 border-red-500/30' :
                'bg-elevated text-muted border-line'
              }`}>{current.status}</span>
            </div>
            <button onClick={() => setLightboxOpen(false)} className="px-3 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">
              Close (Esc)
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setIndex(Math.max(0, index - 1))}
              disabled={index <= 0}
              className="absolute left-2 p-2.5 rounded-full bg-panel/80 border border-line hover:bg-hover disabled:opacity-30 cursor-pointer"
              title="Previous (←)"
            >
              <ChevronLeft size={20} />
            </button>
            <img src={current.previewUrl} alt={current.filename} className="max-h-full max-w-[86vw] object-contain rounded-lg shadow-2xl" />
            <button
              onClick={() => setIndex(Math.min(list.length - 1, index + 1))}
              disabled={index >= list.length - 1}
              className="absolute right-2 p-2.5 rounded-full bg-panel/80 border border-line hover:bg-hover disabled:opacity-30 cursor-pointer"
              title="Next (→)"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => triage('reject')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-elevated border border-red-500/40 text-red-400 hover:bg-red-500/15 text-xs font-medium cursor-pointer"><X size={13} /> Reject (X)</button>
            <button onClick={() => triage('keep')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-elevated border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/15 text-xs font-medium cursor-pointer"><Check size={13} /> Keep (Space)</button>
            <button onClick={() => triage('favorite')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-accent text-neutral-950 hover:bg-amber-400 text-xs font-semibold cursor-pointer"><Star size={13} /> Favorite (↑)</button>
            <div className="flex items-center gap-0.5 ml-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => updatePhoto(current.id, { rating: n })} className={`p-0.5 cursor-pointer ${current.rating >= n ? 'text-amber-400' : 'text-dim'}`}>
                  <Star size={14} fill={current.rating >= n ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            <span className="text-[11px] text-dim mono ml-2">
              {current.widthPx}×{current.heightPx} px · Sharpness {current.blurScore ?? '—'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
