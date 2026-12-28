// @vitest-environment jsdom
// The notebook's block editing, written against the pane before its list was extracted (Phase 33 WP2).
import 'fake-indexeddb/auto';
import { appendFileSync } from 'node:fs';
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockList, type BlockExtras } from '../src/components/notebook/BlockList';
import NotebookPane from '../src/components/notebook/NotebookPane';
import { newPage, visible, type Block, type Content } from '../src/core/notebook/model';
import { book, flushNotebook } from '../src/core/notebook/storage';

const m = vi.hoisted(() => ({
  goToPage: vi.fn(), setRightTab: vi.fn(), focusWord: vi.fn(),
  notes: [] as object[], words: [] as object[],
}));
vi.mock('../src/i18n', async original => ({ ...await original<object>(), useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('../src/store/useReaderStore', () => ({ useReaderActions: () => ({
  getOpenedDocument: () => ({ docMeta: { id: 'A', name: 'Paper A' }, instance: 1 }),
  goToPage: m.goToPage, setRightTab: m.setRightTab, setPreferences: vi.fn(), openRecent: vi.fn(async () => false),
}) }));
vi.mock('../src/store/useAnnotationStore', () => ({
  useAnnotationStore: () => ({ documentId: 'A', annotations: m.notes }),
  useAnnotationActions: () => ({ flushComments: vi.fn(async () => {}), update: vi.fn(async () => true), registerCommentEditor: () => () => {}, getSnapshot: () => ({ annotations: m.notes }) }),
}));
vi.mock('../src/store/useVocabStore', () => ({ useVocabStore: () => ({ entries: m.words }), useVocabActions: () => ({ focus: m.focusWord }) }));
vi.mock('../src/store/useTranslationStore', () => ({
  useTranslationActions: () => ({ chats: new Map() }), useOptionalTranslationActions: () => ({ chats: new Map() }),
}));
vi.mock('../src/store/useHistoryStore', () => ({ useOptionalHistoryActions: () => undefined }));
vi.mock('../src/components/notebook/DockControls', () => ({ DockControls: () => null, DockDivider: () => null }));

const anchor = (page: number, documentId = 'A') => ({ documentId, name: 'Paper ' + documentId, page });
function open(...contents: Content[]) {
  const page = newPage('Notes');
  page.id = 'nb';
  page.blocks = contents.map((content, order): Block => ({ ...content, id: 'k' + order, order, updatedAt: 1 }));
  const linked = { ...newPage('Other page'), id: 'other' };
  book.patch({ pages: [page, linked], pageId: 'nb', focusId: undefined });
  return render(<NotebookPane id="nb" />);
}
const now = () => visible(book.getSnapshot().pages.find(p => p.id === 'nb')!);
const texts = () => now().map(b => `${b.kind}:${b.text}`);
const row = (i: number) => document.querySelectorAll<HTMLElement>('[data-block]')[i];
const field = (i: number) => row(i).querySelector('textarea')!;
const focused = () => [...document.querySelectorAll('[data-block]')].findIndex(li => li.contains(document.activeElement));

/** With TRANSCRIPT set, every step's DOM and blocks go to that file, to compare two versions byte for byte. */
function log(step: string) {
  if (!process.env.TRANSCRIPT) return;
  const seen = new Map<string, string>();
  const steady = (s: string) => s.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, id => seen.get(id) ?? (seen.set(id, 'id' + seen.size), 'id' + (seen.size - 1)))
    .replace(/"updatedAt":\d{4,}/g, '"updatedAt":0');
  appendFileSync(process.env.TRANSCRIPT, `${step}\n${steady(document.body.innerHTML)}\n${steady(JSON.stringify(now()))}\nfocus ${focused()} ${m.goToPage.mock.calls.length} ${m.setRightTab.mock.calls.length}\n\n`);
}

beforeEach(() => {
  vi.clearAllMocks();
  m.notes = [{ id: 'n1', documentId: 'A', pageNumber: 2, quote: 'A quoted line', comment: 'My comment', color: 'yellow', rects: [], kind: 'highlight' },
    { id: 'n2', documentId: 'B', pageNumber: 3, quote: 'From another paper', comment: 'Elsewhere', color: 'blue', rects: [], kind: 'highlight' }];
  m.words = [{ id: 'v1', word: 'latent', summaryZh: '潜在的' }];
});
afterEach(async () => { cleanup(); await flushNotebook(); });

it('types, turns shortcuts into kinds and takes the AI mark off edited text', () => {
  open({ kind: 'paragraph', text: '' }, { kind: 'answer', text: 'From AI' }, { kind: 'paragraph', text: 'Added', assistantAdded: true });
  log('start');
  expect(within(row(1)).getByRole('img', { name: 'AI answer' })).toBeInTheDocument();
  expect(within(row(2)).getByRole('img', { name: 'assistant.added' })).toBeInTheDocument();
  fireEvent.change(field(0), { target: { value: '# ' } }); log('heading');
  fireEvent.change(field(0), { target: { value: 'Title' } }); log('title');
  fireEvent.change(field(1), { target: { value: 'Mine now' } }); log('answer');
  fireEvent.change(field(2), { target: { value: 'Added too' } }); log('added');
  expect(texts()).toEqual(['heading:Title', 'paragraph:Mine now', 'paragraph:Added too']);
  expect(document.querySelector('.nb-ai')).toBeNull();
});

it('splits on Enter, removes an empty block on Backspace and undoes both', () => {
  open({ kind: 'list', text: 'onetwo' }, { kind: 'paragraph', text: 'end' });
  field(0).focus();
  field(0).setSelectionRange(3, 3);
  fireEvent.keyDown(field(0), { key: 'Enter', isComposing: true });
  fireEvent.keyDown(field(0), { key: 'Enter', shiftKey: true });
  expect(texts()).toHaveLength(2);
  fireEvent.keyDown(field(0), { key: 'Enter' }); log('split');
  expect(texts()).toEqual(['list:one', 'paragraph:two', 'paragraph:end']);
  expect(focused()).toBe(1);
  fireEvent.keyDown(field(1), { key: 'Backspace' });
  expect(texts()).toHaveLength(3);
  fireEvent.change(field(1), { target: { value: '' } });
  fireEvent.keyDown(field(1), { key: 'Backspace' }); log('backspace');
  expect(texts()).toEqual(['list:one', 'paragraph:end']);
  expect(focused()).toBe(0);
  for (let i = 0; i < 3; i++) { fireEvent.keyDown(field(0), { key: 'z', ctrlKey: true }); log('undo ' + i); }
  expect(texts()).toEqual(['list:onetwo', 'paragraph:end']);
  fireEvent.keyDown(field(0), { key: 'z', ctrlKey: true, shiftKey: true }); log('redo');
  expect(texts()).toEqual(['list:one', 'paragraph:two', 'paragraph:end']);
});

it('moves blocks by keyboard and by dragging, and deletes them', () => {
  open({ kind: 'paragraph', text: 'a' }, { kind: 'paragraph', text: 'b' }, { kind: 'paragraph', text: 'c' });
  fireEvent.keyDown(field(0), { key: 'ArrowUp', altKey: true, shiftKey: true });
  fireEvent.keyDown(field(0), { key: 'ArrowDown', altKey: true, shiftKey: true }); log('down');
  expect(texts()).toEqual(['paragraph:b', 'paragraph:a', 'paragraph:c']);
  expect(focused()).toBe(1);
  const dataTransfer = { types: [], getData: () => '' };
  const over = createEvent.dragOver(row(0), { dataTransfer });
  fireEvent(row(0), over);
  expect(over.defaultPrevented).toBe(false);
  fireEvent.dragStart(within(row(2)).getByRole('button', { name: 'Move block' }));
  fireEvent.dragOver(row(0), { dataTransfer }); log('over');
  expect(row(0)).toHaveAttribute('data-over');
  fireEvent.dragLeave(row(0));
  expect(row(0)).not.toHaveAttribute('data-over');
  fireEvent.drop(row(0), { dataTransfer }); log('drop');
  expect(texts()).toEqual(['paragraph:c', 'paragraph:b', 'paragraph:a']);
  fireEvent.click(within(row(1)).getByRole('button', { name: 'Delete block' })); log('delete');
  expect(texts()).toEqual(['paragraph:c', 'paragraph:a']);
});

it('pastes lines as blocks and a known quotation as its annotation', () => {
  open({ kind: 'paragraph', text: '' }, { kind: 'paragraph', text: '' }, { kind: 'paragraph', text: 'full' });
  const paste = (i: number, text: string) => fireEvent.paste(field(i), { clipboardData: { getData: () => text } });
  expect(paste(2, 'x\ny')).toBe(true);
  expect(paste(1, 'one line')).toBe(true);
  expect(paste(1, '# Head\n- item\n\nplain')).toBe(false); log('lines');
  expect(texts()).toEqual(['paragraph:', 'heading:Head', 'list:item', 'paragraph:plain', 'paragraph:full']);
  expect(paste(0, ' A quoted line ')).toBe(false); log('quote');
  expect(now()[0]).toMatchObject({ kind: 'quote', annotationId: 'n1' });
});

it('sets marked-up text, and opens its page references in the paper', async () => {
  open({ kind: 'answer', text: 'It is **strong** [p. 5]', anchors: [anchor(5), anchor(2), anchor(5)] },
    { kind: 'paragraph', text: '| a | b |\n| - | - |\n| 1 | 2 |' },
    { kind: 'paragraph', text: 'many', anchors: [1, 2, 3, 4, 5].map(n => anchor(n)) },
    { kind: 'heading', text: '**plain**' }, { kind: 'paragraph', text: 'far', anchors: [anchor(1, 'Z')] });
  log('start');
  expect([...document.querySelectorAll('[data-rich]')].map(el => el.closest('li')!.dataset.block)).toEqual(['k0', 'k1']);
  expect([...row(0).querySelectorAll('.nb-margin .nb-folio')].map(el => el.textContent)).toEqual(['p. 2', 'p. 5']);
  expect(row(2).querySelectorAll('.nb-margin .nb-folio')).toHaveLength(0);
  expect(row(2).querySelectorAll('.nb-content > .nb-folio')).toHaveLength(5);
  fireEvent.click(row(0).querySelector('.nb-margin .nb-folio')!);
  expect(m.goToPage).toHaveBeenLastCalledWith(2, undefined, true);
  fireEvent.click(row(0).querySelector('.nb-set button')!);
  expect(m.goToPage).toHaveBeenLastCalledWith(5, undefined, true);
  fireEvent.click(row(0).querySelector('.nb-set')!); log('edit');
  expect(focused()).toBe(0);
  expect(field(0).selectionStart).toBe(field(0).value.length);
  await act(async () => { fireEvent.click(row(4).querySelector('.nb-folio')!); });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Source unavailable')); log('missing');
});

it('keeps annotations, words, page links and missing sources in place', () => {
  open({ kind: 'quote', text: 'old', annotationId: 'n1' }, { kind: 'quote', text: 'kept', detail: 'note', annotationId: 'gone' },
    { kind: 'word', text: 'latent', vocabId: 'v1' }, { kind: 'word', text: 'lost', detail: '丢失', vocabId: 'v9' },
    { kind: 'paragraph', text: 'see [[Other page]]', messageId: 'm1', origin: 'A' }, { kind: 'paragraph', text: 'x', vocabId: 'v9', anchors: [1, 2, 3, 4, 5].map(n => anchor(n)) });
  log('start');
  expect(row(0)).toHaveAttribute('data-color', 'yellow');
  expect(within(row(0)).getByDisplayValue('My comment')).toBeInTheDocument();
  expect([...document.querySelectorAll('[data-block] small')].map(el => el.closest('li')!.dataset.block)).toEqual(['k1', 'k3', 'k5']);
  expect([...row(5).querySelector('.nb-content')!.children].map(el => el.tagName)).toEqual(['DIV', 'SMALL', ...Array(5).fill('BUTTON')]);
  fireEvent.click(row(2).querySelector('.nb-word')!);
  expect(m.focusWord).toHaveBeenCalledWith('v1');
  expect(row(3).querySelector('.nb-word')).toBeDisabled();
  expect([...row(4).querySelectorAll('.nb-link')].map(el => el.textContent)).toEqual(['Open original conversation', 'Other page']);
  fireEvent.change(field(4), { target: { value: 'go [[' } }); log('linking');
  fireEvent.click(within(row(4)).getByRole('button', { name: 'Other page' })); log('linked');
  expect(now()[4].text).toBe('go [[Other page]]');
  fireEvent.click(within(row(4)).getByRole('button', { name: 'Other page' }));
  expect(book.getSnapshot().pageId).toBe('other');
});

// While a reply is written, only its own block is drawn again (Phase 33 WP9).
describe('rows that haven’t changed', () => {
  const block = (id: string, text: string): Block => ({ id, kind: 'paragraph', text, order: 0, updatedAt: 1 });
  function list(start: Block[], extras?: (b: Block) => BlockExtras) {
    const seen = { items: start, focus: [] as (string | undefined)[], drawn: [] as string[] };
    const ui = () => <BlockList items={seen.items} extras={extras} onJump={vi.fn()} onFocus={id => seen.focus.push(id)}
      onChange={items => { seen.items = items; }} onType={(b, text) => { seen.items = seen.items.map(x => x === b ? { ...b, text } : x); }} />;
    const { rerender } = render(ui());
    return { seen, draw: (items = seen.items) => { seen.items = items; rerender(ui()); } };
  }
  const press = (i: number, name: string) => fireEvent.click(within(row(i)).getByRole('button', { name }));

  it('aren’t drawn again, unless what the surface adds to them changed', () => {
    const drawn: string[] = [];
    // Read once for each drawing of a row.
    const watched = (id: string, text: string) => Object.defineProperty(block(id, text), 'anchors', { get: () => { drawn.push(id); return undefined; }, enumerable: true });
    const a = watched('a', 'One.'), b = watched('b', 'Two.');
    const more: Record<string, BlockExtras> = { a: {}, b: {} };
    const { draw } = list([a, b], x => ({ ...more[x.id] }));
    drawn.length = 0;
    draw([a, watched('b', 'Two, longer.')]);
    expect(new Set(drawn)).toEqual(new Set(['b']));
    expect(field(1)).toHaveValue('Two, longer.');
    more.a = { state: 'draft', busy: true };
    draw();
    expect(row(0).dataset.state).toBe('draft');
    expect(field(0)).toHaveAttribute('readonly');
    more.a = {};
    draw();
    expect(row(0).dataset.state).toBeUndefined();
    expect(field(0)).not.toHaveAttribute('readonly');
  });

  it('act on the list as it is now, not as it was when they were drawn', () => {
    const [a, b, c] = [block('a', 'One.'), block('b', ''), block('c', 'Three.')];
    const { seen, draw } = list([a, b]);
    const ids = () => seen.items.map(x => x.id);
    draw([block('new', 'Before.'), a, b, c]);
    fireEvent.keyDown(field(1), { key: 'ArrowDown', altKey: true, shiftKey: true });
    expect(ids()).toEqual(['new', 'b', 'a', 'c']);
    draw();
    fireEvent.keyDown(field(1), { key: 'Backspace' });
    expect(ids()).toEqual(['new', 'a', 'c']);
    expect(seen.focus.at(-1)).toBe('new');
    draw();
    field(1).setSelectionRange(2, 2);
    fireEvent.keyDown(field(1), { key: 'Enter' });
    expect(seen.items.map(x => x.text)).toEqual(['Before.', 'On', 'e.', 'Three.']);
    draw();
    press(3, 'Delete block');
    expect(seen.items.map(x => x.text)).toEqual(['Before.', 'On', 'e.']);
  });

  it('have their tools in a long list too', () => {
    list(Array.from({ length: 80 }, (_, i) => block('k' + i, `Line ${i}`)));
    expect(within(row(79)).getByRole('button', { name: 'Delete block' })).toBeInTheDocument();
    expect(within(row(79)).getByRole('button', { name: 'Move block' })).toBeInTheDocument();
  });
});
