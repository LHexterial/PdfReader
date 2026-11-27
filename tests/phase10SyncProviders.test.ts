import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { annotationStorage, defaultSyncSettings, getDatabase, syncStorage, translationStorage } from '../src/core/storage/db';
import { createGitHubGistProvider } from '../src/core/sync/githubGistProvider';
import { runWorkspaceSync } from '../src/core/sync/syncEngine';
import { SyncError, validateSyncUrl } from '../src/core/sync/types';
import { createWebDavProvider } from '../src/core/sync/webdavProvider';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import type { AnnotationRecord, SyncSettings, WorkspaceBackupV1 } from '../src/types';

const gistApi = 'https://api.github.com/gists';
const filename = 'lexipdf-sync.json';
const gistConfig = { token: 'gist-token', gistId: '', filename };
const davConfig = { url: 'https://dav.example.test/folder/lexipdf-sync.json', username: '用户', password: '密码é🔒' };
const note: AnnotationRecord = {
  id: 'cloud-note', documentId: 'doc', pageNumber: 1, kind: 'note', color: 'mint',
  rects: [], quote: '', comment: 'From the cloud', createdAt: 1, updatedAt: 2,
};
const snapshot: WorkspaceBackupV1 = {
  format: 'lexipdf-workspace-backup', version: 1, appVersion: '0.4.0', exportedAt: 1, includesApiKey: true,
  data: {
    documents: [], annotations: [note], vocab: [], bookmarks: [],
    translationSettings: { ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: 'from-remote' } },
  },
};
const webdav: SyncSettings = { ...defaultSyncSettings, backend: 'webdav', webdav: davConfig };

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all((['documents', 'annotations', 'vocab', 'bookmarks', 'settings'] as const).map((store) => db.clear(store)));
});

afterEach(() => vi.unstubAllGlobals());

describe('GitHub Gist provider', () => {
  it('creates a secret Gist and sends subsequent updates via PATCH', async () => {
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ id: 'new-id', public: false }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ id: 'new-id', public: false }));
    const provider = createGitHubGistProvider(gistConfig, request);
    expect(await provider.pull()).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(await provider.push(snapshot)).toEqual({ createdRemoteId: 'new-id' });
    expect(await provider.push(snapshot)).toEqual({});
    expect(request).toHaveBeenNthCalledWith(1, gistApi, expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer gist-token', Accept: 'application/vnd.github+json' }),
    }));
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body.public).toBe(false);
    expect(body.files[filename].content).not.toMatch(/apiKey|from-remote/);
    expect(request).toHaveBeenNthCalledWith(2, `${gistApi}/new-id`, expect.objectContaining({ method: 'PATCH' }));
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).not.toHaveProperty('public');
  });

  it('follows a truncated file’s trusted raw URL without forwarding the token', async () => {
    const rawUrl = `https://gist.githubusercontent.com/reader/gist-id/raw/hash/${filename}`;
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({
        public: false, files: { [filename]: { truncated: true, raw_url: rawUrl, content: '{"partial":' } },
      }))
      .mockResolvedValueOnce(Response.json(snapshot))
      .mockResolvedValueOnce(Response.json({ public: false, files: {} }));
    const provider = createGitHubGistProvider({ ...gistConfig, gistId: 'gist-id' }, request);
    const signal = new AbortController().signal;
    expect(await provider.pull(signal)).toMatchObject({ data: { annotations: [note] } });
    expect(request).toHaveBeenNthCalledWith(2, rawUrl, { signal });
    expect(await provider.pull()).toBeNull();
  });

  it('rejects public Gists and foreign raw URLs before uploading or fetching their content', async () => {
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ public: true }))
      .mockResolvedValueOnce(Response.json({ public: false, files: {
        [filename]: { truncated: true, raw_url: 'https://other.example.test/archive' },
      } }));
    const config = { ...gistConfig, gistId: 'gist-id' };
    await expect(createGitHubGistProvider(config, request).push(snapshot)).rejects.toMatchObject({ key: 'sync.errorGistPublic' });
    await expect(createGitHubGistProvider(config, request).pull()).rejects.toMatchObject({ key: 'sync.errorGistRawUrl' });
    expect(request.mock.calls.map(([url]) => url)).toEqual([`${gistApi}/gist-id`, `${gistApi}/gist-id`]);
  });

  it.each([
    [401, 'sync.errorGistToken', /token.*401/i],
    [403, 'sync.errorGistPermission', /gist scope.*403/i],
    [404, 'sync.errorGistMissing', /not found.*404/i],
  ])('identifies HTTP %s during a connection test', async (status, key, message) => {
    const provider = createGitHubGistProvider({ ...gistConfig, gistId: 'gist-id' }, async () => new Response(null, { status }));
    await expect(provider.testConnection()).rejects.toMatchObject({ key, status, message: expect.stringMatching(message) });
  });

  it('checks classic token scope before the first sync when GitHub exposes it', async () => {
    const request = vi.fn(async () => Response.json([], { headers: { 'X-OAuth-Scopes': 'repo, user' } }));
    await expect(createGitHubGistProvider(gistConfig, request).testConnection()).rejects.toMatchObject({
      key: 'sync.errorGistPermission',
    });
    expect(request).toHaveBeenCalledWith(`${gistApi}?per_page=1`, expect.anything());
  });
});

