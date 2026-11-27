import { syncFetch } from '../../platform/sync';
import type { SyncFetch } from '../../platform/sync';
import type { GitHubGistSyncConfig } from '../../types';
import { parseSyncSnapshot, serializeSyncSnapshot, SyncError, validateSyncUrl } from './types';
import type { RemoteSyncProvider } from './types';

const GISTS = 'https://api.github.com/gists';
const RAW_ORIGIN = 'https://gist.githubusercontent.com';

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface Gist {
  id?: string;
  public?: boolean;
  files?: Record<string, GistFile | undefined>;
}

function gistRawUrl(value?: string): string {
  try {
    const url = validateSyncUrl(value ?? '');
    if (url.origin === RAW_ORIGIN) return url.href;
  } catch {
    // Malformed raw URLs use the same diagnostic as unexpected origins.
  }
  throw new SyncError('sync.errorGistRawUrl');
}

function requireOk(response: Response) {
  if (response.ok) return;
  switch (response.status) {
    case 401: throw new SyncError('sync.errorGistToken', 401);
    case 403: throw new SyncError('sync.errorGistPermission', 403);
    case 404: throw new SyncError('sync.errorGistMissing', 404);
    default: throw new SyncError('sync.errorGistHttp', response.status);
  }
}

export function createGitHubGistProvider(config: GitHubGistSyncConfig, request: SyncFetch = syncFetch): RemoteSyncProvider {
  const token = config.token.trim();
  const filename = config.filename.trim() || 'lexipdf-sync.json';
  let gistId = config.gistId.trim();
  // Recheck imported targets after both pull and test. Creation already has an
  // explicit visibility setting, so its returned ID can be used immediately.
  let verifiedId: string | undefined;

  function gistUrl() {
    if (!/^[\w-]+$/.test(gistId)) throw new SyncError('sync.errorGistId');
    return `${GISTS}/${gistId}`;
  }

  async function api(url: string, init: RequestInit) {
    if (!token) throw new SyncError('sync.errorGistToken');
    let response: Response;
    try {
      response = await request(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          ...init.headers,
        },
      });
    } catch (error) {
      if (error instanceof TypeError && !init.signal?.aborted) throw new SyncError('sync.errorGistNetwork');
      throw error;
    }
    requireOk(response);
    const scopes = response.headers.get('X-OAuth-Scopes');
    if (scopes !== null && !scopes.split(',').some((scope) => scope.trim() === 'gist')) {
      throw new SyncError('sync.errorGistPermission');
    }
    return response;
  }

  async function getGist(signal?: AbortSignal) {
    const gist = await (await api(gistUrl(), { signal })).json() as Gist;
    if (gist?.public !== false) throw new SyncError('sync.errorGistPublic');
    verifiedId = gistId;
    return gist;
  }

  return {
    async testConnection(signal) {
      if (gistId) await getGist(signal);
      else await api(`${GISTS}?per_page=1`, { signal });
    },
    async pull(signal) {
      if (!gistId) return null;
      const { files } = await getGist(signal);
      const file = files && Object.hasOwn(files, filename) ? files[filename] : undefined;
      if (!file) return null;
      if (file.truncated) {
        const url = gistRawUrl(file.raw_url);
        // GitHub secret Gists expose raw files by URL. Keep the token on api.github.com.
        let raw: Response;
        try {
          raw = await request(url, { signal });
        } catch (error) {
          if (error instanceof TypeError && !signal?.aborted) throw new SyncError('sync.errorGistNetwork');
          throw error;
        }
        requireOk(raw);
        return parseSyncSnapshot(await raw.text());
      }
      return parseSyncSnapshot(file.content ?? '');
    },
    async push(snapshot, signal) {
      if (gistId && verifiedId !== gistId) await getGist(signal);
      const files = { [filename]: { content: serializeSyncSnapshot(snapshot) } };
      const response = await api(gistId ? gistUrl() : GISTS, {
        method: gistId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gistId ? { files } : { public: false, description: 'LexiPDF', files }),
        signal,
      });
      if (gistId) return {};
      const created = await response.json() as Gist;
      if (!created?.id || !/^[\w-]+$/.test(created.id)) throw new SyncError('sync.errorGistId');
      if (created.public === true) throw new SyncError('sync.errorGistPublic');
      gistId = created.id;
      verifiedId = gistId;
      return { createdRemoteId: gistId };
    },
  };
}
