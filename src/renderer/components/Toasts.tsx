import { useAlbumStore } from '../store/useAlbumStore';

export function Toasts() {
  const toasts = useAlbumStore((s) => s.toasts);
  const busy = useAlbumStore((s) => s.busyMessage);
  const prog = useAlbumStore((s) => s.busyProgress);

  const pct = prog && prog.total > 0 ? Math.min(100, Math.round((prog.current / prog.total) * 100)) : 0;

  return (
    <>
      {busy && (
        <div className="fixed inset-0 z-[150] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-panel border border-line-strong rounded-xl px-6 py-5 shadow-2xl w-full max-w-md flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-4 h-4 shrink-0 rounded-full border-2 border-accent border-t-transparent animate-spin" />
                <span className="text-sm font-medium truncate">{busy}</span>
              </div>
              {prog && prog.total > 0 && (
                <span className="mono text-xs font-semibold text-accent shrink-0">
                  {prog.current} / {prog.total}
                </span>
              )}
            </div>

            {prog && prog.total > 0 && (
              <>
                <div className="h-2.5 rounded-full bg-app border border-line overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-150 ease-out"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 text-[11px] text-muted">
                  <span className="truncate mono" title={prog.filename}>
                    {prog.filename || 'Preparing…'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 mono">
                    {prog.skipped > 0 && (
                      <span className="text-amber-400">{prog.skipped} skipped</span>
                    )}
                    <span className="text-fg font-semibold">{pct}%</span>
                  </div>
                </div>
                {prog.cancellable && (
                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => window.albumApi.cancelImport()}
                      className="px-3 py-1 rounded bg-elevated border border-line hover:bg-hover text-xs text-muted hover:text-fg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <div className="fixed bottom-5 right-5 z-[200] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2 rounded-lg text-xs border shadow-xl bg-elevated border-line-strong border-l-3 ${
              t.kind === 'ok' ? 'border-l-emerald-500' : t.kind === 'err' ? 'border-l-red-500' : 'border-l-accent'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}
