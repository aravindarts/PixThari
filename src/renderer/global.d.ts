import type { AlbumApi } from '../../electron/preload';

declare global {
  interface Window {
    albumApi: AlbumApi;
  }
}

export {};
