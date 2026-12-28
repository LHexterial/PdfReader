// @vitest-environment jsdom
// Putting a sheet aside, closing, finding and keeping it, and changes to the reader's own words (Phase 33 WP8).
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotebookOutlet, useNotebookHost } from '../src/components/notebook/NotebookOutlet';
import { dock } from '../src/core/notebook/layout';
import { revise, textBlock, visible } from '../src/core/notebook/model';
import { book, editPage, flushNotebook, showPage, showSheet } from '../src/core/notebook/storage';
import { SheetCard } from '../src/components/sheet/SheetCard';
import { flushSheets, newSheet, saveSheet } from '../src/core/sheet/storage';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { sheetSession } from '../src/store/sheetSession';
import type { ReaderTab } from '../src/store/readerState';
import type { WindowNode } from '../src/store/windowTree';

const on = { enabled: true, baseUrl: 'http://127.0.0.1:9/v1', apiKey: '', model: 'none', visionModel: '', streaming: true };
const m = vi.hoisted(() => ({ locale: 'en', ai: {} as object, tabs: [] as object[], tree: null as object | null,
  toast: undefined as undefined | { key: string; action: { onAction: () => void } }, openRecent: async (_meta: object) => true, right: [] as unknown[], chats: new Map() }));
vi.mock('../src/i18n', async original => ({ ...await original<object>(), useI18n: () => ({ locale: m.locale, t: (key: string) => key }) }));
vi.mock('../src/store/useReaderStore', () => ({
  useReaderActions: () => ({ getOpenedDocument: () => undefined, getReaderState: () => ({ tabs: m.tabs, activeWindowId: 'w1' }), focusWindow: vi.fn(),
    openRecent: (meta: object) => m.openRecent(meta), setRightTab: (tab: string) => m.right.push(tab), setPreferences: vi.fn() }),
  useReaderSelector: (read: (value: object) => unknown) => read({ state: { windowTree: m.tree } }),
}));
vi.mock('../src/store/useAnnotationStore', () => ({
  useAnnotationStore: () => ({ documentId: 'A', annotations: [] }), useAnnotationActions: () => ({}),
}));
vi.mock('../src/store/useVocabStore', () => ({ useVocabStore: () => ({ entries: [] }), useVocabActions: () => ({}) }));
vi.mock('../src/store/useTranslationStore', () => ({
  useTranslationState: () => ({ settings: { ai: m.ai } }),
  useTranslationActions: () => ({ chats: m.chats }), useOptionalTranslationActions: () => ({ chats: m.chats }),
}));
vi.mock('../src/store/useHistoryStore', () => ({ useOptionalHistoryActions: () => ({ getSnapshot: () => ({}), showToast: (toast: never) => { m.toast = toast; }, dismissToast: () => { m.toast = undefined; } }) }));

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
      <NotebookOutlet documentId={paper} docks={host === node.id} /></div>;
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
  m.toast = undefined; m.right = []; m.chats.clear(); m.openRecent = async () => true;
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

