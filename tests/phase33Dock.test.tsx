// @vitest-environment jsdom
// The study sheet in the dock, written by hand: no reply is ever involved (Phase 33 WP4).
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotebookOutlet, useNotebookHost } from '../src/components/notebook/NotebookOutlet';
import { dock, layoutKey, readDock, watchDock } from '../src/core/notebook/layout';
import { textBlock, visible } from '../src/core/notebook/model';
import { book, flushNotebook, hideSheet, restoreNotebook, showPage, showSheet } from '../src/core/notebook/storage';
import { SHEET_BLOCK_LIMIT, SHEET_TEXT_LIMIT, type SheetBlock } from '../src/core/sheet/model';
import { flushSheets, newSheet, saveSheet, sheetSaves } from '../src/core/sheet/storage';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { sheetSession } from '../src/store/sheetSession';
import type { ReaderTab } from '../src/store/readerState';
import type { WindowNode } from '../src/store/windowTree';

const on = { enabled: true, baseUrl: 'http://127.0.0.1:9/v1', apiKey: '', model: 'none', visionModel: '', streaming: true };
const m = vi.hoisted(() => ({ locale: 'en', ai: {} as object, tabs: [] as object[], tree: null as object | null }));
vi.mock('../src/i18n', async original => ({ ...await original<object>(), useI18n: () => ({ locale: m.locale, t: (key: string) => key }) }));
vi.mock('../src/store/useReaderStore', () => ({
  useReaderActions: () => ({ getOpenedDocument: () => undefined, getReaderState: () => ({ tabs: m.tabs }), focusWindow: vi.fn() }),
  useReaderSelector: (read: (value: object) => unknown) => read({ state: { windowTree: m.tree } }),
}));
vi.mock('../src/store/useAnnotationStore', () => ({
  useAnnotationStore: () => ({ documentId: 'A', annotations: [] }), useAnnotationActions: () => ({}),
}));
vi.mock('../src/store/useVocabStore', () => ({ useVocabStore: () => ({ entries: [] }), useVocabActions: () => ({}) }));
vi.mock('../src/store/useTranslationStore', () => ({
  useTranslationState: () => ({ settings: { ai: m.ai } }),
  useTranslationActions: () => ({ chats: new Map() }), useOptionalTranslationActions: () => ({ chats: new Map() }),
}));
vi.mock('../src/store/useHistoryStore', () => ({ useOptionalHistoryActions: () => undefined }));

const papers = ['A', 'B', 'C'].map(id => ({ tabId: 't' + id, documentId: id, docMeta: { id, name: id + '.pdf', numPages: 3 } }) as unknown as ReaderTab);
const leaf = (id: string, paper: string) => ({ kind: 'leaf', id, tabId: 't' + paper }) as unknown as WindowNode;
const split = (first: WindowNode, second: WindowNode) => ({ kind: 'split', id: 's', direction: 'vertical', ratio: .5, first, second }) as unknown as WindowNode;

/** One window as SplitWorkspace lays it out: every pane, with the dock in the one that hosts it. */
function Desk({ tree, at }: { tree: WindowNode; at: string }) {
  const host = useNotebookHost(tree, papers, at);
  const leaves = tree.kind === 'split' ? [tree.first, tree.second] : [tree];
  return leaves.map(node => {
    const paper = node.kind === 'leaf' ? node.tabId!.slice(1) : '';
    return <div key={node.id} data-testid={node.id}><div className="reader-scroll" tabIndex={-1} />
      {host === node.id && <NotebookOutlet documentId={paper} />}</div>;
  });
}
const one = (paper: string) => <Desk tree={leaf('w1', paper)} at="w1" />;
const open = async (paper = 'A') => {
  const view = render(one(paper));
  act(() => showSheet(paper, 'w1'));
  await screen.findByRole('textbox', { name: 'Page title' });
  return view;
};
const sheetOf = (id = 'A') => sheetSession(id).getSnapshot().sheet!;
const blocks = (id = 'A') => visible(sheetOf(id)).map(b => `${b.kind}:${b.text}`);
const fields = () => [...document.querySelectorAll<HTMLTextAreaElement>('[data-block] textarea')];
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const stored = async () => (await getDatabase()).getAll('studySheets');
const forget = (id: string) => readerStorage.removeDocument(id);

