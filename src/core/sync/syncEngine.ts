import type { SyncResult, SyncSettings } from '../../types';
import { applyWorkspaceSync } from '../storage/backup';
import { syncStorage } from '../storage/db';
import { mergeWorkspaceSnapshots, stableJson } from '../storage/syncMerge';
import { createGitHubGistProvider } from './githubGistProvider';
import { SyncError } from './types';
import { createWebDavProvider } from './webdavProvider';

let syncing = false;

function createProvider(settings: SyncSettings) {
  if (settings.backend === 'github-gist') return createGitHubGistProvider(settings.githubGist);
  if (settings.backend === 'webdav') return createWebDavProvider(settings.webdav);
  throw new SyncError('sync.errorDisabled');
}

export async function testWorkspaceSyncConnection(settings: SyncSettings, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await createProvider(settings).testConnection(signal);
}

function sameConfiguration(a: SyncSettings, b: SyncSettings) {
  return a.backend === b.backend
    && stableJson(a.githubGist) === stableJson(b.githubGist) && stableJson(a.webdav) === stableJson(b.webdav);
}

async function sync(settings: SyncSettings, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const provider = createProvider(settings);
  const originalSettings = await syncStorage.readSettings();
  const remote = await provider.pull(signal);
  signal?.throwIfAborted();
  const now = Date.now();
  const { snapshot, localChanged } = await applyWorkspaceSync(remote, now, signal);
  try {
    signal?.throwIfAborted();
    const { createdRemoteId } = await provider.push(snapshot, signal);
    const { annotations, vocab, bookmarks, documents } = snapshot.data;
    const direction = !remote || !localChanged ? 'pushed'
      : stableJson(snapshot.data) === stableJson(mergeWorkspaceSnapshots(remote, remote, now).data)
        ? 'pulled' : 'merged';
    const result: SyncResult = {
      direction,
      annotations: annotations.length,
      vocab: vocab.length,
      bookmarks: bookmarks?.length ?? 0,
      documents: documents.length,
      syncedAt: Date.now(),
      ...(createdRemoteId ? { createdRemoteId } : {}),
    };
    await syncStorage.updateSettings((current) => {
      if (!sameConfiguration(originalSettings, current)) return current;
      return {
        ...settings,
        autoSyncOnLaunch: sameConfiguration(settings, current) ? current.autoSyncOnLaunch : settings.autoSyncOnLaunch,
        lastSyncedAt: result.syncedAt,
        lastSyncSummary: JSON.stringify(result),
        githubGist: createdRemoteId ? { ...settings.githubGist, gistId: createdRemoteId } : settings.githubGist,
      };
    });
    return { ...result, localChanged };
  } catch (error) {
    // A failed push leaves a committed pull available locally and can be retried.
    if (localChanged) {
      throw error instanceof SyncError
        ? new SyncError(error.key, error.status, true, { cause: error })
        : new SyncError('sync.errorFailed', undefined, true, { cause: error });
    }
    throw error;
  }
}

export async function runWorkspaceSync(settings: SyncSettings, signal?: AbortSignal): Promise<SyncResult & { localChanged: boolean }> {
  if (syncing) throw new SyncError('sync.errorBusy');
  syncing = true;
  try {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks) return await sync(settings, signal);
    return await locks.request('lexipdf-workspace-sync', { ifAvailable: true }, async (lock) => {
      if (!lock) throw new SyncError('sync.errorBusy');
      return sync(settings, signal);
    });
  } finally {
    syncing = false;
  }
}
