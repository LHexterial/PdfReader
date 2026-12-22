// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TabSessionV2 } from '../src/core/phase28Contracts';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { PANE_HOLD_MS, SplitWorkspace } from '../src/components/viewer/SplitWorkspace';
import { placeholdersView } from '../src/store/placeholdersView';
import { ReaderProvider, useReaderStore, type ReaderStoreValue } from '../src/store/useReaderStore';
import { listLeaves } from '../src/store/windowTree';
import { sha256 } from '../src/utils/sha256';

const loads = vi.hoisted(() => [] as number[]);
const mounts = vi.hoisted(() => [] as string[]);
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: (bytes: Uint8Array) => {
    loads.push(bytes[0]);
    return {
      promise: bytes[0] === 99 ? Promise.reject(new Error('password')) : Promise.resolve({
        numPages: 12, getOutline: async () => null,
        getPage: async () => ({ getViewport: () => ({ width: 600, height: 800, rotation: 0 }) }),
      }),
      destroy: async () => {},
    };
  },
}));
vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ windowId }: { windowId: string }) => {
    if (!mounts.includes(windowId)) mounts.push(windowId);
    return <div data-testid={'viewer-' + windowId} />;
  },
}));
vi.mock('../src/components/viewer/SplitOpening', () => ({ default: () => <i data-testid="split-art" /> }));

let reader: ReaderStoreValue;
function Probe() {
  reader = useReaderStore();
  return null;
}
const start = () => render(<ReaderProvider><Probe /><SplitWorkspace /></ReaderProvider>);
const session = (): TabSessionV2 => JSON.parse(localStorage.getItem('lexipdf:session-tabs') ?? 'null');
const paint = (paneId: string) => act(() => { window.dispatchEvent(new CustomEvent('lexipdf:first-paint', { detail: { paneId } })); });

async function store(n: number) {
  const bytes = Uint8Array.of(n);
  const meta = { id: await sha256(bytes), name: n + '.pdf', size: 1, numPages: 12, lastPage: 1, lastOpenedAt: n };
  await readerStorage.saveDocument(meta, bytes);
  return meta;
}

