import { useEffect } from 'react';
import { getActiveSpread, getActiveVariant, useAlbumStore } from './store/useAlbumStore';
import { resolveVariantElements } from '../shared/layoutEngine';
import { TopBar } from './components/TopBar';
import { Dashboard } from './components/Dashboard';
import { SelectionView } from './components/SelectionView';
import { EditorView } from './components/EditorView';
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
  const { view, project, loadProjects } = useAlbumStore();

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
      {view === 'dashboard' || !project ? <Dashboard /> : view === 'selection' ? <SelectionView /> : <EditorView />}
      <WorkspaceOverlay />
      <PreviewOverlay />
      <Modals />
      <Toasts />
    </div>
  );
}
