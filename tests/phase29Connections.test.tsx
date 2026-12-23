// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionsHost } from '../src/components/layout/ConnectionsHost';
import { ConnectionsLine } from '../src/components/layout/ConnectionsLine';
import { ConnectionThread, threadPlaces } from '../src/components/library/ConnectionThread';
import LibraryView from '../src/components/library/LibraryView';
import { runCommand } from '../src/core/commands/catalogue';
import { connectionCounts, onePerPaper } from '../src/core/links/useConnections';
import { LINKS_ALGORITHM, type Connection, type ConnectionGraph } from '../src/core/phase29Contracts';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';
import { closeConnections } from '../src/store/connectionsView';
import { libraryConnectionFilter } from '../src/store/libraryConnectionFilter';
import { closeLibrary, isLibraryOpen, openLibrary } from '../src/store/libraryView';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { getPeekState, resetPeeksForTests } from '../src/store/usePeekStore';
import { ReaderContext, ReaderProvider, useReaderActions, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { PdfDocumentMeta } from '../src/types';

const link = (from: string, to: string, refIndex = 0, more: Partial<Connection> = {}): Connection =>
  ({ from, to, refIndex, label: String(refIndex + 1), page: 9, top: .2 + refIndex / 10, confidence: 'exact', ...more });
const { client } = vi.hoisted(() => ({ client: { value: undefined as unknown } }));
vi.mock('../src/core/links/linksClient', () => ({
  linksClient: { graph: () => client.value, current: async () => client.value, subscribe: () => () => undefined },
}));
function graphOf(...links: Connection[]) {
  const graph = { cites: new Map<string, Connection[]>(), citedBy: new Map<string, Connection[]>(), builtAt: 1 } satisfies ConnectionGraph;
  for (const item of links) {
    graph.cites.set(item.from, [...graph.cites.get(item.from) ?? [], item]);
    graph.citedBy.set(item.to, [...graph.citedBy.get(item.to) ?? [], item]);
  }
  client.value = graph;
  return graph;
}

const paper = (id: string, more: Partial<PdfDocumentMeta> = {}): PdfDocumentMeta =>
  ({ id, name: id + '.pdf', size: 1, numPages: 10, lastPage: 5, lastOpenedAt: 1, ...more });
const actions = { openRecent: vi.fn(), openBeside: vi.fn(async () => ({ paneId: 'x' })), focusWindow: vi.fn(), goToPage: vi.fn(), getFocusOrder: () => ['a'] };
const ids = ['here', 'vae', 'laws', 'survey'];

function reader({ cached = ids, open = 'here', peek = true } = {}) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, locale: 'en', ambience: { peek: { enabled: peek } } },
    windowTree: { kind: 'leaf', id: 'a', tabId: 'tab-a' }, activeWindowId: 'a', deskOpen: false,
    opened: { instance: 7, docMeta: paper(open) }, tabs: [{ tabId: 'tab-a', docMeta: paper(open) }],
  };
  return { state, recents: ids.map(id => paper(id)), cachedRecentIds: new Set(cached), getReaderState: () => state, ...actions } as unknown as ReaderStoreValue;
}
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
const tree = (store: ReaderStoreValue) => <ReaderContext.Provider value={store}>
  <ConnectionsLine documentId="here" /><ConnectionsHost />
</ReaderContext.Provider>;
async function details(store = reader()) {
  const view = render(tree(store));
  await settle();
  return view;
}
/** Presses a count in Document details and waits for the float. */
async function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.findByRole('dialog', { name: 'Connections' });
}
const rows = () => [...document.querySelectorAll('.conn-open')].map(row => row.getAttribute('aria-label'));

const sentences = () => [...document.querySelectorAll('.conn-empty p')].map(node => node.textContent);

