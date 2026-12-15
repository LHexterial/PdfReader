// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, expect, it, vi } from 'vitest';
import { createDeskSearch } from '../src/core/search/deskSearch';
import { createDeskSearchController, useDeskSearch } from '../src/store/useDeskSearch';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { CatalogueEngine, CatalogueKind, DeskResult, FullTextEngine, IndexProgress } from '../src/types/search';

afterEach(() => { vi.useRealTimers(); });

function rows(kind: CatalogueKind, text: string, count: number): DeskResult[] {
  return Array.from({ length: count }, (_, i) => ({
    key: kind + i, kind, documentId: kind === 'term' ? undefined : i % 2 ? 'ghost' : 'here',
    snippet: text + ' '.repeat(180), marks: [[-1, text.length], [155, 200], [161, 170], [7, 2]],
    cached: i === 1, score: 100 - i,
  }));
}

function fixture(count = 7) {
  const catalogue = {
    ready: vi.fn(async () => {}),
    search: vi.fn<CatalogueEngine['search']>(async (text, kinds, limit) =>
      kinds.slice().reverse().flatMap(kind => rows(kind, text, count)).slice(0, limit)),
    byDocument: vi.fn(), release: vi.fn(),
  } satisfies CatalogueEngine;
  const progress: IndexProgress = { enabled: true, done: 1, total: 4, running: true, partial: [], bytes: 10 };
  const unsubscribe = vi.fn();
  const fullText = {
    search: vi.fn<FullTextEngine['search']>(async (text, limit) => ({
      total: 230, documents: 2,
      hits: Array.from({ length: limit }, (_, i) => ({
        documentId: i % 2 ? 'ghost' : 'here', page: i + 1, score: 10 - i,
        snippet: text + 'x'.repeat(180), marks: [[0, text.length], [150, 200]] as DeskResult['marks'],
      })),
    })),
    pageText: vi.fn(), progress: vi.fn(() => progress),
    subscribe: vi.fn<FullTextEngine['subscribe']>(() => unsubscribe),
  } satisfies FullTextEngine;
  const pdfDoc = {} as PDFDocumentProxy;
  const deps = {
    loadCatalogue: vi.fn(async () => catalogue),
    loadFullText: vi.fn(async () => fullText),
    getCachedIds: vi.fn(async () => new Set(['here'])),
    getDocumentNames: async () => new Map([['here', 'Local'], ['ghost', 'Remote']]),
    getActiveDocument: (id: string) => id === 'here' ? { pdfDoc, name: 'Local' } : undefined,
    searchActiveDocument: vi.fn(async () => Array.from({ length: 60 }, (_, i) => ({
      id: String(i), pageNumber: i + 1, matchIndex: 0, snippet: 'x'.repeat(200), query: 'x',
      snippetStart: -2, snippetEnd: 190, ranges: [],
    }))),
  };
  return { deps, catalogue, fullText, unsubscribe, pdfDoc };
}

it('orders Everything, previews three per group and preserves totals, cache flags and bounded text ranges', async () => {
  const { deps } = fixture();
  const groups = await createDeskSearch(deps).search({ scope: 'everything', text: '  find  ' });
  expect(groups.map(g => g.id)).toEqual(['notes', 'words', 'terms', 'bookmarks', 'headings', 'documents', 'full-text']);
  expect(groups.map(g => g.total)).toEqual([14, 14, 7, 7, 7, 7, 230]);
  expect(groups.every(g => g.results.length === 3)).toBe(true);
  expect(groups[0].results.map(r => r.cached)).toEqual([true, false, true]);
  expect(groups[2].results.every(r => r.cached)).toBe(true);
  expect(groups[0].results[0]).toMatchObject({ snippet: 'find' + ' '.repeat(156), marks: [[0, 4], [155, 160]] });
  expect(groups[6].results[0]).toMatchObject({
    kind: 'text', key: 'text:here:1', documentName: 'Local', page: 1, score: 10, cached: true,
    snippet: 'find' + 'x'.repeat(156), marks: [[0, 4], [150, 160]],
  });
  expect(groups[6].results[1]).toMatchObject({ cached: false, documentName: 'Remote' });
  expect(deps.getCachedIds).toHaveBeenCalledTimes(1);
});

it('caps individual scopes at fifty and keeps ranked words ahead of contexts', async () => {
  const { deps } = fixture(40);
  const desk = createDeskSearch(deps);
  for (const scope of ['notes', 'words', 'full-text'] as const) {
    const groups = await desk.search({ scope, text: 'x' });
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe(scope);
    expect(groups[0].results).toHaveLength(50);
    if (scope === 'words') {
      expect(groups[0].results.map(r => r.key)).toEqual([
        ...Array.from({ length: 40 }, (_, i) => 'word' + i),
        ...Array.from({ length: 10 }, (_, i) => 'context' + i),
      ]);
    }
  }
  const [notes] = await desk.search({ scope: 'notes', text: 'x', limitPerGroup: 2 });
  expect(notes.results).toHaveLength(2);
});

