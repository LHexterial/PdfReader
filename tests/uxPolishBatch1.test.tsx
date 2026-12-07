// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { DocumentTabs } from '../src/components/layout/DocumentTabs';
import { getDatabase, MAX_CACHED_PDF_SIZE, readerStorage } from '../src/core/storage/db';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import { sha256 } from '../src/utils/sha256';
import { getReaderShortcut } from '../src/utils/shortcuts';

const { loadPdf } = vi.hoisted(() => ({
  loadPdf: vi.fn((_bytes: Uint8Array) => ({
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async (page: number) => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [{ str: page === 2 || page === 4 ? 'A signal.' : 'No result.' }] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: vi.fn(async () => undefined),
  })),
}));
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf }));

const longSelection = 'Search phrase '.repeat(20).trimEnd();
vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ opened }: { opened: OpenDocument }) => (
    <main className="reader-scroll" tabIndex={0} aria-label="PDF pages" data-doc={opened.docMeta.name}>
      <div className="pdf-page" data-page-number="2">
        <div className="textLayer">
          <span>{'  signal  '}</span><span>{longSelection}</span>
        </div>
      </div>
    </main>
  ),
}));

const sessionKey = 'lexipdf:session-tabs';
const scrollIntoView = vi.fn();

beforeEach(async () => {
  localStorage.clear();
  loadPdf.mockClear();
  scrollIntoView.mockClear();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('annotations'), db.clear('bookmarks'), db.clear('vocab'),
  ]);
});

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pdfFile(name: string, seed: number) {
  const bytes = new Uint8Array([seed]);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { configurable: true, value: async () => bytes.buffer });
  return file;
}

async function openPdf(name: string, seed: number) {
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [pdfFile(name, seed)] } });
  await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', name));
}

