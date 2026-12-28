import { contextBridge, ipcRenderer } from 'electron';
import type {
  ChapterRecord,
  CustomPresetRecord,
  ExportOptions,
  ExportProgressEvent,
  ExportValidationResult,
  ImportProgressEvent,
  PhotoRecord,
  ProjectConfig,
  ProjectState,
  ProjectSummary,
  ProofCommentRecord,
  PsdImportReport,
  SavedStyleRecord,
  SnapshotRecord,
  SpreadElement,
  SpreadRecord,
} from '../src/shared/types';
import type { DemoCollectionStatus, DemoManifest, DemoMode, DemoProgressEvent } from '../src/shared/demoTypes';

export interface AlbumApi {
  listProjects: () => Promise<ProjectSummary[]>;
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
  }) => Promise<ProjectState>;
  createDemoProject: () => Promise<ProjectState>;
  openProject: (projectId: string) => Promise<ProjectState>;
  deleteProject: (projectId: string) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<ProjectSummary>;
  renameProject: (projectId: string, name: string) => Promise<void>;
  backupProject: (projectId: string) => Promise<string>;
  verifyIntegrity: (projectId: string) => Promise<{ ok: boolean; sqliteIntegrity: string; revision: number; missingMediaRefs: string[]; backupFiles: string[] }>;
  saveState: (projectId: string, config: ProjectConfig, chapters: ChapterRecord[], spreads: SpreadRecord[]) => Promise<{ revision: number; savedAt: string; missingMediaRefs: string[] }>;
  importPhotos: (projectId: string, chapterId: string | null) => Promise<{ added: PhotoRecord[]; skipped: number; cancelled: boolean }>;
  cancelImport: () => Promise<void>;
  onImportProgress: (cb: (ev: ImportProgressEvent) => void) => () => void;
  updatePhoto: (projectId: string, photoId: string, patch: Partial<PhotoRecord>) => Promise<void>;
  scanDuplicates: (projectId: string) => Promise<{ groupCount: number; photos: PhotoRecord[] }>;
  createSnapshot: (projectId: string, name: string, kind: 'manual' | 'auto' | 'pre_export') => Promise<SnapshotRecord[]>;
  restoreSpreadFromSnapshot: (projectId: string, snapshotId: string, spreadId: string) => Promise<SpreadRecord | null>;
  pickExportFolder: () => Promise<string | null>;
  validateExport: (projectId: string, rangeStr: string, dpi: number) => Promise<ExportValidationResult>;
  startExport: (projectId: string, opts: ExportOptions) => Promise<{ exportedCount: number; outputDir: string; cancelled?: boolean }>;
  cancelExport: () => Promise<void>;
  onExportProgress: (cb: (ev: ExportProgressEvent) => void) => () => void;
  checkMissingPhotos: (projectId: string) => Promise<{ missingIds: string[]; total: number }>;
  relinkMissingFolder: (projectId: string) => Promise<{ relinked: number; photos: PhotoRecord[] }>;
  importDecorationAsset: (projectId: string) => Promise<
    | null
    | { kind: 'svg'; name: string; svgMarkup: string }
    | { kind: 'png'; name: string; imagePath: string; mediaUrl: string }
  >;
  saveCustomPreset: (projectId: string, preset: CustomPresetRecord) => Promise<CustomPresetRecord[]>;
  deleteCustomPreset: (projectId: string, presetId: string) => Promise<CustomPresetRecord[]>;
  exportCustomPresetsJson: (projectId: string) => Promise<string | null>;
  importCustomPresetsJson: (projectId: string) => Promise<{ imported: number; customPresets: CustomPresetRecord[] } | null>;
  saveStyle: (projectId: string, style: SavedStyleRecord) => Promise<SavedStyleRecord[]>;
  deleteStyle: (projectId: string, styleId: string) => Promise<SavedStyleRecord[]>;
  importPsd: (projectId: string, useRasterFallback?: boolean) => Promise<{ elements: SpreadElement[]; report: PsdImportReport } | null>;
  exportProofingBundle: (projectId: string, password?: string) => Promise<{ htmlPath: string; spreadCount: number } | null>;
  importProofingComments: (projectId: string) => Promise<{ imported: number; comments: ProofCommentRecord[] } | null>;
  saveProofComment: (projectId: string, comment: ProofCommentRecord) => Promise<ProofCommentRecord[]>;
  deleteProofComment: (projectId: string, commentId: string) => Promise<ProofCommentRecord[]>;
  exportPortableProject: (projectId: string) => Promise<string | null>;
  getDemoManifest: () => Promise<{ manifest: DemoManifest; statuses: DemoCollectionStatus[] }>;
  startDemo: (input: { collectionId: string; mode: DemoMode }) => Promise<{ state: ProjectState; skipped: number }>;
  importDemoIntoProject: (input: { projectId: string; collectionId: string }) => Promise<{ added: PhotoRecord[]; skipped: number }>;
  cancelDemoDownload: () => Promise<void>;
  clearDemoCache: () => Promise<{ freedBytes: number; statuses: DemoCollectionStatus[] }>;
  resetDemoProjects: () => Promise<{ removed: number }>;
  saveDemoAsPersonal: (projectId: string) => Promise<ProjectSummary | null>;
  onDemoProgress: (cb: (ev: DemoProgressEvent) => void) => () => void;
  onMenuUndo: (cb: () => void) => () => void;
  onMenuRedo: (cb: () => void) => () => void;
  openPath: (targetPath: string) => Promise<void>;
}

