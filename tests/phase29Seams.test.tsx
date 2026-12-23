// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { getReaderShortcut } from '../src/utils/shortcuts';
import { runKey } from '../src/core/commands/catalogue';
import { libraryConnectionFilter } from '../src/store/libraryConnectionFilter';
import LibraryView from '../src/components/library/LibraryView';
import { openLibrary, closeLibrary } from '../src/store/libraryView';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

it('dispatches save_layout on Ctrl+Alt+S and Command+Option+S without consuming AltGr or editor input', async () => {
  const save = vi.fn();
  window.addEventListener('lexipdf:save-layout', save);
  const press = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', { altKey: true, code: 'KeyS', ...init }));
  try {
    for (const event of [{ ctrlKey: true, key: 's' }, { metaKey: true, key: 'ß' }]) {
      const shortcut = press(event);
      expect(shortcut?.command).toBe('save-layout');
      if (shortcut?.command === 'save-layout') await runKey(shortcut.command, { documentId: 'a', locale: 'en' });
    }
    expect(save).toHaveBeenCalledTimes(2);
    expect(press({ ctrlKey: true, key: 'ś' })).toBeUndefined();
    expect(press({ ctrlKey: true, key: 's', repeat: true })).toBeUndefined();
    render(<input />);
    screen.getByRole('textbox').focus();
    expect(press({ ctrlKey: true, key: 's' })).toBeUndefined();
  } finally {
    window.removeEventListener('lexipdf:save-layout', save);
  }
});

it('mounts the Library controls, retains the old view and limits the current list to connected documents', async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  const docs = ['alpha', 'beta', 'gamma'].map(id => ({ id, name: id + '.pdf', size: 1, numPages: 12, lastPage: 1, lastOpenedAt: 500 }));
  await readerStorage.mergeDocuments(docs);
  openLibrary();
  try {
    render(<ReaderProvider><Probe /><main className="welcome-scroll"><LibraryView onOpenRecent={vi.fn()} /></main></ReaderProvider>);
    await waitFor(() => expect(document.getElementById('lib-beta')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Layouts' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Reading log' })).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: 'Grid' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Shelf' }));
    expect(reader.state.preferences.library).toMatchObject({ view: 'grid', shelf: true });
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Shelf' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'List' })).toHaveAttribute('aria-checked', 'true');
    act(() => libraryConnectionFilter.set({ documentId: 'alpha', title: 'Alpha', related: new Set(['beta']) }));
    expect(screen.getByRole('button', { name: 'Connected to: Alpha' })).toBeDefined();
    expect(document.getElementById('lib-gamma')).toBeNull();
    expect(document.getElementById('lib-alpha')).toBeTruthy();
    expect(document.getElementById('lib-beta')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connected to: Alpha' }));
    expect(document.getElementById('lib-gamma')).toBeTruthy();
    // Show in Library: whatever hides the paper gives way, and its card takes the focus.
    act(() => libraryConnectionFilter.set({ documentId: 'alpha', title: 'Alpha', related: new Set(['beta']) }));
    act(() => openLibrary({ reveal: 'gamma' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('lib-gamma'));
  } finally {
    cleanup();
    libraryConnectionFilter.clear();
    closeLibrary();
  }
});
