import { contextBridge, ipcRenderer } from 'electron';
import type {
  ChapterRecord,
  ExportOptions,
  ExportProgressEvent,
  ExportValidationResult,
  ImportProgressEvent,
  PhotoRecord,
  ProjectConfig,
  ProjectState,
  ProjectSummary,
  SnapshotRecord,
  SpreadRecord,
} from '../src/shared/types';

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
  saveState: (projectId: string, config: ProjectConfig, chapters: ChapterRecord[], spreads: SpreadRecord[]) => Promise<void>;
  importPhotos: (projectId: string, chapterId: string | null) => Promise<{ added: PhotoRecord[]; skipped: number; cancelled: boolean }>;
  cancelImport: () => Promise<void>;
  onImportProgress: (cb: (ev: ImportProgressEvent) => void) => () => void;
  updatePhoto: (projectId: string, photoId: string, patch: Partial<PhotoRecord>) => Promise<void>;
  scanDuplicates: (projectId: string) => Promise<{ groupCount: number; photos: PhotoRecord[] }>;
  createSnapshot: (projectId: string, name: string, kind: 'manual' | 'auto' | 'pre_export') => Promise<SnapshotRecord[]>;
  restoreSpreadFromSnapshot: (projectId: string, snapshotId: string, spreadId: string) => Promise<SpreadRecord | null>;
  pickExportFolder: () => Promise<string | null>;
  validateExport: (projectId: string, rangeStr: string, dpi: number) => Promise<ExportValidationResult>;
  startExport: (projectId: string, opts: ExportOptions) => Promise<{ exportedCount: number; outputDir: string }>;
  onExportProgress: (cb: (ev: ExportProgressEvent) => void) => () => void;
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
  onExportProgress: (cb) => {
    const handler = (_: unknown, ev: ExportProgressEvent) => cb(ev);
    ipcRenderer.on('export:progress', handler);
    return () => ipcRenderer.removeListener('export:progress', handler);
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