it('skips disabled full text and omits empty groups, commands and blank searches', async () => {
  const { deps, fullText } = fixture(0);
  const desk = createDeskSearch({ ...deps, isFullTextEnabled: () => false });
  expect(await desk.search({ scope: 'commands', text: 'x' })).toEqual([]);
  expect(await desk.search({ scope: 'everything', text: ' ' })).toEqual([]);
  expect(await desk.search({ scope: 'full-text', text: 'x' })).toEqual([]);
  expect(deps.getCachedIds).not.toHaveBeenCalled();
  expect(await desk.search({ scope: 'everything', text: 'x' })).toEqual([]);
  expect(deps.loadFullText).not.toHaveBeenCalled();
  expect(fullText.search).not.toHaveBeenCalled();
});

it('requires a loaded active PDF and maps This document occurrences in page order', async () => {
  const { deps, pdfDoc } = fixture();
  const desk = createDeskSearch(deps);
  const query = { scope: 'document', text: ' x ' } as const;
  expect(await desk.search(query)).toEqual([]);
  expect(await desk.search({ ...query, activeDocumentId: 'missing' })).toEqual([]);
  expect(deps.searchActiveDocument).not.toHaveBeenCalled();
  const { signal } = new AbortController();
  const [group] = await desk.search({ ...query, activeDocumentId: 'here' }, signal);
  expect(deps.searchActiveDocument).toHaveBeenCalledWith(pdfDoc, 'x', signal);
  expect(group).toMatchObject({ id: 'document', total: 60 });
  expect(group.results).toHaveLength(50);
  expect(group.results[0]).toMatchObject({
    key: 'match:0', kind: 'match', documentId: 'here', documentName: 'Local', page: 1,
    cached: true, snippet: 'x'.repeat(160), marks: [[0, 160]],
  });
  expect(group.results[0].score).toBeGreaterThan(group.results[1].score);
  expect(deps.loadCatalogue).not.toHaveBeenCalled();
  expect(deps.loadFullText).not.toHaveBeenCalled();
});