beforeEach(async () => {
  m.locale = 'en'; m.ai = on; m.tabs = papers; m.tree = leaf('w1', 'A');
  const db = await getDatabase();
  for (const id of ['A', 'B', 'C']) await db.put('documents', { id, name: id + '.pdf' } as never);
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  // A load still under way would write its sheet back for the next test.
  for (const id of ['A', 'B', 'C']) await sheetSession(id).load();
  await flushSheets(); await flushNotebook();
  for (const id of ['A', 'B', 'C']) await act(() => forget(id));
  await (await getDatabase()).clear('notebookPages');
  showPage();
  book.patch({ pages: [], focusId: undefined });
  dock.patch({ host: undefined, sheets: undefined, aside: [], direction: 'vertical', ratio: .42 });
  localStorage.clear();
});

it('goes from empty to a written sheet by hand, and calls no service', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch');
  await open();
  expect(screen.getByText('Room to work it out')).toBeInTheDocument();
  expect(screen.getByText('Ask for a study sheet, or start writing.')).toBeInTheDocument();
  expect(screen.getByText('Temporary. Only on this device.')).toBeInTheDocument();
  await act(flushSheets);
  expect(await stored()).toEqual([]);

  type(screen.getByRole('textbox', { name: 'Page title' }), 'Power');
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Page title' }), { key: 'Enter' });
  expect(screen.queryByText('Room to work it out')).toBeNull();
  expect(fields()[0]).toHaveFocus();
  type(fields()[0], '# ');
  type(fields()[0], 'The idea');
  fields()[0].setSelectionRange(8, 8);
  fireEvent.keyDown(fields()[0], { key: 'Enter' });
  expect(fields()[1]).toHaveFocus();
  type(fields()[1], '$$x^2$$');
  expect(document.querySelector('[data-rich] .nb-set')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add paragraph' }));
  type(fields()[2], 'Last');
  fireEvent.keyDown(fields()[2], { key: 'ArrowUp', altKey: true, shiftKey: true });
  expect(blocks()).toEqual(['heading:The idea', 'paragraph:Last', 'paragraph:$$x^2$$']);
  fireEvent.click(within(document.querySelectorAll<HTMLElement>('[data-block]')[1]).getByRole('button', { name: 'Delete block' }));
  await act(flushSheets);
  const [saved] = await stored();
  expect(saved).toMatchObject({ documentId: 'A', title: 'Power', state: 'open' });
  expect(visible(saved).map(b => [b.text, (b as SheetBlock).author, (b as SheetBlock).edited > 0]))
    .toEqual([['The idea', 'reader', true], ['$$x^2$$', 'reader', true]]);
  expect(fetcher).not.toHaveBeenCalled();
});

it('starts writing with a click on the empty sheet', async () => {
  await open();
  fireEvent.click(screen.getByText('Room to work it out'));
  expect(fields()[0]).toHaveFocus();
});

it('undoes typing as one step, then each change, and redoes them', async () => {
  const time = vi.spyOn(Date, 'now');
  let now = 1_800_000_000_000;
  time.mockImplementation(() => now);
  await open();
  const pane = screen.getByRole('region', { name: 'Study sheet' });
  const undo = (shiftKey = false) => fireEvent.keyDown(pane, { key: 'z', ctrlKey: true, shiftKey });
  fireEvent.click(screen.getByRole('button', { name: 'Add paragraph' }));
  for (const text of ['o', 'on', 'one']) { now += 100; type(fields()[0], text); }
  now += 5000;
  type(fields()[0], 'one two');
  expect(blocks()).toEqual(['paragraph:one two']);
  undo(); expect(blocks()).toEqual(['paragraph:one']);
  undo(); expect(blocks()).toEqual(['paragraph:']);
  undo(); expect(blocks()).toEqual([]);
  undo(); expect(blocks()).toEqual([]);
  undo(true); undo(true); undo(true);
  expect(blocks()).toEqual(['paragraph:one two']);
});

