// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CommandMenuRows from '../src/components/layout/CommandMenuRows';
import LayoutsFloat from '../src/components/layout/LayoutsFloat';
import { LayoutsHost } from '../src/components/layout/LayoutsHost';
import { ToastHost } from '../src/components/layout/ToastHost';
import { ActionRow } from '../src/components/layout/TopBar';
import { SplitWorkspace } from '../src/components/viewer/SplitWorkspace';
import { runCommand } from '../src/core/commands/catalogue';
import { createLayout, duplicateLayout, freeName, liveLayouts, moveLayout, nameError, removeLayout, updateLayout } from '../src/core/layouts/deskLayouts';
import type { LayoutDraft } from '../src/core/layouts/deskLayouts';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { deskLayoutsStorage } from '../src/core/storage/deskLayoutsStorage';
import { closeLibrary, isLibraryOpen } from '../src/store/libraryView';
import { placeholdersView } from '../src/store/placeholdersView';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { ReaderProvider, useReaderStore, type ReaderStoreValue } from '../src/store/useReaderStore';
import { listLeaves } from '../src/store/windowTree';
import { sha256 } from '../src/utils/sha256';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 12, getOutline: async () => null,
      getPage: async () => ({ getViewport: () => ({ width: 600, height: 800, rotation: 0 }) }),
    }),
    destroy: async () => {},
  }),
}));
vi.mock('../src/components/viewer/PdfViewer', () => ({ PdfViewer: ({ windowId }: { windowId: string }) => <div data-testid={'viewer-' + windowId} /> }));

let reader: ReaderStoreValue;
function Probe() {
  reader = useReaderStore();
  return null;
}
const draft = (documentId = 'a'): LayoutDraft => ({ activeLeaf: 0, panels: { sidebar: 'open', inspector: false },
  tree: { kind: 'leaf', documentId, anchor: { page: 1, y: 0 }, fitMode: 'fit-width', viewMode: 'single', rotation: 0 } });
const names = async () => (await liveLayouts()).map(({ name }) => name);
const start = (children?: React.ReactNode) => render(<HistoryProvider><ReaderProvider>
  <Probe /><SplitWorkspace /><LayoutsHost />{children}<ToastHost />
</ReaderProvider></HistoryProvider>);

async function store(n: number, name = n + '.pdf') {
  const bytes = Uint8Array.of(n);
  const meta = { id: await sha256(bytes), name, size: 1, numPages: 12, lastPage: 1, lastOpenedAt: n };
  await readerStorage.saveDocument(meta, bytes);
  return meta;
}
/** 1 | 2 with 2 active, the sidebar on bookmarks and the inspector closed. */
async function twoPanes() {
  const docs = [await store(1, 'Attention: a survey.pdf'), await store(2, 'Vision.pdf'), await store(3, 'Other.pdf')];
  start();
  await waitFor(() => expect(reader.recents).toHaveLength(3));
  await act(async () => { await reader.openRecent(docs[0]); });
  await act(async () => { await reader.openBeside(docs[1].id); });
  const tree = reader.state.windowTree!;
  act(() => { reader.resizeSplit(tree.id, .3); reader.setLeftTab('bookmarks'); reader.setPreferences({ rightInspectorOpen: false }); });
  return docs;
}
const save = async () => {
  await act(async () => { await runCommand('save_layout', undefined, { locale: 'en', documentId: reader.state.opened!.docMeta.id }); });
  return within(await screen.findByRole('dialog', { name: 'Save desk layout' }));
};
const open = (id: string) => act(async () => { await runCommand('open_layout', id, { locale: 'en' }); });
const toast = (name: string) => waitFor(() => expect(document.querySelector('.history-toast-status')).toHaveTextContent(name));

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  closeLibrary();
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('refuses taken, long and surplus names, and keeps two of one name from different devices', async () => {
  const thesis = await createLayout(' Thesis ', true, draft());
  if ('error' in thesis) throw new Error(thesis.error);
  expect(thesis.layout).toMatchObject({ name: 'Thesis', order: 0, positions: true });
  expect(thesis.layout.id).toMatch(/^d_[a-z0-9]{10}$/);
  expect(await createLayout('THESIS', true, draft())).toEqual({ error: 'layouts.duplicateName' });
  expect(await createLayout('x'.repeat(41), true, draft())).toEqual({ error: 'layouts.nameTooLong' });
  await deskLayoutsStorage.merge({ layouts: [{ ...thesis.layout, id: 'd_0123456789', order: 1 }], marks: [] }, Date.now());
  expect(await names()).toEqual(['Thesis', 'Thesis']);
  // Its own name is no obstacle to an update, but nobody else may take it.
  expect(await updateLayout('d_0123456789', { positions: false })).toMatchObject({ layout: { name: 'Thesis', positions: false } });
  const other = await createLayout('Other', true, draft());
  expect(await updateLayout('layout' in other ? other.layout.id : '', { name: 'thesis' })).toEqual({ error: 'layouts.duplicateName' });
  for (let i = 3; i < 24; i++) await createLayout('L' + i, true, draft());
  expect(await createLayout('One more', true, draft())).toEqual({ error: 'layouts.full' });
  expect(await duplicateLayout(thesis.layout.id, name => name + ' copy')).toEqual({ error: 'layouts.full' });
  expect(await updateLayout(thesis.layout.id, { name: 'Still editable' })).toMatchObject({ layout: { name: 'Still editable' } });
});

