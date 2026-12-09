// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LeftSidebar } from '../src/components/layout/LeftSidebar';
import type { PageTextLayout } from '../src/core/pdf/extractParagraphs';
import { INFER_OUTLINE_ALGORITHM } from '../src/core/pdf/inferOutline';
import { readerIdle } from '../src/core/pdf/paragraphCache';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_AMBIENCE } from '../src/store/readerState';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { InferredOutline, OutlineItem, PdfDocumentMeta } from '../src/types';
import { sha256 } from '../src/utils/sha256';

const scan = vi.hoisted(() => vi.fn<(number: number) => Promise<PageTextLayout>>());
vi.mock('../src/core/pdf/paragraphCache', async (original) => ({
  ...await original<typeof import('../src/core/pdf/paragraphCache')>(),
  scanPageLayout: (_doc: unknown, _instance: number, number: number) => scan(number),
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 12,
      getOutline: async () => null,
      getPage: async () => ({ getViewport: () => ({ width: 600, height: 800, rotation: 0 }) }),
    }),
    destroy: async () => {},
  }),
}));

let reader!: ReaderStoreValue;
const items: OutlineItem[] = [
  { id: 'inferred-1-200', title: 'Introduction', pageNumber: 1, top: 0.2, source: 'inferred', items: [] },
  { id: 'inferred-1-400', title: 'Methods', pageNumber: 1, top: 0.4, source: 'inferred', items: [] },
  { id: 'inferred-1-600', title: 'Results', pageNumber: 1, top: 0.6, source: 'inferred', items: [] },
];
const stored: InferredOutline = { algorithm: INFER_OUTLINE_ALGORITHM, items };
const empty: PageTextLayout = { paragraphs: [] };
const withHeadings: PageTextLayout = {
  paragraphs: [], lineHeight: 0.02,
  visualLines: items.map(({ title, top }) => ({
    text: title, rect: { x: 0.1, y: top!, width: 0.25, height: 0.01 },
    baseline: top! + 0.01, fontHeight: 0.01, noise: false, mathLike: false,
  })),
};

beforeEach(async () => {
  localStorage.clear();
  scan.mockReset().mockImplementation(async (page) => page === 1 ? withHeadings : empty);
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => window.setTimeout(
    () => callback({ didTimeout: false, timeRemaining: () => 50 }), 0,
  ));
  vi.stubGlobal('cancelIdleCallback', (id: number) => window.clearTimeout(id));
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings'].map((store) => db.clear(store as 'documents')));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(showSidebar = false) {
  function Probe() {
    reader = useReaderStore();
    return showSidebar && reader.state.opened ? <LeftSidebar opened={reader.state.opened} /> : null;
  }
  render(<ReaderProvider><Probe /></ReaderProvider>);
}

function file(seed: number) {
  const bytes = Uint8Array.of(seed);
  const name = `Paper ${seed}.pdf`;
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  return { file, bytes, name };
}

async function seed(number: number, inferredOutline = stored) {
  const document = file(number);
  const meta: PdfDocumentMeta = {
    id: await sha256(document.bytes), name: document.name, size: 1, numPages: 12, lastPage: 1, lastOpenedAt: number,
    inferredOutline,
  };
  await readerStorage.saveDocument(meta, document.bytes);
  return { ...document, meta };
}

