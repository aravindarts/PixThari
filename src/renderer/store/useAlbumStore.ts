import { create } from 'zustand';
import type {
  BackgroundSpec,
  CustomPresetRecord,
  DecorationElement,
  DropZone,
  EditorMode,
  FreePhotoElement,
  LayoutPreset,
  MaskShape,
  PhotoEffectKind,
  PhotoRecord,
  ProjectState,
  ProjectSummary,
  PsdImportReport,
  SavedStylePayload,
  SavedStyleRecord,
  ShapeElement,
  ShapeKind,
  SpreadRecord,
  SpreadVariant,
  StyleMode,
  TextElement,
} from '../../shared/types';
import { CHAPTER_COLORS, TEXT_PRESETS, clamp, makeId } from '../../shared/units';
import {
  allocateChapterSpreads,
  collectLeafIds,
  getPlacedPhotoIds,
  getSpreadContentBoxes,
  insertLeafNear,
  partitionChapterPhotos,
  removeLeaf,
  replaceLeaf,
  resolveVariantElements,
  scoreLayout,
  selectBestLayout,
  solveTree,
  swapLeaves,
  treeArchetype,
} from '../../shared/layoutEngine';
import { LAYOUT_PRESETS, PRESET_TABS, computePresetFramesMm, createPresetFromFrames, getPresetById } from '../../shared/layoutPresets';
import { selectBestSmartLayout, type LayoutDensity, type LayoutStylePreference } from '../../shared/smartLayoutEngine';
import { findSafeInsertionRect } from '../../shared/layoutQuality';
import { BUILTIN_THEMES, type AlbumTheme } from '../../shared/themes';
import type { TypographyPreset } from '../../shared/typography';
import { DECORATION_ASSETS } from '../../shared/decorations';
import { PHOTO_EFFECT_PRESETS } from '../../shared/photoEffects';

export type AppView = 'dashboard' | 'selection' | 'editor' | 'overview';
export type LeftTab = 'chapters' | 'photos';
export type RightTab = 'style' | 'element' | 'layers' | 'versions';
export type PoolFilter = 'unused' | 'used' | 'all';
export type ToastItem = { id: string; message: string; kind: 'info' | 'ok' | 'err' };
export type ModalState =
  | null
  | { kind: 'newProject' }
  | { kind: 'autoGen' }
  | { kind: 'export' }
  | { kind: 'about' }
  | { kind: 'confirmDeleteProject'; projectId: string; projectName: string }
  | { kind: 'renameProject'; projectId: string; projectName: string }
  | { kind: 'confirmDeleteSpread'; spreadId: string; spreadLabel: string }
  | { kind: 'addChapter' };

interface HistoryEntry {
  label: string;
  before: string;
  after: string;
  coalesceKey?: string;
  ts: number;
}

interface AlbumStoreState {
  theme: 'dark' | 'light';
  view: AppView;
  projects: ProjectSummary[];
  project: ProjectState | null;
  activeSpreadId: string | null;
  activeChapterFilter: string | null;
  leftTab: LeftTab;
  rightTab: RightTab;
  poolFilter: PoolFilter;
  selectedElId: string | null;
  selectedPhotoId: string | null;
  showBleed: boolean;
  showSafe: boolean;
  showGutter: boolean;
  showMargins: boolean;
  showGrid: boolean;
  snapEnabled: boolean;
  pageViewMode: 'spread' | 'left' | 'right';
  canvasZoom: number;
  shortcutHelpOpen: boolean;
  albumHealthOpen: boolean;
  demoModalMode: null | 'create' | 'import';
  psdReport: PsdImportReport | null;
  copiedStyle: SavedStylePayload | null;
  saveStatus: 'saved' | 'saving' | 'failed';
  lastSaveError: string | null;
  lastSaveRevision: number;
  retrySave: () => Promise<void>;
  workspaceOpen: boolean;
  previewOpen: boolean;
  presetsOpen: boolean;
  presetsTab: string;
  presetsFocusIdx: number;
  presetsPage: number;
  modal: ModalState;
  toasts: ToastItem[];
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  busyMessage: string | null;
  busyProgress: { current: number; total: number; filename: string; skipped: number; cancellable: boolean } | null;