it('orders, duplicates beside the original, and undoes a removal', async () => {
  for (const name of ['A', 'B', 'C']) await createLayout(name, true, draft());
  const id = async (name: string) => (await liveLayouts()).find(layout => layout.name === name)!.id;
  await duplicateLayout(await id('A'), name => name + ' copy');
  await duplicateLayout(await id('A'), name => name + ' copy');
  expect(await names()).toEqual(['A', 'A copy 2', 'A copy', 'B', 'C']);
  const before = new Map((await liveLayouts()).map(layout => [layout.id, layout.updatedAt]));
  await moveLayout(await id('C'), 0);
  // Moving one layout writes that one only, so it can't undo another device's edit of the rest.
  expect((await liveLayouts()).filter(layout => layout.updatedAt !== before.get(layout.id)).map(({ name }) => name)).toEqual(['C']);
  await moveLayout(await id('A'), 99);
  expect(await names()).toEqual(['C', 'A copy 2', 'A copy', 'B', 'A']);
  // Halving a gap ends sooner or later.
  for (let i = 0; i < 120; i++) await moveLayout((await liveLayouts())[2].id, 1);
  expect(new Set(await names())).toEqual(new Set(['C', 'A copy 2', 'A copy', 'B', 'A']));
  const orders = (await liveLayouts()).map(({ order }) => order);
  expect(new Set(orders).size).toBe(5);

  const removed = await id('B');
  const restore = await removeLayout(removed);
  expect(await names()).not.toContain('B');
  expect((await deskLayoutsStorage.read()).layouts.find(layout => layout.id === removed)).toHaveProperty('removedAt');
  await restore!();
  expect((await liveLayouts()).find(layout => layout.id === removed)).toMatchObject({ name: 'B' });
  expect(await removeLayout('d_missing000')).toBeUndefined();
});

it('fits names into forty characters', () => {
  const long = 'A very long working title that has to be shortened somewhere';
  const name = freeName([], long, title => title + ' + 1');
  expect(name).toBe('A very long working title that has + 1');
  const taken = [{ ...draft(), id: 'd_a', name, order: 0, positions: true, createdAt: 0, updatedAt: 0 }];
  expect(freeName(taken, long, title => title + ' + 1')).toBe('A very long working title that has + 1 2');
  expect(nameError([], '湖'.repeat(40))).toBeUndefined();
  expect(freeName([], '😀'.repeat(30), title => title + 'x')).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
});

it('saves the windows from the dialog, then offers to update the layout they came from', async () => {
  await twoPanes();
  let dialog = await save();
  const field = dialog.getByLabelText('Name') as HTMLInputElement;
  expect(field.value).toBe('Vision + 1');
  expect(dialog.getByRole('img', { name: '2 panes: Attention: a survey, Vision (active)' })).toBeInTheDocument();
  expect(dialog.getByLabelText(/Remember reading positions/)).toBeChecked();
  fireEvent.change(field, { target: { value: 'x'.repeat(41) } });
  expect(document.querySelector('.layout-hint')).toHaveTextContent('Use 40 characters or fewer');
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.change(field, { target: { value: ' ' } });
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.change(field, { target: { value: 'Thesis' } });
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Save' })); });
  await toast('Saved Thesis');
  const [layout] = await liveLayouts();
  expect(layout).toMatchObject({ name: 'Thesis', activeLeaf: 1, positions: true, tree: { kind: 'split', direction: 'vertical', ratio: .3 },
    panels: { sidebar: 'open', sidebarTab: 'bookmarks', inspector: false } });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  act(() => reader.resizeSplit(reader.state.windowTree!.id, .6));
  dialog = await save();
  expect(dialog.getByLabelText('Name')).toHaveValue('Thesis');
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Save as new' })); });
  expect(document.querySelector('.layout-hint')).toHaveTextContent('A layout with this name already exists');
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Update “Thesis”' })); });
  await toast('Updated Thesis');
  expect(await liveLayouts()).toMatchObject([{ id: layout.id, name: 'Thesis', tree: { ratio: .6 } }]);
});