it('hides an unfinished scan immediately, aborts it, and starts a fresh scan on restore', async () => {
  let resolvePageNine!: (layout: PageTextLayout) => void;
  scan.mockImplementation((page) => page === 9 && !resolvePageNine
    ? new Promise((resolve) => { resolvePageNine = resolve; })
    : Promise.resolve(page === 1 ? withHeadings : empty));
  mount(true);
  await act(async () => { await reader.openFiles([file(1).file]); });
  await screen.findByText('Detecting sections… 8/12 pages');
  expect(screen.getByRole('status')).toHaveTextContent(/^Detecting sections$/);
  expect(screen.getByText('Introduction')).toBeVisible();
  expect(reader.state.opened?.docMeta.inferredOutline).toBeUndefined();
  const id = reader.state.opened!.docMeta.id;
  fireEvent.click(screen.getByRole('button', { name: 'Hide detected sections for this document' }));
  expect(screen.queryByText('Introduction')).not.toBeInTheDocument();
  expect(reader.state.opened?.docMeta.inferredOutline).toMatchObject({ algorithm: 0, items: [], hidden: true, hiddenAt: expect.any(Number) });
  await act(async () => { resolvePageNine(empty); });
  expect(scan).not.toHaveBeenCalledWith(10);
  await waitFor(async () => expect((await readerStorage.getDocument(id))?.inferredOutline?.hidden).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Show detected sections' }));
  await screen.findByText('Introduction');
  await waitFor(() => expect(reader.state.opened?.docMeta.inferredOutline?.algorithm).toBe(INFER_OUTLINE_ALGORITHM));
  expect(scan.mock.calls.filter(([number]) => number === 1)).toHaveLength(2);
  expect(screen.getByRole('status')).toHaveTextContent('Finished detecting sections');
});

it('loads a cached outline on open and applies consecutive edits before IndexedDB resolves', async () => {
  const document = await seed(2);
  mount(true);
  await act(async () => { await reader.openFiles([document.file]); });
  expect(reader.state.opened?.outline).toEqual(items);
  expect(scan).not.toHaveBeenCalled();
  act(() => {
    reader.editInferredOutline({ rename: { id: items[0].id, title: '  Overview  ' } });
    reader.editInferredOutline({ rename: { id: items[1].id, title: 'Design' } });
    reader.editInferredOutline({ remove: items[2].id });
  });
  expect(reader.state.opened?.outline.map(({ title }) => title)).toEqual(['Overview', 'Design']);
  await waitFor(async () => expect((await readerStorage.getDocument(document.meta.id))?.inferredOutline?.edits)
    .toMatchObject({ renamed: { [items[0].id]: 'Overview', [items[1].id]: 'Design' }, removed: [items[2].id],
      renamedAt: { [items[0].id]: expect.any(Number), [items[1].id]: expect.any(Number) } }));
  fireEvent.click(screen.getByText('Design'));
  expect(reader.state.navigation.pulsePage).toBe(items[1].pageNumber);
  expect(reader.state.navigation.rect).toMatchObject({ y: items[1].top });
  fireEvent.click(screen.getByRole('button', { name: 'Rename section Overview' }));
  const input = screen.getByRole('textbox', { name: 'Rename section Overview' });
  fireEvent.change(input, { target: { value: 'Cancelled' } });
  fireEvent.keyDown(input, { key: 'Escape', isComposing: true });
  expect(input).toBeInTheDocument();
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false);
  expect(screen.getByText('Overview')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Remove section Design' })).toBeVisible();
});

it('ignores a whitespace-only rename without replacing the saved title or timestamp', async () => {
  const headingId = items[0].id;
  const outline = { ...stored, edits: { renamed: { [headingId]: 'Overview' }, renamedAt: { [headingId]: 1 } } };
  const document = await seed(6, outline);
  mount();
  await act(async () => { await reader.openFiles([document.file]); });
  const record = reader.state.opened?.docMeta.inferredOutline;
  act(() => reader.editInferredOutline({ rename: { id: headingId, title: ' \t\n ' } }));
  expect(reader.state.opened?.outline[0].title).toBe('Overview');
  expect(reader.state.opened?.docMeta.inferredOutline).toBe(record);
  expect((await readerStorage.getDocument(document.meta.id))?.inferredOutline?.edits).toEqual(outline.edits);
});

it('keeps saved renames and removals applied to partial and final results during an algorithm upgrade', async () => {
  const edits = { renamed: { [items[0].id]: 'Overview' }, removed: [items[1].id] };
  const staleAlgorithm = INFER_OUTLINE_ALGORITHM - 1;
  const document = await seed(7, { algorithm: staleAlgorithm, items, edits });
  let resolvePageNine!: (layout: PageTextLayout) => void;
  scan.mockImplementation((page) => page === 9
    ? new Promise((resolve) => { resolvePageNine = resolve; })
    : Promise.resolve(page === 1 ? withHeadings : empty));
  mount(true);
  await act(async () => { await reader.openFiles([document.file]); });
  await screen.findByText('Detecting sections… 8/12 pages');
  expect(reader.state.opened?.docMeta.inferredOutline?.algorithm).toBe(staleAlgorithm);
  expect(reader.state.opened?.outline.map(({ title }) => title)).toEqual(['Overview', 'Results']);
  await waitFor(() => expect(resolvePageNine).toBeDefined());
  await act(async () => { resolvePageNine(empty); });
  await waitFor(() => expect(reader.state.opened?.docMeta.inferredOutline).toMatchObject({
    algorithm: INFER_OUTLINE_ALGORITHM, edits,
  }));
  expect(reader.state.opened?.outline.map(({ title }) => title)).toEqual(['Overview', 'Results']);
});

it('refreshes an open outline for both sync and backup even when every heading was removed', async () => {
  const document = await seed(3);
  mount();
  await act(async () => { await reader.openFiles([document.file]); });
  await readerStorage.updateDocumentMeta(document.meta.id, {
    inferredOutline: { ...stored, edits: { renamed: { [items[0].id]: 'Remote overview' } } },
  });
  await act(async () => { await reader.reloadFromStorage('sync'); });
  expect(reader.state.opened?.outline[0].title).toBe('Remote overview');
  await readerStorage.updateDocumentMeta(document.meta.id, {
    inferredOutline: { ...stored, edits: { removed: items.map(({ id }) => id) } },
  });
  await act(async () => { await reader.reloadFromStorage('backup'); });
  expect(reader.state.opened?.outline).toEqual([]);
  expect(scan).not.toHaveBeenCalled();
});

it('hydrates cached outlines in inactive tabs and applies the global preference to every live runtime', async () => {
  const first = await seed(4);
  const second = await seed(5);
  localStorage.setItem('lexipdf:session-tabs', JSON.stringify({
    documentIds: [first.meta.id, second.meta.id], activeDocumentId: first.meta.id, deskOpen: true,
  }));
  mount();
  await waitFor(() => expect(reader.state.tabs).toHaveLength(2));
  await act(async () => { await reader.switchTab(reader.state.tabs[0].tabId); });
  await act(async () => { await reader.hydrateTab(reader.state.tabs[1].tabId); });
  expect(reader.state.tabs.map(({ runtime }) => runtime?.outline)).toEqual([items, items]);
  act(() => reader.setPreferences({ ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, inferOutline: false } } }));
  expect(reader.state.tabs.map(({ runtime }) => runtime?.outline)).toEqual([[], []]);
  act(() => reader.setPreferences({ ambience: DEFAULT_AMBIENCE }));
  expect(reader.state.tabs.map(({ runtime }) => runtime?.outline)).toEqual([items, items]);
  expect(scan).not.toHaveBeenCalled();
});

it('settles idle waits on abort and removes idle abort listeners after completing', async () => {
  const first = new AbortController();
  const removing = vi.spyOn(first.signal, 'removeEventListener');
  await readerIdle(first.signal);
  expect(removing).toHaveBeenCalledWith('abort', expect.any(Function));
  const next = new AbortController();
  const pending = readerIdle(next.signal);
  next.abort();
  await expect(pending).resolves.toBeUndefined();
  await expect(readerIdle(next.signal)).resolves.toBeUndefined();
});