  toast: (message: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
  toggleTheme: () => void;
  setView: (view: AppView) => void;
  setLeftTab: (tab: LeftTab) => void;
  setRightTab: (tab: RightTab) => void;
  setPoolFilter: (f: PoolFilter) => void;
  setActiveChapterFilter: (id: string | null) => void;
  setActiveSpread: (id: string | null) => void;
  selectElement: (elId: string | null, photoId?: string | null) => void;
  toggleGuide: (kind: 'bleed' | 'safe' | 'gutter' | 'margins' | 'grid') => void;
  setSnapEnabled: (enabled: boolean) => void;
  setPageViewMode: (mode: 'spread' | 'left' | 'right') => void;
  setCanvasZoom: (zoom: number) => void;
  setShortcutHelpOpen: (open: boolean) => void;
  setAlbumHealthOpen: (open: boolean) => void;
  setDemoModalMode: (mode: null | 'create' | 'import') => void;
  setPsdReport: (r: PsdImportReport | null) => void;
  openDemoState: (state: ProjectState) => void;
  mergeImportedPhotos: (photos: PhotoRecord[]) => void;
  saveDemoAsPersonal: (projectId: string) => Promise<void>;
  setModal: (m: ModalState) => void;
  setWorkspaceOpen: (open: boolean) => void;
  setPreviewOpen: (open: boolean) => void;
  setPresetsOpen: (open: boolean) => void;
  setPresetsTab: (tab: string) => void;
  setPresetsFocusIdx: (idx: number) => void;
  setPresetsPage: (page: number) => void;
  togglePresetsDropdown: () => void;
  openPresetsForActiveSpread: () => void;

  // IPC Project Lifecycle
  loadProjects: () => Promise<void>;
  createProject: (input: {
    name: string;
    presetId: string;
    targetSpreads: number;
    dpi: number;
    custom?: {
      unit: 'in' | 'cm' | 'mm';
      trimWidthMm: number;
      trimHeightMm: number;
      bleedMm: number;
      gutterWidthMm: number;
      safeMarginMm: number;
    };
  }) => Promise<void>;
  createDemoProject: () => Promise<void>;
  openProject: (id: string) => Promise<void>;
  closeProject: () => void;
  deleteProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
  backupProject: (id: string) => Promise<void>;

  // Photos
  importPhotos: () => Promise<void>;
  updatePhoto: (photoId: string, patch: Partial<PhotoRecord>) => Promise<void>;
  scanDuplicates: () => Promise<void>;
  applySuggestedChapters: (groups: Array<{ name: string; photoIds: string[] }>) => void;

  // Undo / Redo & Mutations
  mutate: (label: string, fn: (draft: ProjectState) => void, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;

  // Editor Operations
  autoGenerate: (opts: {
    targetSpreads: number;
    maxPerSpread: number;
    onlyShortlisted: boolean;
    preventCreaseOverlap?: boolean;
    style?: LayoutStylePreference;
    density?: LayoutDensity;
    cropTolerance?: number;
    themeId?: string | null;
    useSmartPresets?: boolean;
  }) => void;
  applyTheme: (theme: AlbumTheme, scope: 'spread' | 'album') => void;
  addTypographyPreset: (preset: TypographyPreset) => void;
  shuffleActiveSpread: () => void;
  toggleEditorMode: (mode: EditorMode) => void;
  applyGlobalStyleMode: (mode: StyleMode) => void;
  applyGlobalSheetSplit: (split: boolean) => void;
  addPhotoToActiveSpread: (photo: PhotoRecord, targetPhotoId?: string | null, zone?: DropZone) => void;
  swapOrReorderActiveSpread: (sourcePhotoId: string, targetPhotoId: string, zone: DropZone) => void;
  removeSelectedElement: () => void;
  addTextBox: (presetKey: 'title' | 'caption' | 'quote') => void;
  addSpread: (kind?: 'spread' | 'blank') => void;
  deleteSpread: (spreadId: string) => void;
  selectOrCreateVariant: (idx: number) => void;
  toggleSpreadLock: (spreadId: string) => void;
  applyLayoutPreset: (
    preset: LayoutPreset,
    opts?: { silent?: boolean; preserveManualCrops?: boolean; assignmentSeed?: number; strictPage?: boolean }
  ) => void;
  deleteElementById: (elId: string) => void;
  cyclePreset: (delta: 1 | -1) => void;
  mirrorActiveLayout: (axis: 'horizontal' | 'vertical') => void;
  reflowActivePresetMarginsOrGap: () => void;
  clearOrRemoveSelectedElement: () => void;
  swapFramePhotos: (elIdA: string, elIdB: string) => void;
  setSheetSplit: (split: boolean) => void;
  createSnapshot: (name: string) => Promise<void>;
  restoreSpreadFromSnapshot: (snapshotId: string, spreadId: string) => Promise<void>;

  // Pro Studio Actions
  reorderSpreads: (fromIdx: number, toIdx: number) => void;
  duplicateSpread: (spreadId: string) => void;
  applyBackground: (bg: BackgroundSpec, scope: 'spread' | 'album') => void;
  applyMaskToScope: (mask: MaskShape, scope: 'selected' | 'spread' | 'album') => void;
  applyEffectToScope: (effect: PhotoEffectKind, scope: 'selected' | 'spread' | 'album') => void;
  addShapeElement: (shapeType: ShapeKind) => void;
  addDecorationElement: (assetId: string) => void;
  importCustomDecoration: () => Promise<void>;
  duplicateElement: (elId?: string) => void;
  toggleElementVisible: (elId: string) => void;
  toggleElementLock: (elId: string) => void;
  renameElement: (elId: string, name: string) => void;
  moveLayerZ: (elId: string, dir: 'up' | 'down' | 'front' | 'back') => void;
  copyPhotoStyle: () => void;
  pastePhotoStyle: () => void;
  saveCurrentStyle: (name: string) => Promise<void>;
  applySavedStyle: (styleId: string, scope: 'selected' | 'spread' | 'album') => void;
  deleteSavedStyle: (styleId: string) => Promise<void>;
  resetSelectedPhotoStyle: () => void;
  saveActiveSpreadAsPreset: (name: string) => Promise<void>;
  deleteCustomPreset: (presetId: string) => Promise<void>;
  exportCustomPresetsJson: () => Promise<void>;
  importCustomPresetsJson: () => Promise<void>;
  checkMissingPhotos: () => Promise<void>;
  relinkMissingFolder: () => Promise<void>;
  importPsdToSpread: () => Promise<void>;
  exportProofingBundle: (password?: string) => Promise<void>;
  importProofingComments: () => Promise<void>;
  exportPortableBackup: () => Promise<void>;
}

// Per-project bound debounced + serialized save queue — switching or deleting project A can never overwrite or lose project B's pending writes
const pendingSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingSaveSnapshots = new Map<string, { id: string; config: ProjectState['config']; chapters: ProjectState['chapters']; spreads: ProjectState['spreads'] }>();
const inFlightSaveChains = new Map<string, Promise<void>>();
const deletedProjectIds = new Set<string>();

function dispatchSerializedSave(
  snapshot: { id: string; config: ProjectState['config']; chapters: ProjectState['chapters']; spreads: ProjectState['spreads'] }
): Promise<void> {
  if (deletedProjectIds.has(snapshot.id)) return Promise.resolve();
  const prevChain = inFlightSaveChains.get(snapshot.id) || Promise.resolve();
  const nextChain = prevChain
    .catch(() => { /* keep queue alive after previous failure */ })
    .then(async () => {
      if (deletedProjectIds.has(snapshot.id)) return;
      const isCurrent = useAlbumStore.getState().project?.id === snapshot.id;
      if (isCurrent) useAlbumStore.setState({ saveStatus: 'saving' });
      try {
        const res = await window.albumApi.saveState(snapshot.id, snapshot.config, snapshot.chapters, snapshot.spreads);
        if (useAlbumStore.getState().project?.id === snapshot.id && !pendingSaveTimers.has(snapshot.id)) {
          useAlbumStore.setState({
            saveStatus: 'saved',
            lastSaveError: null,
            lastSaveRevision: res?.revision ?? useAlbumStore.getState().lastSaveRevision,
          });
        }
      } catch (err) {
        console.error('Persist failed for', snapshot.id, err);
        if (useAlbumStore.getState().project?.id === snapshot.id) {
          useAlbumStore.setState({ saveStatus: 'failed', lastSaveError: String((err as Error)?.message || err) });
        }
        throw err;
      }
    });
  inFlightSaveChains.set(snapshot.id, nextChain);
  return nextChain.finally(() => {
    if (inFlightSaveChains.get(snapshot.id) === nextChain) inFlightSaveChains.delete(snapshot.id);
  });
}

async function flushPersistForProject(projectId: string | null | undefined): Promise<void> {
  if (!projectId) return;
  const timer = pendingSaveTimers.get(projectId);
  if (timer) {
    clearTimeout(timer);
    pendingSaveTimers.delete(projectId);
  }
  const snap = pendingSaveSnapshots.get(projectId);
  if (snap) {
    pendingSaveSnapshots.delete(projectId);
    await dispatchSerializedSave(snap).catch(() => { /* surfaced via saveStatus */ });
  }
  const inflight = inFlightSaveChains.get(projectId);
  if (inflight) await inflight.catch(() => { /* surfaced via saveStatus */ });
}

function cancelPersistForProject(projectId: string): void {
  deletedProjectIds.add(projectId);
  const timer = pendingSaveTimers.get(projectId);
  if (timer) {
    clearTimeout(timer);
    pendingSaveTimers.delete(projectId);
  }
  pendingSaveSnapshots.delete(projectId);
}

function schedulePersist(project: ProjectState | null): void {
  if (!project) return;
  const pid = project.id;
  deletedProjectIds.delete(pid);
  const prev = pendingSaveTimers.get(pid);
  if (prev) clearTimeout(prev);
  const snapshot = {
    id: pid,
    config: JSON.parse(JSON.stringify(project.config)),
    chapters: JSON.parse(JSON.stringify(project.chapters)),
    spreads: JSON.parse(JSON.stringify(project.spreads)),
  };
  pendingSaveSnapshots.set(pid, snapshot);
  if (useAlbumStore.getState().project?.id === pid) {
    useAlbumStore.setState({ saveStatus: 'saving' });
  }
  pendingSaveTimers.set(
    pid,
    setTimeout(() => {
      pendingSaveTimers.delete(pid);
      const latest = pendingSaveSnapshots.get(pid) || snapshot;
      pendingSaveSnapshots.delete(pid);
      void dispatchSerializedSave(latest).catch(() => { /* surfaced via saveStatus */ });
    }, 160)
  );
}

function makeVariant(cfg: ProjectState['config'], index = 0): SpreadVariant {
  const m = cfg.defaultMarginMm;
  return {
    id: makeId('var'),
    variantIndex: index,
    label: `V${index + 1}`,
    editorMode: 'reactive',
    styleMode: cfg.defaultStyleMode,
    sheetSplit: true,
    marginsLinked: true,
    margins: {
      full: { top: m, right: m, bottom: m, left: m },
      left: { top: m, right: Math.max(m, 12), bottom: m, left: m },
      right: { top: m, right: m, bottom: m, left: Math.max(m, 12) },
    },
    gapMm: cfg.defaultGapMm,
    bgHex: cfg.defaultBgHex,
    shuffleSeed: 0,
    trees: { full: null, left: null, right: null },
    elements: [],
    photoStyles: {},
    layoutScore: null,
    revision: 1,
    updatedAt: new Date().toISOString(),
  };
}

function makeSpread(cfg: ProjectState['config'], chapterId: string | null, kind: 'spread' | 'blank' = 'spread'): SpreadRecord {
  return {
    id: makeId('sp'),
    chapterId,
    sortOrder: 0,
    kind,
    activeVariant: 0,
    isLocked: false,
    variants: [makeVariant(cfg, 0)],
    updatedAt: new Date().toISOString(),
  };
}

export function getActiveSpread(state: Pick<AlbumStoreState, 'project' | 'activeSpreadId'>): SpreadRecord | null {
  if (!state.project) return null;
  return state.project.spreads.find((s) => s.id === state.activeSpreadId) || state.project.spreads[0] || null;
}

export function getActiveVariant(spread: SpreadRecord | null): SpreadVariant | null {
  if (!spread) return null;
  return spread.variants[clamp(spread.activeVariant, 0, spread.variants.length - 1)] || spread.variants[0] || null;
}

function recomputeScore(project: ProjectState, spread: SpreadRecord): void {
  const v = getActiveVariant(spread);
  if (!v || v.editorMode === 'free') return;
  const boxes = getSpreadContentBoxes(project.config, v);
  const map = new Map(project.photos.map((p) => [p.id, p]));
  if (v.sheetSplit) {
    let total = 0;
    let count = 0;
    if (v.trees.left && boxes.left) {
      total += scoreLayout(solveTree(v.trees.left, boxes.left, v.gapMm), map, boxes.left, { sheetSplit: true, dpi: project.config.defaultDpi }).total;
      count += 1;
    }
    if (v.trees.right && boxes.right) {
      total += scoreLayout(solveTree(v.trees.right, boxes.right, v.gapMm), map, boxes.right, { sheetSplit: true, dpi: project.config.defaultDpi }).total;
      count += 1;
    }
    v.layoutScore = count ? { total: Number((total / count).toFixed(1)), fill: 0, balance: 0, prominence: 0, gutter: 100, variety: 100, penalty: 0 } : null;
    return;
  }
  if (!v.trees.full || !boxes.full) { v.layoutScore = null; return; }
  v.layoutScore = scoreLayout(solveTree(v.trees.full, boxes.full, v.gapMm), map, boxes.full, {
    sheetSplit: false,
    gutterX: project.config.trimWidthMm / 2,
    gutterWidth: project.config.gutterWidthMm,
    dpi: project.config.defaultDpi,
    archetype: treeArchetype(v.trees.full),
  });
}

function serializeMutable(p: ProjectState, activeSpreadId: string | null): string {
  return JSON.stringify({ config: p.config, chapters: p.chapters, spreads: p.spreads, activeSpreadId });
}

export const useAlbumStore = create<AlbumStoreState>((set, get) => ({
  theme: 'dark',
  view: 'dashboard',
  projects: [],
  project: null,
  activeSpreadId: null,
  activeChapterFilter: null,
  leftTab: 'chapters',
  rightTab: 'style',
  poolFilter: 'unused',
  selectedElId: null,
  selectedPhotoId: null,
  showBleed: true,
  showSafe: true,
  showGutter: true,
  showMargins: false,
  showGrid: false,
  snapEnabled: true,
  pageViewMode: 'spread',
  canvasZoom: 1,
  shortcutHelpOpen: false,
  albumHealthOpen: false,
  demoModalMode: null,
  psdReport: null,
  copiedStyle: null,
  saveStatus: 'saved',
  lastSaveError: null,
  lastSaveRevision: 0,
  retrySave: async () => {
    const p = get().project;
    if (!p) return;
    schedulePersist(p);
    await flushPersistForProject(p.id);
    if (get().saveStatus === 'saved') get().toast('Project saved safely', 'ok');
  },
  workspaceOpen: false,
  previewOpen: false,
  presetsOpen: false,
  presetsTab: 'all',
  presetsFocusIdx: 0,
  presetsPage: 0,
  modal: null,
  toasts: [],
  undoStack: [],
  redoStack: [],
  busyMessage: null,
  busyProgress: null,

  toast: (message, kind = 'info') => {
    const id = makeId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    setTimeout(() => get().dismissToast(id), 3200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('light', next === 'light');
    document.documentElement.classList.toggle('dark', next === 'dark');
    set({ theme: next });
  },
  setView: (view) => set({ view }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setRightTab: (rightTab) => set({ rightTab }),
  setPoolFilter: (poolFilter) => set({ poolFilter }),
  setActiveChapterFilter: (activeChapterFilter) => set({ activeChapterFilter }),
  setActiveSpread: (id) => set({ activeSpreadId: id, selectedElId: null, selectedPhotoId: null }),
  selectElement: (selectedElId, selectedPhotoId = null) =>
    set({ selectedElId, selectedPhotoId, rightTab: selectedElId || selectedPhotoId ? 'element' : get().rightTab }),
  toggleGuide: (kind) =>
    set((s) => {
      if (kind === 'bleed') return { showBleed: !s.showBleed };
      if (kind === 'safe') return { showSafe: !s.showSafe };
      if (kind === 'gutter') return { showGutter: !s.showGutter };
      if (kind === 'grid') return { showGrid: !s.showGrid };
      return { showMargins: !s.showMargins };
    }),
  setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
  setPageViewMode: (pageViewMode) => set({ pageViewMode }),
  setCanvasZoom: (zoom) => set({ canvasZoom: clamp(zoom, 0.35, 3.0) }),
  setShortcutHelpOpen: (shortcutHelpOpen) => set({ shortcutHelpOpen }),
  setAlbumHealthOpen: (albumHealthOpen) => set({ albumHealthOpen }),
  setDemoModalMode: (demoModalMode) => set({ demoModalMode }),
  setPsdReport: (psdReport) => set({ psdReport }),
  openDemoState: (state) => {
    set({
      project: state,
      activeSpreadId: state.spreads[0]?.id ?? null,
      view: state.spreads.length > 1 ? 'editor' : 'editor',
      leftTab: 'photos',
      selectedElId: null,
      selectedPhotoId: null,
      undoStack: [],
      redoStack: [],
    });
  },
  mergeImportedPhotos: (added) => {
    if (!added.length) return;
    set((s) => ({
      project: s.project ? { ...s.project, photos: [...s.project.photos, ...added] } : null,
    }));
  },
  saveDemoAsPersonal: async (projectId) => {
    const res = await window.albumApi.saveDemoAsPersonal(projectId);
    if (res) {
      await get().loadProjects();
      get().toast(`Saved "${res.name}" as a personal album`, 'ok');
    }
  },
  setModal: (modal) => set({ modal }),
  setWorkspaceOpen: (workspaceOpen) => set({ workspaceOpen }),
  setPreviewOpen: (previewOpen) => set({ previewOpen }),
  setPresetsOpen: (presetsOpen) => set((s) => ({ presetsOpen, presetsFocusIdx: presetsOpen ? s.presetsFocusIdx : 0 })),
  setPresetsTab: (presetsTab) => set({ presetsTab, presetsFocusIdx: 0, presetsPage: 0 }),
  setPresetsFocusIdx: (presetsFocusIdx) => set({ presetsFocusIdx }),
  setPresetsPage: (presetsPage) => set({ presetsPage, presetsFocusIdx: 0 }),
  togglePresetsDropdown: () => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) {
      get().toast('Unlock spread to change layout presets', 'info');
      return;
    }
    set((s) => ({ presetsOpen: !s.presetsOpen, presetsFocusIdx: 0 }));
  },
  openPresetsForActiveSpread: () => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || sp.isLocked) {
      get().toast('Unlock spread to change layout presets', 'info');
      return;
    }
    const count = getPlacedPhotoIds(v).length;
    const tab = count <= 0 ? 'all' : count >= 8 ? '8+' : String(count);
    set({ presetsOpen: true, presetsTab: tab, presetsFocusIdx: 0, presetsPage: 0 });
    get().toast(`Filtered layouts for ${count} photo${count === 1 ? '' : 's'}`, 'info');
  },

  loadProjects: async () => {
    const projects = await window.albumApi.listProjects();
    set({ projects });
  },

  createProject: async (input) => {
    const proj = await window.albumApi.createProject(input);
    set({
      project: proj,
      activeSpreadId: proj.spreads[0]?.id ?? null,
      view: 'selection',
      modal: null,
      undoStack: [],
      redoStack: [],
    });
    await get().loadProjects();
    get().toast(`Created "${proj.config.name}"`, 'ok');
  },

  createDemoProject: async () => {
    set({ busyMessage: 'Generating 16 editorial wedding originals with Sharp…' });
    try {
      const proj = await window.albumApi.createDemoProject();
      set({
        project: proj,
        activeSpreadId: null,
        view: 'editor',
        undoStack: [],
        redoStack: [],
        busyMessage: null,
      });
      await get().loadProjects();
      get().autoGenerate({ targetSpreads: 6, maxPerSpread: 4, onlyShortlisted: false });
      await get().createSnapshot('Initial Auto Draft');
    } catch (err) {
      set({ busyMessage: null });
      get().toast(`Demo creation failed: ${String(err)}`, 'err');
    }
  },

  openProject: async (id) => {
    await flushPersistForProject(get().project?.id);
    deletedProjectIds.delete(id);
    const proj = await window.albumApi.openProject(id);
    set({
      project: proj,
      activeSpreadId: proj.spreads[0]?.id ?? null,
      selectedElId: null,
      selectedPhotoId: null,
      saveStatus: 'saved',
      lastSaveError: null,
      undoStack: [],
      redoStack: [],
      view: proj.spreads.some((s) => getPlacedPhotoIds(s.variants[s.activeVariant] || s.variants[0]).length > 0) ? 'editor' : 'selection',
    });
  },

  closeProject: () => {
    const curId = get().project?.id;
    void flushPersistForProject(curId).finally(() => {
      get().loadProjects();
    });
    set({ project: null, view: 'dashboard', activeSpreadId: null, selectedElId: null, selectedPhotoId: null, saveStatus: 'saved', lastSaveError: null });
  },

  deleteProject: async (id) => {
    try {
      cancelPersistForProject(id);
      await window.albumApi.deleteProject(id);
      if (get().project?.id === id) {
        set({ project: null, view: 'dashboard', activeSpreadId: null });
      }
      set((s) => ({ projects: s.projects.filter((p) => p.id !== id), modal: null }));
      await get().loadProjects();
      get().toast('Project deleted', 'ok');
    } catch (err) {
      get().toast(`Could not delete project: ${String(err)}`, 'err');
    }
  },

  duplicateProject: async (id) => {
    await window.albumApi.duplicateProject(id);
    await get().loadProjects();
    get().toast('Project duplicated', 'ok');
  },

  renameProject: async (id, name) => {
    const clean = name.trim();
    if (!clean) return;
    if (get().project?.id === id) {
      await flushPersistForProject(id);
      set((s) => ({
        project: s.project ? { ...s.project, config: { ...s.project.config, name: clean } } : null,
      }));
    }
    await window.albumApi.renameProject(id, clean);
    await get().loadProjects();
    get().toast('Project renamed', 'ok');
  },

  backupProject: async (id) => {
    const dest = await window.albumApi.backupProject(id);
    get().toast(`SQLite backup saved: ${dest.split(/[/\\]/).pop()}`, 'ok');
  },

  importPhotos: async () => {
    const proj = get().project;
    if (!proj) return;
    const unsubscribe = window.albumApi.onImportProgress((ev) => {
      set({
        busyMessage: 'Importing originals & generating Sharp thumbnails…',
        busyProgress: {
          current: ev.current,
          total: ev.total,
          filename: ev.filename,
          skipped: ev.skipped,
          cancellable: true,
        },
      });
    });
    try {
      const { added, skipped, cancelled } = await window.albumApi.importPhotos(proj.id, get().activeChapterFilter);
      if (added.length) {
        set((s) => ({
          project: s.project ? { ...s.project, photos: [...s.project.photos, ...added] } : null,
          busyMessage: null,
          busyProgress: null,
        }));
        const extra = skipped ? ` (${skipped} skipped)` : '';
        get().toast(
          cancelled
            ? `Import cancelled — kept ${added.length} photo(s)${extra}`
            : `Imported ${added.length} photo(s)${extra}`,
          cancelled ? 'info' : 'ok'
        );
      } else {
        set({ busyMessage: null, busyProgress: null });
        if (skipped) get().toast(`Skipped ${skipped} unreadable file(s)`, 'err');
      }
    } catch (err) {
      set({ busyMessage: null, busyProgress: null });
      get().toast(`Import failed: ${String(err)}`, 'err');
    } finally {
      unsubscribe();
    }
  },

  updatePhoto: async (photoId, patch) => {
    const proj = get().project;
    if (!proj) return;
    await window.albumApi.updatePhoto(proj.id, photoId, patch);
    set((s) => ({
      project: s.project
        ? { ...s.project, photos: s.project.photos.map((p) => (p.id === photoId ? { ...p, ...patch } : p)) }
        : null,
    }));
  },

  scanDuplicates: async () => {
    const proj = get().project;
    if (!proj) return;
    const res = await window.albumApi.scanDuplicates(proj.id);
    set((s) => ({ project: s.project ? { ...s.project, photos: res.photos } : null }));
    get().toast(`Found ${res.groupCount} perceptual duplicate group(s)`, 'ok');
  },

  applySuggestedChapters: (groups) => {
    get().mutate('Auto-Suggest Chapters', (draft) => {
      draft.chapters = groups.map((g, i) => ({
        id: makeId('ch'),
        name: g.name,
        colorHex: CHAPTER_COLORS[i % CHAPTER_COLORS.length],
        sortOrder: i,
        targetSpreads: null,
        isLocked: false,
      }));
      groups.forEach((g, i) => {
        const cid = draft.chapters[i].id;
        for (const pid of g.photoIds) {
          const ph = draft.photos.find((p) => p.id === pid);
          if (ph) {
            ph.chapterId = cid;
            window.albumApi.updatePhoto(draft.id, pid, { chapterId: cid });
          }
        }
      });
    });
    get().toast(`Created ${groups.length} chapters from capture timestamps`, 'ok');
  },

  mutate: (label, fn, coalesceKey) => {
    const cur = get().project;
    if (!cur) return;
    const before = serializeMutable(cur, get().activeSpreadId);
    const draft: ProjectState = JSON.parse(JSON.stringify(cur));
    fn(draft);
    const nextActive = draft.spreads.some((s) => s.id === get().activeSpreadId)
      ? get().activeSpreadId
      : (draft.spreads[0]?.id ?? null);
    const after = serializeMutable(draft, nextActive);
    if (before === after) return;
    const now = Date.now();
    set((s) => {
      const top = s.undoStack[s.undoStack.length - 1];
      // Coalesce continuous slider/drag mutations into ONE undo step within 700ms
      if (coalesceKey && top && top.coalesceKey === coalesceKey && now - top.ts < 700) {
        const merged: HistoryEntry = { ...top, after, ts: now };
        return {
          project: draft,
          activeSpreadId: nextActive,
          undoStack: [...s.undoStack.slice(0, -1), merged],
          redoStack: [],
        };
      }
      return {
        project: draft,
        activeSpreadId: nextActive,
        undoStack: [...s.undoStack.slice(-59), { label, before, after, coalesceKey, ts: now }],
        redoStack: [],
      };
    });
    schedulePersist(draft);
  },

  undo: () => {
    const stack = get().undoStack;
    const cur = get().project;
    if (!stack.length || !cur) return;
    const entry = stack[stack.length - 1];
    const data = JSON.parse(entry.before);
    const restored: ProjectState = { ...cur, config: data.config, chapters: data.chapters, spreads: data.spreads };
    const curActive = get().activeSpreadId;
    const keepSpreadId =
      curActive && restored.spreads.some((sp) => sp.id === curActive)
        ? curActive
        : data.activeSpreadId && restored.spreads.some((sp) => sp.id === data.activeSpreadId)
        ? data.activeSpreadId
        : restored.spreads[0]?.id ?? null;
    set((s) => ({
      project: restored,
      activeSpreadId: keepSpreadId,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack, entry],
    }));
    schedulePersist(restored);
    get().toast(`Undid: ${entry.label}`, 'info');
  },

  redo: () => {
    const stack = get().redoStack;
    const cur = get().project;
    if (!stack.length || !cur) return;
    const entry = stack[stack.length - 1];
    const data = JSON.parse(entry.after);
    const restored: ProjectState = { ...cur, config: data.config, chapters: data.chapters, spreads: data.spreads };
    const curActive = get().activeSpreadId;
    const keepSpreadId =
      curActive && restored.spreads.some((sp) => sp.id === curActive)
        ? curActive
        : data.activeSpreadId && restored.spreads.some((sp) => sp.id === data.activeSpreadId)
        ? data.activeSpreadId
        : restored.spreads[0]?.id ?? null;
    set((s) => ({
      project: restored,
      activeSpreadId: keepSpreadId,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack, entry],
    }));
    schedulePersist(restored);
    get().toast(`Redid: ${entry.label}`, 'info');
  },

