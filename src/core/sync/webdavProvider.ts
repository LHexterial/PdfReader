import { syncFetch } from '../../platform/sync';
import type { SyncFetch } from '../../platform/sync';
import type { WebDavSyncConfig } from '../../types';
import { parseSyncSnapshot, serializeSyncSnapshot, SyncError, validateSyncUrl } from './types';
import type { RemoteSyncProvider } from './types';

function requireOk(response: Response) {
  if (response.ok) return;
  if (response.status === 401 || response.status === 403) throw new SyncError('sync.errorDavAuth', response.status);
  if (response.status === 404 || response.status === 409) throw new SyncError('sync.errorDavPath', response.status);
  throw new SyncError('sync.errorDavHttp', response.status);
}

export function createWebDavProvider(config: WebDavSyncConfig, request: SyncFetch = syncFetch): RemoteSyncProvider {
  const url = validateSyncUrl(config.url);

  async function send(method: string, signal?: AbortSignal, body?: string, target = url) {
    if (config.username.includes(':')) throw new SyncError('sync.errorDavUsername');
    const bytes = new TextEncoder().encode(`${config.username}:${config.password}`);
    const authorization = `Basic ${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
    try {
      return await request(target.href, {
        method, signal, body,
        headers: {
          Authorization: authorization,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
        },
      });
    } catch (error) {
      if (error instanceof TypeError && !signal?.aborted) throw new SyncError('sync.errorDavCors');
      throw error;
    }
  }

  return {
    async testConnection(signal) {
      const response = await send('OPTIONS', signal);
      if (response.status === 404) requireOk(await send('OPTIONS', signal, undefined, new URL('.', url)));
      else requireOk(response);
    },
    async pull(signal) {
      const response = await send('GET', signal);
      if (response.status === 404) return null;
      requireOk(response);
      return parseSyncSnapshot(await response.text());
    },
    async push(snapshot, signal) {
      requireOk(await send('PUT', signal, serializeSyncSnapshot(snapshot)));
      return {};
    },
  };
}