it('makes a block the reader edits theirs, and leaves a moved or untouched one as it was', async () => {
  const sheet = newSheet('A', 'From a reply');
  const ai = (id: string, order: number): SheetBlock => ({ id, order, kind: 'answer', text: 'Text ' + id, updatedAt: 1, author: 'ai', edited: 0 });
  saveSheet({ ...sheet, updatedAt: sheet.updatedAt + 1, blocks: [ai('x', 0), ai('y', 1), ai('z', 2)] });
  await flushSheets();
  await open();
  await waitFor(() => expect(fields()).toHaveLength(3));
  type(fields()[0], 'Mine');
  fireEvent.keyDown(fields()[2], { key: 'ArrowUp', altKey: true, shiftKey: true });
  const [x, z, y] = visible(sheetOf());
  expect(x).toMatchObject({ id: 'x', kind: 'paragraph', author: 'reader' });
  expect(x.edited).toBeGreaterThan(0);
  expect([z, y]).toMatchObject([{ id: 'z', kind: 'answer', author: 'ai', edited: 0 }, { id: 'y', author: 'ai', edited: 0 }]);
  act(() => { sheetSession('A').step(true); sheetSession('A').step(true); });
  expect(visible(sheetOf())[0]).toMatchObject({ id: 'x', text: 'Text x', author: 'ai', edited: 0 });
});

it('says when it is full, changes nothing, and can still be shortened', async () => {
  await open();
  const lines = (n: number) => Array.from({ length: n }, (_, i) => 'l' + i).join('\n');
  const paste = (el: HTMLElement, text: string) => fireEvent.paste(el, { clipboardData: { getData: () => text } });
  fireEvent.click(screen.getByRole('button', { name: 'Add paragraph' }));
  paste(fields()[0], lines(SHEET_BLOCK_LIMIT + 1));
  expect(blocks()).toEqual(['paragraph:']);
  expect(screen.getByText('This sheet is full. Keep it, or start another.')).toBeInTheDocument();
  type(fields()[0], 'x'.repeat(SHEET_TEXT_LIMIT));
  expect(screen.queryByText('This sheet is full. Keep it, or start another.')).toBeNull();
  type(fields()[0], 'x'.repeat(SHEET_TEXT_LIMIT + 1));
  expect(blocks()[0]).toHaveLength('paragraph:'.length + SHEET_TEXT_LIMIT);
  type(fields()[0], 'short');
  expect(blocks()).toEqual(['paragraph:short']);
});

it('leaves the text on Escape, then goes back to the page, and never closes', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Add paragraph' }));
  const pane = screen.getByRole('region', { name: 'Study sheet' });
  fireEvent.keyDown(fields()[0], { key: 'Escape', isComposing: true });
  expect(fields()[0]).toHaveFocus();
  fireEvent.keyDown(fields()[0], { key: 'Escape' });
  expect(pane).toHaveFocus();
  fireEvent.keyDown(pane, { key: 'Escape' });
  expect(document.querySelector('.reader-scroll')).toHaveFocus();
  expect(pane).toBeInTheDocument();
});

it('switches tabs by arrow keys, keeps focus on them, and returns to the same notebook page', async () => {
  await open();
  const tab = (name: string) => screen.findByRole('tab', { name, selected: true });
  expect(await tab('Study sheet')).toHaveFocus();
  expect(screen.getByRole('tab', { name: 'Notebook' })).toHaveAttribute('tabindex', '-1');
  fireEvent.keyDown(await tab('Study sheet'), { key: 'ArrowRight' });
  expect(await tab('Notebook')).toHaveFocus();
  expect(screen.getByRole('tabpanel', { name: 'Notebook' })).toBeInTheDocument();
  expect(book.getSnapshot().pageId).toBe('pdf-A');
  expect(document.querySelector('.notebook')).toHaveAttribute('data-swap');
  fireEvent.click(screen.getByRole('button', { name: 'New page' }));
  const own = book.getSnapshot().pageId;
  expect(own).not.toBe('pdf-A');
  fireEvent.keyDown(await tab('Notebook'), { key: 'ArrowLeft' });
  expect(await tab('Study sheet')).toHaveFocus();
  expect(book.getSnapshot().pageId).toBeUndefined();
  fireEvent.click(screen.getByRole('tab', { name: 'Notebook' }));
  await tab('Notebook');
  expect(book.getSnapshot().pageId).toBe(own);
  // Closing the notebook closes the dock; the sheet doesn't take its place.
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
  expect(document.querySelector('.notebook')).toBeNull();
});

it('shows nothing new without an AI service, but keeps a sheet that exists in reach', async () => {
  m.ai = { ...on, enabled: false };
  render(one('A'));
  await act(async () => { const { id } = await (await import('../src/core/notebook/storage')).notebookFor('A', 'Notes on A'); showPage(id); });
  await screen.findByText('A page of your own');
  expect(screen.queryByRole('tab')).toBeNull();
  await act(() => sheetSession('A').load());
  act(() => { sheetSession('A').edit([textBlock('Kept')]); });
  fireEvent.click(await screen.findByRole('tab', { name: 'Study sheet' }));
  await waitFor(() => expect(fields()[0]).toHaveValue('Kept'));
});

