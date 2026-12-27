/**
 * Demo Asset Manifest & Download Progress Types
 * Kept completely independent of the editor so collections can be updated or mirrored
 * as GitHub Release assets without changing editor code.
 */

export type DemoMode = 'explore' | 'ready_made';

export interface DemoPhotoAsset {
  id: string;
  filename: string;
  title: string;
  url: string;
  sourceUrl: string;
  photographer: string;
  license: string;
  licenseUrl: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
  fileSizeBytes: number;
  sha1: string | null;
}

export interface DemoCollectionManifest {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  photoCount: number;
  estimatedSizeBytes: number;
  source: string;
  photos: DemoPhotoAsset[];
}

export interface DemoManifest {
  schemaVersion: number;
  generatedAt: string;
  hostingNote: string;
  collections: DemoCollectionManifest[];
}

export interface DemoCollectionStatus {
  id: string;
  cachedCount: number;
  totalCount: number;
  cachedBytes: number;
  isCached: boolean;
}

export interface DemoProgressEvent {
  collectionId: string;
  phase: 'downloading' | 'importing' | 'building' | 'done' | 'error' | 'cancelled';
  current: number;
  total: number;
  bytesDownloaded: number;
  totalBytes: number;
  speedBps: number;
  message: string;
}