  autoGenerate: ({
    targetSpreads,
    maxPerSpread,
    onlyShortlisted,
    preventCreaseOverlap = true,
    style = 'balanced',
    density = 'balanced',
    cropTolerance = 0.38,
    themeId = null,
    useSmartPresets = true,
  }) => {
    const t0 = performance.now();
    const theme = themeId ? BUILTIN_THEMES.find((t) => t.id === themeId) || null : null;
    get().mutate('Auto-Generate Album', (draft) => {
      const cfg = draft.config;
      const lockedChapters = new Set(draft.chapters.filter((c) => c.isLocked).map((c) => c.id));
      const keptLocked = draft.spreads.filter(
        (s) => s.isLocked || s.kind === 'blank' || (s.chapterId && lockedChapters.has(s.chapterId))
      );
      const lockedPhotos = new Set<string>();
      for (const sp of keptLocked) {
        const v = getActiveVariant(sp);
        if (v) for (const id of getPlacedPhotoIds(v)) lockedPhotos.add(id);
      }

      const pool = draft.photos.filter((p) => {
        if (lockedPhotos.has(p.id)) return false;
        return onlyShortlisted ? p.status === 'keep' || p.status === 'favorite' : p.status !== 'reject';
      });
      if (!pool.length) return;

      if (!draft.chapters.length) {
        draft.chapters.push({ id: makeId('ch'), name: 'Wedding Story', colorHex: CHAPTER_COLORS[0], sortOrder: 0, targetSpreads: null, isLocked: false });
      }
      const unlockedCh = draft.chapters.filter((c) => !c.isLocked);
      const byCh = new Map<string, PhotoRecord[]>();
      for (const c of unlockedCh) byCh.set(c.id, []);
      for (const p of pool) {
        const target = p.chapterId && byCh.has(p.chapterId) ? p.chapterId : unlockedCh[0]?.id;
        if (target && byCh.has(target)) byCh.get(target)!.push(p);
      }
      for (const arr of byCh.values()) arr.sort((a, b) => (a.capturedAt || a.filename).localeCompare(b.capturedAt || b.filename));

      const counts = new Map([...byCh.entries()].map(([id, arr]) => [id, arr.length]));
      const alloc = allocateChapterSpreads(unlockedCh, counts, Math.max(1, targetSpreads - keptLocked.length), maxPerSpread);

      const newSpreads: SpreadRecord[] = [];
      const baseV = makeVariant(cfg, 0);
      baseV.sheetSplit = preventCreaseOverlap;
      const baseBoxes = getSpreadContentBoxes(cfg, baseV);
      const evalBox = baseBoxes.full || baseBoxes.left!;
      let prevArch: string | null = null;
      const recentPresetIds: string[] = [];
      const recentCategories: Array<import('../../shared/types').PresetCategory> = [];

      for (const ch of draft.chapters) {
        if (ch.isLocked) {
          newSpreads.push(...draft.spreads.filter((s) => s.chapterId === ch.id));
          continue;
        }
        const chPhotos = byCh.get(ch.id) || [];
        const k = alloc.get(ch.id) || 0;
        if (!chPhotos.length || !k) continue;

        const slices = partitionChapterPhotos(chPhotos, k, evalBox, baseV.gapMm, {
          maxPhotosPerSpread: maxPerSpread,
          gutterX: cfg.trimWidthMm / 2,
          gutterWidth: cfg.gutterWidthMm,
          dpi: cfg.defaultDpi,
        });

        for (const slice of slices) {
          const sp = makeSpread(cfg, ch.id);
          const v = sp.variants[0];
          v.sheetSplit = preventCreaseOverlap;

          if (useSmartPresets) {
            const pick = selectBestSmartLayout(slice, cfg, {
              style: theme ? theme.preferredStyle : style,
              density,
              cropTolerance,
              gutterSafe: preventCreaseOverlap,
              recentPresetIds,
              recentCategories,
              marginMm: theme?.marginMm,
              gapMm: theme?.gapMm,
              extraPresets: draft.customPresets || [],
            });
            if (pick) {
              v.editorMode = 'free';
              v.activePresetId = pick.preset.id;
              v.elements = pick.elements.map((el) =>
                theme
                  ? {
                      ...el,
                      borderWidthMm: theme.borderWidthMm,
                      borderColor: theme.borderColor,
                      cornerRadiusMm: theme.cornerRadiusMm,
                      effect: theme.photoEffect,
                    }
                  : el
              );
              if (theme) {
                v.background = { ...theme.background };
                v.bgHex = theme.background.color;
                v.gapMm = theme.gapMm;
              }
              v.layoutScore = {
                total: pick.score,
                fill: Number((pick.fillRatio * 100).toFixed(1)),
                balance: 90,
                prominence: 90,
                gutter: pick.gutterCrossings === 0 ? 100 : Math.max(40, 100 - pick.gutterCrossings * 20),
                variety: recentPresetIds.includes(pick.preset.id) ? 60 : 100,
                penalty: Number((pick.cropLossAvg * 25).toFixed(1)),
              };
              recentPresetIds.push(pick.preset.id);
              recentCategories.push(pick.preset.category);
              newSpreads.push(sp);
              continue;
            }
          }

          const boxes = getSpreadContentBoxes(cfg, v);
          if (preventCreaseOverlap && boxes.left && boxes.right) {
            if (slice.length === 1) {
              // Single photo sits cleanly on the left page (never split across fold)
              const pick = selectBestLayout(slice, boxes.left, v.gapMm, { sheetSplit: true, dpi: cfg.defaultDpi });
              v.trees = { full: null, left: pick.tree, right: null };
              v.layoutScore = pick.score;
            } else {
              // Try balanced splits (e.g. 1+2 vs 2+1 for 3 photos) and pick the higher combined score
              const c1 = Math.ceil(slice.length / 2);
              const c2 = Math.floor(slice.length / 2);
              const candidates = c1 === c2 ? [c1] : [c1, c2];
              let bestPair: { left: ReturnType<typeof selectBestLayout>; right: ReturnType<typeof selectBestLayout>; total: number } | null = null;
              for (const cut of candidates) {
                const lRes = selectBestLayout(slice.slice(0, cut), boxes.left, v.gapMm, { preserveOrder: true, sheetSplit: true, dpi: cfg.defaultDpi });
                const rRes = selectBestLayout(slice.slice(cut), boxes.right, v.gapMm, { preserveOrder: true, sheetSplit: true, dpi: cfg.defaultDpi });
                const total = (lRes.score.total + rRes.score.total) / 2;
                if (!bestPair || total > bestPair.total) bestPair = { left: lRes, right: rRes, total };
              }
              v.trees = { full: null, left: bestPair!.left.tree, right: bestPair!.right.tree };
              v.layoutScore = {
                total: Number(bestPair!.total.toFixed(1)),
                fill: Number(((bestPair!.left.score.fill + bestPair!.right.score.fill) / 2).toFixed(1)),
                balance: Number(((bestPair!.left.score.balance + bestPair!.right.score.balance) / 2).toFixed(1)),
                prominence: Number(((bestPair!.left.score.prominence + bestPair!.right.score.prominence) / 2).toFixed(1)),
                gutter: 100,
                variety: 100,
                penalty: Number(((bestPair!.left.score.penalty + bestPair!.right.score.penalty) / 2).toFixed(1)),
              };
            }
          } else {
            const pick = selectBestLayout(slice, boxes.full!, v.gapMm, {
              preserveOrder: true,
              gutterX: cfg.trimWidthMm / 2,
              gutterWidth: cfg.gutterWidthMm,
              dpi: cfg.defaultDpi,
              prevArchetype: prevArch,
            });
            v.trees = { full: pick.tree, left: null, right: null };
            v.shuffleSeed = pick.selectedIndex;
            v.layoutScore = pick.score;
            prevArch = pick.archetype;
          }
          newSpreads.push(sp);
        }
      }

      for (const sp of keptLocked) {
        if (!newSpreads.some((n) => n.id === sp.id)) newSpreads.push(sp);
      }

      draft.spreads = newSpreads;
      draft.config.targetSpreads = newSpreads.length;
      draft.config.hoursSavedSeconds += newSpreads.length * 420;
      if (draft.config.status === 'pending' || draft.config.status === 'selecting') draft.config.status = 'editing';
    });

    const elapsed = Math.round(performance.now() - t0);
    set((s) => ({
      view: 'editor',
      modal: null,
      activeSpreadId: s.project?.spreads[0]?.id ?? null,
      selectedElId: null,
      selectedPhotoId: null,
    }));
    get().toast(`Generated ${get().project?.spreads.length ?? 0} spreads in ${elapsed} ms`, 'ok');
  },

