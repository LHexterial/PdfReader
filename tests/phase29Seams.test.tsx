// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { readerStorage } from '../src/core/storage/db';
import { ReaderProvider, useReaderStore, type ReaderStoreValue } from '../src/store/useReaderStore';
import { listLeaves } from '../src/store/windowTree';
import { sha256 } from '../src/utils/sha256';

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

let reader: ReaderStoreValue;
function Probe() {
  reader = useReaderStore();
  return null;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('opens a saved anchor beside the active pane, then replaces only the least recently focused other pane', async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  const docs = await Promise.all([1, 2, 3, 4, 5].map(async n => {
    const bytes = Uint8Array.of(n);
    const meta = { id: await sha256(bytes), name: n + '.pdf', size: 1, numPages: 12, lastPage: n, lastOpenedAt: n,
      lastAnchor: { page: n, y: .4 } };
    await readerStorage.saveDocument(meta, bytes);
    return meta;
  }));
  render(<ReaderProvider><Probe /></ReaderProvider>);
  await waitFor(() => expect(reader.recents).toHaveLength(5));
  await act(async () => { await reader.openRecent(docs[0]); });
  const first = reader.state.activeWindowId!;
  await act(async () => { await reader.openBeside(docs[1].id); });
  const second = reader.state.activeWindowId!;
  expect(reader.state.windowTree).toMatchObject({ direction: 'vertical',
    first: { id: first }, second: { id: second, viewport: { page: 2, y: .4, resume: true } } });
  await act(async () => { await reader.openBeside(docs[2].id, { location: '8' }); });
  expect(reader.state.currentPage).toBe(8);
  await act(async () => { await reader.openBeside(docs[3].id); });
  act(() => reader.focusWindow(first));
  const replaceHint = vi.fn();
  await act(async () => {
    expect(await reader.openBeside(docs[4].id, { replaceHint })).toEqual({ paneId: second, replaced: second });
  });
  expect(replaceHint).toHaveBeenCalledWith('2.pdf');
  expect(reader.state.tabs).toHaveLength(5);
  expect(listLeaves(reader.state.windowTree)).toHaveLength(4);
  expect(reader.state.opened?.docMeta.id).toBe(docs[4].id);
  const tree = reader.state.windowTree;
  await act(async () => { await expect(reader.openBeside('missing')).rejects.toThrow(); });
  expect(reader.state.windowTree).toBe(tree);
});
