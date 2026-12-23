// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PeekCards from '../src/components/viewer/PeekCard';
import { DeskRow } from '../src/components/viewer/DeskRow';
import { connectOpenBeside, openBeside } from '../src/core/commands/openBeside';
import { connectionAt } from '../src/core/links/deskReference';
import { LINKS_ALGORITHM, type Connection } from '../src/core/phase29Contracts';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';
import { closeLibrary, isLibraryOpen, openLibrary } from '../src/store/libraryView';
import { DEFAULT_PREFERENCES, type OpenDocument } from '../src/store/readerState';
import { getPeekState, resetPeeksForTests, showPeek, usePeekState } from '../src/store/usePeekStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { PdfDocumentMeta } from '../src/types';

const link = (to: string, refIndex: number, top: number, more: Partial<Connection> = {}): Connection =>
  ({ from: 'here', to, refIndex, label: String(refIndex + 1), page: 9, top, confidence: 'exact', ...more });
const cites = [link('vae', 0, .2), link('laws', 2, .4, { confidence: 'title' })];
const none: readonly Connection[] = [];
vi.mock('../src/core/links/useConnections', () => ({
  useConnections: (id?: string) => ({ cites: id === 'here' ? cites : none, citedBy: none, ready: true }),
  warmConnections: vi.fn(),
}));

vi.mock('../src/store/libraryView', async actual => {
  const module = await actual<typeof import('../src/store/libraryView')>();
  return { ...module, openLibrary: vi.fn(module.openLibrary) };
});

const paper = (id: string, more: Partial<PdfDocumentMeta> = {}): PdfDocumentMeta =>
  ({ id, name: id + '.pdf', size: 1, numPages: 14, lastPage: 10, lastOpenedAt: 1, ...more });
const numbered = (n: number, top?: number) => ({ target: { pageNumber: 9, top }, label: `[${n}]`, referenceKey: 'reference:' + n });
const actions = { openRecent: vi.fn(), openBeside: vi.fn(async () => ({ paneId: 'x' })), focusWindow: vi.fn(), getFocusOrder: () => ['b', 'c', 'd', 'a'] };

const leaf = (id: string) => ({ kind: 'leaf' as const, id, tabId: 'tab-' + id });
const split = (first: object, second: object, id: string) => ({ kind: 'split' as const, id, direction: 'vertical' as const, ratio: .5, first, second });
const four = split(split(leaf('a'), leaf('b'), 's1'), split(leaf('c'), leaf('d'), 's2'), 's0');

function reader({ cached = ['vae', 'laws'], recents = [paper('vae'), paper('laws')], tree = leaf('a') as object, active = 'a' } = {}) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, locale: 'en' }, windowTree: tree, activeWindowId: active,
    tabs: ['a', 'b', 'c', 'd'].map(id => ({ tabId: 'tab-' + id, docMeta: paper('open-' + id) })),
  };
  return { state, recents, cachedRecentIds: new Set(cached), getReaderState: () => state, ...actions } as unknown as ReaderStoreValue;
}
async function show(subject: object, store = reader(), paneId = 'a') {
  const view = render(<ReaderContext.Provider value={store}>
    <DeskRow documentId="here" subject={subject as never} paneId={paneId} />
  </ReaderContext.Provider>);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  return view;
}

beforeEach(async () => {
  resetPeeksForTests();
  await (await getDatabase()).clear('paperLinks');
  // Links are kept for saved documents only.
  for (const id of ['here', 'vae']) await readerStorage.saveDocument(paper(id), new Uint8Array(1));
  await paperLinksStorage.put({
    documentId: 'here', algorithm: LINKS_ALGORITHM, builtAt: 1, identity: { source: 'detected' },
    refs: [.2, .3, .4, .4].map((top, i) => ({ label: String(i + 1), page: i === 3 ? 8 : 9, top, norm: '' })),
  });
  await paperLinksStorage.put({ documentId: 'vae', algorithm: LINKS_ALGORITHM, builtAt: 1, refs: [],
    identity: { source: 'detected', title: 'Auto-Encoding Variational Bayes' } });
});
afterEach(() => { cleanup(); closeLibrary(); vi.clearAllMocks(); });