const api: AlbumApi = {
  listProjects: () => ipcRenderer.invoke('project:list'),
  createProject: (input) => ipcRenderer.invoke('project:create', input),
  createDemoProject: () => ipcRenderer.invoke('project:createDemo'),
  openProject: (id) => ipcRenderer.invoke('project:open', id),
  deleteProject: (id) => ipcRenderer.invoke('project:delete', id),
  duplicateProject: (id) => ipcRenderer.invoke('project:duplicate', id),
  renameProject: (id, name) => ipcRenderer.invoke('project:rename', id, name),
  backupProject: (id) => ipcRenderer.invoke('project:backup', id),
  verifyIntegrity: (id) => ipcRenderer.invoke('project:verifyIntegrity', id),
  saveState: (id, config, chapters, spreads) => ipcRenderer.invoke('album:saveState', id, config, chapters, spreads),
  importPhotos: (id, chapterId) => ipcRenderer.invoke('photos:import', id, chapterId),
  cancelImport: () => ipcRenderer.invoke('photos:cancelImport'),
  onImportProgress: (cb) => {
    const handler = (_: unknown, ev: ImportProgressEvent) => cb(ev);
    ipcRenderer.on('photos:progress', handler);
    return () => ipcRenderer.removeListener('photos:progress', handler);
  },
  updatePhoto: (id, photoId, patch) => ipcRenderer.invoke('photos:update', id, photoId, patch),
  scanDuplicates: (id) => ipcRenderer.invoke('photos:scanDuplicates', id),
  createSnapshot: (id, name, kind) => ipcRenderer.invoke('album:createSnapshot', id, name, kind),
  restoreSpreadFromSnapshot: (id, snapId, spId) => ipcRenderer.invoke('album:restoreSpread', id, snapId, spId),
  pickExportFolder: () => ipcRenderer.invoke('export:pickFolder'),
  validateExport: (id, rangeStr, dpi) => ipcRenderer.invoke('export:validate', id, rangeStr, dpi),
  startExport: (id, opts) => ipcRenderer.invoke('export:start', id, opts),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  onExportProgress: (cb) => {
    const handler = (_: unknown, ev: ExportProgressEvent) => cb(ev);
    ipcRenderer.on('export:progress', handler);
    return () => ipcRenderer.removeListener('export:progress', handler);
  },
  checkMissingPhotos: (id) => ipcRenderer.invoke('photos:checkMissing', id),
  relinkMissingFolder: (id) => ipcRenderer.invoke('photos:relinkFolder', id),
  importDecorationAsset: (id) => ipcRenderer.invoke('assets:importDecoration', id),
  saveCustomPreset: (id, preset) => ipcRenderer.invoke('presets:saveCustom', id, preset),
  deleteCustomPreset: (id, presetId) => ipcRenderer.invoke('presets:deleteCustom', id, presetId),
  exportCustomPresetsJson: (id) => ipcRenderer.invoke('presets:exportJson', id),
  importCustomPresetsJson: (id) => ipcRenderer.invoke('presets:importJson', id),
  saveStyle: (id, style) => ipcRenderer.invoke('styles:save', id, style),
  deleteStyle: (id, styleId) => ipcRenderer.invoke('styles:delete', id, styleId),
  importPsd: (id, fallback = true) => ipcRenderer.invoke('psd:import', id, fallback),
  exportProofingBundle: (id, password) => ipcRenderer.invoke('proofing:export', id, password),
  importProofingComments: (id) => ipcRenderer.invoke('proofing:importComments', id),
  saveProofComment: (id, c) => ipcRenderer.invoke('proofing:saveComment', id, c),
  deleteProofComment: (id, cid) => ipcRenderer.invoke('proofing:deleteComment', id, cid),
  exportPortableProject: (id) => ipcRenderer.invoke('project:exportPortable', id),
  getDemoManifest: () => ipcRenderer.invoke('demo:getManifest'),
  startDemo: (input) => ipcRenderer.invoke('demo:start', input),
  importDemoIntoProject: (input) => ipcRenderer.invoke('demo:importIntoProject', input),
  cancelDemoDownload: () => ipcRenderer.invoke('demo:cancel'),
  clearDemoCache: () => ipcRenderer.invoke('demo:clearCache'),
  resetDemoProjects: () => ipcRenderer.invoke('demo:reset'),
  saveDemoAsPersonal: (id) => ipcRenderer.invoke('project:saveDemoAsPersonal', id),
  onDemoProgress: (cb) => {
    const handler = (_: unknown, ev: DemoProgressEvent) => cb(ev);
    ipcRenderer.on('demo:progress', handler);
    return () => ipcRenderer.removeListener('demo:progress', handler);
  },
  onMenuUndo: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('menu:undo', handler);
    return () => ipcRenderer.removeListener('menu:undo', handler);
  },
  onMenuRedo: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('menu:redo', handler);
    return () => ipcRenderer.removeListener('menu:redo', handler);
  },
  openPath: (targetPath) => ipcRenderer.invoke('system:openPath', targetPath),
};

contextBridge.exposeInMainWorld('albumApi', api);
