import { useEffect } from 'react';
import { getActiveSpread, getActiveVariant, useAlbumStore } from './store/useAlbumStore';
import { resolveVariantElements } from '../shared/layoutEngine';
import { TopBar } from './components/TopBar';
import { Dashboard } from './components/Dashboard';
import { SelectionView } from './components/SelectionView';
import { EditorView } from './components/EditorView';
import { OverviewView } from './components/OverviewView';
import { ShortcutHelpModal } from './components/ShortcutHelpModal';
import { AlbumHealthModal } from './components/AlbumHealthModal';
import { DemoModal } from './components/DemoModal';
import { PreviewOverlay, WorkspaceOverlay } from './components/Overlays';
import { Modals } from './components/Modals';
import { Toasts } from './components/Toasts';
import {
  PRESET_GRID_COLS,
  getPresetsForTab,
} from './components/LayoutPresetsDropdown';
import {
  altOnly,
  altShiftOnly,
  attachShortcutManager,
  ctrlOrMeta,
  isTextEditableTarget,
  matchDigit,
  matchLetter,
  noMod,
  shiftOnly,
  type ShortcutBinding,
  type ShortcutScope,
} from './utils/shortcutManager';

export default function App() {
  const { view, project, loadProjects, shortcutHelpOpen, setShortcutHelpOpen, albumHealthOpen, setAlbumHealthOpen, demoModalMode, setDemoModalMode, psdReport, setPsdReport } = useAlbumStore();

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // Receive Undo / Redo from custom Electron menu accelerator (prevents native menu hijack!)
  useEffect(() => {
    const unUndo = window.albumApi.onMenuUndo(() => {
      if (isTextEditableTarget(document.activeElement)) {
        document.execCommand('undo');
      } else {
        useAlbumStore.getState().undo();
      }
    });
    const unRedo = window.albumApi.onMenuRedo(() => {
      if (isTextEditableTarget(document.activeElement)) {
        document.execCommand('redo');
      } else {
        useAlbumStore.getState().redo();
      }
    });
    return () => {
      unUndo();
      unRedo();
    };
  }, []);

  // Single centralized, scoped keyboard shortcut manager
  useEffect(() => {
    const getScopes = (): ShortcutScope[] => {
      const s = useAlbumStore.getState();
      const scopes: ShortcutScope[] = ['global'];
      if (s.view === 'editor' && s.project && !s.modal && !s.previewOpen) {
        scopes.push('editor');
        if (s.presetsOpen) scopes.push('presets');
      }
      return scopes;
    };

    const getBindings = (): ShortcutBinding[] => {
      const bindings: ShortcutBinding[] = [
        // ─── Global ──────────────────────────────────────────────────────────
        {
          id: 'undo',
          scope: 'global',
          allowOnRange: true,
          description: 'Undo',
          match: (e) => ctrlOrMeta(e) && !e.shiftKey && matchLetter(e, 'z'),
          run: () => useAlbumStore.getState().undo(),
        },
        {
          id: 'redo',
          scope: 'global',
          allowOnRange: true,
          description: 'Redo',
          match: (e) => ctrlOrMeta(e) && ((e.shiftKey && matchLetter(e, 'z')) || (!e.shiftKey && matchLetter(e, 'y'))),
          run: () => useAlbumStore.getState().redo(),
        },
        {
          id: 'shortcut-help',
          scope: 'global',
          description: 'Toggle keyboard shortcut reference',
          match: (e) => (noMod(e) && e.key === '?') || (ctrlOrMeta(e) && e.key === '/'),
          run: () => {
            const s = useAlbumStore.getState();
            s.setShortcutHelpOpen(!s.shortcutHelpOpen);
          },
        },
        {
          id: 'preview-toggle',
          scope: 'global',
          description: 'Toggle preview overlay',
          match: (e) => ctrlOrMeta(e) && e.shiftKey && matchLetter(e, 'p'),
          run: () => {
            const s = useAlbumStore.getState();
            if (s.project) s.setPreviewOpen(!s.previewOpen);
          },
        },

        // ─── Presets Dropdown Open (highest priority) ────────────────────────
        {
          id: 'presets-close',
          scope: 'presets',
          description: 'Close Layout Presets',
          match: (e) => e.key === 'Escape',
          run: () => useAlbumStore.getState().setPresetsOpen(false),
        },
        {
          id: 'presets-enter',
          scope: 'presets',
          description: 'Apply focused layout preset',
          match: (e) => e.key === 'Enter' && noMod(e),
          run: () => {
            const s = useAlbumStore.getState();
            const list = getPresetsForTab(s.presetsTab);
            const idx = Math.min(s.presetsFocusIdx, Math.max(0, list.length - 1));
            const pick = list[idx];
            if (!pick) return false;
            s.applyLayoutPreset(pick, { silent: true });
            s.toast(`${pick.name} — ${idx + 1} of ${list.length} layouts`, 'ok');
            s.setPresetsOpen(false);
          },
        },
        {
          id: 'presets-arrows',
          scope: 'presets',
          description: 'Navigate preset grid',
          match: (e) => ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && noMod(e),
          run: (e) => {
            const s = useAlbumStore.getState();
            const list = getPresetsForTab(s.presetsTab);
            if (!list.length) return false;
            let delta = 0;
            if (e.key === 'ArrowRight') delta = 1;
            else if (e.key === 'ArrowLeft') delta = -1;
            else if (e.key === 'ArrowDown') delta = PRESET_GRID_COLS;
            else if (e.key === 'ArrowUp') delta = -PRESET_GRID_COLS;
            const nextIdx = (s.presetsFocusIdx + delta + list.length) % list.length;
            s.setPresetsFocusIdx(nextIdx);
          },
        },
        // 1–9 apply preset on current gallery page
        ...Array.from({ length: 9 }, (_, i) => i + 1).map(
          (digit): ShortcutBinding => ({
            id: `presets-apply-${digit}`,
            scope: 'presets',
            description: `Apply preset ${digit}`,
            match: (e) => noMod(e) && matchDigit(e, digit),
            run: () => {
              const s = useAlbumStore.getState();
              const list = getPresetsForTab(s.presetsTab);
              const idx = digit - 1;
              const pick = list[idx];
              if (!pick) return false;
              s.applyLayoutPreset(pick, { silent: true });
              s.toast(`${pick.name} — ${idx + 1} of ${list.length} layouts`, 'ok');
              s.setPresetsOpen(false);
            },
          })
        ),

        // ─── Active Album Editor ─────────────────────────────────────────────
        {
          id: 'presets-toggle',
          scope: 'editor',
          description: 'Toggle Layout Presets dropdown',
          match: (e) => noMod(e) && matchLetter(e, 'l'),
          run: () => useAlbumStore.getState().togglePresetsDropdown(),
        },
        {
          id: 'presets-match-spread',
          scope: 'editor',
          description: 'Filter layouts matching active spread photo count',
          match: (e) => shiftOnly(e) && matchLetter(e, 'l'),
          run: () => useAlbumStore.getState().openPresetsForActiveSpread(),
        },
        {
          id: 'presets-tab-all',
          scope: 'editor',
          description: 'Show all presets',
          match: (e) => altOnly(e) && matchDigit(e, 0),
          run: () => {
            const s = useAlbumStore.getState();
            s.setPresetsTab('all');
            s.setPresetsOpen(true);
          },
        },
        ...Array.from({ length: 8 }, (_, i) => i + 1).map(
          (digit): ShortcutBinding => ({
            id: `presets-tab-${digit}`,
            scope: 'editor',
            description: `Open ${digit === 8 ? '8+' : digit}-photo presets`,
            match: (e) => altOnly(e) && matchDigit(e, digit),
            run: () => {
              const s = useAlbumStore.getState();
              s.setPresetsTab(digit === 8 ? '8+' : String(digit));
              s.setPresetsOpen(true);
            },
          })
        ),
        {
          id: 'presets-cycle-next',
          scope: 'editor',
          description: 'Apply next preset with same photo count',
          match: (e) => noMod(e) && e.key === ']',
          run: () => useAlbumStore.getState().cyclePreset(1),
        },
        {
          id: 'presets-cycle-prev',
          scope: 'editor',
          description: 'Apply previous preset with same photo count',
          match: (e) => noMod(e) && e.key === '[',
          run: () => useAlbumStore.getState().cyclePreset(-1),
        },
        {
          id: 'layout-mirror-h',
          scope: 'editor',
          description: 'Mirror layout horizontally',
          match: (e) => altOnly(e) && matchLetter(e, 'r'),
          run: () => useAlbumStore.getState().mirrorActiveLayout('horizontal'),
        },
        {
          id: 'layout-mirror-v',
          scope: 'editor',
          description: 'Mirror layout vertically',
          match: (e) => altShiftOnly(e) && matchLetter(e, 'r'),
          run: () => useAlbumStore.getState().mirrorActiveLayout('vertical'),
        },
        {
          id: 'shuffle-layout',
          scope: 'editor',
          description: 'Shuffle reactive layout',
          match: (e) => noMod(e) && matchLetter(e, 'r'),
          run: () => useAlbumStore.getState().shuffleActiveSpread(),
        },
        {
          id: 'add-text',
          scope: 'editor',
          description: 'Add text box',
          match: (e) => noMod(e) && matchLetter(e, 't'),
          run: () => useAlbumStore.getState().addTextBox('title'),
        },
        {
          id: 'duplicate-el',
          scope: 'editor',
          description: 'Duplicate selected element',
          match: (e) => ctrlOrMeta(e) && !e.shiftKey && matchLetter(e, 'd'),
          run: () => useAlbumStore.getState().duplicateElement(),
        },
        {
          id: 'layer-forward',
          scope: 'editor',
          description: 'Bring layer forward',
          match: (e) => ctrlOrMeta(e) && !e.shiftKey && e.key === ']',
          run: () => {
            const s = useAlbumStore.getState();
            if (s.selectedElId) s.moveLayerZ(s.selectedElId, 'up');
          },
        },
        {
          id: 'layer-backward',
          scope: 'editor',
          description: 'Send layer backward',
          match: (e) => ctrlOrMeta(e) && !e.shiftKey && e.key === '[',
          run: () => {
            const s = useAlbumStore.getState();
            if (s.selectedElId) s.moveLayerZ(s.selectedElId, 'down');
          },
        },
        {
          id: 'copy-style',
          scope: 'editor',
          description: 'Copy photo style',
          match: (e) => ctrlOrMeta(e) && e.shiftKey && matchLetter(e, 'c'),
          run: () => useAlbumStore.getState().copyPhotoStyle(),
        },
        {
          id: 'paste-style',
          scope: 'editor',
          description: 'Paste photo style',
          match: (e) => ctrlOrMeta(e) && e.shiftKey && matchLetter(e, 'v'),
          run: () => useAlbumStore.getState().pastePhotoStyle(),
        },
        {
          id: 'spread-prev',
          scope: 'editor',
          description: 'Previous spread',
          match: (e) => noMod(e) && e.key === 'PageUp',
          run: () => {
            const s = useAlbumStore.getState();
            if (!s.project) return false;
            const i = s.project.spreads.findIndex((sp) => sp.id === s.activeSpreadId);
            if (i > 0) s.setActiveSpread(s.project.spreads[i - 1].id);
          },
        },
        {
          id: 'spread-next',
          scope: 'editor',
          description: 'Next spread',
          match: (e) => noMod(e) && e.key === 'PageDown',
          run: () => {
            const s = useAlbumStore.getState();
            if (!s.project) return false;
            const i = s.project.spreads.findIndex((sp) => sp.id === s.activeSpreadId);
            if (i >= 0 && i < s.project.spreads.length - 1) s.setActiveSpread(s.project.spreads[i + 1].id);
          },
        },
        {
          id: 'lock-spread',
          scope: 'editor',
          description: 'Lock / unlock active spread (moved off L to avoid conflict)',
          match: (e) => ctrlOrMeta(e) && e.shiftKey && matchLetter(e, 'l'),
          run: () => {
            const s = useAlbumStore.getState();
            if (s.activeSpreadId) s.toggleSpreadLock(s.activeSpreadId);
          },
        },
        {
          id: 'delete-selected',
          scope: 'editor',
          description: 'Clear preset photo, remove element, or delete empty spread',
          match: (e) => noMod(e) && (e.key === 'Delete' || e.key === 'Backspace'),
          run: () => {
            const s = useAlbumStore.getState();
            if (s.selectedElId || s.selectedPhotoId) {
              s.clearOrRemoveSelectedElement();
              return;
            }
            const sp = getActiveSpread(s);
            const v = getActiveVariant(sp);
            if (sp && !sp.isLocked && s.project && v) {
              const res = resolveVariantElements(s.project.config, v);
              if ((res.photos.length === 0 && res.texts.length === 0) || sp.kind === 'blank') {
                s.deleteSpread(sp.id);
              }
            }
          },
        },
      ];
      return bindings;
    };

    return attachShortcutManager(getScopes, getBindings);
  }, []);

  return (
    <div className="h-full w-full flex flex-col bg-app text-fg">
      <TopBar />
      {view === 'dashboard' || !project ? (
        <Dashboard />
      ) : view === 'selection' ? (
        <SelectionView />
      ) : view === 'overview' ? (
        <OverviewView />
      ) : (
        <EditorView />
      )}
      <WorkspaceOverlay />
      <PreviewOverlay />
      {shortcutHelpOpen && <ShortcutHelpModal onClose={() => setShortcutHelpOpen(false)} />}
      {albumHealthOpen && <AlbumHealthModal onClose={() => setAlbumHealthOpen(false)} />}
      {demoModalMode && <DemoModal mode={demoModalMode} onClose={() => setDemoModalMode(null)} />}
      {psdReport && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setPsdReport(null)}>
          <div className="w-full max-w-lg bg-panel border border-line rounded-xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold">PSD Import Compatibility Report — {psdReport.filename}</h3>
            <div className="text-xs text-muted space-y-1">
              <div>Canvas: <strong className="text-fg">{psdReport.widthPx} × {psdReport.heightPx} px</strong></div>
              <div>Imported layers: <strong className="text-emerald-400">{psdReport.importedLayers}</strong></div>
              {psdReport.rasterizedFallbackUsed && (
                <div className="text-amber-400">Used flattened composite raster fallback.</div>
              )}
            </div>
            {psdReport.unsupportedFeatures.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-1">
                <div className="font-semibold">Unsupported PSD Features:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {psdReport.unsupportedFeatures.map((u) => <li key={u}>{u}</li>)}
                </ul>
              </div>
            )}
            {psdReport.warnings.length > 0 && (
              <div className="max-h-36 overflow-auto p-2.5 rounded-lg bg-app border border-line text-[11px] text-muted space-y-1">
                {psdReport.warnings.map((w, i) => <div key={i}>• {w}</div>)}
              </div>
            )}
            <div className="flex justify-end">
              <button onClick={() => setPsdReport(null)} className="px-3 py-1.5 rounded-md bg-accent text-neutral-950 text-xs font-semibold cursor-pointer">Done</button>
            </div>
          </div>
        </div>
      )}
      <Modals />
      <Toasts />
    </div>
  );
}