describe('which paper a preview points at', () => {
  const entries = [{ page: 9, top: .2 }, { page: 9, top: .3 }, { page: 9, top: .4 }];
  const at = (top?: number, pageNumber = 9) => connectionAt(cites, entries, { target: { pageNumber, top } })?.to;

  it('takes a numbered reference by its number, wherever the preview lands', () => {
    expect(connectionAt(cites, undefined, numbered(1, .19))?.to).toBe('vae');
    expect(connectionAt(cites, undefined, numbered(3))?.to).toBe('laws');
    expect(connectionAt(cites, entries, numbered(2, .2))).toBeUndefined();
    // Two lists on one page can both have a [1]. Only the exact place tells them apart.
    const twice = [...cites, link('other', 5, .7, { label: '1' })];
    expect(connectionAt(twice, entries, numbered(1, .5))).toBeUndefined();
    expect(connectionAt(twice, entries, numbered(1, .7))?.to).toBe('other');
  });

  it('takes a plain link only when it lands on one entry and no other is as near', () => {
    expect(at(.195)).toBe('vae');
    expect(at(.4)).toBe('laws');
    // On an entry that is not in the Library, between two, off the list, on another page.
    expect([at(.3), at(.35), at(.8), at(.2, 8), at()]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    const columns = [...entries, { page: 9, top: .201 }];
    expect(connectionAt(cites, columns, { target: { pageNumber: 9, top: .2 } })).toBeUndefined();
    // The entries of a rebuilt index no longer fit the old connections.
    expect(connectionAt(cites, [{ page: 9, top: .1 }, { page: 9, top: .2 }], { target: { pageNumber: 9, top: .2 } })).toBeUndefined();
  });

  it('never takes a figure or a section for a paper', () => {
    expect(connectionAt(cites, entries, { target: { pageNumber: 9, top: .2 }, label: 'Figure 1' })).toBeUndefined();
  });
});

describe('the row', () => {
  it('names the paper and its progress, and says so only when it was matched by title', async () => {
    await show(numbered(1));
    const row = screen.getByRole('region', { name: 'On your desk' });
    expect(row.querySelector('.title')!.textContent).toBe('Auto-Encoding Variational Bayes');
    expect(row.textContent).toContain('p. 10 / 14');
    expect(row.textContent).not.toMatch(/matched by title/i);
    cleanup();
    await show(numbered(3), reader({ recents: [paper('laws', { finishedAt: 1 })] }));
    expect(screen.getByRole('region').querySelector('.meta')!.textContent).toMatch(/^Finished · matched by title$/i);
  });

  it('shows nothing for an unmatched reference or a paper that has left the Library', async () => {
    expect((await show(numbered(2))).container.innerHTML).toBe('');
    cleanup();
    expect((await show(numbered(1), reader({ recents: [] }))).container.innerHTML).toBe('');
  });

  it('opens and opens beside from the pane that shows the reference', async () => {
    await show(numbered(1), reader({ tree: split(leaf('a'), leaf('b'), 's'), active: 'b' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(actions.focusWindow).toHaveBeenCalledWith('a');
    expect(actions.openRecent).toHaveBeenCalledWith(expect.objectContaining({ id: 'vae' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open beside' }));
    expect(actions.openBeside).toHaveBeenCalledWith('vae');
  });

  it('says which pane goes at four, counted from the pane of the reference', async () => {
    await show(numbered(1), reader({ tree: split(leaf('a'), leaf('b'), 's') }));
    expect(screen.getByRole('button', { name: 'Open beside' }).dataset.tip).toBe('Open beside');
    cleanup();
    await show(numbered(1), reader({ tree: four }));
    expect(screen.getByRole('button', { name: 'Open beside' }).dataset.tip).toBe('Replaces the pane showing open-b.pdf');
    cleanup();
    // The reference sits in the least recent pane: that one stays, and the next goes.
    await show(numbered(1), reader({ tree: four }), 'b');
    expect(screen.getByRole('button', { name: 'Open beside' }).dataset.tip).toBe('Replaces the pane showing open-c.pdf');
  });

  it('leads to the Library when the file is not on this device', async () => {
    const desk = vi.fn();
    window.addEventListener('lexipdf:open-desk', desk);
    await show(numbered(3), reader({ cached: [] }));
    expect(screen.getByRole('region').textContent).toContain('Not on this device');
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show in Library' }));
    expect(openLibrary).toHaveBeenCalledWith({ reveal: 'laws' });
    expect(isLibraryOpen()).toBe(true);
    expect(desk).toHaveBeenCalledTimes(1);
    window.removeEventListener('lexipdf:open-desk', desk);
  });
});

describe('keys on the preview', () => {
  const opened = { instance: 1, docMeta: paper('here'), outline: [], pages: Array.from({ length: 12 }, () => ({ width: 600, height: 800, rotation: 0 })),
    pdfDoc: { getPage: () => new Promise(() => {}) } } as unknown as OpenDocument;
  const jump = vi.fn();
  function Live() {
    const { hover, pinned } = usePeekState();
    return <PeekCards opened={opened} windowId="a" hover={hover} pinned={pinned} paper="light" compact={false} onJump={jump} />;
  }
  async function preview(top: number) {
    act(() => showPeek({ windowId: 'a', docInstance: 1, trigger: 'pointer',
      anchor: { left: 100, top: 100, right: 140, bottom: 112, width: 40, height: 12 },
      subject: { kind: 'internal', sourcePage: 2, target: { pageNumber: 9, top } } }));
    render(<ReaderContext.Provider value={reader()}><Live /></ReaderContext.Provider>);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }

  it('opens with Shift + Enter and opens beside with Alt + Enter, while Enter still jumps', async () => {
    await preview(.2);
    screen.getByRole('region', { name: 'On your desk' });
    fireEvent.keyDown(document.body, { key: 'Enter', altKey: true });
    expect(actions.openBeside).toHaveBeenCalledWith('vae');
    expect(getPeekState().hover).toBeNull();
    cleanup();
    await preview(.2);
    fireEvent.keyDown(document.body, { key: 'Enter', shiftKey: true });
    expect(actions.openRecent).toHaveBeenCalledTimes(1);
    expect(jump).not.toHaveBeenCalled();
    cleanup();
    await preview(.2);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(jump).toHaveBeenCalledTimes(1);
  });

  it('leaves both keys alone when the reference is not a paper you have', async () => {
    await preview(.3);
    expect(screen.queryByRole('region', { name: 'On your desk' })).toBeNull();
    expect(fireEvent.keyDown(document.body, { key: 'Enter', altKey: true })).toBe(true);
    expect(actions.openBeside).not.toHaveBeenCalled();
  });
});

it('open_beside passes the location on, and refuses an unknown paper or a reader without panes', async () => {
  // The runner turns a refusal into "nothing happened", so the command itself is asked.
  const open = async (args: object) => openBeside.run(args, { locale: 'en' });
  await expect(open({ documentId: 'vae' })).rejects.toMatchObject({ code: 'no-document' });
  const beside = vi.fn(async () => ({ paneId: 'p' }));
  const disconnect = connectOpenBeside(beside);
  expect(await open({ documentId: 'vae', location: '§2' })).toEqual({ paneId: 'p' });
  expect(beside).toHaveBeenCalledWith('vae', { location: '§2' });
  await expect(open({ documentId: 'gone' })).rejects.toMatchObject({ code: 'not-found' });
  await expect(open({ documentId: 3 })).rejects.toMatchObject({ code: 'invalid' });
  disconnect();
  await expect(open({ documentId: 'vae' })).rejects.toMatchObject({ code: 'no-document' });
});