describe('WebDAV provider', () => {
  it('encodes Basic Auth in UTF-8, treats a missing file as empty, and pushes JSON by PUT', async () => {
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    const provider = createWebDavProvider(davConfig, request);
    const signal = new AbortController().signal;
    expect(await provider.pull(signal)).toBeNull();
    expect(await provider.push(snapshot, signal)).toEqual({});
    const auth = `Basic ${Buffer.from('用户:密码é🔒', 'utf8').toString('base64')}`;
    expect(request).toHaveBeenNthCalledWith(1, davConfig.url, expect.objectContaining({
      method: 'GET', signal, headers: { Authorization: auth },
    }));
    expect(request).toHaveBeenNthCalledWith(2, davConfig.url, expect.objectContaining({
      method: 'PUT', signal, headers: { Authorization: auth, 'Content-Type': 'application/json; charset=utf-8' },
    }));
    expect(String(request.mock.calls[1][1]?.body)).not.toMatch(/apiKey|密码|from-remote/);
  });

  it('tests the parent directory if OPTIONS on a new file returns 404', async () => {
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await createWebDavProvider(davConfig, request).testConnection();
    expect(request).toHaveBeenNthCalledWith(1, davConfig.url, expect.objectContaining({ method: 'OPTIONS' }));
    expect(request).toHaveBeenNthCalledWith(2, 'https://dav.example.test/folder/', expect.objectContaining({ method: 'OPTIONS' }));
  });

  it('allows HTTPS and loopback HTTP and rejects unsafe URLs before making a request', () => {
    expect(validateSyncUrl('http://localhost:8080/sync.json').protocol).toBe('http:');
    expect(validateSyncUrl('http://127.0.0.1/sync.json').hostname).toBe('127.0.0.1');
    expect(validateSyncUrl(davConfig.url).protocol).toBe('https:');
    const request = vi.fn();
    for (const url of ['http://example.test/sync', 'http://localhost.example.test/file', 'ftp://localhost/file',
      'https://user:pass@dav.example.test/file', 'https://dav.example.test/file#fragment']) {
      expect(() => createWebDavProvider({ ...davConfig, url }, request)).toThrow(/HTTPS/);
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('maps fetch TypeError to actionable CORS guidance and preserves an abort', async () => {
    const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(async (_url, init) => { throw init?.signal?.reason; });
    const provider = createWebDavProvider(davConfig, request);
    await expect(provider.testConnection()).rejects.toMatchObject({
      key: 'sync.errorDavCors', message: expect.stringMatching(/CORS.*GitHub private Gist/),
    });
    const controller = new AbortController();
    controller.abort();
    await expect(provider.pull(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('workspace sync engine', () => {
  it('locks concurrent runs, includes edits during pull, commits local IndexedDB before PUT, and records success', async () => {
    await syncStorage.writeSettings(webdav);
    await translationStorage.writeSettings({
      ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: 'local-ai-key' },
    });
    let resolvePull!: (response: Response) => void;
    const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockImplementationOnce(() => new Promise((resolve) => { resolvePull = resolve; }))
      .mockImplementationOnce(async (_url, init) => {
        expect(await annotationStorage.get(note.id)).toEqual(note);
        expect((await translationStorage.readSettings())?.ai.apiKey).toBe('local-ai-key');
        expect((await syncStorage.readSettings()).lastSyncedAt).toBeUndefined();
        expect(init).toMatchObject({ method: 'PUT', cache: 'no-store', credentials: 'omit', redirect: 'error' });
        const payload = String(init?.body);
        expect(payload).not.toMatch(/apiKey|local-ai-key|from-remote|密码/);
        expect(JSON.parse(payload).data.annotations.map(({ id }: AnnotationRecord) => id)).toEqual([note.id, 'written-during-pull']);
        return new Response(null, { status: 204 });
      });
    vi.stubGlobal('fetch', fetcher);
    const syncing = runWorkspaceSync(webdav);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await expect(runWorkspaceSync(webdav)).rejects.toMatchObject({ key: 'sync.errorBusy' });
    await annotationStorage.save({ ...note, id: 'written-during-pull' });
    resolvePull(Response.json({
      ...snapshot,
      exportedAt: Date.now() + 100,
      data: { ...snapshot.data, translationSettings: { ...snapshot.data.translationSettings, ...defaultTranslationSettings, targetLang: 'fr' } },
    }));
    const result = await syncing;
    expect(result).toMatchObject({ direction: 'merged', annotations: 2, localChanged: true });
    expect((await syncStorage.readSettings()).lastSyncedAt).toBe(result.syncedAt);
    expect((await translationStorage.readSettings())?.targetLang).toBe('fr');
    expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT']);
  });

  it('keeps the locally committed pull on push failure, releases the lock, and can retry', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json(snapshot))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(runWorkspaceSync(webdav)).rejects.toMatchObject({ key: 'sync.errorDavAuth', localChanged: true });
    expect(await annotationStorage.get(note.id)).toEqual(note);
    expect((await syncStorage.readSettings()).lastSyncedAt).toBeUndefined();
    expect((await runWorkspaceSync(webdav)).annotations).toBe(1);
  });

  it('stores an automatically created Gist ID and reuses it on the next sync', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: 'stored-gist', public: false }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ public: false, files: {} }))
      .mockResolvedValueOnce(Response.json({ public: false }));
    vi.stubGlobal('fetch', fetcher);
    const settings: SyncSettings = { ...defaultSyncSettings, backend: 'github-gist', githubGist: gistConfig };
    expect(await runWorkspaceSync(settings)).toMatchObject({ direction: 'pushed', createdRemoteId: 'stored-gist' });
    const saved = await syncStorage.readSettings();
    expect(saved.githubGist.gistId).toBe('stored-gist');
    await runWorkspaceSync(saved);
    expect(fetcher.mock.calls.map(([url, init]) => [url, init.method ?? 'GET'])).toEqual([
      [gistApi, 'POST'], [`${gistApi}/stored-gist`, 'GET'], [`${gistApi}/stored-gist`, 'PATCH'],
    ]);
  });

  it('avoids fetch and storage writes for an already aborted run', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const controller = new AbortController();
    controller.abort();
    await expect(runWorkspaceSync(webdav, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
    expect((await syncStorage.readSettings()).backend).toBe('none');
  });

  it('honors the cross-tab Web Lock when supported', async () => {
    const fetcher = vi.fn();
    const request = vi.fn((_name, _options, callback) => callback(null));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('navigator', { locks: { request } });
    await expect(runWorkspaceSync(webdav)).rejects.toBeInstanceOf(SyncError);
    expect(request).toHaveBeenCalledWith('lexipdf-workspace-sync', { ifAvailable: true }, expect.any(Function));
    expect(fetcher).not.toHaveBeenCalled();
  });
});