it('opens a layout over other windows, keeps every tab, and undoes it', async () => {
  const docs = await twoPanes();
  placeholdersView.drop(docs[0].id, 9, .5, 12);
  const dialog = await save();
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Save' })); });
  const [layout] = await liveLayouts();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  // Start again with another document alone, its own panels, and one of the layout's tabs closed.
  await act(async () => { await reader.openRecent(docs[2]); });
  act(() => { reader.onlyWindow(); reader.setLeftTab('outline'); reader.setPreferences({ leftSidebarOpen: false, rightInspectorOpen: true }); });
  act(() => reader.closeTab('tab-' + docs[1].id));
  placeholdersView.clear(docs[0].id);
  const { windowTree } = reader.state;
  const tabs = reader.state.tabs.map(({ tabId }) => tabId);
  expect(tabs).toHaveLength(2);

  await open(layout.id);
  await toast('Opened Vision + 1');
  expect(reader.state.windowTree).toMatchObject({ direction: 'vertical', ratio: .3, first: { tabId: 'tab-' + docs[0].id }, second: { tabId: 'tab-' + docs[1].id } });
  expect(reader.state.opened?.docMeta.id).toBe(docs[1].id);
  expect(reader.state.tabs.map(({ tabId }) => tabId)).toEqual([...tabs, 'tab-' + docs[1].id]);
  expect(reader.state).toMatchObject({ leftTab: 'bookmarks', preferences: { leftSidebarOpen: true, rightInspectorOpen: false } });
  expect(placeholdersView.list(docs[0].id)).toMatchObject([{ slot: 1, page: 9, y: .5 }]);
  // The active pane fades in at once. The other one waits for its first page, with no split drawing meanwhile.
  const [first, active] = listLeaves(reader.state.windowTree).map(({ id }) => document.querySelector(`[data-window-id="${id}"]`)!);
  await waitFor(() => expect(active).toHaveAttribute('data-layout-enter'));
  expect(first).not.toHaveAttribute('data-layout-enter');
  act(() => { window.dispatchEvent(new CustomEvent('lexipdf:first-paint', { detail: { paneId: reader.state.activeWindowId } })); });
  await waitFor(() => expect(first).toHaveAttribute('data-layout-enter'));
  expect(document.querySelector('[data-split-enter]')).toBeNull();

  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
  await waitFor(() => expect(reader.state.tabs).toHaveLength(2));
  expect(reader.state.windowTree).toMatchObject({ kind: 'leaf', id: windowTree!.id, tabId: 'tab-' + docs[2].id });
  expect(reader.state).toMatchObject({ leftTab: 'outline', preferences: { leftSidebarOpen: false, rightInspectorOpen: true } });
  expect(placeholdersView.list(docs[0].id)).toEqual([]);
});

it('opens from the empty desk and goes back to it with Undo', async () => {
  const doc = await store(1);
  await createLayout('Solo', true, draft(doc.id));
  start();
  await waitFor(() => expect(reader.recents).toHaveLength(1));
  await open((await liveLayouts())[0].id);
  await toast('Opened Solo');
  expect(reader.state.opened?.docMeta.id).toBe(doc.id);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
  await waitFor(() => expect(reader.state).toMatchObject({ tabs: [], windowTree: null, opened: null, deskOpen: false }));
});

it('opens each document where it was last read when positions are off', async () => {
  const doc = await store(1);
  await readerStorage.updateProgress(doc.id, 6, 1, Date.now(), { page: 6, y: .7 });
  await createLayout('Anywhere', false, draft(doc.id));
  start();
  await waitFor(() => expect(reader.recents).toHaveLength(1));
  await open((await liveLayouts())[0].id);
  await waitFor(() => expect(reader.state.windowTree).toMatchObject({ currentPage: 6, viewport: { page: 6, y: .7, resume: true } }));
});

