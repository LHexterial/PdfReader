import { enMessages } from '../../i18n/en';
import type { MessageKey } from '../../i18n/en';
import type { WorkspaceBackupV1 } from '../../types';
import { parseWorkspaceBackup } from '../storage/backup';
import { redactTranslation } from '../storage/syncMerge';

export interface RemoteSyncProvider {
  testConnection(signal?: AbortSignal): Promise<void>;
  pull(signal?: AbortSignal): Promise<WorkspaceBackupV1 | null>;
  push(snapshot: WorkspaceBackupV1, signal?: AbortSignal): Promise<{ createdRemoteId?: string }>;
}

type SyncErrorKey = Extract<MessageKey, `sync.error${string}`>;

export class SyncError extends Error {
  constructor(
    readonly key: SyncErrorKey,
    readonly status?: number,
    readonly localChanged = false,
    options?: ErrorOptions,
  ) {
    super(enMessages[key].replace('{status}', String(status ?? '')), options);
    this.name = 'SyncError';
  }
}

export function validateSyncUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SyncError('sync.errorUrl');
  }
  const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((!loopback && url.protocol !== 'https:') || url.username || url.password || url.hash) {
    throw new SyncError('sync.errorUrl');
  }
  return url;
}

export function parseSyncSnapshot(text: string): WorkspaceBackupV1 {
  try {
    const snapshot = parseWorkspaceBackup(text);
    delete snapshot.data.chats;
    return snapshot;
  } catch {
    throw new SyncError('sync.errorSnapshot');
  }
}

export function serializeSyncSnapshot(snapshot: WorkspaceBackupV1): string {
  // Rebuild the allowlisted backup envelope even when a caller supplies extra fields.
  const clean = parseSyncSnapshot(JSON.stringify(snapshot));
  const translationSettings = redactTranslation(clean.data.translationSettings);
  return JSON.stringify({
    ...clean,
    includesApiKey: false,
    data: { ...clean.data, translationSettings },
  });
}
