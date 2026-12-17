// @vitest-environment jsdom
import { createElement, Fragment } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { TextIndexRecord } from '../src/types/search';
import { createTextIndexer } from '../src/core/search/textIndexer';
import { fullTextEngine } from '../src/core/search/textIndexClient';
import { loadPageText } from '../src/core/pdf/pageText';
import { loadPdf } from '../src/core/pdf/loadPdf';
import { readerStorage } from '../src/core/storage/db';
import { textIndexStorage } from '../src/core/storage/textIndexStorage';
import { markPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { IndexerRuntime } from '../src/components/library/IndexerRuntime';
import { PreferencesContent } from '../src/components/layout/AmbienceSettingsPanel';
import { initialState } from '../src/store/readerState';

vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf: vi.fn() }));
vi.mock('../src/core/pdf/pageText', () => ({
  loadPageText: vi.fn(async () => ({ paragraphs: [{ text: 'label' }, { text: 'smoothing' }] })),
}));
const { records, toast, setPreferences } = vi.hoisted(() => ({
  records: new Map<string, TextIndexRecord>(), toast: vi.fn(), setPreferences: vi.fn(),
}));
vi.mock('../src/store/useReadingSessionStore', () => ({ useReadingGoal: () => ({ kind: 'off', target: 0 }) }));
vi.mock('../src/store/useHistoryStore', () => ({ useOptionalHistoryActions: () => ({ showToast: toast }) }));
vi.mock('../src/store/useReaderStore', () => ({
  useReaderSelector: (selector: (value: unknown) => unknown) => selector(snapshot),
  useReaderActions: () => ({ setPreferences }), shallowEqual: Object.is,
  useOptionalReaderActions: () => null, useOptionalReaderSelector: () => 'en',
}));
vi.mock('../src/core/storage/db', () => ({
  onKeptEvicted: () => () => {}, subscribeDocumentRemoved: () => () => {},
  readerStorage: {
    listDocuments: vi.fn(), listCachedDocumentIds: vi.fn(),
    getDocumentBytes: vi.fn(async () => new Uint8Array([1])),
  },
}));
vi.mock('../src/core/storage/textIndexStorage', () => ({
  textIndexStorage: {
    get: async (id: string) => records.get(id),
    put: vi.fn(async (r: TextIndexRecord) => { records.set(r.documentId, r); }),
    clear: vi.fn(async () => records.clear()),
    sizes: async () => ({
      count: records.size, bytes: records.size * 1024,
      partial: [...records.values()].filter(r => r.partial).map(r => r.documentId),
    }),
  },
}));

const snapshot = { state: { ...initialState(), preferencesReady: true }, recents: [], cachedRecentIds: new Set() };
const desk = { deskOpen: true, libraryOpen: false };
const reader = { ...desk, deskOpen: false };
const idle = vi.fn(async () => {});
const destroy = vi.fn(async () => {});
const pageCleanup = vi.fn();
const getPage = vi.fn(async () => ({
  getTextContent: async () => ({ items: [{ str: '中文' }, { str: '论文' }] }),
  cleanup: pageCleanup,
}));
const proxy = { numPages: 2, getPage, destroy } as unknown as PDFDocumentProxy;
let indexer: ReturnType<typeof createTextIndexer>;
function documents(count: number) {
  const docs = Array.from({ length: count }, (_, i) => ({
    id: String(i), lastOpenedAt: i, numPages: 2, name: String(i), lastPage: 1, size: 1,
  }));
  vi.mocked(readerStorage.listDocuments).mockResolvedValue(docs);
  vi.mocked(readerStorage.listCachedDocumentIds).mockResolvedValue(docs.map(d => d.id));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CompressionStream', undefined);
  vi.clearAllMocks();
  records.clear();
  documents(1);
  vi.mocked(loadPdf).mockImplementation(() => ({ promise: Promise.resolve(proxy), destroy }) as unknown as ReturnType<typeof loadPdf>);
  indexer = createTextIndexer({ idle });
});