it('keeps a pane for a file that is not here, and opens it where the layout had it once the file is dropped', async () => {
  const [here, gone] = [await store(1), await store(2, 'Lost.pdf')];
  const db = await getDatabase();
  await db.delete('documentBlobs', gone.id);
  const tree = draft(here.id).tree;
  await createLayout('Exam', true, { ...draft(), activeLeaf: 1, tree: { kind: 'split', direction: 'vertical', ratio: .5, first: tree,
    second: { ...draft(gone.id).tree, anchor: { page: 8, y: .4 } } as typeof tree } });
  start();
  await waitFor(() => expect(reader.recents).toHaveLength(2));
  await open((await liveLayouts())[0].id);
  await toast('Opened Exam');
  // The pane that can be read takes the focus.
  expect(reader.state.opened?.docMeta.id).toBe(here.id);
  const pane = await waitFor(() => {
    const node = document.querySelector<HTMLElement>('.missing-pane');
    expect(node).not.toBeNull();
    return node!;
  });
  expect(within(pane).getByRole('heading')).toHaveTextContent('Lost.pdf');
  expect(pane).toHaveTextContent('Not on this device');
  const file = new File([Uint8Array.of(2)], 'Lost.pdf', { type: 'application/pdf' });
  file.arrayBuffer = async () => Uint8Array.of(2).buffer;
  await act(async () => {
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
    pane.dispatchEvent(drop);
  });
  await waitFor(() => expect(reader.state.opened?.docMeta.id).toBe(gone.id));
  expect(listLeaves(reader.state.windowTree)).toHaveLength(2);
  expect(findActive()).toMatchObject({ viewport: { page: 8, y: .4, resume: true } });
  expect(document.querySelector('.missing-pane')).toBeNull();
});
const findActive = () => listLeaves(reader.state.windowTree).find(({ id }) => id === reader.state.activeWindowId);

it('manages layouts from the float with the pointer and the keyboard', async () => {
  const doc = await store(1);
  for (const name of ['A', 'B', 'C']) await createLayout(name, true, draft(doc.id));
  const anchor = document.body.appendChild(document.createElement('button'));
  const onClose = vi.fn();
  const outside = vi.fn();
  document.addEventListener('keydown', outside);
  start(<LayoutsFloat anchor={anchor} onClose={onClose} />);
  const rows = () => screen.getAllByRole('listitem');
  const row = (name: string) => within(rows().find(item => item.querySelector('.name')?.textContent === name)!);
  const shown = () => rows().map(item => item.querySelector('.name')?.textContent);
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(row('A').getByRole('button', { name: 'Open layout: A' })).toHaveAttribute('tabindex', '0');
  expect(row('B').getByRole('button', { name: 'Open layout: B' })).toHaveAttribute('tabindex', '-1');
  expect(row('A').getByText(/^Updated /)).toBeInTheDocument();

  const first = row('A').getByRole('button', { name: 'Open layout: A' });
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowDown', altKey: true });
  await waitFor(() => expect(shown()).toEqual(['B', 'A', 'C']));
  expect(document.activeElement).toBe(row('A').getByRole('button', { name: 'Open layout: A' }));
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(row('B').getByRole('button', { name: 'Open layout: B' }));
  expect(outside).not.toHaveBeenCalled();
  expect(row('B').getByRole('button', { name: 'Move up' })).toBeDisabled();

  fireEvent.click(row('A').getByRole('button', { name: 'Rename' }));
  const input = screen.getByRole('textbox', { name: 'Name' });
  fireEvent.change(input, { target: { value: 'c' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByRole('alert')).toHaveTextContent('A layout with this name already exists');
  fireEvent.change(input, { target: { value: 'Alpha' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(shown()).toEqual(['B', 'Alpha', 'C']));
  fireEvent.click(row('Alpha').getByRole('button', { name: 'Rename' }));
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.click(row('B').getByRole('button', { name: 'Duplicate' }));
  await waitFor(() => expect(shown()).toEqual(['B', 'B copy', 'Alpha', 'C']));
  fireEvent.click(row('B copy').getByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(shown()).toEqual(['B', 'Alpha', 'C']));
  await toast('Removed B copy');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
  await waitFor(() => expect(shown()).toEqual(['B', 'B copy', 'Alpha', 'C']));

  await act(async () => { fireEvent.click(row('C').getByRole('button', { name: 'Open layout: C' })); });
  expect(onClose).toHaveBeenCalledTimes(1);
  await toast('Opened C');
  document.removeEventListener('keydown', outside);
  anchor.remove();
});

it('shows the empty float, and at most six layouts in the Windows menu', async () => {
  const doc = await store(1);
  const anchor = document.body.appendChild(document.createElement('button'));
  const view = start(<LayoutsFloat anchor={anchor} onClose={() => {}} />);
  expect(await screen.findByRole('dialog', { name: 'No saved layouts' })).toHaveTextContent('Save the windows you have open');
  view.unmount();
  for (let i = 1; i <= 7; i++) await createLayout('L' + i, true, draft(doc.id));
  const desk = vi.fn();
  window.addEventListener('lexipdf:open-desk', desk);
  start(<CommandMenuRows kind="windows" Row={ActionRow} run={action => action.run()} onKeyDown={() => {}} />);
  await screen.findByRole('button', { name: 'L6' });
  expect(screen.queryByRole('button', { name: 'L7' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'All layouts…' }));
  expect(desk).toHaveBeenCalledTimes(1);
  expect(isLibraryOpen()).toBe(true);
  window.removeEventListener('lexipdf:open-desk', desk);
  anchor.remove();
});