function selectPdfText(text: string) {
  const element = screen.getByText(text);
  vi.spyOn(element.closest('.pdf-page')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  const range = document.createRange();
  range.selectNodeContents(element);
  Object.defineProperty(range, 'getClientRects', { value: () => [new DOMRect(1, 1, 10, 10)] });
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function renderReader() {
  let reader!: ReturnType<typeof useReaderStore>;
  function Probe() {
    reader = useReaderStore();
    return <DocumentTabs openPicker={() => {}} />;
  }
  return { ...render(<ReaderProvider><Probe /></ReaderProvider>), get reader() { return reader; } };
}

function savedSession() {
  return JSON.parse(localStorage.getItem(sessionKey) ?? 'null');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function seedCachedPdf(name: string, seed: number) {
  const bytes = new Uint8Array([seed]);
  const id = await sha256(bytes);
  await readerStorage.saveDocument({ id, name, size: 1, numPages: 4, lastPage: 1, lastOpenedAt: seed }, bytes);
  return id;
}

describe('Batch 1 reader navigation', () => {
  it('updates and resets the browser title on document open, desk, close, and unmount', async () => {
    document.title = 'Previous title';
    const app = render(<App />);
    expect(document.title).toBe('LexiPDF');
    await openPdf('Alpha.pdf', 1);
    expect(document.title).toBe('Alpha.pdf — LexiPDF');
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(document.title).toBe('LexiPDF');
    fireEvent.click(screen.getByRole('button', { name: 'Resume current document' }));
    expect(document.title).toBe('Alpha.pdf — LexiPDF');
    fireEvent.click(screen.getByRole('button', { name: 'Close document' }));
    expect(document.title).toBe('LexiPDF');
    await openPdf('Beta.pdf', 2);
    app.unmount();
    expect(document.title).toBe('LexiPDF');
  });

  it('recognizes the shifted inspector shortcut and physical bracket keys with the required modifiers', () => {
    const shortcut = (options: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', options));
    for (const key of ['\\', '|', 'Unidentified']) {
      expect(shortcut({ key, code: 'Backslash', ctrlKey: true, shiftKey: true }))
        .toEqual({ command: 'toggle-right-inspector' });
    }
    expect(shortcut({ key: '|', metaKey: true, shiftKey: true })).toEqual({ command: 'toggle-right-inspector' });
    expect(shortcut({ key: '\\', ctrlKey: true, shiftKey: true, repeat: true })).toBeUndefined();
    for (const [key, code, command] of [
      ['[', 'BracketLeft', 'prev-tab'], [']', 'BracketRight', 'next-tab'],
    ]) {
      expect(shortcut({ key, altKey: true })).toEqual({ command });
      expect(shortcut({ key: 'Unidentified', code, altKey: true })).toEqual({ command });
      for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { repeat: true }]) {
        expect(shortcut({ key, code, altKey: true, ...options })).toBeUndefined();
      }
    }
  });

  it('toggles the inspector, exposes the shortcut hints, and wraps tab cycling from the reader and desk', async () => {
    const app = render(<App />);
    await openPdf('Alpha.pdf', 1);
    const inspector = () => within(screen.getByRole('banner')).getByRole('button', { name: /inspector/i });
    expect(inspector()).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+\\ Meta+Shift+\\');
    expect(inspector().title).toContain('Ctrl / ⌘ + Shift + \\');
    fireEvent.keyDown(document, { key: '|', ctrlKey: true, shiftKey: true });
    expect(inspector()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(document, { key: 'Unidentified', code: 'Backslash', metaKey: true, shiftKey: true });
    expect(inspector()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    fireEvent.keyDown(document, { key: '|', ctrlKey: true, shiftKey: true });
    expect(app.container.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));
    expect(inspector()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    const dialog = within(await screen.findByRole('dialog'));
    const keysFor = (label: string) => Array.from(dialog.getByText(label).parentElement!.querySelectorAll('kbd'),
      (node) => node.textContent);
    expect(keysFor('Toggle right inspector')).toEqual(['Ctrl / ⌘', 'Shift', '\\']);
    expect(keysFor('Previous / next document tab')).toEqual(['Alt', '[ / ]']);
    fireEvent.click(dialog.getByRole('button', { name: 'Close keyboard shortcuts' }));

    await openPdf('Beta.pdf', 2);
    await openPdf('Gamma.pdf', 3);
    const selected = (name: string) => expect(screen.getByRole('tab', { name, selected: true })).toBeVisible();
    fireEvent.keyDown(document, { key: ']', altKey: true });
    selected('Alpha.pdf');
    fireEvent.keyDown(document, { key: '[', altKey: true });
    selected('Gamma.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Reading desk' }));
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
    fireEvent.keyDown(document, { key: '“', code: 'BracketLeft', altKey: true });
    selected('Beta.pdf');
    expect(document.title).toBe('Beta.pdf — LexiPDF');
  });

  it('keeps desktop history controls visible through the half-screen breakpoint and preserves toolbar sizing', () => {
    const appCss = readFileSync('src/styles/app.css', 'utf8');
    const annotationCss = readFileSync('src/styles/annotations.css', 'utf8');
    const halfScreen = appCss.split('@media (max-width: 859px)')[1].split('@media')[0];
    const mobile = appCss.split('@media (max-width: 760px)')[1].split('@media')[0];
    expect(halfScreen).not.toContain('.history-controls');
    expect(mobile).toMatch(/\.history-controls\s*\{\s*display:\s*none/);
    expect(appCss).toContain('--top-bar-height: 52px');
    expect(appCss).toMatch(/\.top-bar \.icon-button\s*\{[^}]*width: 36px;[^}]*height: 36px;/);
    expect(appCss).toMatch(/\.top-bar \.icon-button svg\s*\{\s*width: 19px;\s*height: 19px;/);
    for (const [css, selector] of [[appCss, '.top-bar'], [annotationCss, '.mobile-bottom-bar']]) {
      expect(css.split(selector + ' {')[1].split('}')[0]).toContain('backdrop-filter: blur(16px) saturate(135%);');
    }
  });

  it('translates vertical wheel motion, tracks both edges, and scrolls shortcut-selected tabs into view', async () => {
    const observers = new Map<Element, () => void>();
    vi.stubGlobal('ResizeObserver', class {
      private targets: Element[] = [];
      constructor(private notify: () => void) {}
      observe(target: Element) { observers.set(target, this.notify); this.targets.push(target); }
      disconnect() { for (const target of this.targets) observers.delete(target); }
    });
    render(<App />);
    await openPdf('Alpha.pdf', 1);
    await openPdf('Beta.pdf', 2);
    const list = screen.getByRole('tablist', { name: 'Open documents' });
    let clientWidth = 100;
    Object.defineProperties(list, {
      clientWidth: { get: () => clientWidth },
      scrollWidth: { get: () => list.children.length * 100 },
    });

    fireEvent.resize(window);
    expect(list.dataset).toMatchObject({ overflowLeft: 'false', overflowRight: 'true' });
    expect(fireEvent.wheel(list, { deltaY: 30, cancelable: true })).toBe(false);
    expect(list.scrollLeft).toBe(30);
    fireEvent.scroll(list);
    expect(list.dataset).toMatchObject({ overflowLeft: 'true', overflowRight: 'true' });
    expect(fireEvent.wheel(list, { deltaY: 100, ctrlKey: true })).toBe(false);
    expect(fireEvent.wheel(list, { deltaY: 10, deltaX: 30 })).toBe(true);
    expect(list.scrollLeft).toBe(30);
    list.scrollLeft = 100;
    fireEvent.scroll(list);
    expect(list.dataset).toMatchObject({ overflowLeft: 'true', overflowRight: 'false' });

    await openPdf('Gamma.pdf', 3);
    expect(list.dataset.overflowRight).toBe('true');
    clientWidth = 300;
    list.scrollLeft = 0;
    observers.get(list)!();
    expect(list.dataset).toMatchObject({ overflowLeft: 'false', overflowRight: 'false' });
    expect(fireEvent.wheel(list, { deltaY: 30 })).toBe(true);
    expect(list.scrollLeft).toBe(0);

    for (const [key, name] of [['1', 'Alpha.pdf'], [']', 'Beta.pdf']]) {
      scrollIntoView.mockClear();
      fireEvent.keyDown(document, { key, altKey: true });
      expect(scrollIntoView).toHaveBeenLastCalledWith({ inline: 'nearest', block: 'nearest' });
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('tab', { name }).closest('.document-tab'));
    }
    scrollIntoView.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Reading desk' }));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('Batch 1 tab session', () => {
  it('keeps evicted PDFs in history while omitting them from the saved tab session', async () => {
    const saveDocument = readerStorage.saveDocument;
    vi.spyOn(readerStorage, 'saveDocument').mockImplementation((meta, bytes, options) =>
      saveDocument(meta, bytes, { ...options, maxTotalBytes: 1 }));
    const app = renderReader();
    await act(async () => {
      await app.reader.openFiles([pdfFile('Alpha.pdf', 1), pdfFile('Beta.pdf', 2)]);
      await app.reader.flushProgress();
    });
    const [alpha, beta] = app.reader.state.tabs.map(({ documentId }) => documentId);
    expect(app.reader.recents.map(({ id }) => id)).toEqual(expect.arrayContaining([alpha, beta]));
    expect(await readerStorage.getDocument(alpha)).toMatchObject({ name: 'Alpha.pdf' });
    expect(app.reader.cachedRecentIds).toEqual(new Set([beta]));
    expect(savedSession()).toEqual({ documentIds: [beta], activeDocumentId: beta, deskOpen: false });
  });

  it('persists tabs across remounts, loads only the active PDF, and removes the session when all tabs close', async () => {
    const first = renderReader();
    await act(async () => {
      await first.reader.openFiles([pdfFile('Alpha.pdf', 1), pdfFile('Beta.pdf', 2), pdfFile('Gamma.pdf', 3)]);
    });
    act(() => {
      first.reader.setPreferences({ fitMode: 'manual', scale: 1.25, rotation: 90 });
      first.reader.goToPage(4);
    });
    await act(async () => { await first.reader.flushProgress(); });
    const ids = first.reader.state.tabs.map((tab) => tab.documentId);
    expect(await readerStorage.listCachedDocumentIds()).toEqual(expect.arrayContaining(ids));
    expect(savedSession()).toEqual({ documentIds: ids, activeDocumentId: ids[2], deskOpen: false });

    first.unmount();
    loadPdf.mockClear();
    const restored = renderReader();
    await waitFor(() => expect(restored.reader.state.opened?.docMeta.id).toBe(ids[2]));
    expect(restored.reader.state.tabs.map((tab) => tab.documentId)).toEqual(ids);
    expect(restored.reader.state.tabs.map((tab) => Boolean(tab.runtime))).toEqual([false, false, true]);
    expect(restored.reader.state.tabs[0]).toMatchObject({ fitMode: 'manual', rotation: 90 });
    expect(restored.reader.state).toMatchObject({ currentPage: 4, effectiveScale: 1.25 });
    expect(loadPdf.mock.calls.map(([bytes]) => bytes[0])).toEqual([3]);

    fireEvent.click(screen.getByRole('tab', { name: 'Alpha.pdf' }));
    await waitFor(() => expect(restored.reader.state.opened?.docMeta.id).toBe(ids[0]));
    expect(restored.reader.state.tabs.map((tab) => Boolean(tab.runtime))).toEqual([true, false, true]);
    expect(loadPdf.mock.calls.map(([bytes]) => bytes[0])).toEqual([3, 1]);
    act(() => restored.reader.closeAllDocuments());
    expect(restored.reader.state.tabs).toHaveLength(0);
    expect(localStorage.getItem(sessionKey)).toBeNull();
  });

  it('restores the desk with lazy tabs, filters missing and uncached IDs, and falls back to the first cached tab', async () => {
    const alpha = await seedCachedPdf('Alpha.pdf', 1);
    const beta = await seedCachedPdf('Beta.pdf', 2);
    const db = await getDatabase();
    await db.put('documents', {
      id: 'uncached', name: 'Uncached.pdf', size: MAX_CACHED_PDF_SIZE + 1, numPages: 4, lastPage: 1, lastOpenedAt: 3,
    });
    await db.put('documentBlobs', new Uint8Array([4]), 'orphan');
    localStorage.setItem(sessionKey, JSON.stringify({
      documentIds: ['uncached', beta, 'missing', alpha, beta, 'orphan'], activeDocumentId: 'uncached', deskOpen: true,
    }));

    render(<App />);
    await screen.findByRole('tab', { name: 'Beta.pdf' });
    expect(screen.getAllByRole('tab', { selected: false }).map((tab) => tab.textContent)).toEqual(['Beta.pdf', 'Alpha.pdf']);
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
    expect(document.title).toBe('LexiPDF');
    expect(loadPdf).not.toHaveBeenCalled();
    expect(savedSession()).toEqual({ documentIds: [beta, alpha], activeDocumentId: beta, deskOpen: true });
    fireEvent.click(screen.getByRole('button', { name: 'Resume current document' }));
    await screen.findByRole('tab', { name: 'Beta.pdf', selected: true });
    expect(loadPdf.mock.calls.map(([bytes]) => bytes[0])).toEqual([2]);
    expect(document.title).toBe('Beta.pdf — LexiPDF');
  });

  it('drops a stale session at startup when the document cache is empty', async () => {
    localStorage.setItem(sessionKey, JSON.stringify({ documentIds: ['missing'], activeDocumentId: 'missing', deskOpen: false }));
    render(<App />);
    await waitFor(() => expect(localStorage.getItem(sessionKey)).toBeNull());
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
    expect(screen.queryByRole('tablist', { name: 'Open documents' })).not.toBeInTheDocument();
    expect(loadPdf).not.toHaveBeenCalled();
  });

  it.each([false, true])('lets an explicit open take precedence over delayed startup restore (canceled: %s)', async (canceled) => {
    const cached = await seedCachedPdf('Cached.pdf', 1);
    localStorage.setItem(sessionKey, JSON.stringify({ documentIds: [cached], activeDocumentId: cached, deskOpen: false }));
    const cacheInventory = deferred<string[]>();
    vi.spyOn(readerStorage, 'listCachedDocumentIds').mockReturnValueOnce(cacheInventory.promise);
    const bytes = deferred<ArrayBuffer>();
    const file = pdfFile('Manual.pdf', 2);
    Object.defineProperty(file, 'arrayBuffer', { value: () => bytes.promise });
    const app = renderReader();
    let opening!: Promise<void>;
    act(() => { opening = app.reader.openFiles([file]); });
    if (canceled) act(() => app.reader.cancel());
    await act(async () => { cacheInventory.resolve([cached]); });
    expect(app.reader.state.tabs).toHaveLength(0);
    expect(loadPdf).not.toHaveBeenCalled();

    await act(async () => {
      bytes.resolve(new Uint8Array([2]).buffer);
      await opening;
    });
    expect(app.reader.state.tabs.map((tab) => tab.docMeta.name)).toEqual(canceled ? [] : ['Manual.pdf']);
  });

  it('keeps the newly opened tab in the session when startup finishes with an older storage snapshot', async () => {
    const cached = await seedCachedPdf('Cached.pdf', 1);
    localStorage.setItem(sessionKey, JSON.stringify({ documentIds: [cached], activeDocumentId: cached, deskOpen: false }));
    const oldDocuments = await readerStorage.listDocuments();
    const documents = deferred<typeof oldDocuments>();
    const cacheInventory = deferred<string[]>();
    vi.spyOn(readerStorage, 'listDocuments').mockReturnValueOnce(documents.promise);
    vi.spyOn(readerStorage, 'listCachedDocumentIds').mockReturnValueOnce(cacheInventory.promise);
    const app = renderReader();
    await act(async () => {
      await app.reader.openFiles([pdfFile('Manual.pdf', 2)]);
      await app.reader.flushProgress();
    });
    const manual = app.reader.state.opened?.docMeta.id;
    await act(async () => {
      documents.resolve(oldDocuments);
      cacheInventory.resolve([cached]);
    });
    expect(app.reader.state.tabs.map((tab) => tab.docMeta.name)).toEqual(['Manual.pdf']);
    expect(savedSession()).toEqual({ documentIds: [manual], activeDocumentId: manual, deskOpen: false });
    expect(loadPdf.mock.calls.map(([bytes]) => bytes[0])).toEqual([2]);
  });

  it('reconciles saved IDs when a recent is removed or a storage reload no longer lists a tab', async () => {
    const app = renderReader();
    await act(async () => { await app.reader.openFiles([pdfFile('Alpha.pdf', 1), pdfFile('Beta.pdf', 2)]); });
    await act(async () => { await app.reader.flushProgress(); });
    const [alpha, beta] = app.reader.state.tabs.map((tab) => tab.documentId);

    act(() => app.reader.removeRecent(alpha));
    expect(savedSession()).toEqual({ documentIds: [beta], activeDocumentId: beta, deskOpen: false });
    await act(async () => { await app.reader.flushProgress(); });
    await (await getDatabase()).delete('documents', beta);
    await act(async () => { await app.reader.reloadFromStorage(); });
    expect(localStorage.getItem(sessionKey)).toBeNull();
  });
});

describe('Batch 1 search workflow', () => {
  it('prefills from the PDF selection, caps long queries, selects the input, and scrolls the active sidebar result', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', 1);
    selectPdfText('signal');
    fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    const input = await screen.findByRole<HTMLInputElement>('searchbox', { name: 'Search this PDF' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue('signal');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 6]);
    await screen.findByText('2 matches');
    fireEvent.submit(input.closest('form')!);
    const first = screen.getByRole('button', { name: 'A signal.', current: true });
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('button', { name: 'A signal.', current: true }));
    expect(scrollIntoView.mock.contexts.at(-1)).not.toBe(first);

    screen.getByRole('main', { name: 'PDF pages' }).focus();
    selectPdfText(longSelection);
    fireEvent.keyDown(document, { key: 'f', metaKey: true });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue(longSelection.slice(0, 200).trimEnd());
  });

  it('searches in Focus mode, refocuses on re-trigger, and closes from Escape or its close button', async () => {
    const app = render(<App />);
    await openPdf('Alpha.pdf', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    const staysFocused = () => expect(app.container.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
    selectPdfText('signal');
    fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    const bar = within(await screen.findByRole('search', { name: 'Find in document' }));
    const input = bar.getByRole<HTMLInputElement>('searchbox');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('signal');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 6]);
    await waitFor(() => expect(bar.getByRole('status')).toHaveTextContent('2 matches'));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(bar.getByRole('status')).toHaveTextContent('1 of 2 matches');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(bar.getByRole('status')).toHaveTextContent('2 of 2 matches');
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(bar.getByRole('status')).toHaveTextContent('1 of 2 matches');
    fireEvent.click(bar.getByRole('button', { name: 'Previous match' }));
    expect(bar.getByRole('status')).toHaveTextContent('2 of 2 matches');
    fireEvent.click(bar.getByRole('button', { name: 'Next match' }));
    expect(bar.getByRole('status')).toHaveTextContent('1 of 2 matches');

    window.getSelection()?.removeAllRanges();
    input.setSelectionRange(3, 3);
    fireEvent.keyDown(input, { key: 'f', metaKey: true });
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 6]);
    expect(bar.getByRole('status')).toHaveTextContent('1 of 2 matches');
    fireEvent.click(bar.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(bar.getByRole('button', { name: 'Next match' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'missing' } });
    expect(bar.getByRole('status')).toHaveTextContent('Searching…');
    await waitFor(() => expect(bar.getByRole('status')).toHaveTextContent('0 matches'));

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveFocus();
    staysFocused();
    fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    const otherEscapeHandler = vi.fn();
    document.addEventListener('keydown', otherEscapeHandler);
    fireEvent.keyDown(document, { key: 'Escape' });
    document.removeEventListener('keydown', otherEscapeHandler);
    expect(otherEscapeHandler).not.toHaveBeenCalled();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    staysFocused();
    fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveFocus();
    staysFocused();
  });

  it('dismisses the floating bar when switching or closing documents or leaving Focus mode', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', 1);
    await openPdf('Beta.pdf', 2);
    fireEvent.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    const openSearch = () => fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    const searchBar = () => screen.queryByRole('search', { name: 'Find in document' });
    openSearch();
    expect(await screen.findByRole('search', { name: 'Find in document' })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Alpha.pdf' }));
    expect(searchBar()).not.toBeInTheDocument();
    openSearch();
    expect(searchBar()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close Alpha.pdf' }));
    expect(searchBar()).not.toBeInTheDocument();
    openSearch();
    expect(searchBar()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));
    expect(searchBar()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    expect(searchBar()).not.toBeInTheDocument();
    openSearch();
    fireEvent.click(screen.getByRole('button', { name: 'Close Beta.pdf' }));
    expect(searchBar()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
  });
});
