// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createSamplePdf } from './fixtures/samplePdf';
import { annotationStorage, defaultSyncSettings, getDatabase, readerStorage,
  syncStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { WorkspaceBackupV1 } from '../src/types';
import { shareOrDownloadFile } from '../src/utils/download';
import { sha256 } from '../src/utils/sha256';
import { runPaletteAction, switchLanguage } from './shellHelpers';

const renderPdf = vi.hoisted(() => vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })));
vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    render() { return Promise.resolve(); }
    cancel() {}
  },
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    destroy: async () => undefined,
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => null,
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
          scale, rotation, width: 600 * scale, height: 800 * scale, userUnit: 1, viewBox: [0, 0, 600, 800],
        }),
        streamTextContent: () => new ReadableStream(),
        getAnnotations: async () => [],
        render: renderPdf,
      }),
    }),
  }),
}));

let mobile: boolean;
const source = new Uint8Array([42]);
const gistId = 'reader-gist';
const filename = 'lexipdf-sync.json';
const davUrl = 'https://dav.example.test/library/lexipdf-sync.json';

function workspace(data: Partial<WorkspaceBackupV1['data']> = {}): WorkspaceBackupV1 {
  return {
    format: 'lexipdf-workspace-backup', version: 1, appVersion: '0.4.0', exportedAt: Date.now() + 1000,
    includesApiKey: false, data: { annotations: [], bookmarks: [], documents: [], vocab: [], ...data },
  };
}

function installShare() {
  const canShare = vi.fn<(data: ShareData) => boolean>(() => true);
  const share = vi.fn<(data: ShareData) => Promise<void>>(async () => undefined);
  Object.defineProperties(navigator, {
    canShare: { configurable: true, value: canShare },
    share: { configurable: true, value: share },
  });
  return { canShare, share };
}

function watchDownloads() {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
  });
  const create = vi.fn(() => 'blob:download');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  return { click, create };
}

