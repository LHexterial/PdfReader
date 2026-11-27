export type SyncBackendKind = 'none' | 'github-gist' | 'webdav';

export interface GitHubGistSyncConfig {
  token: string;
  gistId: string;
  filename: string;
}

export interface WebDavSyncConfig {
  url: string;
  username: string;
  password: string;
}

export interface SyncSettings {
  backend: SyncBackendKind;
  autoSyncOnLaunch: boolean;
  githubGist: GitHubGistSyncConfig;
  webdav: WebDavSyncConfig;
  lastSyncedAt?: number;
  lastSyncSummary?: string;
}

export interface SyncTombstones {
  annotations: Record<string, number>;
  vocab: Record<string, number>;
  bookmarks: Record<string, number>;
}

export interface SyncResult {
  direction: 'pushed' | 'pulled' | 'merged';
  annotations: number;
  vocab: number;
  bookmarks: number;
  documents: number;
  syncedAt: number;
  createdRemoteId?: string;
}