afterEach(() => {
  cleanup();
  indexer.setEnabled(false);
  resetScrollActivity();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('waits 10 seconds and reads one open page per idle slice without destroying the live proxy', async () => {
  indexer.update({ ...reader, opened: { id: '0', instance: 9, pdfDoc: proxy } });
  indexer.setEnabled(true);
  await vi.advanceTimersByTimeAsync(9999);
  expect(loadPageText).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await vi.dynamicImportSettled();
  expect(loadPageText).toHaveBeenCalledTimes(2);
  expect(loadPageText).toHaveBeenCalledWith(proxy, 9, 2, expect.any(AbortSignal));
  expect(idle).toHaveBeenCalledTimes(2);
  expect(destroy).not.toHaveBeenCalled();
  expect(records.get('0')?.vocabulary).toContain('smooth');
});

it('indexes 24 cached PDFs newest first on the desk, cleaning every page and destroying each document', async () => {
  documents(24);
  indexer.update(desk);
  indexer.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1);
  await vi.dynamicImportSettled();
  expect(readerStorage.getDocumentBytes).toHaveBeenNthCalledWith(1, '23');
  expect(loadPdf).toHaveBeenCalledTimes(24);
  expect(destroy).toHaveBeenCalledTimes(24);
  expect(pageCleanup).toHaveBeenCalledTimes(48);
  expect(fullTextEngine.progress()).toMatchObject({ done: 24, total: 24, running: false, bytes: 24576 });
});

it('waits for 30 seconds of reader inactivity and destroys a PDF even on extraction failure', async () => {
  getPage.mockRejectedValueOnce(new Error('bad PDF'));
  indexer.update(reader);
  indexer.setEnabled(true);
  await vi.advanceTimersByTimeAsync(29000);
  window.dispatchEvent(new Event('keydown'));
  await vi.advanceTimersByTimeAsync(29999);
  expect(loadPdf).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await vi.dynamicImportSettled();
  expect(destroy).toHaveBeenCalledOnce();
  expect(records.size).toBe(0);
});

it.each(['pointerdown', 'keydown', 'wheel', 'scroll'])('pauses within a slice on %s until quiet and scrolling stops', async event => {
  getPage.mockImplementationOnce(async () => {
    window.dispatchEvent(new Event(event));
    return { getTextContent: async () => ({ items: [{ str: 'one' }] }), cleanup: pageCleanup };
  });
  indexer.update({ ...reader, libraryOpen: true });
  indexer.setEnabled(true);
  await vi.advanceTimersByTimeAsync(0);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(1999);
  expect(getPage).toHaveBeenCalledOnce();
  markPaneScrolling('pane', 100);
  await vi.advanceTimersByTimeAsync(80);
  expect(getPage).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(100);
  expect(getPage).toHaveBeenCalledTimes(2);
  expect(destroy).toHaveBeenCalledOnce();
});

it('aborts an outstanding worker request and destroys the PDF immediately on disable', async () => {
  const postMessage = vi.fn(), terminate = vi.fn();
  indexer = createTextIndexer({ idle, workerFactory: () => ({ postMessage, terminate }) as unknown as Worker });
  indexer.update(desk);
  indexer.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1);
  await vi.dynamicImportSettled();
  expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'index-page', page: 1 }));
  indexer.setEnabled(false);
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'abort', job: expect.any(Number) });
  expect(destroy).toHaveBeenCalledOnce();
  expect(fullTextEngine.progress()).toMatchObject({ running: false, enabled: false });
  await vi.advanceTimersByTimeAsync(30000);
  expect(terminate).toHaveBeenCalledOnce();
  expect(textIndexStorage.put).not.toHaveBeenCalled();
});

it('shows still art, count and partial hint, switches off, removes the index and rebuilds on enable', async () => {
  vi.useRealTimers();
  records.set('0', { documentId: '0', algorithm: 1, pdfHash: '0', partial: { indexedPages: 1 } } as TextIndexRecord);
  const tree = () => createElement(Fragment, null, createElement(IndexerRuntime),
    createElement(PreferencesContent, { category: 'reading', onClose: vi.fn() }));
  const { container, rerender } = render(tree());
  setPreferences.mockImplementation(patch => {
    snapshot.state.preferences = { ...snapshot.state.preferences, ...patch };
    rerender(tree());
  });
  await screen.findByText('1 document indexed · 1 KB');
  expect(screen.getByText(/1 long documents/)).toBeVisible();
  await waitFor(() => expect(container.querySelector('[data-ornament="spot-text-index"]')).toHaveAttribute('data-still', 'true'));
  const toggle = screen.getByRole('button', { name: /Index the full text/ });
  fireEvent.click(toggle);
  expect(setPreferences).toHaveBeenCalledWith({ indexFullText: false });
  fireEvent.click(screen.getByRole('button', { name: 'Remove index' }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith({ key: 'prefs.index.removed' }));
  expect(records.size).toBe(0);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(toggle);
  expect(setPreferences).toHaveBeenCalledWith({ indexFullText: true });
  await waitFor(() => expect(records.get('0')?.vocabulary).toContain('中文'));
});