it('keeps one sheet per paper, and opens no dock for the other paper', async () => {
  const view = await open('A');
  type(screen.getByRole('textbox', { name: 'Page title' }), 'About A');
  view.rerender(one('B'));
  expect(document.querySelector('.notebook')).toBeNull();
  act(() => showSheet('B', 'w1'));
  type(await screen.findByRole('textbox', { name: 'Page title' }), 'About B');
  view.rerender(one('A'));
  expect(await screen.findByDisplayValue('About A')).toBeInTheDocument();
  await act(flushSheets);
  expect((await stored()).map(s => [s.documentId, s.title]).sort()).toEqual([['A', 'About A'], ['B', 'About B']]);
  fireEvent.click(screen.getByRole('button', { name: 'Close study sheet' }));
  expect(document.querySelector('.notebook')).toBeNull();
  // Closed is put with the recent ones, and the dock starts afresh.
  act(() => showSheet('A', 'w1'));
  expect(await screen.findByText('Room to work it out')).toBeInTheDocument();
  expect(sheetSession('A').getSnapshot().others.map(s => s.title)).toEqual(['About A']);
});

it('stays with its paper in two windows, and moves only between views of that paper', async () => {
  const both = (at: string) => <Desk tree={split(leaf('w1', 'A'), leaf('w2', 'B'))} at={at} />;
  m.tree = split(leaf('w1', 'A'), leaf('w2', 'B'));
  const view = render(both('w1'));
  act(() => showSheet('A', 'w1'));
  await screen.findByRole('textbox', { name: 'Page title' });
  view.rerender(both('w2'));
  expect(within(screen.getByTestId('w1')).getByRole('region', { name: 'Study sheet' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox')).toBeNull();
  // One dock: opening B's sheet takes it, and closing that doesn't bring A's back.
  act(() => showSheet('B', 'w2'));
  expect(await within(screen.getByTestId('w2')).findByRole('region', { name: 'Study sheet' })).toBeInTheDocument();
  expect(within(screen.getByTestId('w1')).queryByRole('region')).toBeNull();
  act(() => hideSheet('B'));
  view.rerender(both('w1'));
  expect(screen.queryByRole('region')).toBeNull();

  m.tree = split(leaf('w1', 'A'), leaf('w2', 'A'));
  view.rerender(<Desk tree={m.tree as WindowNode} at="w2" />);
  expect(screen.queryByRole('region')).toBeNull();
  view.rerender(<Desk tree={m.tree as WindowNode} at="w1" />);
  act(() => showSheet('A', 'w1'));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Move study sheet to another pane' }), { target: { value: 'w2' } });
  expect(await within(screen.getByTestId('w2')).findByRole('region', { name: 'Study sheet' })).toBeInTheDocument();
});

it('comes back after a restart without taking focus, and stays closed once closed', async () => {
  const view = await open();
  type(screen.getByRole('textbox', { name: 'Page title' }), 'Kept');
  fireEvent.click(screen.getByRole('button', { name: 'Move study sheet below PDF' }));
  expect(readDock()).toMatchObject({ documentId: 'A', direction: 'horizontal' });
  expect(readDock()!.pageId).toBeUndefined();
  await act(flushSheets);
  view.unmount();
  dock.patch({ host: undefined, sheets: undefined, direction: 'vertical' });
  render(one('A'));
  expect(await screen.findByDisplayValue('Kept')).toBeInTheDocument();
  expect(dock.getSnapshot().direction).toBe('horizontal');
  expect(document.body).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Close study sheet' }));
  expect(localStorage.getItem(layoutKey)).toBeNull();
});

it('stays open when a sync or restore replaces the notebook', async () => {
  await open();
  await act(() => restoreNotebook([], true));
  expect(screen.getByRole('region', { name: 'Study sheet' })).toBeInTheDocument();
});

it('takes in what another window wrote, and restarts the 30 days when opened', async () => {
  const view = await open();
  fireEvent.click(screen.getByRole('button', { name: 'Add paragraph' }));
  type(fields()[0], 'Ours');
  await act(flushSheets);
  view.unmount();
  const db = await getDatabase();
  const [saved] = await stored();
  const later = Date.now() + 1000;
  await db.put('studySheets', { ...saved, updatedAt: later, usedAt: 5e12 - 1,
    blocks: [...saved.blocks, { ...saved.blocks[0], id: 'other', order: 1, text: 'Theirs', updatedAt: later }] });
  render(one('A'));
  await waitFor(() => expect(blocks()).toEqual(['paragraph:Ours', 'paragraph:Theirs']));
  act(() => sheetSession('A').step(true));
  expect(blocks()).toEqual(['paragraph:Ours', 'paragraph:Theirs']);
});

it('says so when it cannot save, keeps the text, and saves on retry', async () => {
  await open();
  const db = await getDatabase();
  const broken = vi.spyOn(db, 'transaction').mockImplementation(() => { throw new Error('disk full'); });
  type(screen.getByRole('textbox', { name: 'Page title' }), 'Unsaved');
  await act(() => flushSheets().catch(() => {}));
  const retry = screen.getByRole('button', { name: 'Could not save. Retry' });
  expect(screen.getByDisplayValue('Unsaved')).toBeInTheDocument();
  broken.mockRestore();
  fireEvent.click(retry);
  await waitFor(() => expect(sheetSaves.getSnapshot().failed).toBe(false));
  expect(await screen.findByText('Temporary. Only on this device.')).toBeInTheDocument();
  expect(await stored()).toMatchObject([{ title: 'Unsaved' }]);
});

it('goes away with its paper', async () => {
  await open();
  type(screen.getByRole('textbox', { name: 'Page title' }), 'Doomed');
  await act(() => forget('A'));
  expect(document.querySelector('.notebook')).toBeNull();
  await act(flushSheets);
  expect(await stored()).toEqual([]);
});

it('reads in Chinese', async () => {
  m.locale = 'zh-CN';
  render(one('A'));
  act(() => showSheet('A', 'w1'));
  expect(await screen.findByText('留出思考的空间')).toBeInTheDocument();
  for (const name of ['研习稿', '笔记本']) expect(screen.getByRole('tab', { name })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '关闭研习稿' })).toBeInTheDocument();
  expect(screen.getByRole('separator', { name: '调整研习稿大小' })).toBeInTheDocument();
  expect(screen.getByText('临时内容，仅保存在本机')).toBeInTheDocument();
});

it('tells the page beside it before it takes or gives back room, once each time, and never for a drag or a tab', async () => {
  const seen: string[] = [];
  const view = render(one('A'));
  const root = document.querySelector<HTMLElement>('.reader-scroll')!;
  const container = root.parentElement!;
  const room = () => container.dataset.notebookDock ?? 'none';
  let from = '';
  const stop = watchDock(root, { before: () => { from = room(); }, after: () => { seen.push(`${from}>${room()}`); } });
  const moves = () => seen.splice(0);
  act(() => showSheet('A', 'w1'));
  await screen.findByRole('textbox', { name: 'Page title' });
  expect(moves()).toEqual(['none>vertical']);
  await act(async () => dock.patch({ direction: 'horizontal' }));
  expect(moves()).toEqual(['vertical>horizontal']);
  await act(async () => dock.patch({ ratio: .5 }));
  expect(container.style.getPropertyValue('--nb-share')).toBe('50%');
  expect(moves()).toEqual([]);
  // The other tab takes the same room: one move from and to the same place, which the page ignores.
  fireEvent.click(screen.getByRole('tab', { name: 'Notebook' }));
  await waitFor(() => expect(book.getSnapshot().pageId).toBeTruthy());
  await screen.findByRole('textbox', { name: 'Page title' });
  expect(moves()).toEqual(['horizontal>horizontal']);
  fireEvent.click(screen.getByRole('tab', { name: 'Study sheet' }));
  await waitFor(() => expect(book.getSnapshot().pageId).toBeUndefined());
  await act(async () => {});
  moves();
  // Another paper has no sheet open, so the dock closes with this one and comes back with it.
  view.rerender(one('B'));
  await act(async () => {});
  expect(moves()).toEqual(['horizontal>none']);
  expect(container.style.getPropertyValue('--nb-share')).toBe('');
  view.rerender(one('A'));
  await act(async () => {});
  expect(moves()).toEqual(['none>horizontal']);
  await act(async () => hideSheet('A'));
  expect(moves()).toEqual(['horizontal>none']);
  stop();
  await act(async () => dock.patch({ direction: 'vertical', ratio: .42 }));
});