beforeEach(async () => {
  mobile = false;
  renderPdf.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && (query.includes('max-width') || query.includes('pointer')),
    addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'annotations', 'vocab', 'bookmarks', 'settings'] as const)
    .map((store) => db.clear(store)));
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'canShare');
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('file sharing', () => {
  it('uses the system share sheet with the exported file on a touch viewport', async () => {
    mobile = true;
    const { canShare, share } = installShare();
    const { click } = watchDownloads();

    await expect(shareOrDownloadFile('notes.md', '# Notes', 'text/markdown')).resolves.toBe('shared');
    const data = share.mock.calls[0][0];
    expect(data.title).toBe('notes.md');
    expect(data.files?.[0]).toBeInstanceOf(File);
    expect(data.files?.[0]).toMatchObject({ name: 'notes.md', type: 'text/markdown', size: 7 });
    expect(canShare).toHaveBeenCalledWith({ files: data.files });
    expect(click).not.toHaveBeenCalled();
  });

  it('returns silently when the share sheet is cancelled', async () => {
    mobile = true;
    const { share } = installShare();
    const { click } = watchDownloads();
    share.mockRejectedValueOnce(new DOMException('Cancelled by user', 'AbortError'));
    await expect(shareOrDownloadFile('notes.md', '', 'text/markdown')).resolves.toBe('cancelled');
    expect(click).not.toHaveBeenCalled();
  });

  it('downloads on desktop and when mobile file sharing is unsupported or activation has expired', async () => {
    const { share, canShare } = installShare();
    const { click, create } = watchDownloads();

    await expect(shareOrDownloadFile('paper?.pdf', new Uint8Array([1]), 'application/pdf')).resolves.toBe('downloaded');
    expect(click.mock.contexts[0]).toMatchObject({ download: 'paper-.pdf' });
    expect(canShare).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();

    mobile = true;
    canShare.mockReturnValueOnce(false);
    await expect(shareOrDownloadFile('vocab.tsv', 'word', 'text/tab-separated-values')).resolves.toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(new DOMException('Activation expired', 'NotAllowedError'));
    await expect(shareOrDownloadFile('notes.md', '', 'text/markdown')).resolves.toBe('downloaded');
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('shares the annotated PDF, Markdown notes, and vocabulary from their export buttons', async () => {
    mobile = true;
    const { share } = installShare();
    const bytes = await createSamplePdf();
    const documentId = await sha256(bytes);
    const now = Date.now();
    await annotationStorage.save({
      id: 'export-note', documentId, pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [{ x: .2, y: .2, width: .25, height: .04 }],
      quote: 'Example', comment: '', createdAt: now, updatedAt: now,
    });
    await vocabStorage.save({
      id: 'export-word', documentId, word: 'Example', normalized: 'example', summaryZh: '示例',
      createdAt: now, updatedAt: now,
    });
    const { container } = render(<App />);
    const file = new File([bytes], 'Example.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
    const mobileActions = within(await screen.findByRole('navigation', { name: 'Mobile reading controls' }));
    fireEvent.click(mobileActions.getByRole('button', { name: 'Notes' }));
    const notes = within(await screen.findByRole('complementary', { name: 'Reader inspector' }));
    expect(await notes.findByText('Example')).toBeVisible();
    fireEvent.click(notes.getByRole('button', { name: 'Export notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    const status = await screen.findByText('Annotated PDF shared.');
    expect(status).toBeVisible();
    expect(status.parentElement).toBe(container.querySelector('.app-shell'));
    fireEvent.click(notes.getByRole('button', { name: 'Export notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    expect(await notes.findByText('Notes shared.')).toBeVisible();
    fireEvent.click(mobileActions.getByRole('button', { name: 'Vocabulary' }));
    const vocabulary = within(screen.getByRole('complementary', { name: 'Reader inspector' }));
    fireEvent.click(vocabulary.getByRole('button', { name: 'Export vocabulary' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Export vocabulary' })).getByRole('button', { name: 'Anki TSV' }));
    expect(await vocabulary.findByText('Anki TSV shared.')).toBeVisible();

    expect(share.mock.calls.map(([data]) => data.files?.[0].name)).toEqual([
      'Example-annotated.pdf', 'Example-notes.md', 'Example-vocabulary.tsv',
    ]);
  });
});

describe('workspace backup and cloud sync', () => {
  it('configures Gist, tests and syncs, and refreshes all stores without drawing the open PDF again', async () => {
    await translationStorage.writeSettings({
      ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: 'local-key' },
    });
    const documentId = await sha256(source);
    const timestamp = Date.now() + 10_000;
    const times = { createdAt: timestamp, updatedAt: timestamp };
    const cloud = workspace({
      documents: [{
        id: documentId, name: 'Reading.pdf', size: 1, numPages: 2, lastPage: 2, lastOpenedAt: timestamp,
        scale: 1.8, importedPdfAnnotIds: ['remote-native-id'], pdfAnnotationsSuppressed: true,
      }],
      annotations: [{
        ...times, id: 'synced-note', documentId, pageNumber: 1, kind: 'highlight', color: 'mint',
        quote: 'Synced quote', comment: 'Synced note', rects: [{ x: .1, y: .1, width: .2, height: .05 }],
      }],
      vocab: [{ ...times, id: 'synced-word', documentId, normalized: 'resilient', word: 'Resilient', summaryZh: '坚韧的' }],
      bookmarks: [{ ...times, id: 'synced-bookmark', documentId, pageNumber: 1, title: 'Synced bookmark' }],
      readerPreferences: { ...DEFAULT_PREFERENCES, locale: 'en', theme: 'sepia', fitMode: 'manual',
        viewMode: 'double', rotation: 90, scale: 1.8, leftSidebarOpen: false, rightInspectorOpen: false },
      translationSettings: {
        ...defaultTranslationSettings, targetLang: 'fr', ai: { ...defaultTranslationSettings.ai, apiKey: 'ignored-remote-key' },
      },
    });
    cloud.exportedAt = timestamp;
    const gistFile = () => Response.json({ public: false, files: { [filename]: { content: JSON.stringify(cloud) } } });
    const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockImplementationOnce(async () => gistFile())
      .mockImplementationOnce(async () => gistFile())
      .mockResolvedValueOnce(Response.json({ public: false }));
    vi.stubGlobal('fetch', fetcher);

    const { container } = render(<App />);
    const file = new File([source], 'Reading.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => source.buffer });
    fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
    const viewer = await screen.findByRole('main', { name: 'PDF pages' });
    await waitFor(() => expect(renderPdf).toHaveBeenCalledTimes(2));
    const canvas = viewer.querySelector('canvas');
    expect(canvas).toBeTruthy();

    await runPaletteAction('Backup & sync');
    const dialog = within(await screen.findByRole('dialog', { name: 'Workspace backup & sync' }));
    const provider = await dialog.findByLabelText('Sync provider');
    expect(provider).toHaveValue('none');
    expect(dialog.getByRole('button', { name: 'Sync now' })).toBeDisabled();
    fireEvent.change(provider, { target: { value: 'github-gist' } });
    const token = dialog.getByLabelText('GitHub personal access token');
    expect(token).toHaveAttribute('type', 'password');
    expect(token).toHaveAttribute('autocomplete', 'off');
    fireEvent.change(token, { target: { value: 'example-token' } });
    fireEvent.change(dialog.getByLabelText('Gist ID'), { target: { value: gistId } });
    fireEvent.click(dialog.getByLabelText('Auto-sync on launch'));
    fireEvent.click(dialog.getByRole('button', { name: 'Test connection' }));
    expect(await dialog.findByText('Connection successful.')).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: 'Sync now' }));
    expect(await dialog.findByText('Sync completed.')).toBeVisible();
    expect(dialog.getByText(/Last successful sync on/)).toBeVisible();
    expect(within(dialog.getByRole('tabpanel', { name: 'Cloud Sync' })).getByText(/1 notes.*1 words.*1 bookmarks/)).toBeVisible();
    expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([
      [`https://api.github.com/gists/${gistId}`, 'GET'],
      [`https://api.github.com/gists/${gistId}`, 'GET'],
      [`https://api.github.com/gists/${gistId}`, 'PATCH'],
    ]);
    expect((await syncStorage.readSettings()).autoSyncOnLaunch).toBe(true);
    expect(await readerStorage.readPreferences()).toMatchObject({ rotation: 90, scale: 1.8 });
    expect((await readerStorage.getDocument(documentId))?.lastPage).toBe(2);

    fireEvent.click(dialog.getByRole('button', { name: 'Close settings' }));
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'sepia');
    expect(viewer.querySelector('canvas')).toBe(canvas);
    expect(viewer.querySelector('.annotation-mark')).toHaveAttribute('data-color', 'mint');
    expect(renderPdf).toHaveBeenCalledTimes(2);
    fireEvent.click(await screen.findByRole('tab', { name: 'Notes' }));
    expect(await screen.findByText('Synced quote')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Vocabulary' }));
    expect(await screen.findByText('Resilient')).toBeVisible();
    fireEvent.click(await screen.findByRole('tab', { name: 'Bookmarks' }));
    expect(await screen.findByRole('button', { name: /Synced bookmark/ })).toBeVisible();

    await runPaletteAction('Translation settings');
    const translation = within(await screen.findByRole('dialog', { name: 'Translation settings' }));
    expect(translation.getByLabelText('Target language')).toHaveValue('fr');
    expect((await translationStorage.readSettings())?.ai.apiKey).toBe('local-key');
    expect(renderPdf).toHaveBeenCalledTimes(2);
  });

  it('switches to Chinese, localizes WebDAV diagnostics, and saves its masked credentials', async () => {
    const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    expect(Object.keys(zhCNMessages).sort()).toEqual(Object.keys(enMessages).sort());

    await switchLanguage('中文');
    await runPaletteAction('备份与云同步');
    const dialog = within(await screen.findByRole('dialog', { name: '工作区备份与云同步' }));
    expect(dialog.getByRole('tab', { name: '云端同步' })).toHaveAttribute('aria-selected', 'true');
    expect(dialog.getByRole('tab', { name: '本地快照' })).toBeVisible();
    fireEvent.change(await dialog.findByLabelText('同步服务'), { target: { value: 'webdav' } });
    fireEvent.change(dialog.getByLabelText('WebDAV 文件地址'), { target: { value: davUrl } });
    fireEvent.change(dialog.getByLabelText('WebDAV 用户名'), { target: { value: '读者' } });
    const password = dialog.getByLabelText('WebDAV 密码');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'off');
    fireEvent.change(password, { target: { value: '应用密码' } });
    fireEvent.click(dialog.getByRole('button', { name: '测试连接' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/CORS.*GitHub 私有 Gist/);
    fireEvent.click(dialog.getByRole('button', { name: '测试连接' }));
    expect(await dialog.findByText('连接成功')).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: '保存同步设置' }));
    expect(await dialog.findByText('已保存同步设置')).toBeVisible();
    expect(await syncStorage.readSettings()).toMatchObject({
      backend: 'webdav', webdav: { url: davUrl, username: '读者', password: '应用密码' },
    });
    fireEvent.click(dialog.getByRole('button', { name: '立即同步' }));
    expect(await dialog.findByText('同步完成')).toBeVisible();
    expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      [davUrl, 'OPTIONS'], [davUrl, 'OPTIONS'], [davUrl, 'GET'], [davUrl, 'PUT'],
    ]);
  });

  it('uses native sharing for a workspace snapshot from the Local Backup tab, including quiet cancellation', async () => {
    mobile = true;
    const { share } = installShare();
    share.mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'));
    render(<App />);
    await runPaletteAction('Backup & sync');
    const dialog = within(await screen.findByRole('dialog', { name: 'Workspace backup & sync' }));
    fireEvent.keyDown(dialog.getByRole('tab', { name: 'Cloud Sync' }), { key: 'ArrowRight' });
    expect(dialog.getByRole('tab', { name: 'Local Backup' })).toHaveAttribute('aria-selected', 'true');
    const button = dialog.getByRole('button', { name: 'Export .lexipdf.json' });
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    await waitFor(() => expect(button).toBeEnabled());
    expect(dialog.queryByText(/snapshot shared|snapshot could not|snapshot downloaded/i)).toBeNull();
    expect(share.mock.calls[0][0].files?.[0].name).toMatch(/^lexipdf-backup-.+\.lexipdf\.json$/);

    fireEvent.click(button);
    expect(await dialog.findByText('Workspace snapshot shared.')).toBeVisible();
  });

  it('runs enabled startup sync quietly and renders synced recents on the welcome screen', async () => {
    await syncStorage.writeSettings({
      ...defaultSyncSettings, backend: 'webdav', autoSyncOnLaunch: true,
      webdav: { url: davUrl, username: 'reader', password: 'test' },
    });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(workspace({
        documents: [{ id: 'launch-doc', name: 'Cloud paper.pdf', size: 50, numPages: 3, lastPage: 2, lastOpenedAt: Date.now() }],
      })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    expect(await screen.findByRole('button', { name: /Resume Cloud paper.pdf/ })).toBeVisible();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelector('.top-bar')).not.toHaveAttribute('data-syncing'));
    expect(fetcher.mock.calls.map(([, init]) => init.method)).toEqual(['GET', 'PUT']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('skips startup network requests when the browser is offline', async () => {
    await syncStorage.writeSettings({
      ...defaultSyncSettings, backend: 'webdav', autoSyncOnLaunch: true,
      webdav: { url: davUrl, username: 'reader', password: 'test' },
    });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    await waitFor(() => expect(online).toHaveBeenCalled());
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
