// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeftSidebar } from '../src/components/layout/LeftSidebar';
import { PdfPage } from '../src/components/viewer/PdfPage';
import { preloadPdfViewer, SplitWorkspace } from '../src/components/viewer/SplitWorkspace';
import { initialState, readerReducer } from '../src/store/readerState';
import type { OpenDocument, ReaderState } from '../src/store/readerState';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';

vi.mock('pdfjs-dist', () => ({ TextLayer: class {} }));
vi.mock('../src/components/viewer/PdfViewer', () => ({ PdfViewer: () => <div className="reader-scroll" /> }));

const tornLoaded = vi.hoisted(() => vi.fn());
vi.mock('../src/components/ornaments/art/spot-torn.svg?raw', async (original) => {
  tornLoaded();
  return original();
});

const opened: OpenDocument = {
  instance: 1,
  docMeta: { id: 'paper', name: 'Paper', size: 1, numPages: 1, lastPage: 1, lastOpenedAt: 1 },
  pdfDoc: {} as PDFDocumentProxy, rawBytes: new Uint8Array(), pages: [], outline: [],
};
const hydrateTab = vi.fn();
function store(state: ReaderState) {
  return { state, hydrateTab, setRightTab: vi.fn() } as unknown as ReaderStoreValue;
}

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const sweep = () => document.querySelector('[data-ornament="search-sweep"]');
const split = () => document.querySelector('[data-ornament="split-open"]');

function search(pending: boolean, query = 'paper', matches = !pending) {
  const state: ReaderState = {
    ...initialState(), leftTab: 'search', searchQuery: query, isSearching: pending,
    searchMatches: matches ? [{
      id: 'match', pageNumber: 1, matchIndex: 0, snippet: query, query,
      snippetStart: 0, snippetEnd: query.length, ranges: [],
    }] : [],
  };
  return <ReaderContext.Provider value={store(state)}><LeftSidebar opened={opened} /></ReaderContext.Provider>;
}

function workspace(state: ReaderState) {
  return <ReaderContext.Provider value={store(state)}><SplitWorkspace /></ReaderContext.Provider>;
}

const single = readerReducer(initialState(), { type: 'restore-session', documents: [opened.docMeta], activeDocumentId: 'paper', deskOpen: false });
const panes = readerReducer(single, { type: 'split-window', direction: 'vertical' });
const ready = readerReducer(panes, { type: 'hydrate-tab', tabId: panes.activeTabId!, runtime: opened });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Phase 21 waiting and failure', () => {
  it('waits 300 ms before the sweep and holds results for at least 450 ms after it appears', () => {
    vi.useFakeTimers();
    const view = render(search(true));
    const toolbar = document.querySelector('.search-toolbar');
    advance(299);
    expect(sweep()).toBeNull();
    advance(1);
    expect(sweep()).toHaveAttribute('aria-hidden', 'true');
    expect(toolbar?.querySelector('[aria-live="polite"]')).toHaveTextContent('Searching…');
    advance(100);
    view.rerender(search(false));
    advance(349);
    expect(sweep()).toBeInTheDocument();
    expect(document.querySelector('.search-results')).toBeNull();
    advance(1);
    expect(sweep()).toBeNull();
    expect(document.querySelector('.search-results')).toHaveTextContent('paper');
    expect(document.querySelector('.search-toolbar')).toBe(toolbar);
  });

  it('resets the delay per query and skips fast searches and searches with matches', () => {
    vi.useFakeTimers();
    const view = render(search(true));
    advance(200);
    view.rerender(search(true, 'page'));
    advance(299);
    expect(sweep()).toBeNull();
    view.rerender(search(false, 'page'));
    advance(1000);
    expect(sweep()).toBeNull();
    view.rerender(search(true, 'word', true));
    advance(1000);
    expect(sweep()).toBeNull();
  });

  it('shows only the newly split pane after 300 ms and holds its drawing for 450 ms', async () => {
    await preloadPdfViewer();
    vi.useFakeTimers();
    const view = render(workspace(single));
    view.rerender(workspace(panes));
    await act(async () => { await vi.dynamicImportSettled(); });
    advance(299);
    expect(split()).toBeNull();
    advance(1);
    expect(split()?.closest('.window-pane')).toHaveAttribute('data-window-id', panes.activeWindowId);
    expect(document.querySelectorAll('[data-ornament="split-open"]')).toHaveLength(1);
    advance(50);
    view.rerender(workspace(ready));
    advance(399);
    expect(split()).toBeInTheDocument();
    expect(document.querySelectorAll('.reader-scroll')).toHaveLength(1);
    advance(1);
    expect(split()).toBeNull();
    expect(document.querySelectorAll('.reader-scroll')).toHaveLength(2);
    view.rerender(workspace(panes));
    advance(1000);
    expect(split()).toBeNull();
  });

  it('never illustrates restored panes or a split whose wait finishes before 300 ms', async () => {
    await preloadPdfViewer();
    vi.useFakeTimers();
    const restored = render(workspace(panes));
    expect(document.querySelectorAll('.viewer-wait')).toHaveLength(2);
    advance(2000);
    expect(split()).toBeNull();
    restored.unmount();
    const view = render(workspace(single));
    view.rerender(workspace(panes));
    await act(async () => { await vi.dynamicImportSettled(); });
    advance(299);
    view.rerender(workspace(ready));
    advance(1000);
    expect(split()).toBeNull();
    expect(document.querySelectorAll('.reader-scroll')).toHaveLength(2);
  });

  it('fetches the torn page only on failure and preserves the rotated, scaled box', async () => {
    let fail!: (reason: Error) => void;
    const load = new Promise<never>((_, reject) => { fail = reject; });
    const doc = { getPage: () => load } as unknown as PDFDocumentProxy;
    const view = render(<ReaderContext.Provider value={store(initialState())}>
      <PdfPage doc={doc} docInstance={12} documentId="paper" number={1}
        geometry={{ width: 400, height: 600, rotation: 0 }} scale={1.5} rotation={90} dpr={1}
        isVisible={false} active paneScrollKey="page" getRenderPriority={() => 0}
        t={(key) => key} activeMatch={null} onMatchReady={() => {}} />
    </ReaderContext.Provider>);
    const page = view.container.querySelector('.pdf-page');
    expect(page).toHaveStyle({ width: '900px', height: '600px' });
    expect(tornLoaded).not.toHaveBeenCalled();
    await act(async () => { fail(new Error('Page unavailable')); });
    await waitFor(() => expect(page?.querySelector('.page-error [data-ornament="spot-torn"]')).toHaveAttribute('data-still'));
    expect(tornLoaded).toHaveBeenCalledOnce();
    expect(view.getByRole('status')).toHaveTextContent('error.pageRenderFailed');
    expect(view.container.querySelector('.pdf-page')).toBe(page);
    expect(page).toHaveStyle({ width: '900px', height: '600px' });
  });
});
