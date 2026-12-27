import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type { DemoCollectionStatus, DemoManifest, DemoMode, DemoProgressEvent } from '../../shared/demoTypes';
import { useAlbumStore } from '../store/useAlbumStore';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DemoModal({
  mode,
  onClose,
}: {
  mode: 'create' | 'import';
  onClose: () => void;
}) {
  const { project, openDemoState, mergeImportedPhotos, loadProjects, toast } = useAlbumStore();
  const [manifest, setManifest] = useState<DemoManifest | null>(null);
  const [statuses, setStatuses] = useState<DemoCollectionStatus[]>([]);
  const [demoMode, setDemoMode] = useState<DemoMode>('ready_made');
  const [selectedId, setSelectedId] = useState<string>('indian-wedding');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<DemoProgressEvent | null>(null);

  const refreshManifest = async () => {
    const res = await window.albumApi.getDemoManifest();
    setManifest(res.manifest);
    setStatuses(res.statuses);
  };

  useEffect(() => {
    refreshManifest().catch((err) => setError(String(err)));
    return window.albumApi.onDemoProgress((ev) => setProgress(ev));
  }, []);

  const statusMap = new Map(statuses.map((s) => [s.id, s]));
  const totalCachedBytes = statuses.reduce((s, x) => s + x.cachedBytes, 0);

  const runAction = async (colId: string) => {
    setSelectedId(colId);
    setError(null);
    setBusy(true);
    setProgress({
      collectionId: colId,
      phase: 'downloading',
      current: 0,
      total: manifest?.collections.find((c) => c.id === colId)?.photoCount || 0,
      bytesDownloaded: 0,
      totalBytes: manifest?.collections.find((c) => c.id === colId)?.estimatedSizeBytes || 0,
      speedBps: 0,
      message: 'Preparing sample collection…',
    });

    try {
      if (mode === 'import' && project) {
        const res = await window.albumApi.importDemoIntoProject({ projectId: project.id, collectionId: colId });
        mergeImportedPhotos(res.added);
        toast(`Imported ${res.added.length} sample photo(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}`, 'ok');
        await refreshManifest();
        onClose();
      } else {
        const res = await window.albumApi.startDemo({ collectionId: colId, mode: demoMode });
        openDemoState(res.state);
        await loadProjects();
        toast(
          demoMode === 'ready_made'
            ? `Opened ready-made demo album (${res.state.spreads.length} spreads)`
            : `Imported ${res.state.photos.length} sample photos into Explore Editor`,
          'ok'
        );
        onClose();
      }
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      if (msg.toLowerCase().includes('cancel')) {
        toast('Demo download cancelled', 'info');
      } else {
        setError(msg);
      }
      await refreshManifest();
    } finally {
      setBusy(false);
    }
  };

  const handleClearCache = async () => {
    const res = await window.albumApi.clearDemoCache();
    setStatuses(res.statuses);
    toast(`Cleared ${formatBytes(res.freedBytes)} of cached demo photos`, 'ok');
  };

  const handleResetDemo = async () => {
    const res = await window.albumApi.resetDemoProjects();
    await loadProjects();
    toast(res.removed ? `Removed ${res.removed} demo project(s)` : 'No demo projects to reset', 'info');
  };

  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={() => { if (!busy) onClose(); }}>
      <div
        className="w-full max-w-5xl max-h-[88vh] bg-panel border border-line rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles size={18} className="text-accent" />
            <div>
              <h2 className="text-base font-bold">
                {mode === 'import' ? 'Import Sample Photos' : 'Try Demo — Choose a Sample Collection'}
              </h2>
              <p className="text-[11px] text-muted">
                Curated high-resolution CC0 / Public Domain / CC BY photos from Wikimedia Commons · cached locally for offline reuse.
              </p>
            </div>
          </div>
          <button onClick={() => { if (!busy) onClose(); }} disabled={busy} className="p-1.5 rounded hover:bg-hover disabled:opacity-40 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        {/* Mode Selector (for Try Demo) */}
        {mode === 'create' && (
          <div className="px-5 py-2.5 bg-app/50 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setDemoMode('ready_made')}
                disabled={busy}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition ${
                  demoMode === 'ready_made'
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                    : 'bg-panel border-line text-muted hover:text-fg'
                }`}
              >
                Ready-made Demo Album (9 styled spreads)
              </button>
              <button
                onClick={() => setDemoMode('explore')}
                disabled={busy}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition ${
                  demoMode === 'explore'
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                    : 'bg-panel border-line text-muted hover:text-fg'
                }`}
              >
                Explore Editor (blank album + photos)
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-muted flex items-center gap-1">
                <HardDrive size={12} /> Cache: <strong className="text-fg mono">{formatBytes(totalCachedBytes)}</strong>
              </span>
              <button
                onClick={handleClearCache}
                disabled={busy || totalCachedBytes === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-elevated border border-line hover:bg-hover disabled:opacity-40 cursor-pointer"
                title="Clear downloaded demo photo cache"
              >
                <Trash2 size={11} /> Clear Cache
              </button>
              <button
                onClick={handleResetDemo}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-elevated border border-line hover:border-red-500/50 text-muted hover:text-red-300 cursor-pointer"
                title="Delete demo projects only (personal albums untouched)"
              >
                <RotateCcw size={11} /> Reset Demo
              </button>
            </div>
          </div>
        )}

        {/* Collections Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {!manifest ? (
            <div className="col-span-full text-center text-sm text-muted py-12">Loading demo manifest…</div>
          ) : (
            manifest.collections.map((col) => {
              const st = statusMap.get(col.id);
              const isCached = Boolean(st?.isCached);
              const partial = st && st.cachedCount > 0 && !st.isCached;
              const landscapeCount = col.photos.filter((p) => p.orientation === 'landscape').length;
              const portraitCount = col.photoCount - landscapeCount;
              const isSelected = selectedId === col.id;

              return (
                <article
                  key={col.id}
                  onClick={() => { if (!busy) setSelectedId(col.id); }}
                  className={`rounded-xl border overflow-hidden flex flex-col bg-app transition cursor-pointer ${
                    isSelected ? 'border-accent ring-1 ring-accent/50' : 'border-line hover:border-line-strong'
                  }`}
                >
                  <div className="relative h-36 bg-canvas overflow-hidden">
                    <img
                      src={col.coverUrl}
                      alt={col.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                    <span className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 backdrop-blur ${
                      isCached
                        ? 'bg-emerald-500/85 text-neutral-950'
                        : partial
                        ? 'bg-amber-500/85 text-neutral-950'
                        : 'bg-black/65 text-neutral-100 border border-white/15'
                    }`}>
                      {isCached ? <><CheckCircle2 size={10} /> Cached (Offline Ready)</> : partial ? `${st?.cachedCount}/${col.photoCount} cached` : 'Download'}
                    </span>
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between text-white">
                      <h3 className="font-semibold text-sm drop-shadow">{col.name}</h3>
                      <span className="text-[10px] mono bg-black/55 px-1.5 py-0.5 rounded">
                        {col.photoCount} photos
                      </span>
                    </div>
                  </div>

                  <div className="p-3 flex-1 flex flex-col gap-2">
                    <p className="text-[11px] text-muted leading-relaxed flex-1">{col.description}</p>
                    <div className="flex items-center justify-between text-[10px] text-dim mono">
                      <span>{landscapeCount}L / {portraitCount}P · ~{formatBytes(col.estimatedSizeBytes)}</span>
                      <span>CC0 / CC BY</span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        runAction(col.id);
                      }}
                      disabled={busy}
                      className={`mt-1 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-45 ${
                        isSelected
                          ? 'bg-accent text-neutral-950 hover:bg-amber-400'
                          : 'bg-elevated border border-line hover:border-accent text-fg'
                      }`}
                    >
                      <Download size={12} />
                      {mode === 'import'
                        ? isCached ? 'Import Cached Photos' : 'Download & Import'
                        : isCached ? 'Open Demo Album' : 'Download & Try Demo'}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Footer Progress / Offline Error */}
        <div className="px-5 py-3 border-t border-line bg-app/70 flex flex-col gap-2">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/50 text-red-200 text-xs flex items-center justify-between gap-3">
              <span className="flex items-center gap-2"><WifiOff size={14} /> {error}</span>
              <button
                onClick={() => runAction(selectedId)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500 text-white font-semibold cursor-pointer shrink-0"
              >
                <RefreshCw size={11} /> Retry
              </button>
            </div>
          )}

          {busy && progress ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="truncate text-fg font-medium">{progress.message}</span>
                <div className="flex items-center gap-3 shrink-0 mono text-[11px] text-muted">
                  <span>{progress.current} / {progress.total}</span>
                  {progress.speedBps > 0 && <span>{formatBytes(progress.speedBps)}/s</span>}
                  <button
                    onClick={() => window.albumApi.cancelDemoDownload()}
                    className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-sans font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <div className="h-2 rounded-full bg-panel border border-line overflow-hidden">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-dim">
              <span>Full attribution &amp; licenses documented in <code className="text-muted">DEMO_ASSETS_LICENSES.md</code>. Demo projects are stored separately from personal albums.</span>
              <button onClick={onClose} className="px-3 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs text-fg cursor-pointer">
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