beforeEach(async () => {
  resetPeeksForTests();
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  await (await getDatabase()).clear('paperLinks');
  for (const id of ids) await readerStorage.saveDocument(paper(id), new Uint8Array(1));
  await paperLinksStorage.put({ documentId: 'vae', algorithm: LINKS_ALGORITHM, builtAt: 1, refs: [],
    identity: { source: 'detected', title: 'Auto-Encoding Variational Bayes', author: 'Kingma', year: 2013 } });
  graphOf(link('here', 'vae', 0), link('here', 'laws', 1, { confidence: 'title' }), link('survey', 'here', 4));
});
afterEach(() => {
  act(() => { closeConnections(); libraryConnectionFilter.clear(); closeLibrary(); });
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('counting papers', () => {
  it('counts a paper once however often the bibliography names it, and lets the exact match speak for it', () => {
    const graph = graphOf(link('here', 'vae', 0, { confidence: 'title' }), link('here', 'laws', 1), link('here', 'vae', 2));
    expect(onePerPaper(graph.cites.get('here'), 'to').map(({ to, refIndex }) => [to, refIndex])).toEqual([['vae', 2], ['laws', 1]]);
    expect(connectionCounts(graph, 'here')).toEqual({ cites: 2, citedBy: 0 });
    expect(connectionCounts(graph, 'vae')).toEqual({ cites: 0, citedBy: 1 });
    expect(connectionCounts(undefined, 'here')).toEqual({ cites: 0, citedBy: 0 });
  });
});

describe('the line in Document details', () => {
  it('names both directions, and leaves out one that is empty', async () => {
    await details();
    expect(document.querySelector('.connections-line')?.textContent).toBe('On your desk· Cites 2· Cited by 1');
    cleanup();
    graphOf(link('survey', 'here'));
    await details();
    expect(document.querySelector('.connections-line')?.textContent).toBe('On your desk· Cited by 1');
  });

  it('is not there without connections, or when the only one is no longer in the Library', async () => {
    graphOf(link('vae', 'laws'));
    await details();
    expect(document.querySelector('.connections-line')).toBeNull();
    cleanup();
    graphOf(link('here', 'gone'));
    await details();
    expect(document.querySelector('.connections-line')).toBeNull();
  });

  it('opens the float on the side that was pressed', async () => {
    await details();
    await press('Cited by 1');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Cited by (1)');
    expect(rows()).toEqual(['survey']);
  });
});

describe('the float', () => {
  it('lists both directions under the matching half of the drawing', async () => {
    await details();
    const float = await press('Cites 2');
    await settle();
    // Left to right, as in the drawing.
    expect(within(float).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Cited by (1)', 'Cites (2)']);
    expect([...float.querySelectorAll('.half')].map(half => half.getAttribute('data-side'))).toEqual(['citedBy', 'cites']);
    expect(float.querySelector('.half[data-on]')?.getAttribute('data-side')).toBe('cites');
    expect(rows()).toEqual(['Auto-Encoding Variational Bayes', 'laws']);
    const [exact, titled] = [...float.querySelectorAll('.conn-row .meta')].map(node => node.textContent);
    expect(exact).toBe('Kingma · 2013 · p. 9');
    expect(titled).toBe('p. 9 · Matched by title');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Auto-Encoding Variational Bayes');

    fireEvent.click(within(float).getByRole('tab', { name: 'Cited by (1)' }));
    expect(rows()).toEqual(['survey']);
    // The page belongs to the other paper's bibliography, so there is nothing to show here.
    expect(float.querySelector('.where')).toBeNull();
    fireEvent.click(float.querySelector('.half[data-side="cites"]')!);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Cites (2)');
  });

  it('points out the paper whose row has the pointer', async () => {
    await details();
    const float = await press('Cites 2');
    fireEvent.pointerEnter(float.querySelectorAll('.conn-row')[1]);
    expect(float.querySelectorAll('.thread [data-active]')).toHaveLength(1);
    expect(float.querySelector('.thread [data-active] rect.dot')?.getAttribute('data-confidence')).toBe('title');
  });

  it('opens a paper from its row, and beside with the button or Alt + Enter', async () => {
    await details();
    await press('Cites 2');
    fireEvent.click(document.querySelectorAll('.conn-open')[0]);
    expect(actions.openRecent).toHaveBeenCalledWith(expect.objectContaining({ id: 'vae' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await press('Cites 2');
    fireEvent.click(screen.getByRole('button', { name: 'Open beside: laws' }));
    expect(actions.openBeside).toHaveBeenLastCalledWith('laws');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await press('Cited by 1');
    fireEvent.keyDown(document.querySelector('.conn-open')!, { key: 'Enter', altKey: true });
    expect(actions.openBeside).toHaveBeenLastCalledWith('survey');
  });

  it('moves between rows with the arrow keys, with one row in the tab order', async () => {
    await details();
    await press('Cites 2');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('aria-label')).toBe('laws');
    expect([...document.querySelectorAll<HTMLElement>('.conn-open')].map(row => row.tabIndex)).toEqual([-1, 0]);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Auto-Encoding Variational Bayes');
  });

  it('shows the entry in this paper, or goes there when previews are off', async () => {
    const view = await details();
    await press('Cites 2');
    fireEvent.click(screen.getAllByRole('button', { name: 'Show the reference on page 9' })[0]);
    expect(getPeekState().hover).toMatchObject({ windowId: 'a', docInstance: 7,
      subject: { kind: 'internal', target: { pageNumber: 9, top: .2 }, label: '[1]', referenceKey: 'reference:1' } });
    act(() => resetPeeksForTests());
    view.rerender(tree(reader({ peek: false })));
    fireEvent.click(screen.getAllByRole('button', { name: 'Show the reference on page 9' })[0]);
    expect(getPeekState().hover).toBeNull();
    expect(actions.goToPage).toHaveBeenCalledWith(9, expect.objectContaining({ y: .2 }), true);
  });

  it('takes a paper whose file is missing to its card', async () => {
    await details(reader({ cached: ['here', 'laws', 'survey'] }));
    await press('Cites 2');
    await settle();
    expect(document.querySelector('.conn-row .meta')?.textContent).toBe('Kingma · 2013 · Not on this device · p. 9');
    expect(document.querySelectorAll('.conn-beside')).toHaveLength(1);
    fireEvent.click(document.querySelectorAll('.conn-open')[0]);
    expect(actions.openRecent).not.toHaveBeenCalled();
    expect(isLibraryOpen()).toBe(true);
  });

  it('says which side is empty, and goes when another document comes up', async () => {
    graphOf(link('survey', 'here'));
    const view = await details();
    await press('Cited by 1');
    fireEvent.click(screen.getByRole('tab', { name: 'Cites (0)' }));
    expect(sentences()).toEqual(['This paper cites none of your papers yet']);
    expect(document.querySelector('[data-ornament="spot-connections"]')).toBeTruthy();
    view.rerender(tree(reader({ open: 'vae' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    view.rerender(tree(reader()));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens from the command, also for a paper without connections', async () => {
    graphOf();
    await details();
    await act(() => runCommand('show_connections', undefined, { locale: 'en', documentId: 'here' }));
    const float = await screen.findByRole('dialog', { name: 'Connections' });
    expect(sentences()).toEqual(['This paper cites none of your papers yet', 'None of your papers cite this one yet']);
    expect(within(float).queryByRole('tab')).toBeNull();
  });
});

describe('the drawing', () => {
  const many = (side: 'from' | 'to', count: number) => Array.from({ length: count }, (_, i) =>
    ({ meta: paper(side + i), connection: side === 'to' ? link('here', side + i, i) : link(side + i, 'here', i) }));

  it('stops at six papers a side and says how many more there are', () => {
    const { container } = render(<ConnectionThread cites={many('to', 9)} citedBy={many('from', 6)} side="cites" onSide={() => undefined} />);
    const half = (side: string) => container.querySelector(`.half[data-side="${side}"]`)!;
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(half('cites').querySelectorAll('rect.dot')).toHaveLength(6);
    expect(half('cites').textContent).toBe('+3');
    expect(half('citedBy').querySelectorAll('rect.dot')).toHaveLength(6);
    expect(half('citedBy').textContent).toBe('');
    // What this paper cites is right of it (166 to 202), and what cites it is left.
    const left = (side: string) => [...half(side).querySelectorAll('rect.dot')].map(dot => Number(dot.getAttribute('x')));
    expect(Math.min(...left('cites'))).toBeGreaterThan(202);
    expect(Math.max(...left('citedBy'))).toBeLessThan(159);
  });

  it('keeps the papers apart and inside the drawing', () => {
    for (let n = 1; n <= 6; n++) {
      const ys = threadPlaces(n).map(({ y }) => y);
      expect(ys).toHaveLength(n);
      ys.forEach((y, i) => {
        expect(y).toBeGreaterThan(5);
        expect(y).toBeLessThan(91);
        if (i) expect(y - ys[i - 1]).toBeGreaterThan(10);
      });
    }
  });
});

describe('the Library', () => {
  function Mode({ mode }: { mode: 'list' | 'grid' | 'shelf' }) {
    const { setPreferences } = useReaderActions();
    return <button type="button" onClick={() => setPreferences({
      library: mode === 'shelf' ? { sort: 'name', view: 'list', shelf: true } : { sort: 'name', view: mode },
    })}>mode</button>;
  }
  async function library(mode: 'list' | 'grid' | 'shelf') {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    await readerStorage.mergeDocuments([...ids, 'other'].map(id => paper(id)));
    openLibrary();
    render(<ReaderProvider><Mode mode={mode} /><main className="welcome-scroll"><LibraryView onOpenRecent={vi.fn()} /></main></ReaderProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'mode' }));
    await waitFor(() => expect(document.getElementById('lib-other')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('.library-view')?.getAttribute('data-view')).toBe(mode));
  }
  afterEach(() => vi.restoreAllMocks());
  const shown = () => [...ids, 'other'].filter(id => document.getElementById('lib-' + id));

  it.each(['list', 'grid', 'shelf'] as const)('shows a paper and its direct connections in the %s', async mode => {
    await library(mode);
    await waitFor(() => expect(document.getElementById('lib-here')).toBeTruthy());
    fireEvent.contextMenu(document.getElementById('lib-here')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Show connections' }));
    const chip = await screen.findByRole('button', { name: 'Connected to: here' });
    await waitFor(() => expect(shown()).toEqual(['here', 'vae', 'laws', 'survey']));
    expect(document.querySelector('.library-view')?.getAttribute('data-view')).toBe(mode);
    await waitFor(() => expect(document.activeElement?.id).toBe('lib-here'));
    fireEvent.click(chip);
    await waitFor(() => expect(shown()).toEqual([...ids, 'other']));
  });

  it('counts connections on cards, and offers them only where there are some', async () => {
    await library('list');
    await waitFor(() => expect(document.querySelectorAll('.connected-count')).toHaveLength(4));
    const count = document.querySelector('#lib-here .connected-count')!;
    expect(count.querySelector('[aria-hidden]:not(svg)')?.textContent).toBe('3');
    expect(count.getAttribute('data-tip')).toBe('Cites 2 · Cited by 1 on your desk');
    fireEvent.contextMenu(document.getElementById('lib-other')!);
    expect(await screen.findByRole('menuitem', { name: 'Reading log' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Show connections' })).toBeNull();
  });

  it('puts the counts in a book\'s name, where its tooltip has them too', async () => {
    await library('shelf');
    await waitFor(() => expect(document.getElementById('lib-here')?.getAttribute('aria-label')).toContain('Cites 2 · Cited by 1 on your desk'));
    expect(document.getElementById('lib-other')?.getAttribute('aria-label')).not.toContain('Cite');
  });

  it('keeps the filter for a return to the same place, and drops it anywhere else', () => {
    const set = () => libraryConnectionFilter.set({ documentId: 'here', title: 'Here', related: new Set(['vae']) });
    const place = { tab: 'all', query: '', filters: new Set<never>(), data: { loaded: true, sessions: [], annotations: [], vocab: [] }, matches: new Map(), ids: [] };
    openLibrary({});
    set();
    closeLibrary(place);
    openLibrary();
    expect(libraryConnectionFilter.getSnapshot()).toBeDefined();
    openLibrary({ collection: 'pinned' });
    expect(libraryConnectionFilter.getSnapshot()).toBeUndefined();
    set();
    closeLibrary();
    openLibrary();
    expect(libraryConnectionFilter.getSnapshot()).toBeUndefined();
  });
});
