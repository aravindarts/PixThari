import { BookmarkPlus, Copy, Database, FolderOpen, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { formatLength } from '../../shared/units';
import { PixThariLogo } from './PixThariLogo';
import type { ProjectSummary } from '../../shared/types';

export function Dashboard() {
  const {
    projects, openProject, duplicateProject,
    backupProject, setDemoModalMode, saveDemoAsPersonal, setModal,
  } = useAlbumStore();

  const personalProjects = projects.filter((p) => !p.isDemo);
  const demoProjects = projects.filter((p) => Boolean(p.isDemo));

  const totalPhotos = projects.reduce((s, p) => s + p.photoCount, 0);
  const hoursSaved = (projects.reduce((s, p) => s + p.hoursSavedSeconds, 0) / 3600).toFixed(1);

  const renderCard = (p: ProjectSummary) => {
    const size = `${formatLength(p.trimWidthMm, p.unit)} × ${formatLength(p.trimHeightMm, p.unit)}`;
    return (
      <article key={p.id} className="bg-panel border border-line rounded-xl overflow-hidden hover:border-accent transition group">
        <div onClick={() => openProject(p.id)} className="h-36 bg-canvas flex flex-col items-center justify-center px-4 text-center cursor-pointer relative">
          {p.isDemo && (
            <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[9px] font-semibold uppercase rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
              Demo
            </span>
          )}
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
          <div className="flex items-center justify-between gap-1">
            <button onClick={() => openProject(p.id)} className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">
              <FolderOpen size={12} /> Open
            </button>
            <div className="flex items-center gap-1">
              {p.isDemo && (
                <button onClick={() => saveDemoAsPersonal(p.id)} title="Save as Personal Album" className="p-1.5 rounded hover:bg-hover text-amber-400 hover:text-amber-300 cursor-pointer"><BookmarkPlus size={13} /></button>
              )}
              <button onClick={() => duplicateProject(p.id)} title="Duplicate" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Copy size={13} /></button>
              <button onClick={() => setModal({ kind: 'renameProject', projectId: p.id, projectName: p.name })} title="Rename" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Pencil size={13} /></button>
              <button onClick={() => backupProject(p.id)} title="SQLite Vacuum Backup" className="p-1.5 rounded hover:bg-hover text-muted hover:text-fg cursor-pointer"><Database size={13} /></button>
              <button onClick={() => setModal({ kind: 'confirmDeleteProject', projectId: p.id, projectName: p.name })} title="Delete" className="p-1.5 rounded hover:bg-red-500/15 text-muted hover:text-red-400 cursor-pointer"><Trash2 size={13} /></button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <main className="flex-1 overflow-y-auto px-8 py-8 max-w-6xl w-full mx-auto">
      <section className="rounded-xl border border-line bg-gradient-to-br from-amber-500/12 via-panel to-orange-500/6 p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6">
        <div className="flex items-center gap-5">
          <PixThariLogo size={68} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-0.5">PixThari <span className="text-accent font-medium text-lg">· Weave your memories.</span></h1>
            <div className="text-xs text-amber-300/85 mb-2">நினைவுகளை அழகாய் நெய்வோம்.</div>
            <p className="text-muted text-sm max-w-2xl leading-relaxed">
              A free, open-source professional photo album designer. Smart zero-crop layouts, 70 visual presets, creative masks &amp; effects, keyboard-first workflow, and print-ready JPEG / PNG / TIFF / PDF export — 100% offline.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button onClick={() => setDemoModalMode('create')} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo text-white font-semibold hover:bg-indigo-500 cursor-pointer">
            <Sparkles size={15} /> Try Demo
          </button>
          <button onClick={() => setModal({ kind: 'newProject' })} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-neutral-950 font-semibold hover:bg-amber-400 cursor-pointer">
            <Plus size={15} /> New Album
          </button>
          {projects.length > 0 && (
            <button onClick={() => openProject(projects[0].id)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-elevated border border-line hover:bg-hover font-semibold text-sm cursor-pointer">
              <FolderOpen size={15} /> Open Project
            </button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Local Projects', val: personalProjects.length },
          { label: 'Demo Albums', val: demoProjects.length },
          { label: 'Indexed Photos', val: totalPhotos },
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
          <div className="text-base font-medium mb-1">No local albums yet</div>
          <p className="text-muted text-xs mb-5">Try one of 6 curated CC0 / CC BY demo collections (150 verified photos) or create a blank album for your own photographs.</p>
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => setDemoModalMode('create')} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo text-white font-semibold hover:bg-indigo-500 cursor-pointer">
              <Sparkles size={14} /> Try Demo Collections
            </button>
            <button onClick={() => setModal({ kind: 'newProject' })} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-neutral-950 font-semibold hover:bg-amber-400 cursor-pointer">
              <Plus size={14} /> New Album
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-7">
          {personalProjects.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">Personal Albums ({personalProjects.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {personalProjects.map(renderCard)}
              </div>
            </section>
          )}
          {demoProjects.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Demo Albums ({demoProjects.length})</h2>
                <button
                  onClick={() => setDemoModalMode('create')}
                  className="text-xs text-accent hover:underline cursor-pointer"
                >
                  + Browse Sample Collections
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {demoProjects.map(renderCard)}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
