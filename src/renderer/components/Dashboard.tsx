import { Copy, Database, FolderOpen, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { formatLength } from '../../shared/units';
import { PixThariLogo } from './PixThariLogo';

export function Dashboard() {
  const {
    projects, openProject, duplicateProject,
    backupProject, createDemoProject, setModal,
  } = useAlbumStore();

  const totalPhotos = projects.reduce((s, p) => s + p.photoCount, 0);
  const totalSpreads = projects.reduce((s, p) => s + p.spreadCount, 0);
  const hoursSaved = (projects.reduce((s, p) => s + p.hoursSavedSeconds, 0) / 3600).toFixed(1);

  return (
    <main className="flex-1 overflow-y-auto px-8 py-8 max-w-6xl w-full mx-auto">
      <section className="rounded-xl border border-line bg-gradient-to-br from-amber-500/12 via-panel to-orange-500/6 p-7 flex items-center justify-between gap-6 mb-6">
        <div className="flex items-center gap-5">
          <PixThariLogo size={68} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-0.5">PixThari <span className="text-accent font-medium text-lg">· Weave your memories.</span></h1>
            <div className="text-xs text-amber-300/85 mb-2">நினைவுகளை அழகாய் நெய்வோம்.</div>
            <p className="text-muted text-sm max-w-2xl leading-relaxed">
              A free, open-source professional photo album designer. Smart zero-crop layouts, 56 visual presets, keyboard-first workflow, swipe photo culling, and print-ready JPEG / PNG / TIFF / PDF export — 100% offline.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button onClick={createDemoProject} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo text-white font-semibold hover:bg-indigo-500 cursor-pointer">
            <Sparkles size={15} /> Try Demo Wedding
          </button>
          <button onClick={() => setModal({ kind: 'newProject' })} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-neutral-950 font-semibold hover:bg-amber-400 cursor-pointer">
            <Plus size={15} /> New Project
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Local Projects', val: projects.length },
          { label: 'Indexed Photos', val: totalPhotos },
          { label: 'Designed Spreads', val: totalSpreads },
          { label: 'Est. Hours Saved', val: `${hoursSaved}h` },
        ].map((st) => (
          <div key={st.label} className="bg-panel border border-line rounded-lg px-4 py-3.5">
            <div className="text-[10px] uppercase tracking-wider text-dim font-semibold">{st.label}</div>
            <div className="text-2xl font-bold mono mt-1">{st.val}</div>
          </div>
        ))}
      </section>

      {projects.length === 0 ? (
        <div className="border border-dashed border-line-strong rounded-xl p-12 text-center">
          <div className="text-base font-medium mb-1">No local `.albumproj` albums yet</div>
          <p className="text-muted text-xs mb-5">Generate the 16-photo Tuscany wedding demo with Sharp or create a blank project for your own photos.</p>
          <button onClick={createDemoProject} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-neutral-950 font-semibold hover:bg-amber-400 cursor-pointer">
            <Sparkles size={14} /> Load Demo Wedding Album
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => {
            const size = `${formatLength(p.trimWidthMm, p.unit)} × ${formatLength(p.trimHeightMm, p.unit)}`;
            return (
              <article key={p.id} className="bg-panel border border-line rounded-xl overflow-hidden hover:border-accent transition group">
                <div onClick={() => openProject(p.id)} className="h-36 bg-canvas flex flex-col items-center justify-center px-4 text-center cursor-pointer">
                  <div className="font-serif text-lg group-hover:text-accent transition">{p.name}</div>
                  <div className="text-[11px] text-dim mono mt-1">{size} · {p.defaultDpi} DPI</div>
                </div>
                <div className="p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full border ${
                      p.status === 'exported' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
                      p.status === 'editing' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
                      'bg-elevated text-muted border-line'
                    }`}>{p.status}</span>
                    <span className="text-[11px] text-dim mono">{p.photoCount} photos · {p.spreadCount} spreads</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <button onClick={() => openProject(p.id)} className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">
                      <FolderOpen size={12} /> Open
                    </button>
                    <div className="flex items-center gap-1">
                      <button onClick={() => duplicateProject(p.id)} title="Duplicate" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Copy size={13} /></button>
                      <button onClick={() => setModal({ kind: 'renameProject', projectId: p.id, projectName: p.name })} title="Rename" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Pencil size={13} /></button>
                      <button onClick={() => backupProject(p.id)} title="SQLite Vacuum Backup" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Database size={13} /></button>
                      <button onClick={() => setModal({ kind: 'confirmDeleteProject', projectId: p.id, projectName: p.name })} title="Delete" className="p-1.5 rounded hover:bg-red-500/15 text-muted hover:text-red-400 cursor-pointer"><Trash2 size={13} /></button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