/** A sheet with a title and blocks, open in the dock. */
async function sheet(title: string, texts: string[], paper = 'A') {
  const view = await open(paper);
  type(screen.getByRole('textbox', { name: 'Page title' }), title);
  act(() => { sheetSession(paper).edit(texts.map(textBlock)); });
  return view;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const region = () => document.querySelector('.sheet-dock');
const slip = () => document.querySelector<HTMLElement>('.sheet-slip');
const undo = () => act(async () => { m.toast!.action.onAction(); });
const later = () => act(() => new Promise(resolve => setTimeout(resolve, 20)));

it('leaves a slip when put aside, and comes back as it was, with focus going along', async () => {
  await sheet('Power', ['One.', 'Two.']);
  fireEvent.click(button('Put aside'));
  expect(region()).toBeNull();
  expect(slip()).toHaveAccessibleName('Bring back the study sheet: Power');
  expect(slip()).toHaveFocus();
  expect(sheetOf().state).toBe('aside');
  expect(m.toast).toBeUndefined();
  fireEvent.click(slip()!);
  expect(slip()).toBeNull();
  await waitFor(() => expect(blocks()).toEqual(['paragraph:One.', 'paragraph:Two.']));
  expect(screen.getByRole('tab', { name: 'Study sheet' })).toHaveFocus();
  act(() => sheetSession('A').step(true));
  // The way back through the edits is still there.
  expect(blocks()).toEqual([]);
});

it('keeps the slip through a restart, by its own paper, without taking focus', async () => {
  const view = await sheet('Power', ['One.']);
  fireEvent.click(button('Put aside'));
  await act(flushSheets);
  view.unmount();
  expect(JSON.parse(localStorage.getItem('lexipdf:sheets-aside')!)).toEqual(['A']);
  const again = render(one('B'));
  await later();
  expect(slip()).toBeNull();
  again.rerender(one('A'));
  await waitFor(() => expect(slip()).not.toBeNull());
  expect(slip()).not.toHaveFocus();
});

it('shows the slip in every pane of its paper, and not beside an open dock', async () => {
  await sheet('Power', ['One.']);
  fireEvent.click(button('Put aside'));
  cleanup();
  render(<Desk tree={split(leaf('w1', 'A'), leaf('w2', 'B'))} at="w2" />);
  await waitFor(() => expect(within(screen.getByTestId('w1')).getByRole('button', { name: /Bring back/ })).toBeInTheDocument());
  expect(within(screen.getByTestId('w2')).queryByRole('button')).toBeNull();
  act(() => showSheet('A', 'w1'));
  cleanup();
  render(<Desk tree={leaf('w1', 'A')} at="w1" />);
  await waitFor(() => expect(region()).not.toBeNull());
  expect(slip()).toBeNull();
});

it('drops the slip of a sheet that has gone meanwhile', async () => {
  dock.patch({ aside: ['A'] });
  render(one('A'));
  await waitFor(() => expect(dock.getSnapshot().aside).toEqual([]));
  expect(slip()).toBeNull();
});

it('closes with an undo, and starts afresh the next time', async () => {
  await sheet('Power', ['One.']);
  fireEvent.click(button('Close study sheet'));
  expect(region()).toBeNull();
  expect(document.querySelector('.reader-scroll')).toHaveFocus();
  expect(m.toast!.key).toBe('sheet.closed');
  await undo();
  expect(m.toast).toBeUndefined();
  await waitFor(() => expect(blocks()).toEqual(['paragraph:One.']));
  expect(await screen.findByDisplayValue('Power')).toBeInTheDocument();
  fireEvent.click(button('Close study sheet'));
  act(() => showSheet('A', 'w1'));
  expect(await screen.findByText('Room to work it out')).toBeInTheDocument();
  m.toast = undefined;
  // Nothing was on this one, so there is nothing to undo and no slip to leave.
  expect(screen.queryByRole('button', { name: 'Put aside' })).toBeNull();
  fireEvent.click(button('Close study sheet'));
  expect(m.toast).toBeUndefined();
});

it('stays closed when an earlier read of it comes in late', async () => {
  await sheet('Power', ['One.']);
  await act(flushSheets);
  const session = sheetSession('A');
  const db = await getDatabase();
  const read = db.getAllFromIndex.bind(db) as (...args: unknown[]) => Promise<never>;
  let taken!: () => void, release!: () => void;
  const isTaken = new Promise<void>(resolve => { taken = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  const slow = vi.spyOn(db, 'getAllFromIndex').mockImplementation((async (...args: unknown[]) => {
    const late = first;
    first = false;
    const rows = await read(...args);
    if (!late) return rows;
    taken();
    await gate;
    return rows;
  }) as never);
  await act(async () => {
    const early = session.load();
    await isTaken;
    session.close();
    await session.load(true);
    release();
    await early;
  });
  slow.mockRestore();
  expect(session.getSnapshot().sheet!.title).toBe('');
  expect(session.getSnapshot().others.map(s => [s.title, s.state])).toEqual([['Power', 'closed']]);
});

it('undoes a close after another sheet was started', async () => {
  await sheet('First', ['One.']);
  fireEvent.click(button('Close study sheet'));
  const { onAction } = m.toast!.action;
  act(() => showSheet('A', 'w1'));
  await screen.findByText('Room to work it out');
  await later();
  type(screen.getByRole('textbox', { name: 'Page title' }), 'Second');
  await act(async () => onAction());
  expect(await screen.findByDisplayValue('First')).toBeInTheDocument();
  expect(sheetSession('A').getSnapshot().others.map(s => s.title)).toEqual(['Second']);
});

it('finds recent sheets, this paper’s first, says how long they stay, and discards with an undo', async () => {
  const written = (title: string, documentId: string, usedAt: number) => ({ ...newSheet(documentId, title), usedAt, state: 'closed' as const });
  const now = Date.now();
  saveSheet(written('Elsewhere', 'B', now - 1000));
  saveSheet(written('Older', 'A', now - 5000));
  saveSheet(written('Expired', 'A', now - 31 * 86_400_000));
  await act(flushSheets);
  await sheet('Now', ['One.']);
  fireEvent.click(button('Recent study sheets'));
  const rows = async () => (await screen.findAllByRole('listitem')).map(row => row.querySelector('.nb-row > span')!.textContent);
  expect(await rows()).toEqual(['Now', 'Older', 'Elsewhere']);
  // Expired sheets are really gone, not only out of sight.
  expect((await stored()).map(s => s.title)).not.toContain('Expired');
  const until = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric' }).format(now - 5000 + 30 * 86_400_000);
  const [current, older, elsewhere] = screen.getAllByRole('listitem');
  expect(older).toHaveTextContent(`OlderTemporary. Kept until ${until}.`);
  expect(elsewhere).toHaveTextContent('B.pdf');
  expect(current.querySelector('.nb-row')).toHaveAttribute('aria-current', 'true');
  fireEvent.click(within(older).getByRole('button', { name: 'Discard' }));
  await waitFor(async () => expect(await rows()).toEqual(['Now', 'Elsewhere']));
  expect((await stored()).map(s => s.title)).not.toContain('Older');
  expect(m.toast!.key).toBe('sheet.discarded');
  await undo();
  await waitFor(async () => expect(await rows()).toEqual(['Now', 'Older', 'Elsewhere']));
  fireEvent.click(screen.getByText('Older'));
  expect(await screen.findByDisplayValue('Older')).toBeInTheDocument();
  await act(flushSheets);
  expect((await stored()).find(s => s.title === 'Now')).toMatchObject({ state: 'closed' });
});

it('leaves an empty sheet when the one in front is discarded, and Escape leaves the list', async () => {
  await sheet('Now', ['One.']);
  fireEvent.click(button('Recent study sheets'));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  expect(await screen.findByText('No study sheets yet')).toBeInTheDocument();
  fireEvent.keyDown(screen.getByText('No study sheets yet'), { key: 'Escape' });
  expect(await screen.findByText('Room to work it out')).toBeInTheDocument();
  expect(await stored()).toEqual([]);
});

it('opens a recent sheet of another paper beside that paper, and says when it can’t', async () => {
  saveSheet({ ...newSheet('B', 'Elsewhere'), state: 'closed' });
  await act(flushSheets);
  const view = await sheet('Now', ['One.']);
  fireEvent.click(button('Recent study sheets'));
  m.openRecent = async () => false;
  fireEvent.click(await screen.findByText('Elsewhere'));
  expect(await screen.findByText('Source unavailable')).toBeInTheDocument();
  m.openRecent = async () => { view.rerender(one('B')); return true; };
  fireEvent.click(screen.getByText('Elsewhere'));
  expect(await screen.findByDisplayValue('Elsewhere')).toBeInTheDocument();
  expect(sheetOf('B').state).toBe('open');
});

it('keeps the sheet as a notebook page, to be read there and not written on here', async () => {
  await sheet('Power', ['# Idea', 'One.']);
  fireEvent.click(button('Keep in notebook'));
  expect(await screen.findByText('Kept in your notebook')).toBeInTheDocument();
  for (const field of screen.getAllByRole('textbox')) expect(field).toHaveAttribute('readonly');
  for (const name of ['Put aside', 'Add paragraph', 'Keep in notebook']) expect(screen.queryByRole('button', { name })).toBeNull();
  expect(document.querySelector('.nb-tools, .nb-handle')).toBeNull();
  expect(await stored()).toEqual([]);
  fireEvent.click(button('Show in notebook'));
  expect(await screen.findByDisplayValue('Idea')).toBeInTheDocument();
  expect(document.querySelector('.sheet-dock')).toBeNull();
  // Not even a field that was still being typed in changes it.
  const { sheet: before } = sheetSession('A').getSnapshot();
  act(() => { sheetSession('A').edit([textBlock('Late.')]); sheetSession('A').step(true); });
  expect(sheetSession('A').getSnapshot().sheet).toBe(before);
  // The sheet has become the page. The tab leads to a fresh one.
  fireEvent.click(screen.getByRole('tab', { name: 'Study sheet' }));
  expect(await screen.findByText('Room to work it out')).toBeInTheDocument();
});

it('stays a sheet when keeping fails, says so, and keeps on the second try', async () => {
  await sheet('Power', ['One.']);
  await act(flushSheets);
  const db = await getDatabase();
  const transaction = db.transaction.bind(db);
  const broken = vi.spyOn(db, 'transaction').mockImplementation(((stores: string, mode: 'readwrite') => {
    if (stores === 'notebookPages') throw new Error('disk full');
    return transaction(stores as never, mode);
  }) as never);
  fireEvent.click(button('Keep in notebook'));
  const retry = await screen.findByRole('button', { name: 'Could not save. Retry' });
  expect(await stored()).toMatchObject([{ title: 'Power' }]);
  expect(fields()[0]).not.toHaveAttribute('readonly');
  broken.mockRestore();
  fireEvent.click(retry);
  expect(await screen.findByText('Kept in your notebook')).toBeInTheDocument();
  expect(book.getSnapshot().pages.map(p => p.title)).toEqual(['Power']);
});

it('adds one block to the paper’s own page, once, and then leads to it', async () => {
  await sheet('Power', ['One.', 'Two.']);
  fireEvent.click(screen.getAllByRole('button', { name: 'Add to notebook' })[1]);
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Show in notebook' })).toHaveLength(1));
  fireEvent.click(screen.getByRole('button', { name: 'Add to notebook' }));
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Show in notebook' })).toHaveLength(2));
  const [page] = book.getSnapshot().pages;
  expect(page).toMatchObject({ title: 'Notes on A', documentId: 'A' });
  expect(visible(page).map(b => b.text)).toEqual(['Two.', 'One.']);
  expect(visible(page)[0]).not.toHaveProperty('author');
  // The sheet keeps its own.
  expect(blocks()).toEqual(['paragraph:One.', 'paragraph:Two.']);
  fireEvent.click(screen.getAllByRole('button', { name: 'Show in notebook' })[1]);
  expect(await screen.findByRole('tab', { name: 'Notebook', selected: true })).toBeInTheDocument();
});

it('finds a block it already added when the first try couldn’t be saved', async () => {
  await sheet('Power', ['One.', 'Two.']);
  const [first, block] = visible(sheetOf()) as never[];
  await act(() => sheetSession('A').keepBlock(first, 'Notes on A'));
  const db = await getDatabase();
  const transaction = db.transaction.bind(db);
  const broken = vi.spyOn(db, 'transaction').mockImplementation(((stores: string | string[], mode: 'readwrite') => {
    if (mode === 'readwrite' && [stores].flat().includes('notebookPages')) throw new Error('disk full');
    return transaction(stores as never, mode);
  }) as never);
  await act(() => expect(sheetSession('A').keepBlock(block, 'Notes on A')).rejects.toThrow());
  broken.mockRestore();
  await act(() => sheetSession('A').keepBlock(block, 'Notes on A'));
  expect(book.getSnapshot().pages.flatMap(p => visible(p).map(b => b.text))).toEqual(['One.', 'Two.']);
  // Once it is there, what the reader makes of it there stays.
  const [page] = book.getSnapshot().pages;
  act(() => editPage(revise(page, visible(page).map(b => b.text === 'Two.' ? { ...b, text: 'Two, in my words.' } : b))));
  await act(() => sheetSession('A').keepBlock(block, 'Notes on A'));
  const saved = await db.getAll('notebookPages');
  expect(saved.flatMap(p => p.blocks.map(b => b.text))).toEqual(['One.', 'Two, in my words.']);
});

it('hands a block to the chat to revise, and offers nothing of the sort without a service', async () => {
  await sheet('Power', ['One.', '']);
  // An empty paragraph has nothing to revise or keep.
  expect(screen.getAllByRole('button', { name: 'Revise with AI' })).toHaveLength(1);
  fireEvent.click(button('Revise with AI'));
  await waitFor(() => expect(m.right).toEqual(['ask']));
  expect(m.chats.get('A').getSnapshot().block).toBe(visible(sheetOf())[0].id);
  cleanup();
  m.ai = {};
  render(one('A'));
  await screen.findByDisplayValue('Power');
  expect(screen.queryByRole('button', { name: 'Revise with AI' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Keep in notebook' })).toBeInTheDocument();
});

it('puts a change to the reader’s words under them as a proof, and does as they say', async () => {
  await sheet('Power', ['My one.', 'My two.']);
  const session = sheetSession('A');
  const reply = await act(() => session.begin({ messageId: 'm1', name: 'A.pdf', question: 'Shorten', cutoff: 0, stop: vi.fn(), onStart: vi.fn() }));
  await act(async () => {
    reply.write([{ op: 'replace', id: 'b1', text: '1.', done: true }, { op: 'remove', id: 'b2', done: true }], []);
    reply.end('done');
  });
  expect(blocks()).toEqual(['paragraph:My one.', 'paragraph:My two.']);
  const proofs = screen.getAllByRole('region', { name: 'You edited this block, so check the change first.' });
  expect(proofs).toHaveLength(2);
  expect(proofs[0].closest('[data-block]')).toHaveAttribute('data-block', visible(sheetOf())[0].id);
  expect(proofs[0].querySelector('del')).toHaveTextContent('My one');
  expect(proofs[0].querySelector('ins')).toHaveTextContent('1');
  expect(within(proofs[1]).queryByText('Suggested revision')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
  render(<SheetCard documentId="A" id={sheetOf().id} onOpen={vi.fn()} onKept={vi.fn()} />);
  expect(document.querySelector('.sheet-card small')).toHaveTextContent('2 changes to check');
  fireEvent.click(button('2 changes to check'));
  expect(within(proofs[0]).getByRole('button', { name: 'Apply revision' })).toHaveFocus();
  // What the reader writes meanwhile is what the proof compares with.
  type(fields()[0], 'My first.');
  expect(proofs[0].querySelector('del')).toHaveTextContent('My first');
  fireEvent.click(within(proofs[0]).getByRole('button', { name: 'Apply revision' }));
  expect(blocks()).toEqual(['answer:1.', 'paragraph:My two.']);
  fireEvent.click(within(proofs[1]).getByRole('button', { name: 'Cancel' }));
  expect(blocks()).toEqual(['answer:1.', 'paragraph:My two.']);
  expect(document.querySelector('.sheet-proof')).toBeNull();
  expect(screen.getByText('Temporary. Only on this device.')).toBeInTheDocument();
});

it('takes a reply’s change back with one press', async () => {
  await sheet('Power', ['Mine.']);
  const session = sheetSession('A');
  const reply = await act(() => session.begin({ messageId: 'm1', name: 'A.pdf', question: 'More', cutoff: 0, stop: vi.fn(), onStart: vi.fn() }));
  await act(async () => { reply.write([{ op: 'add', text: 'Theirs.', done: true }], []); reply.end('done'); });
  expect(blocks()).toEqual(['paragraph:Mine.', 'answer:Theirs.']);
  fireEvent.click(button('Undo change'));
  expect(blocks()).toEqual(['paragraph:Mine.']);
  expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
});

it('leads from the chat to the page a sheet has become', async () => {
  await sheet('Power', ['One.']);
  const { id } = sheetOf();
  fireEvent.click(button('Keep in notebook'));
  await screen.findByText('Kept in your notebook');
  const onKept = vi.fn();
  render(<SheetCard documentId="A" id={id} onOpen={vi.fn()} onKept={onKept} />);
  const card = document.querySelector<HTMLElement>('.sheet-card')!;
  expect(card).toHaveTextContent('PowerKept in your notebookShow in notebook');
  fireEvent.click(card);
  expect(onKept).toHaveBeenCalledWith('sheet-' + id);
});

/** Focus with a pressed control that goes away (Phase 33 WP9). `keys`: jsdom can't tell a key press from a click. */
describe('focus after a pressed control has gone', () => {
  const at = () => document.activeElement as HTMLElement;
  function press(el: HTMLElement, keys: boolean) {
    const matches = el.matches.bind(el);
    vi.spyOn(el, 'matches').mockImplementation(s => s === ':focus-visible' ? keys : matches(s));
    fireEvent.pointerDown(el);
    act(() => el.focus());
    fireEvent.click(el);
  }
  const erase = (n: number) => screen.getAllByRole('button', { name: 'Delete block' })[n];

  it('goes to the next block by keyboard, to the last one at the end, and to the sheet after a click', async () => {
    await sheet('Power', ['One.', 'Two.', 'Three.']);
    press(erase(0), true);
    expect(blocks()).toEqual(['paragraph:Two.', 'paragraph:Three.']);
    expect(at()).toBe(fields()[0]);
    press(erase(1), true);
    expect(at()).toBe(fields()[0]);
    act(() => sheetSession('A').step(true));
    press(erase(0), false);
    expect(at()).toBe(region());
    // Which is where Ctrl+Z is heard.
    fireEvent.keyDown(at(), { key: 'z', ctrlKey: true });
    expect(blocks()).toEqual(['paragraph:Two.', 'paragraph:Three.']);
  });

  it('is left alone when the reader has gone elsewhere meanwhile', async () => {
    await sheet('Power', ['One.', 'Two.']);
    act(() => erase(0).focus());
    fireEvent.pointerDown(document.body);
    act(() => { sheetSession('A').edit([]); });
    expect(at()).toBe(document.body);
  });

  it('stays in the recent list after discarding, and goes back to its button on Escape', async () => {
    saveSheet({ ...newSheet('A', 'Older'), state: 'closed' });
    await act(flushSheets);
    await sheet('Now', ['One.']);
    fireEvent.click(button('Recent study sheets'));
    await screen.findByText('Older');
    press(screen.getAllByRole('button', { name: 'Discard' })[1], true);
    await waitFor(() => expect(screen.queryByText('Older')).toBeNull());
    expect(at()).toBe(screen.getByText('Now').closest('button'));
    await undo();
    expect(at()).toBe(screen.getByRole('group', { name: 'Recent study sheets' }));
    fireEvent.keyDown(at(), { key: 'Escape' });
    expect(at()).toBe(button('Recent study sheets'));
  });

  it('goes on to the notebook after keeping, and to its tab from there', async () => {
    await sheet('Power', ['One.']);
    press(button('Keep in notebook'), true);
    await screen.findByText('Kept in your notebook');
    expect(at()).toBe(button('Show in notebook'));
    fireEvent.click(at());
    expect(await screen.findByRole('tab', { name: 'Notebook', selected: true })).toHaveFocus();
  });

  it('stays in the notebook too', async () => {
    await sheet('Power', ['One.', 'Two.']);
    fireEvent.click(button('Keep in notebook'));
    fireEvent.click(await screen.findByRole('button', { name: 'Show in notebook' }));
    await screen.findByRole('tab', { name: 'Notebook', selected: true });
    press(erase(0), false);
    expect(at()).toBe(document.querySelector('.notebook'));
    fireEvent.keyDown(at(), { key: 'z', ctrlKey: true });
    await waitFor(() => expect(fields().map(f => f.value)).toEqual(['One.', 'Two.']));
  });
});

it('names a slip in full, whatever fits on it', async () => {
  await sheet('A title far longer than the slip', ['One.']);
  fireEvent.click(button('Put aside'));
  expect(slip()!.dataset.tip).toBe('Bring back the study sheet: A title far longer than the slip');
});

it('reads out where writing stopped, without the button beside it', async () => {
  const unfinished = { ...newSheet('A', 'Power'), unfinished: true, blocks: [{ ...textBlock('One.'), author: 'ai' as const, edited: 0 }] };
  saveSheet(unfinished);
  await act(flushSheets);
  await open('A');
  const said = await screen.findByText('Writing stopped here. What’s above is kept.');
  expect(said).toHaveAttribute('role', 'status');
  expect(within(said).queryByRole('button')).toBeNull();
});