  shuffleActiveSpread: () => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || sp.isLocked || v.editorMode === 'free') return;
    const ids = getPlacedPhotoIds(v);
    if (ids.length < 2) return;
    get().mutate('Shuffle Layout', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const map = new Map(draft.photos.map((p) => [p.id, p]));
      const boxes = getSpreadContentBoxes(draft.config, tv);
      tv.shuffleSeed += 1;
      if (tv.sheetSplit) {
        const lIds = collectLeafIds(tv.trees.left);
        const rIds = collectLeafIds(tv.trees.right);
        if (lIds.length >= 2) tv.trees.left = selectBestLayout(lIds.map((i) => map.get(i)!).filter(Boolean), boxes.left!, tv.gapMm, { shuffleSeed: tv.shuffleSeed, sheetSplit: true }).tree;
        if (rIds.length >= 2) tv.trees.right = selectBestLayout(rIds.map((i) => map.get(i)!).filter(Boolean), boxes.right!, tv.gapMm, { shuffleSeed: tv.shuffleSeed, sheetSplit: true }).tree;
      } else {
        const res = selectBestLayout(ids.map((i) => map.get(i)!).filter(Boolean), boxes.full!, tv.gapMm, {
          shuffleSeed: tv.shuffleSeed,
          gutterX: draft.config.trimWidthMm / 2,
          gutterWidth: draft.config.gutterWidthMm,
          dpi: draft.config.defaultDpi,
        });
        tv.trees.full = res.tree;
        tv.layoutScore = res.score;
      }
      recomputeScore(draft, target);
    });
  },

  toggleEditorMode: (mode) => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || v.editorMode === mode) return;
    if (mode === 'free') {
      get().mutate('Switch to Free Mode', (draft) => {
        const target = draft.spreads.find((s) => s.id === sp.id)!;
        const tv = getActiveVariant(target)!;
        const resolved = resolveVariantElements(draft.config, tv);
        tv.elements = [
          ...resolved.photos.map((p): FreePhotoElement => ({
            ...p,
            id: makeId('el'),
            x: Number(p.x.toFixed(2)),
            y: Number(p.y.toFixed(2)),
            w: Number(p.w.toFixed(2)),
            h: Number(p.h.toFixed(2)),
          })),
          ...resolved.texts,
        ];
        tv.editorMode = 'free';
      });
      get().toast('Free Mode — drag, resize, rotate & overlap freely', 'ok');
    } else {
      get().mutate('Switch to Reactive Mode', (draft) => {
        const target = draft.spreads.find((s) => s.id === sp.id)!;
        const tv = getActiveVariant(target)!;
        const photos = tv.elements
          .filter((e): e is FreePhotoElement => e.kind === 'photo' && Boolean(e.photoId))
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((e) => draft.photos.find((p) => p.id === e.photoId)!)
          .filter(Boolean);
        // Preserve text overlays non-destructively!
        tv.elements = tv.elements.filter((e) => e.kind === 'text');
        tv.editorMode = 'reactive';
        tv.activePresetId = null;
        const boxes = getSpreadContentBoxes(draft.config, tv);
        if (photos.length) {
          if (tv.sheetSplit) {
            const mid = Math.ceil(photos.length / 2);
            tv.trees.left = selectBestLayout(photos.slice(0, mid), boxes.left!, tv.gapMm, { sheetSplit: true }).tree;
            tv.trees.right = mid < photos.length ? selectBestLayout(photos.slice(mid), boxes.right!, tv.gapMm, { sheetSplit: true }).tree : null;
          } else {
            tv.trees.full = selectBestLayout(photos, boxes.full!, tv.gapMm, {
              gutterX: draft.config.trimWidthMm / 2,
              gutterWidth: draft.config.gutterWidthMm,
            }).tree;
          }
        } else {
          tv.trees = { full: null, left: null, right: null };
        }
        recomputeScore(draft, target);
      });
    }
  },

  applyGlobalStyleMode: (mode) => {
    get().mutate(`Global Style → ${mode.toUpperCase()}`, (draft) => {
      for (const sp of draft.spreads) {
        if (sp.isLocked || sp.kind === 'blank') continue;
        const v = getActiveVariant(sp);
        if (v) { v.styleMode = mode; recomputeScore(draft, sp); }
      }
    });
    get().toast(`Applied ${mode.toUpperCase()} to all unlocked spreads (single undo)`, 'ok');
  },

  applyGlobalSheetSplit: (split) => {
    get().mutate(`Global Sheet Split → ${split ? 'ON' : 'OFF'}`, (draft) => {
      const minGutterPad = Math.max(draft.config.defaultMarginMm, (draft.config.gutterWidthMm || 0) / 2 + 4);
      for (const sp of draft.spreads) {
        if (sp.isLocked || sp.kind === 'blank') continue;
        const v = getActiveVariant(sp);
        if (!v) continue;
        const needsRebuild = v.sheetSplit !== split || (split && Boolean(v.trees.full));
        if (!needsRebuild) continue;
        const ids = getPlacedPhotoIds(v);
        const photos = ids.map((id) => draft.photos.find((p) => p.id === id)!).filter(Boolean);
        v.sheetSplit = split;
        if (split) {
          v.margins.left.right = Math.max(v.margins.left.right, minGutterPad);
          v.margins.right.left = Math.max(v.margins.right.left, minGutterPad);
        }
        if (v.editorMode === 'reactive') {
          const boxes = getSpreadContentBoxes(draft.config, v);
          if (split) {
            const mid = Math.ceil(photos.length / 2);
            v.trees = {
              full: null,
              left: mid ? selectBestLayout(photos.slice(0, mid), boxes.left!, v.gapMm, { sheetSplit: true, dpi: draft.config.defaultDpi }).tree : null,
              right: mid < photos.length ? selectBestLayout(photos.slice(mid), boxes.right!, v.gapMm, { sheetSplit: true, dpi: draft.config.defaultDpi }).tree : null,
            };
          } else {
            v.trees = {
              full: photos.length ? selectBestLayout(photos, boxes.full!, v.gapMm, { gutterX: draft.config.trimWidthMm / 2, gutterWidth: draft.config.gutterWidthMm, dpi: draft.config.defaultDpi }).tree : null,
              left: null,
              right: null,
            };
          }
          recomputeScore(draft, sp);
        }
      }
    });
    get().toast(split ? 'Split all unlocked spreads — zero center-crease overlap!' : 'Switched all unlocked spreads to Full Panoramic', 'ok');
  },

  addPhotoToActiveSpread: (photo, targetPhotoId = null, zone = 'right') => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    const curVar = getActiveVariant(sp);
    // Prevent accidental duplicate inserts on repeated clicks when photo is already placed on this spread
    if (!targetPhotoId && curVar && getPlacedPhotoIds(curVar).includes(photo.id)) {
      const existing = resolveVariantElements(get().project!.config, curVar).photos.find((el) => el.photoId === photo.id);
      set({ selectedElId: existing?.id ?? null, selectedPhotoId: photo.id, rightTab: 'element' });
      get().toast(`"${photo.filename}" is already on this spread — selected it`, 'info');
      return;
    }
    get().mutate(`Add ${photo.filename}`, (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      if (target.kind === 'blank') target.kind = 'spread';
      const tv = getActiveVariant(target)!;
      if (tv.editorMode === 'free') {
        // Fill selected empty placeholder first, or any empty placeholder frame!
        const selId = get().selectedElId;
        const placeholder =
          tv.elements.find((e): e is FreePhotoElement => e.kind === 'photo' && e.id === selId && !e.photoId) ||
          tv.elements.find((e): e is FreePhotoElement => e.kind === 'photo' && !e.photoId);
        if (placeholder) {
          placeholder.photoId = photo.id;
          placeholder.cropPanX = 0;
          placeholder.cropPanY = 0;
          return;
        }
        // Or if targeting an occupied frame center, swap/replace cleanly
        if (targetPhotoId && zone === 'center') {
          const hitEl = tv.elements.find((e): e is FreePhotoElement => e.kind === 'photo' && e.photoId === targetPhotoId);
          if (hitEl) {
            hitEl.photoId = photo.id;
            hitEl.cropPanX = 0;
            hitEl.cropPanY = 0;
            return;
          }
        }
        const h = draft.config.trimHeightMm * 0.55;
        const w = h * photo.aspectRatio;
        tv.elements.push({
          id: makeId('el'),
          kind: 'photo',
          photoId: photo.id,
          x: Number(((draft.config.trimWidthMm - w) / 2).toFixed(2)),
          y: Number(((draft.config.trimHeightMm - h) / 2).toFixed(2)),
          w: Number(w.toFixed(2)),
          h: Number(h.toFixed(2)),
          rotation: 0,
          borderWidthMm: 0,
          borderColor: '#FFFFFF',
          cornerRadiusMm: 0,
          crop: null,
          cropPanX: 0,
          cropPanY: 0,
        });
        return;
      }
      if (zone === 'center' && targetPhotoId) {
        if (tv.sheetSplit) {
          tv.trees.left = replaceLeaf(tv.trees.left, targetPhotoId, photo);
          tv.trees.right = replaceLeaf(tv.trees.right, targetPhotoId, photo);
        } else {
          tv.trees.full = replaceLeaf(tv.trees.full, targetPhotoId, photo);
        }
      } else {
        const edge = zone === 'center' ? 'right' : zone;
        if (tv.sheetSplit) {
          let side: 'left' | 'right';
          if (targetPhotoId) {
            side = collectLeafIds(tv.trees.right).includes(targetPhotoId) ? 'right' : 'left';
          } else {
            // Balance Page 1 and Page 2 automatically when adding a photo
            const lCount = collectLeafIds(tv.trees.left).length;
            const rCount = collectLeafIds(tv.trees.right).length;
            side = lCount <= rCount ? 'left' : 'right';
          }
          tv.trees[side] = insertLeafNear(tv.trees[side], targetPhotoId, edge, photo);
        } else {
          tv.trees.full = insertLeafNear(tv.trees.full, targetPhotoId, edge, photo);
        }
      }
      recomputeScore(draft, target);
    });
    set({ selectedPhotoId: photo.id, rightTab: 'element' });
  },

  swapOrReorderActiveSpread: (sourcePhotoId, targetPhotoId, zone) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked || sourcePhotoId === targetPhotoId) return;
    get().mutate(zone === 'center' ? 'Swap Photos' : 'Reorder Photo', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      if (zone === 'center') {
        if (tv.sheetSplit) {
          tv.trees.left = swapLeaves(tv.trees.left, sourcePhotoId, targetPhotoId);
          tv.trees.right = swapLeaves(tv.trees.right, sourcePhotoId, targetPhotoId);
        } else {
          tv.trees.full = swapLeaves(tv.trees.full, sourcePhotoId, targetPhotoId);
        }
      } else {
        const ph = draft.photos.find((p) => p.id === sourcePhotoId);
        if (ph) {
          if (tv.sheetSplit) {
            tv.trees.left = removeLeaf(tv.trees.left, sourcePhotoId);
            tv.trees.right = removeLeaf(tv.trees.right, sourcePhotoId);
            const side = collectLeafIds(tv.trees.right).includes(targetPhotoId) ? 'right' : 'left';
            tv.trees[side] = insertLeafNear(tv.trees[side], targetPhotoId, zone, ph);
          } else {
            tv.trees.full = removeLeaf(tv.trees.full, sourcePhotoId);
            tv.trees.full = insertLeafNear(tv.trees.full, targetPhotoId, zone, ph);
          }
        }
      }
      recomputeScore(draft, target);
    });
  },

  removeSelectedElement: () => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const selPh = get().selectedPhotoId;
    if (!sp || sp.isLocked || (!selEl && !selPh)) return;
    get().mutate('Remove Element', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const idx = tv.elements.findIndex((e) => e.id === selEl);
      if (idx >= 0) {
        tv.elements.splice(idx, 1);
        return;
      }
      if (tv.editorMode === 'reactive' && selPh) {
        if (tv.sheetSplit) {
          tv.trees.left = removeLeaf(tv.trees.left, selPh);
          tv.trees.right = removeLeaf(tv.trees.right, selPh);
        } else {
          tv.trees.full = removeLeaf(tv.trees.full, selPh);
        }
        recomputeScore(draft, target);
      }
    });
    set({ selectedElId: null, selectedPhotoId: null });
  },

  addTextBox: (presetKey) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    const pr = TEXT_PRESETS[presetKey];
    const id = makeId('txt');
    const activePage = get().pageViewMode === 'right' ? 'right' : 'left';
    get().mutate(`Add ${pr.label}`, (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const res = resolveVariantElements(draft.config, tv);
      const existing = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
      const w = Math.min(draft.config.trimWidthMm * 0.4, 180);
      const h = pr.fontSizeMm * 2.5;
      const pos = findSafeInsertionRect(draft.config, existing, w, h, { page: activePage, preferV: 'bottom' });
      const txt: TextElement = {
        id,
        kind: 'text',
        text: pr.text,
        fontFamily: pr.fontFamily,
        fontSizeMm: pr.fontSizeMm,
        fontWeight: pr.fontWeight,
        align: pr.align,
        color: pr.color,
        lineHeight: pr.lineHeight,
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        rotation: 0,
      };
      tv.elements.push(txt);
    });
    set({ selectedElId: id, selectedPhotoId: null, rightTab: 'element' });
  },

  addSpread: (kind = 'spread') => {
    const proj = get().project;
    if (!proj) return;
    const sp = makeSpread(proj.config, get().activeChapterFilter || proj.chapters[0]?.id || null, kind);
    get().mutate(kind === 'blank' ? 'Add Blank Spread' : 'Add Spread', (draft) => {
      draft.spreads.push(sp);
    });
    set({ activeSpreadId: sp.id });
  },

  deleteSpread: (spreadId) => {
    const cur = get().project;
    if (!cur) return;
    const idx = cur.spreads.findIndex((s) => s.id === spreadId);
    if (idx < 0) return;
    get().mutate('Delete Spread', (draft) => {
      draft.spreads = draft.spreads.filter((s) => s.id !== spreadId);
    });
    const after = get().project;
    if (after && get().activeSpreadId === spreadId) {
      const next = after.spreads[Math.min(idx, after.spreads.length - 1)];
      set({ activeSpreadId: next?.id ?? null, selectedElId: null, selectedPhotoId: null });
    } else if (after && !after.spreads.some((s) => s.id === get().activeSpreadId)) {
      const next = after.spreads[Math.min(idx, after.spreads.length - 1)];
      set({ activeSpreadId: next?.id ?? null, selectedElId: null, selectedPhotoId: null });
    }
    get().toast('Spread deleted (Ctrl+Z to undo)', 'ok');
  },

  selectOrCreateVariant: (idx) => {
    const sp = getActiveSpread(get());
    if (!sp) return;
    get().mutate(`Variant V${idx + 1}`, (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      while (target.variants.length <= idx) {
        const copy: SpreadVariant = JSON.parse(JSON.stringify(target.variants[target.activeVariant] || target.variants[0]));
        copy.id = makeId('var');
        copy.variantIndex = target.variants.length;
        copy.label = `V${target.variants.length + 1}`;
        target.variants.push(copy);
      }
      target.activeVariant = idx;
    });
  },

  toggleSpreadLock: (spreadId) => {
    get().mutate('Toggle Spread Lock', (draft) => {
      const sp = draft.spreads.find((s) => s.id === spreadId);
      if (sp) sp.isLocked = !sp.isLocked;
    });
  },

  applyLayoutPreset: (preset, opts) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) {
      get().toast('Unlock spread before applying a preset', 'info');
      return;
    }
    let returnedCount = 0;
    let placeholderCount = 0;
    get().mutate(`Apply Preset: ${preset.name}`, (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      if (target.kind === 'blank') target.kind = 'spread';
      const tv = getActiveVariant(target)!;
      const preserveCrops = opts?.preserveManualCrops !== false;
      // Preserve existing placed photos + keep texts, shapes & decorations intact!
      const prevPhotoEls = tv.elements.filter((e): e is FreePhotoElement => e.kind === 'photo');
      const prevByPhotoId = new Map<string, FreePhotoElement>();
      for (const el of prevPhotoEls) {
        if (el.photoId) prevByPhotoId.set(el.photoId, el);
      }
      const existingPhotoIds = getPlacedPhotoIds(tv);
      // Optional shuffle rotation for Shuffle Assignments workflow
      const seed = opts?.assignmentSeed ?? 0;
      const orderedIds =
        seed > 0 && existingPhotoIds.length > 1
          ? existingPhotoIds.map((_, i) => existingPhotoIds[(i + seed) % existingPhotoIds.length])
          : existingPhotoIds;

      const nonPhotoOverlays = tv.elements.filter((e) => e.kind !== 'photo');
      const box = getSpreadContentBoxes(draft.config, { ...tv, sheetSplit: false }).full!;
      const rects = computePresetFramesMm(preset, box, tv.gapMm);

      // Carry over uniform border/radius styling if present
      const firstExisting = prevPhotoEls[0];
      const borderW = firstExisting?.borderWidthMm ?? 0;
      const borderC = firstExisting?.borderColor ?? '#FFFFFF';
      const cornerR = firstExisting?.cornerRadiusMm ?? 0;

      const frameElements: FreePhotoElement[] = rects.map((r, i) => {
        const pid = i < orderedIds.length ? orderedIds[i] : null;
        const prev = pid ? prevByPhotoId.get(pid) : undefined;
        return {
          id: makeId('pf'),
          kind: 'photo',
          photoId: pid,
          slotIndex: i,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          rotation: prev?.locked ? prev.rotation : 0,
          borderWidthMm: prev?.borderWidthMm ?? borderW,
          borderColor: prev?.borderColor ?? borderC,
          cornerRadiusMm: prev?.cornerRadiusMm ?? cornerR,
          crop: preserveCrops && prev ? prev.crop : null,
          cropPanX: preserveCrops && prev ? (prev.cropPanX ?? 0) : 0,
          cropPanY: preserveCrops && prev ? prev.cropPanY : undefined,
          cropZoom: preserveCrops && prev ? (prev.cropZoom ?? 1) : 1,
          fitMode: prev?.fitMode,
          flipX: prev?.flipX,
          flipY: prev?.flipY,
          opacity: prev?.opacity ?? 1,
          blendMode: prev?.blendMode,
          shadow: prev?.shadow,
          mask: prev?.mask,
          effect: prev?.effect,
          adjustments: prev?.adjustments,
          locked: prev?.locked,
          visible: prev?.visible ?? true,
        };
      });

      returnedCount = Math.max(0, existingPhotoIds.length - preset.frames.length);
      placeholderCount = Math.max(0, preset.frames.length - existingPhotoIds.length);
      tv.editorMode = 'free';
      if (opts?.strictPage !== undefined) tv.sheetSplit = opts.strictPage;
      else tv.sheetSplit = false;
      tv.activePresetId = preset.id;
      tv.trees = { full: null, left: null, right: null };
      tv.elements = [...frameElements, ...nonPhotoOverlays];
      tv.layoutScore = null;
    });
    set({ selectedElId: null, selectedPhotoId: null });
    if (!opts?.silent) {
      const notes: string[] = [];
      if (returnedCount > 0) notes.push(`${returnedCount} extra photo(s) returned to Unused tray`);
      if (placeholderCount > 0) notes.push(`${placeholderCount} empty slot(s) ready`);
      get().toast(`Applied "${preset.name}"${notes.length ? ` — ${notes.join(', ')}` : ''}`, 'ok');
    }
  },

  cyclePreset: (delta) => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || sp.isLocked) {
      get().toast('Unlock spread to cycle layouts', 'info');
      return;
    }
    const active = v.activePresetId ? getPresetById(v.activePresetId) : null;
    const count = active ? active.photoCount : Math.max(1, getPlacedPhotoIds(v).length);
    const bucket = count >= 8 ? PRESET_TABS.find((t) => t.id === '8+')! : PRESET_TABS.find((t) => t.id === String(count))!;
    const group = LAYOUT_PRESETS.filter((p) => bucket.match(p.photoCount));
    if (!group.length) return;
    const curIdx = active ? group.findIndex((p) => p.id === active.id) : -1;
    const nextIdx =
      curIdx < 0
        ? delta > 0 ? 0 : group.length - 1
        : (curIdx + delta + group.length) % group.length;
    const next = group[nextIdx];
    get().applyLayoutPreset(next, { silent: true });
    get().toast(`${next.name} — ${nextIdx + 1} of ${group.length} layouts`, 'ok');
  },

  mirrorActiveLayout: (axis) => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || sp.isLocked) {
      get().toast('Unlock spread to mirror layout', 'info');
      return;
    }
    get().mutate(`Mirror Layout (${axis === 'horizontal' ? 'Horizontal' : 'Vertical'})`, (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const tw = draft.config.trimWidthMm;
      const th = draft.config.trimHeightMm;

      if (tv.editorMode === 'free') {
        for (const el of tv.elements) {
          if (axis === 'horizontal') {
            el.x = Number((tw - el.x - el.w).toFixed(2));
            if (el.kind === 'photo' && el.cropPanX != null) el.cropPanX = -el.cropPanX;
          } else {
            el.y = Number((th - el.y - el.h).toFixed(2));
            if (el.kind === 'photo' && el.cropPanY != null) el.cropPanY = -el.cropPanY;
          }
        }
      } else {
        const flipTree = (n: typeof tv.trees.full): typeof tv.trees.full => {
          if (!n || n.kind === 'leaf') return n;
          if ((axis === 'horizontal' && n.axis === 'V') || (axis === 'vertical' && n.axis === 'H')) {
            return { ...n, first: flipTree(n.second)!, second: flipTree(n.first)! };
          }
          return { ...n, first: flipTree(n.first)!, second: flipTree(n.second)! };
        };
        if (tv.sheetSplit) {
          const oldL = tv.trees.left;
          const oldR = tv.trees.right;
          if (axis === 'horizontal') {
            tv.trees.left = flipTree(oldR);
            tv.trees.right = flipTree(oldL);
          } else {
            tv.trees.left = flipTree(oldL);
            tv.trees.right = flipTree(oldR);
          }
        } else {
          tv.trees.full = flipTree(tv.trees.full);
        }
        recomputeScore(draft, target);
      }
    });
    get().toast(`Mirrored layout ${axis === 'horizontal' ? 'horizontally' : 'vertically'}`, 'ok');
  },

  reflowActivePresetMarginsOrGap: () => {
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!sp || !v || !v.activePresetId) return;
    const preset = getPresetById(v.activePresetId);
    if (!preset) return;
    get().mutate('Reflow Preset Spacing', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const box = getSpreadContentBoxes(draft.config, { ...tv, sheetSplit: false }).full!;
      const rects = computePresetFramesMm(preset, box, tv.gapMm);
      const photoEls = tv.elements.filter((e): e is FreePhotoElement => e.kind === 'photo');
      photoEls.forEach((el, i) => {
        const slot = el.slotIndex ?? i;
        if (rects[slot]) {
          el.x = rects[slot].x;
          el.y = rects[slot].y;
          el.w = rects[slot].w;
          el.h = rects[slot].h;
        }
      });
    });
  },

  deleteElementById: (elId) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    get().mutate('Delete Element', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      tv.elements = tv.elements.filter((e) => e.id !== elId);
    });
    if (get().selectedElId === elId) set({ selectedElId: null, selectedPhotoId: null });
  },

  clearOrRemoveSelectedElement: () => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    if (!sp || sp.isLocked || !selEl) {
      get().removeSelectedElement();
      return;
    }
    const v = getActiveVariant(sp);
    const el = v?.elements.find((e) => e.id === selEl);
    if (el && el.kind === 'photo' && v?.activePresetId && el.photoId) {
      // Clear photo back to Unused while preserving the preset frame placeholder
      get().mutate('Clear Frame Photo', (draft) => {
        const target = draft.spreads.find((s) => s.id === sp.id)!;
        const tv = getActiveVariant(target)!;
        const hit = tv.elements.find((e): e is FreePhotoElement => e.id === selEl && e.kind === 'photo');
        if (hit) { hit.photoId = null; hit.cropPanX = 0; hit.cropPanY = 0; hit.cropZoom = 1; }
      });
      set({ selectedPhotoId: null });
      get().toast('Photo returned to Unused tray (slot kept as placeholder)', 'info');
      return;
    }
    get().removeSelectedElement();
  },

  swapFramePhotos: (elIdA, elIdB) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked || elIdA === elIdB) return;
    get().mutate('Swap Frame Photos', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const tv = getActiveVariant(target)!;
      const a = tv.elements.find((e): e is FreePhotoElement => e.id === elIdA && e.kind === 'photo');
      const b = tv.elements.find((e): e is FreePhotoElement => e.id === elIdB && e.kind === 'photo');
      if (!a || !b) return;
      const tmpId = a.photoId;
      const tmpPX = a.cropPanX;
      const tmpPY = a.cropPanY;
      const tmpZ = a.cropZoom;
      a.photoId = b.photoId;
      a.cropPanX = b.cropPanX ?? 0;
      a.cropPanY = b.cropPanY ?? 0;
      a.cropZoom = b.cropZoom ?? 1;
      b.photoId = tmpId;
      b.cropPanX = tmpPX ?? 0;
      b.cropPanY = tmpPY ?? 0;
      b.cropZoom = tmpZ ?? 1;
    });
    get().toast('Swapped photos between frames', 'ok');
  },

  setSheetSplit: (split) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    get().mutate('Toggle Sheet Split', (draft) => {
      const target = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(target)!;
      if (v.sheetSplit === split) return;
      const ids = getPlacedPhotoIds(v);
      const photos = ids.map((id) => draft.photos.find((p) => p.id === id)!).filter(Boolean);
      v.sheetSplit = split;
      if (v.editorMode === 'reactive') {
        const boxes = getSpreadContentBoxes(draft.config, v);
        if (split) {
          const mid = Math.ceil(photos.length / 2);
          v.trees = {
            full: null,
            left: mid ? selectBestLayout(photos.slice(0, mid), boxes.left!, v.gapMm, { sheetSplit: true }).tree : null,
            right: mid < photos.length ? selectBestLayout(photos.slice(mid), boxes.right!, v.gapMm, { sheetSplit: true }).tree : null,
          };
        } else {
          v.trees = {
            full: photos.length ? selectBestLayout(photos, boxes.full!, v.gapMm, { gutterX: draft.config.trimWidthMm / 2, gutterWidth: draft.config.gutterWidthMm }).tree : null,
            left: null,
            right: null,
          };
        }
        recomputeScore(draft, target);
      }
    });
  },

  createSnapshot: async (name) => {
    const proj = get().project;
    if (!proj) return;
    // Flush pending edits first so snapshot matches disk
    await window.albumApi.saveState(proj.id, proj.config, proj.chapters, proj.spreads);
    const snapshots = await window.albumApi.createSnapshot(proj.id, name || `Snapshot ${proj.snapshots.length + 1}`, 'manual');
    set((s) => ({ project: s.project ? { ...s.project, snapshots } : null }));
    get().toast(`Saved snapshot "${name || 'Snapshot'}"`, 'ok');
  },

  restoreSpreadFromSnapshot: async (snapshotId, spreadId) => {
    const proj = get().project;
    if (!proj) return;
    const saved = await window.albumApi.restoreSpreadFromSnapshot(proj.id, snapshotId, spreadId);
    if (!saved) return;
    get().mutate('Restore Spread from Snapshot', (draft) => {
      const idx = draft.spreads.findIndex((s) => s.id === spreadId);
      if (idx >= 0) draft.spreads[idx] = saved;
      else draft.spreads.push(saved);
    });
    set({ activeSpreadId: saved.id });
    get().toast('Restored spread cleanly', 'ok');
  },

  // ─── Pro Studio Actions ───────────────────────────────────────────────────
  reorderSpreads: (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    get().mutate('Reorder Spreads', (draft) => {
      if (fromIdx < 0 || fromIdx >= draft.spreads.length || toIdx < 0 || toIdx >= draft.spreads.length) return;
      const [moved] = draft.spreads.splice(fromIdx, 1);
      draft.spreads.splice(toIdx, 0, moved);
      draft.spreads.forEach((s, i) => { s.sortOrder = i; });
    });
  },

  duplicateSpread: (spreadId) => {
    const proj = get().project;
    if (!proj) return;
    let newId = '';
    get().mutate('Duplicate Spread', (draft) => {
      const idx = draft.spreads.findIndex((s) => s.id === spreadId);
      if (idx < 0) return;
      const clone: SpreadRecord = JSON.parse(JSON.stringify(draft.spreads[idx]));
      clone.id = makeId('sp');
      clone.isLocked = false;
      clone.variants.forEach((v) => {
        v.id = makeId('var');
        v.elements.forEach((e) => { e.id = makeId('el'); });
      });
      newId = clone.id;
      draft.spreads.splice(idx + 1, 0, clone);
      draft.spreads.forEach((s, i) => { s.sortOrder = i; });
    });
    if (newId) set({ activeSpreadId: newId });
    get().toast('Spread duplicated', 'ok');
  },

  applyBackground: (bg, scope) => {
    const sp = getActiveSpread(get());
    if (!sp) return;
    get().mutate(`Apply Background (${scope})`, (draft) => {
      const targets = scope === 'album' ? draft.spreads.filter((s) => !s.isLocked) : [draft.spreads.find((s) => s.id === sp.id)!].filter(Boolean);
      for (const t of targets) {
        if (t.isLocked) continue;
        const v = getActiveVariant(t);
        if (!v) continue;
        v.background = { ...bg };
        v.bgHex = bg.color;
      }
    });
    get().toast(`Applied background to ${scope === 'album' ? 'all unlocked spreads' : 'spread'}`, 'ok');
  },

  applyMaskToScope: (mask, scope) => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    if (!sp) return;
    get().mutate(`Apply Mask (${mask})`, (draft) => {
      const ensureFree = (t: SpreadRecord) => {
        const v = getActiveVariant(t);
        if (!v) return null;
        if (v.editorMode !== 'free') {
          const res = resolveVariantElements(draft.config, v);
          v.editorMode = 'free';
          v.elements = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
        }
        return v;
      };
      const targets = scope === 'album' ? draft.spreads.filter((s) => !s.isLocked) : [draft.spreads.find((s) => s.id === sp.id)!].filter(Boolean);
      for (const t of targets) {
        if (t.isLocked) continue;
        const v = ensureFree(t);
        if (!v) continue;
        for (const el of v.elements) {
          if (el.kind !== 'photo') continue;
          if (scope === 'selected' && el.id !== selEl && t.id === sp.id) continue;
          el.mask = mask;
        }
      }
    });
  },

  applyEffectToScope: (effect, scope) => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const preset = PHOTO_EFFECT_PRESETS.find((p) => p.id === effect);
    if (!sp || !preset) return;
    get().mutate(`Apply Effect (${preset.label})`, (draft) => {
      const ensureFree = (t: SpreadRecord) => {
        const v = getActiveVariant(t);
        if (!v) return null;
        if (v.editorMode !== 'free') {
          const res = resolveVariantElements(draft.config, v);
          v.editorMode = 'free';
          v.elements = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
        }
        return v;
      };
      const targets = scope === 'album' ? draft.spreads.filter((s) => !s.isLocked) : [draft.spreads.find((s) => s.id === sp.id)!].filter(Boolean);
      for (const t of targets) {
        if (t.isLocked) continue;
        const v = ensureFree(t);
        if (!v) continue;
        for (const el of v.elements) {
          if (el.kind !== 'photo') continue;
          if (scope === 'selected' && el.id !== selEl && t.id === sp.id) continue;
          el.effect = effect;
          if (effect === 'none') {
            el.shadow = undefined;
            el.borderWidthMm = 0;
          } else {
            if (preset.defaultBorderMm !== undefined) el.borderWidthMm = preset.defaultBorderMm;
            if (preset.defaultBorderColor) el.borderColor = preset.defaultBorderColor;
            if (preset.defaultCornerRadiusMm !== undefined) el.cornerRadiusMm = preset.defaultCornerRadiusMm;
            if (preset.defaultShadow) el.shadow = { ...preset.defaultShadow };
            if (preset.defaultRotation !== undefined) el.rotation = preset.defaultRotation;
            if (preset.defaultAdjustments) el.adjustments = { ...(el.adjustments || {}), ...preset.defaultAdjustments };
          }
        }
      }
    });
    get().toast(`Applied ${preset.label} effect`, 'ok');
  },

  addShapeElement: (shapeType) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    const activePage = get().pageViewMode === 'right' ? 'right' : 'left';
    let newId = '';
    get().mutate(`Add ${shapeType}`, (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const res = resolveVariantElements(draft.config, v);
      const existing = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
      const tw = draft.config.trimWidthMm;
      const th = draft.config.trimHeightMm;
      const isLine = shapeType === 'line' || shapeType === 'divider';
      const w = isLine ? Math.min(tw * 0.32, 220) : Math.min(tw * 0.24, th * 0.32);
      const h = isLine ? 6 : Math.min(th * 0.32, w);
      const pos = findSafeInsertionRect(draft.config, existing, w, h, { page: activePage, preferV: 'bottom' });
      const el: ShapeElement = {
        id: makeId('sh'),
        kind: 'shape',
        shapeType,
        name: `Shape (${shapeType})`,
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        rotation: 0,
        fill: shapeType === 'frame' ? 'transparent' : 'rgba(245,158,11,0.18)',
        stroke: '#C8A054',
        strokeWidthMm: isLine ? 1.2 : 1.5,
        cornerRadiusMm: 0,
        opacity: 1,
        visible: true,
        locked: false,
      };
      newId = el.id;
      v.elements.push(el);
    });
    if (newId) set({ selectedElId: newId, selectedPhotoId: null, rightTab: 'element' });
  },

  addDecorationElement: (assetId) => {
    const sp = getActiveSpread(get());
    const asset = DECORATION_ASSETS.find((a) => a.id === assetId);
    if (!sp || sp.isLocked || !asset) return;
    const activePage = get().pageViewMode === 'right' ? 'right' : 'left';
    let newId = '';
    get().mutate(`Add ${asset.name}`, (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const res = resolveVariantElements(draft.config, v);
      const existing = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
      const th = draft.config.trimHeightMm;
      const h = th * 0.22;
      const w = h * asset.aspect;
      const pos = findSafeInsertionRect(draft.config, existing, w, h, { page: activePage, preferV: 'top' });
      const el: DecorationElement = {
        id: makeId('deco'),
        kind: 'decoration',
        name: asset.name,
        assetId: asset.id,
        svgMarkup: asset.svgMarkup,
        tint: asset.defaultTint,
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        rotation: 0,
        opacity: 0.95,
        visible: true,
        locked: false,
      };
      newId = el.id;
      v.elements.push(el);
    });
    if (newId) set({ selectedElId: newId, selectedPhotoId: null, rightTab: 'element' });
  },

  importCustomDecoration: async () => {
    const proj = get().project;
    const sp = getActiveSpread(get());
    if (!proj || !sp || sp.isLocked) return;
    try {
      const res = await window.albumApi.importDecorationAsset(proj.id);
      if (!res) return;
      let newId = '';
      get().mutate(`Import Decoration`, (draft) => {
        const t = draft.spreads.find((s) => s.id === sp.id)!;
        const v = getActiveVariant(t)!;
        const tw = draft.config.trimWidthMm;
        const th = draft.config.trimHeightMm;
        const el: DecorationElement = {
          id: makeId('deco'),
          kind: 'decoration',
          name: res.name,
          svgMarkup: res.kind === 'svg' ? res.svgMarkup : undefined,
          imagePath: res.kind === 'png' ? res.mediaUrl : undefined,
          tint: res.kind === 'svg' ? '#C8A054' : null,
          x: Number((tw * 0.35).toFixed(2)),
          y: Number((th * 0.3).toFixed(2)),
          w: Number((th * 0.35).toFixed(2)),
          h: Number((th * 0.35).toFixed(2)),
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
        };
        newId = el.id;
        v.elements.push(el);
      });
      if (newId) set({ selectedElId: newId, selectedPhotoId: null, rightTab: 'element' });
      get().toast(`Imported decoration "${res.name}"`, 'ok');
    } catch (err) {
      get().toast(String((err as Error)?.message || err), 'err');
    }
  },

  duplicateElement: (elId) => {
    const sp = getActiveSpread(get());
    const targetId = elId || get().selectedElId;
    if (!sp || sp.isLocked || !targetId) return;
    let newId = '';
    get().mutate('Duplicate Element', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const idx = v.elements.findIndex((e) => e.id === targetId);
      if (idx < 0) return;
      const clone = JSON.parse(JSON.stringify(v.elements[idx]));
      clone.id = makeId('el');
      clone.x = Number((clone.x + 8).toFixed(2));
      clone.y = Number((clone.y + 8).toFixed(2));
      newId = clone.id;
      v.elements.splice(idx + 1, 0, clone);
    });
    if (newId) set({ selectedElId: newId });
  },

  toggleElementVisible: (elId) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    get().mutate('Toggle Layer Visibility', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const el = v.elements.find((e) => e.id === elId);
      if (el) el.visible = el.visible === false ? true : false;
    });
  },

  toggleElementLock: (elId) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    get().mutate('Toggle Layer Lock', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const el = v.elements.find((e) => e.id === elId);
      if (el) el.locked = !el.locked;
    });
  },

  renameElement: (elId, name) => {
    const sp = getActiveSpread(get());
    if (!sp) return;
    get().mutate('Rename Layer', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const el = v.elements.find((e) => e.id === elId);
      if (el) el.name = name;
    }, `rename:${elId}`);
  },

  moveLayerZ: (elId, dir) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    get().mutate('Reorder Layer', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const idx = v.elements.findIndex((e) => e.id === elId);
      if (idx < 0) return;
      const [item] = v.elements.splice(idx, 1);
      if (dir === 'up') v.elements.splice(Math.min(v.elements.length, idx + 1), 0, item);
      else if (dir === 'down') v.elements.splice(Math.max(0, idx - 1), 0, item);
      else if (dir === 'front') v.elements.push(item);
      else v.elements.unshift(item);
    });
  },

  copyPhotoStyle: () => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const v = getActiveVariant(sp);
    if (!v || !selEl) return;
    const el = v.elements.find((e): e is FreePhotoElement => e.id === selEl && e.kind === 'photo');
    if (!el) return;
    const payload: SavedStylePayload = {
      borderWidthMm: el.borderWidthMm,
      borderColor: el.borderColor,
      cornerRadiusMm: el.cornerRadiusMm,
      opacity: el.opacity,
      blendMode: el.blendMode,
      shadow: el.shadow ? { ...el.shadow } : undefined,
      mask: el.mask,
      effect: el.effect,
      adjustments: el.adjustments ? { ...el.adjustments } : undefined,
    };
    set({ copiedStyle: payload });
    get().toast('Copied photo style', 'ok');
  },

  pastePhotoStyle: () => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const style = get().copiedStyle;
    if (!sp || sp.isLocked || !selEl || !style) return;
    get().mutate('Paste Photo Style', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const el = v.elements.find((e): e is FreePhotoElement => e.id === selEl && e.kind === 'photo');
      if (!el) return;
      Object.assign(el, JSON.parse(JSON.stringify(style)));
    });
    get().toast('Pasted photo style', 'ok');
  },

  saveCurrentStyle: async (name) => {
    const proj = get().project;
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const v = getActiveVariant(sp);
    if (!proj || !v || !selEl) {
      get().toast('Select a styled photo first', 'info');
      return;
    }
    const el = v.elements.find((e): e is FreePhotoElement => e.id === selEl && e.kind === 'photo');
    if (!el) return;
    const rec: SavedStyleRecord = {
      id: makeId('sty'),
      name,
      createdAt: new Date().toISOString(),
      payload: {
        borderWidthMm: el.borderWidthMm,
        borderColor: el.borderColor,
        cornerRadiusMm: el.cornerRadiusMm,
        opacity: el.opacity,
        blendMode: el.blendMode,
        shadow: el.shadow ? { ...el.shadow } : undefined,
        mask: el.mask,
        effect: el.effect,
        adjustments: el.adjustments ? { ...el.adjustments } : undefined,
      },
    };
    const list = await window.albumApi.saveStyle(proj.id, rec);
    set((s) => ({ project: s.project ? { ...s.project, savedStyles: list } : null }));
    get().toast(`Saved style "${name}"`, 'ok');
  },

  applySavedStyle: (styleId, scope) => {
    const proj = get().project;
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    const style = proj?.savedStyles?.find((s) => s.id === styleId);
    if (!proj || !sp || !style) return;
    get().mutate(`Apply Style (${style.name})`, (draft) => {
      const targets = scope === 'album' ? draft.spreads.filter((s) => !s.isLocked) : [draft.spreads.find((s) => s.id === sp.id)!].filter(Boolean);
      for (const t of targets) {
        if (t.isLocked) continue;
        const v = getActiveVariant(t);
        if (!v) continue;
        for (const el of v.elements) {
          if (el.kind !== 'photo') continue;
          if (scope === 'selected' && el.id !== selEl && t.id === sp.id) continue;
          Object.assign(el, JSON.parse(JSON.stringify(style.payload)));
        }
      }
    });
    get().toast(`Applied "${style.name}"`, 'ok');
  },

  deleteSavedStyle: async (styleId) => {
    const proj = get().project;
    if (!proj) return;
    const list = await window.albumApi.deleteStyle(proj.id, styleId);
    set((s) => ({ project: s.project ? { ...s.project, savedStyles: list } : null }));
  },

  resetSelectedPhotoStyle: () => {
    const sp = getActiveSpread(get());
    const selEl = get().selectedElId;
    if (!sp || sp.isLocked || !selEl) return;
    get().mutate('Reset Photo Style', (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const el = v.elements.find((e): e is FreePhotoElement => e.id === selEl && e.kind === 'photo');
      if (!el) return;
      el.borderWidthMm = 0;
      el.borderColor = '#FFFFFF';
      el.cornerRadiusMm = 0;
      el.opacity = 1;
      el.blendMode = 'normal';
      el.fitMode = 'fill';
      el.flipX = false;
      el.flipY = false;
      el.mask = 'none';
      el.effect = 'none';
      el.shadow = undefined;
      el.adjustments = undefined;
    });
    get().toast('Reset photo styling', 'info');
  },

  saveActiveSpreadAsPreset: async (name) => {
    const proj = get().project;
    const sp = getActiveSpread(get());
    const v = getActiveVariant(sp);
    if (!proj || !v) return;
    const res = resolveVariantElements(proj.config, v);
    if (!res.photos.length) {
      get().toast('Add at least one photo frame first', 'info');
      return;
    }
    const box = getSpreadContentBoxes(proj.config, { ...v, sheetSplit: false }).full!;
    const preset = createPresetFromFrames(name, res.photos, box, 'editorial');
    if (!preset) return;
    const rec: CustomPresetRecord = { ...preset, isCustom: true, createdAt: new Date().toISOString() };
    const list = await window.albumApi.saveCustomPreset(proj.id, rec);
    set((s) => ({ project: s.project ? { ...s.project, customPresets: list } : null }));
    get().toast(`Saved custom preset "${rec.name}"`, 'ok');
  },

  deleteCustomPreset: async (presetId) => {
    const proj = get().project;
    if (!proj) return;
    const list = await window.albumApi.deleteCustomPreset(proj.id, presetId);
    set((s) => ({ project: s.project ? { ...s.project, customPresets: list } : null }));
  },

  exportCustomPresetsJson: async () => {
    const proj = get().project;
    if (!proj) return;
    const out = await window.albumApi.exportCustomPresetsJson(proj.id);
    if (out) get().toast(`Exported custom presets to JSON`, 'ok');
  },

  importCustomPresetsJson: async () => {
    const proj = get().project;
    if (!proj) return;
    const res = await window.albumApi.importCustomPresetsJson(proj.id);
    if (!res) return;
    set((s) => ({ project: s.project ? { ...s.project, customPresets: res.customPresets } : null }));
    get().toast(`Imported ${res.imported} custom preset(s)`, 'ok');
  },

  checkMissingPhotos: async () => {
    const proj = get().project;
    if (!proj) return;
    const res = await window.albumApi.checkMissingPhotos(proj.id);
    if (res.missingIds.length === 0) get().toast('All original photographs are linked and accessible', 'ok');
    else get().toast(`${res.missingIds.length} original photo(s) missing — use Relink Folder`, 'err');
    set((s) => ({
      project: s.project
        ? {
            ...s.project,
            photos: s.project.photos.map((p) => ({ ...p, isMissing: res.missingIds.includes(p.id) })),
          }
        : null,
    }));
  },

  relinkMissingFolder: async () => {
    const proj = get().project;
    if (!proj) return;
    const res = await window.albumApi.relinkMissingFolder(proj.id);
    if (res.relinked > 0) {
      set((s) => ({ project: s.project ? { ...s.project, photos: res.photos } : null }));
      get().toast(`Relinked ${res.relinked} missing photograph(s)`, 'ok');
    } else {
      get().toast('No missing files matched in selected folder', 'info');
    }
  },

  importPsdToSpread: async () => {
    const proj = get().project;
    const sp = getActiveSpread(get());
    if (!proj || !sp) return;
    set({ busyMessage: 'Parsing layered PSD document…' });
    try {
      const res = await window.albumApi.importPsd(proj.id, true);
      if (!res) return;
      get().mutate('Import PSD Layers', (draft) => {
        const t = draft.spreads.find((s) => s.id === sp.id)!;
        const v = getActiveVariant(t)!;
        if (v.editorMode !== 'free') {
          const existing = resolveVariantElements(draft.config, v);
          v.editorMode = 'free';
          v.elements = [...existing.photos, ...existing.texts, ...existing.shapes, ...existing.decorations];
        }
        for (const el of res.elements) {
          if (el.kind === 'decoration' && el.imagePath && !el.imagePath.startsWith('media://')) {
            const fname = el.imagePath.split(/[\\/]/).pop() || '';
            el.imagePath = `media://${encodeURIComponent(proj.id)}/assets/${encodeURIComponent(fname)}`;
          }
          v.elements.push(el);
        }
      });
      set({ psdReport: res.report });
      get().toast(`Imported ${res.report.importedLayers} layer(s) from ${res.report.filename}`, 'ok');
    } catch (err) {
      get().toast(`PSD import failed: ${String((err as Error)?.message || err)}`, 'err');
    } finally {
      set({ busyMessage: null });
    }
  },

  exportProofingBundle: async (password) => {
    const proj = get().project;
    if (!proj) return;
    set({ busyMessage: 'Generating offline HTML client proofing bundle…' });
    try {
      const res = await window.albumApi.exportProofingBundle(proj.id, password);
      if (!res) return;
      get().toast(`Exported offline proof (${res.spreadCount} spreads)`, 'ok');
      await window.albumApi.openPath(res.htmlPath);
    } catch (err) {
      get().toast(String((err as Error)?.message || err), 'err');
    } finally {
      set({ busyMessage: null });
    }
  },

  importProofingComments: async () => {
    const proj = get().project;
    if (!proj) return;
    const res = await window.albumApi.importProofingComments(proj.id);
    if (!res) return;
    set((s) => ({ project: s.project ? { ...s.project, proofComments: res.comments } : null }));
    get().toast(`Imported ${res.imported} client proofing comment(s)`, 'ok');
  },

  applyTheme: (theme, scope) => {
    const sp = getActiveSpread(get());
    if (!sp) return;
    get().mutate(`Apply Theme (${theme.name})`, (draft) => {
      const targets = scope === 'album' ? draft.spreads.filter((s) => !s.isLocked) : [draft.spreads.find((s) => s.id === sp.id)!].filter(Boolean);
      for (const t of targets) {
        if (t.isLocked) continue;
        const v = getActiveVariant(t);
        if (!v) continue;
        v.background = { ...theme.background };
        v.bgHex = theme.background.color;
        v.gapMm = theme.gapMm;
        if (v.editorMode !== 'free') {
          const res = resolveVariantElements(draft.config, v);
          v.editorMode = 'free';
          v.elements = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
        }
        for (const el of v.elements) {
          if (el.kind === 'photo') {
            el.borderWidthMm = theme.borderWidthMm;
            el.borderColor = theme.borderColor;
            el.cornerRadiusMm = theme.cornerRadiusMm;
            el.effect = theme.photoEffect;
          } else if (el.kind === 'text') {
            el.fontFamily = el.fontSizeMm >= 10 ? theme.fontHeading : theme.fontBody;
            el.color = el.fontSizeMm >= 10 ? theme.headingColor : theme.bodyColor;
          }
        }
      }
    });
    get().toast(`Applied theme "${theme.name}" to ${scope === 'album' ? 'album' : 'spread'}`, 'ok');
  },

  addTypographyPreset: (preset) => {
    const sp = getActiveSpread(get());
    if (!sp || sp.isLocked) return;
    const activePage = get().pageViewMode === 'right' ? 'right' : 'left';
    let newId = '';
    get().mutate(`Add ${preset.label}`, (draft) => {
      const t = draft.spreads.find((s) => s.id === sp.id)!;
      const v = getActiveVariant(t)!;
      const res = resolveVariantElements(draft.config, v);
      const existing = [...res.photos, ...res.texts, ...res.shapes, ...res.decorations];
      const w = Math.min(draft.config.trimWidthMm * 0.42, 220);
      const h = Math.max(24, preset.fontSizeMm * 2.4);
      const pos = findSafeInsertionRect(draft.config, existing, w, h, { page: activePage, preferV: 'bottom' });
      const el: TextElement = {
        id: makeId('txt'),
        kind: 'text',
        name: preset.label,
        text: preset.text,
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        fontFamily: preset.fontFamily,
        fontSizeMm: preset.fontSizeMm,
        fontWeight: preset.fontWeight,
        fontStyle: preset.fontStyle,
        letterSpacing: preset.letterSpacing,
        lineHeight: preset.lineHeight,
        align: 'center',
        color: preset.color,
        rotation: 0,
        opacity: 1,
        visible: true,
      };
      newId = el.id;
      v.elements.push(el);
    });
    if (newId) set({ selectedElId: newId, selectedPhotoId: null, rightTab: 'element' });
  },

  exportPortableBackup: async () => {
    const proj = get().project;
    if (!proj) return;
    const out = await window.albumApi.exportPortableProject(proj.id);
    if (out) get().toast('Portable project ZIP backup saved', 'ok');
  },
}));