beforeEach(async () => {
  localStorage.clear();
  loads.length = mounts.length = 0;
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Three panes: 1 | (2 / 3), with 2 active. */
async function threePanes() {
  const docs = [await store(1), await store(2), await store(3)];
  start();
  await waitFor(() => expect(reader.recents).toHaveLength(3));
  await act(async () => { await reader.openRecent(docs[0]); });
  const a = reader.state.activeWindowId!;
  await act(async () => { await reader.openBeside(docs[1].id); });
  const b = reader.state.activeWindowId!;
  act(() => reader.splitWindow('horizontal'));
  const c = reader.state.activeWindowId!;
  await act(async () => { await reader.openRecent(docs[2]); });
  const { windowTree } = reader.state;
  if (windowTree?.kind !== 'split' || windowTree.second.kind !== 'split') throw new Error('Expected two splits');
  const { id: outer, second: { id: inner } } = windowTree;
  act(() => { reader.resizeSplit(outer, .35); reader.resizeSplit(inner, .7); reader.focusWindow(b); });
  return { docs, panes: [a, b, c] };
}

it('brings back splits, ratios, views and each reading line after a reload, with the active pane first', async () => {
  const { docs, panes } = await threePanes();
  const lines = [{ page: 4, y: .31 }, { page: 7, y: .62 }, { page: 11, y: .08 }];
  act(() => {
    reader.setWindowPreferences(panes[0], { fitMode: 'manual', scale: 1.4, rotation: 90 });
    panes.forEach((id, i) => {
      const { tabId } = listLeaves(reader.state.windowTree)[i];
      reader.registerProgressReader(id, tabId, () => ({ page: lines[i].page, scale: 1, anchor: lines[i] }));
    });
  });
  placeholdersView.drop(docs[1].id, 5, .4, 12);
  await waitFor(() => expect(session().windows).toBeDefined());
  // The first and third panes were scrolled without being clicked. Leaving the page still saves where they are.
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(listLeaves(reader.state.windowTree).map(({ currentPage }) => currentPage)).not.toEqual([4, 7, 11]);
  const saved = session().windows!;
  expect(saved.activeLeaf).toBe(1);
  cleanup();
  loads.length = mounts.length = 0;

  start();
  await waitFor(() => expect(reader.state.opened?.docMeta.id).toBe(docs[1].id));
  expect(reader.state.windowTree).toMatchObject({ direction: 'vertical', ratio: .35, first: { tabId: 'tab-' + docs[0].id },
    second: { direction: 'horizontal', ratio: .7, first: { tabId: 'tab-' + docs[1].id }, second: { tabId: 'tab-' + docs[2].id } } });
  const restored = listLeaves(reader.state.windowTree);
  expect(restored.map(({ viewport }) => viewport)).toMatchObject(lines.map(line => ({ ...line, resume: true })));
  expect(restored[0]).toMatchObject({ fitMode: 'manual', effectiveScale: 1.4, rotation: 90 });
  expect(placeholdersView.list(docs[1].id)).toMatchObject([{ slot: 1, page: 5, y: .4 }]);

  // Only the active document has loaded, and only its pane has a viewer.
  await waitFor(() => expect(mounts).toEqual([restored[1].id]));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  expect(loads).toEqual([2]);
  expect(document.querySelector('[data-testid="split-art"], [data-split-enter], [data-layout-enter]')).toBeNull();
  paint(restored[0].id);
  expect(loads).toEqual([2]);
  paint(restored[1].id);
  await waitFor(() => expect(mounts).toHaveLength(3));
  expect([...loads].sort()).toEqual([1, 2, 3]);
  expect(document.querySelector('[data-testid="split-art"], [data-split-enter]')).toBeNull();
});

it('starts the other panes when the active one cannot paint, and at once for a pane the reader chooses', async () => {
  const { docs } = await threePanes();
  await waitFor(() => expect(session().windows).toBeDefined());
  cleanup();
  loads.length = mounts.length = 0;
  start();
  await waitFor(() => expect(mounts).toHaveLength(1));
  const [first, active] = listLeaves(reader.state.windowTree);
  act(() => reader.focusWindow(first.id));
  await waitFor(() => expect(reader.state.opened?.docMeta.id).toBe(docs[0].id));
  expect(loads).toEqual([2, 1]);
  act(() => reader.focusWindow(active.id));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // A second wait starts with the new active pane, and nothing ever paints in it.
  act(() => reader.focusWindow(first.id));
  await act(async () => { await vi.advanceTimersByTimeAsync(PANE_HOLD_MS); });
  vi.useRealTimers();
  await waitFor(() => expect(loads).toEqual([2, 1, 3]));
});

it('keeps the restored windows closed on the desk until the reader goes back to them', async () => {
  await threePanes();
  act(() => reader.openDesk());
  await waitFor(() => expect(session()).toMatchObject({ deskOpen: true, windows: { activeLeaf: 1 } }));
  cleanup();
  loads.length = 0;
  start();
  await waitFor(() => expect(listLeaves(reader.state.windowTree)).toHaveLength(3));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  expect(loads).toEqual([]);
  await act(async () => { await reader.switchTab(reader.state.activeTabId!); });
  expect(reader.state.deskOpen).toBe(false);
  expect(loads).toEqual([2]);
});

it('restores the tabs alone when the tree is invalid, and leaves out a document that is gone', async () => {
  const { docs } = await threePanes();
  await waitFor(() => expect(session().windows).toBeDefined());
  const saved = session();
  cleanup();
  localStorage.setItem('lexipdf:session-tabs', JSON.stringify({ ...saved, windows: { tree: { kind: 'split' }, activeLeaf: 0 } }));
  start();
  await waitFor(() => expect(reader.state.tabs).toHaveLength(3));
  expect(reader.state.windowTree).toMatchObject({ kind: 'leaf', tabId: 'tab-' + docs[1].id });
  cleanup();

  await readerStorage.removeDocument(docs[2].id);
  localStorage.setItem('lexipdf:session-tabs', JSON.stringify(saved));
  start();
  await waitFor(() => expect(reader.state.tabs).toHaveLength(2));
  expect(reader.state.windowTree).toMatchObject({ ratio: .35, first: { kind: 'leaf' }, second: { kind: 'leaf', tabId: 'tab-' + docs[1].id } });
});

it('offers to open a restored document that the background load could not', async () => {
  const { docs } = await threePanes();
  await waitFor(() => expect(session().windows).toBeDefined());
  const saved = JSON.stringify(session());
  cleanup();
  const locked = await store(99);
  localStorage.setItem('lexipdf:session-tabs', saved.replaceAll(docs[0].id, locked.id));
  start();
  await waitFor(() => expect(reader.state.opened?.docMeta.id).toBe(docs[1].id));
  paint(reader.state.activeWindowId!);
  await waitFor(() => expect(document.querySelector('.missing-pane h3')).toHaveTextContent('99.pdf'));
  act(() => document.querySelector<HTMLButtonElement>('.missing-pane button')!.click());
  expect(reader.state.activeWindowId).toBe(listLeaves(reader.state.windowTree)[0].id);
  await waitFor(() => expect(reader.state.error).toMatchObject({ key: 'error.openFailed' }));
});
