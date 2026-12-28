import { ArrowLeft, Download, Eye, Grid2x2, Info, Keyboard, Moon, Plus, Redo2, ShieldCheck, Sparkles, Sun, Undo2 } from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { PixThariLogo } from './PixThariLogo';
import type { ProjectStatus, Unit } from '../../shared/types';

export function TopBar() {
  const {
    theme, toggleTheme, view, setView, project, closeProject, setModal,
    importPhotos, undo, redo, undoStack, redoStack, setPreviewOpen, mutate,
    setShortcutHelpOpen, setDemoModalMode, setAlbumHealthOpen, saveStatus, lastSaveError, retrySave,
  } = useAlbumStore();

  const btnBase = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  if (!project || view === 'dashboard') {
    return (
      <header className="h-12 shrink-0 bg-panel border-b border-line px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <PixThariLogo size={26} />
          <div className="flex items-baseline gap-2">
            <span className="font-bold text-sm tracking-tight">PixThari</span>
            <span className="text-[11px] text-muted hidden sm:inline">Weave your memories.</span>
          </div>
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-amber-500/12 text-amber-400 border border-amber-500/30">
            Open Source · Offline
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setModal({ kind: 'about' })} className={`${btnBase} hover:bg-hover text-muted`} title="About PixThari">
            <Info size={14} /> About
          </button>
          <button onClick={() => setDemoModalMode('create')} className={`${btnBase} bg-elevated border border-line hover:bg-hover`}>
            <Sparkles size={13} /> Try Demo
          </button>
          <button onClick={() => setModal({ kind: 'newProject' })} className={`${btnBase} bg-accent text-neutral-950 font-semibold hover:bg-amber-400`}>
            <Plus size={13} /> New Project
          </button>
          <button onClick={toggleTheme} className={`${btnBase} hover:bg-hover`} title="Toggle Theme">
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>
    );
  }

  return (
    <header className="h-12 shrink-0 bg-panel border-b border-line px-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <button onClick={closeProject} className={`${btnBase} hover:bg-hover text-muted`}>
          <ArrowLeft size={14} /> Projects
        </button>
        <PixThariLogo size={20} />
        <span className="font-semibold truncate max-w-[180px]">{project.config.name}</span>
        <button
          onClick={() => (saveStatus === 'failed' ? void retrySave() : undefined)}
          title={saveStatus === 'failed' ? `Save failed: ${lastSaveError || 'unknown'} — click to retry` : saveStatus === 'saving' ? 'Saving changes locally…' : 'All changes saved locally'}
          className={`px-2 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
            saveStatus === 'failed'
              ? 'bg-red-500/15 border-red-500/50 text-red-300 cursor-pointer hover:bg-red-500/25'
              : saveStatus === 'saving'
              ? 'bg-amber-500/12 border-amber-500/40 text-amber-300 cursor-default'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 cursor-default'
          }`}
        >
          {saveStatus === 'failed' ? 'Save Failed · Retry' : saveStatus === 'saving' ? 'Saving…' : 'Saved'}
        </button>
        <select
          value={project.config.status}
          onChange={(e) => mutate('Status', (d) => { d.config.status = e.target.value as ProjectStatus; })}
          className="bg-app border border-line rounded px-2 py-1 text-[11px] uppercase outline-none focus:border-accent"
        >
          {(['pending', 'selecting', 'editing', 'ready', 'exported'] as ProjectStatus[]).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="flex items-center bg-app border border-line rounded-md p-0.5 gap-0.5">
        <button
          onClick={() => setView('selection')}
          className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${view === 'selection' ? 'bg-elevated text-accent' : 'text-muted hover:text-fg'}`}
        >
          1. Select ({project.photos.length})
        </button>
        <button
          onClick={() => setView('editor')}
          className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${view === 'editor' ? 'bg-elevated text-accent' : 'text-muted hover:text-fg'}`}
        >
          2. Editor ({project.spreads.length})
        </button>
        <button
          onClick={() => setView('overview')}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition ${view === 'overview' ? 'bg-elevated text-accent' : 'text-muted hover:text-fg'}`}
        >
          <Grid2x2 size={12} /> 3. Overview
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <button onClick={importPhotos} className={`${btnBase} bg-elevated border border-line hover:bg-hover`}>
          <Plus size={13} /> Import
        </button>
        <button onClick={() => setDemoModalMode('import')} className={`${btnBase} bg-elevated border border-line hover:border-amber-500/50 text-amber-300`} title="Import Sample Photos">
          <Sparkles size={13} /> Samples
        </button>
        <button onClick={() => setModal({ kind: 'autoGen' })} className={`${btnBase} bg-indigo text-white hover:bg-indigo-500`}>
          <Sparkles size={13} /> Auto-Generate
        </button>
        <button onClick={undo} disabled={!undoStack.length} className={`${btnBase} hover:bg-hover`} title={undoStack.length ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}>
          <Undo2 size={14} />
        </button>
        <button onClick={redo} disabled={!redoStack.length} className={`${btnBase} hover:bg-hover`} title="Redo (Ctrl+Shift+Z / Ctrl+Y)">
          <Redo2 size={14} />
        </button>
        <select
          value={project.config.unit}
          onChange={(e) => mutate('Unit', (d) => { d.config.unit = e.target.value as Unit; })}
          className="bg-app border border-line rounded px-1.5 py-1 text-[11px] outline-none"
        >
          {(['in', 'cm', 'mm', 'px'] as Unit[]).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <button onClick={() => setAlbumHealthOpen(true)} className={`${btnBase} bg-elevated border border-line hover:border-emerald-500/50 text-emerald-300`} title="Review & Optimize Album (Read-Only Analysis)">
          <ShieldCheck size={13} /> Review
        </button>
        <button onClick={() => setShortcutHelpOpen(true)} className={`${btnBase} hover:bg-hover text-muted`} title="Keyboard Shortcuts (?)">
          <Keyboard size={14} />
        </button>
        <button onClick={() => setPreviewOpen(true)} className={`${btnBase} bg-elevated border border-line hover:bg-hover`}>
          <Eye size={13} /> Preview
        </button>
        <button onClick={() => setModal({ kind: 'export' })} className={`${btnBase} bg-accent text-neutral-950 font-semibold hover:bg-amber-400`}>
          <Download size={13} /> Export
        </button>
        <button onClick={toggleTheme} className={`${btnBase} hover:bg-hover`}>
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </header>
  );
}