it('stops before work and after a cancelled readiness wait', async () => {
  const { deps, catalogue } = fixture();
  const abort = new AbortController();
  const desk = createDeskSearch(deps);
  const query = { scope: 'notes', text: 'x' } as const;
  await expect(desk.search(query, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  expect(deps.loadCatalogue).not.toHaveBeenCalled();
  catalogue.ready.mockImplementationOnce(async () => abort.abort());
  await expect(desk.search(query, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(catalogue.search).not.toHaveBeenCalled();
});

it('debounces for 120 ms and ignores a slow result after the next query finishes', async () => {
  vi.useFakeTimers();
  const { deps, catalogue } = fixture();
  const controller = createDeskSearchController(deps);
  let finish!: (rows: DeskResult[]) => void;
  catalogue.search.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const type = (text: string) => controller.setQuery({ scope: 'notes', text });
  type('s');
  await vi.advanceTimersByTimeAsync(100);
  type('slow');
  await vi.advanceTimersByTimeAsync(119);
  expect(catalogue.search).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(catalogue.search).toHaveBeenCalledTimes(1);
  const signal = catalogue.search.mock.calls[0][3];
  type('fast');
  expect(signal?.aborted).toBe(true);
  expect(controller.getState().status).toBe('searching');
  await vi.advanceTimersByTimeAsync(120);
  const latest = controller.getState();
  expect(latest.status).toBe('done');
  expect(latest.groups[0].results[0].snippet.trim()).toBe('fast');
  finish(rows('note', 'slow', 1));
  await vi.advanceTimersByTimeAsync(0);
  expect(controller.getState()).toBe(latest);
  controller.close();
});

it('expands only the requested group in place and discards stale expansions', async () => {
  vi.useFakeTimers();
  const { deps, catalogue, fullText } = fixture(60);
  const controller = createDeskSearchController({ ...deps, debounceMs: 1 });
  controller.setQuery({ scope: 'everything', text: 'x' });
  await vi.advanceTimersByTimeAsync(1);
  const before = controller.getState().groups;
  catalogue.search.mockClear();
  await controller.showAll('terms');
  const { groups, expanded } = controller.getState();
  expect(expanded.has('terms')).toBe(true);
  expect(groups[2].results).toHaveLength(50);
  before.forEach((group, i) => { if (i !== 2) expect(groups[i]).toBe(group); });
  expect(catalogue.search).toHaveBeenCalledTimes(1);
  expect(fullText.search).toHaveBeenCalledTimes(1);
  let finish!: (rows: DeskResult[]) => void;
  catalogue.search.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = controller.showAll('notes');
  await vi.advanceTimersByTimeAsync(0);
  controller.setQuery({ scope: 'everything', text: 'new' });
  await vi.advanceTimersByTimeAsync(1);
  const latest = controller.getState();
  finish(rows('note', 'old', 20));
  await pending;
  expect(controller.getState()).toBe(latest);
  expect(latest.expanded.size).toBe(0);
  controller.close();
});

it('tracks progress once and releases the catalogue and subscription on close', async () => {
  vi.useFakeTimers();
  const { deps, fullText, catalogue, unsubscribe } = fixture();
  const controller = createDeskSearchController(deps);
  controller.setQuery({ scope: 'document', text: 'x' });
  expect(controller.getState().groups).toEqual([]);
  expect(deps.loadFullText).not.toHaveBeenCalled();
  controller.setQuery({ scope: 'everything', text: '' });
  controller.setQuery({ scope: 'everything', text: 'x' });
  await vi.advanceTimersByTimeAsync(120);
  expect(fullText.subscribe).toHaveBeenCalledTimes(1);
  expect(controller.getState().progress.done).toBe(1);
  fullText.progress.mockReturnValue({ ...fullText.progress(), done: 2 });
  fullText.subscribe.mock.calls[0][0]();
  expect(controller.getState().progress.done).toBe(2);
  controller.close();
  expect(catalogue.search.mock.calls[0][3]?.aborted).toBe(true);
  expect(catalogue.release).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(controller.getState()).toMatchObject({ status: 'idle', groups: [] });
});

it('guards the document chip and cancels hook work on close and unmount', async () => {
  vi.useFakeTimers();
  const query = { scope: 'document', text: 'x', open: true } as const;
  const empty = renderHook(() => useDeskSearch(query));
  expect(empty.result.current.documentAvailable).toBe(false);
  empty.unmount();
  const getPage = vi.fn(async () => ({ getTextContent: async () => ({ items: [{ str: 'x' }] }) }));
  const opened = { pdfDoc: { numPages: 1, getPage }, docMeta: { id: 'here', name: 'Local' } };
  const value = { state: { opened, preferences: {} } } as unknown as ReaderStoreValue;
  const wrapper = ({ children }: { children: ReactNode }) => createElement(ReaderContext.Provider, { value }, children);
  const hook = renderHook((open: boolean) => useDeskSearch({ ...query, open }), { initialProps: true, wrapper });
  expect(hook.result.current.documentAvailable).toBe(true);
  hook.rerender(false);
  await act(() => vi.advanceTimersByTimeAsync(120));
  expect(getPage).not.toHaveBeenCalled();
  hook.rerender(true);
  await act(() => vi.advanceTimersByTimeAsync(120));
  expect(hook.result.current.groups[0].results[0].kind).toBe('match');
  hook.unmount();
});

it('closes safely while lazy engines are still loading', async () => {
  vi.useFakeTimers();
  const { deps, fullText, catalogue } = fixture();
  let resolveIndex!: (engine: FullTextEngine) => void;
  let resolveCatalogue!: (engine: CatalogueEngine) => void;
  const controller = createDeskSearchController({
    ...deps,
    loadFullText: () => new Promise(resolve => { resolveIndex = resolve; }),
    loadCatalogue: () => new Promise(resolve => { resolveCatalogue = resolve; }),
  });
  controller.setQuery({ scope: 'everything', text: 'x' });
  await vi.advanceTimersByTimeAsync(120);
  controller.close();
  resolveIndex(fullText);
  resolveCatalogue(catalogue);
  await vi.advanceTimersByTimeAsync(0);
  expect(fullText.subscribe).not.toHaveBeenCalled();
  expect(fullText.search).not.toHaveBeenCalled();
  expect(catalogue.ready).not.toHaveBeenCalled();
  expect(catalogue.release).toHaveBeenCalledTimes(1);
  expect(controller.getState().status).toBe('idle');
});

it('exposes disabled progress without loading the index', async () => {
  vi.useFakeTimers();
  const { deps } = fixture();
  const controller = createDeskSearchController({ ...deps, isFullTextEnabled: () => false });
  controller.setQuery({ scope: 'everything', text: 'x' });
  await vi.advanceTimersByTimeAsync(120);
  expect(controller.getState().progress.enabled).toBe(false);
  expect(controller.getState().groups).toHaveLength(6);
  expect(deps.loadFullText).not.toHaveBeenCalled();
  controller.close();
});
