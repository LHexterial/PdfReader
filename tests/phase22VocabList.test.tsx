// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VocabPanel } from '../src/components/vocab/VocabPanel';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import { setMotionPreference } from '../src/utils/motion';
import type { PdfDocumentMeta, VocabContext, VocabEntry } from '../src/types';

const docMeta = { id: 'a', name: 'Study' } as PdfDocumentMeta;
const first: VocabContext = { id: '1', documentId: 'a', documentName: 'Study', pageNumber: 1,
  sentence: 'A desk.', wordStart: 2, wordLength: 4, source: 'saved', addedAt: 1, primary: true };
const other = { ...first, id: '2', primary: false, documentId: 'b', documentName: 'Book', pageNumber: 3 };
const entry: VocabEntry = { id: 'desk', word: 'desk', normalized: 'desk', createdAt: 1, updatedAt: 1,
  summaryZh: '桌', documentId: 'a', contexts: [first, other, { ...other, id: '3', documentId: undefined }] };
const actions = { makeMainContext: vi.fn(), removeContext: vi.fn(), addManualContext: vi.fn(), focus: vi.fn() };
const goToPage = vi.fn();
const openRecent = vi.fn(async () => true);
const copy = vi.fn(async (_text: string) => true);
const showToast = vi.fn();
let entries: VocabEntry[];
let owner: string;
let selection: string;
vi.mock('../src/store/useVocabStore', () => ({
  useVocabStore: () => ({ entries, ready: true }), useVocabActions: () => actions,
}));
vi.mock('../src/store/useHistoryStore', async importOriginal => ({
  ...await importOriginal<typeof import('../src/store/useHistoryStore')>(), useOptionalHistoryActions: () => ({ showToast }),
}));
vi.mock('../src/utils/clipboard', () => ({ copyToClipboard: (text: string) => copy(text) }));
vi.mock('../src/utils/readerDom', () => ({ getSelectionReader: () => ({ dataset: { windowId: owner } }) }));
vi.mock('../src/utils/selection', () => ({ readPdfSelection: () => selection
  ? { cleanedText: selection, pageNumber: 9, normalizedRects: [] } : undefined }));

function mount() {
  const reader = { state: { preferences: {}, tabs: [], activeWindowId: 'left', opened: { docMeta } },
    cachedRecentIds: new Set(['b']), recents: [{ id: 'b' }], goToPage, openRecent, setPreferences: vi.fn() };
  return render(<ReaderContext.Provider value={reader as unknown as ReaderStoreValue}>
    <VocabPanel document={docMeta} />
  </ReaderContext.Provider>);
}
async function expand() {
  await act(async () => { fireEvent.click(screen.getByText('Seen in 3 places')); await import('../src/components/vocab/ContextDetails'); });
}
const menu = () => fireEvent.click(screen.getAllByLabelText('More for this context')[1]);
let measure: () => void;
let intersect: (entries: Partial<IntersectionObserverEntry>[]) => void;
beforeEach(() => {
  entries = [entry];
  selection = '';
  owner = 'left';
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof intersect) { intersect = callback; }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  setMotionPreference('system');
});

it('discloses folios, marks the main context and jumps with a pulse only for linked documents', async () => {
  mount();
  expect(screen.getByLabelText('Show where you met desk')).toHaveAttribute('aria-expanded', 'false');
  await expand();
  const icon = document.querySelector('.context-toggle svg')!;
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  expect(icon.querySelector('title')).toBeNull();
  const main = screen.getByLabelText('Main context: Study, page 1');
  expect(main.querySelector('[data-ornament="context-primary"]')).toHaveAttribute('aria-hidden', 'true');
  const removed = screen.getByLabelText('Removed document, page 3');
  expect(removed).toHaveTextContent(/Removed document\s*· p\. 3/);
  expect(removed).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(removed);
  expect(goToPage).not.toHaveBeenCalled();
  fireEvent.click(main);
  expect(goToPage).toHaveBeenCalledWith(1, undefined, true);
  fireEvent.click(screen.getByLabelText('Book, page 3'));
  await waitFor(() => expect(goToPage).toHaveBeenCalledWith(3, undefined, true));
  expect(openRecent).toHaveBeenCalledWith({ id: 'b' }, { page: 3, rect: undefined });
});

it('disables linked folios when the document is unavailable locally', async () => {
  entries = [{ ...entry, contexts: [first, { ...other, documentId: 'missing' }, entry.contexts![2]] }];
  mount();
  await expand();
  const unavailable = screen.getByLabelText('Book, page 3');
  expect(unavailable).toHaveAttribute('aria-disabled', 'true');
  expect(unavailable).not.toHaveAttribute('title');
  fireEvent.click(unavailable);
  expect(openRecent).not.toHaveBeenCalled();
});

it('peeks on hover and focus after the shared delay', async () => {
  mount();
  await expand();
  vi.useFakeTimers();
  const chip = screen.getByLabelText('Book, page 3');
  fireEvent.mouseEnter(chip);
  act(() => vi.advanceTimersByTime(349));
  expect(screen.queryByRole('tooltip')).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole('tooltip').querySelector('mark')).toHaveTextContent('desk');
  fireEvent.mouseLeave(chip);
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.focus(chip);
  act(() => vi.advanceTimersByTime(350));
  expect(screen.getByRole('tooltip')).toHaveTextContent('A desk.');
});

it('makes main by right-click and copies with a toast from the button menu', async () => {
  setMotionPreference('reduced');
  mount();
  await expand();
  fireEvent.contextMenu(screen.getByLabelText('Book, page 3'));
  fireEvent.click(screen.getByText('Make main context'));
  expect(actions.makeMainContext).toHaveBeenCalledWith(entry, '2');
  menu();
  fireEvent.click(screen.getByText('Copy sentence'));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith({ key: 'vocab.sentenceCopied' }));
  expect(copy).toHaveBeenCalledWith(first.sentence);
});

it.each(['full', 'reduced'] as const)('removes with %s motion', async motion => {
  setMotionPreference(motion);
  mount();
  await expand();
  menu();
  fireEvent.click(screen.getByText('Remove'));
  if (motion === 'full') {
    expect(actions.removeContext).not.toHaveBeenCalled();
    fireEvent.animationEnd(document.querySelector('.context-chip[data-state="leaving"]')!);
  }
  expect(actions.removeContext).toHaveBeenCalledWith(entry, '2');
});

it('requires an active-window word or lemma and trims the selected sentence around it', async () => {
  mount();
  await expand();
  const add = screen.getByText('Add selected sentence');
  expect(add).toBeDisabled();
  selection = 'A desktop.';
  fireEvent(document, new Event('selectionchange'));
  expect(add).toBeDisabled();
  owner = 'right';
  selection = 'Many '.repeat(100) + 'desks.';
  fireEvent(document, new Event('selectionchange'));
  expect(add).toBeDisabled();
  owner = 'left';
  fireEvent(document, new Event('selectionchange'));
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  expect(actions.addManualContext).toHaveBeenCalledWith(entry, expect.stringMatching(/^….{1,399}desks\.$/),
    { documentId: 'a', pageNumber: 9, rects: [] });
  expect(actions.addManualContext.mock.calls[0][1].length).toBeLessThanOrEqual(400);
});

function alpha(count = 30, coarse = false) {
  entries = Array.from({ length: count }, (_, i) => ({ ...entry, id: String(i), contexts: [],
    word: i === 0 ? '中文' : i === 1 ? 'mouse' : 'apple' + i }));
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }));
  const { container } = mount();
  fireEvent.change(screen.getByLabelText('Sort vocabulary'), { target: { value: 'alpha' } });
  const list = container.querySelector<HTMLElement>('.vocab-viewport')!;
  const panel = container.querySelector('.study-panel')!;
  function resize(width: number, height: number, total = 3000) {
    Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: width });
    Object.defineProperties(list, { clientHeight: { configurable: true, value: height },
      scrollHeight: { configurable: true, value: total } });
    act(measure);
  }
  resize(280, 623);
  return { list, resize };
}

it('groups A–Z before #, follows headings and jumps from cuts and list keys only', () => {
  const { list, resize } = alpha(120);
  expect([...list.querySelectorAll('h2')].map(node => node.textContent)).toEqual(['A', 'M', '#']);
  const nav = screen.getByLabelText('Jump to letter');
  expect(nav.querySelectorAll('button')).toHaveLength(8);
  expect(within(nav).getByLabelText('D to F')).toBeDisabled();
  const m = within(nav).getByLabelText('M to O');
  const heading = list.querySelector<HTMLElement>('[data-letter="M"]')!;
  heading.scrollIntoView = vi.fn();
  fireEvent.click(m);
  fireEvent.keyDown(list, { key: 'm' });
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'm' });
  expect(heading.scrollIntoView).toHaveBeenCalledTimes(2);
  act(() => intersect([{ target: heading.firstElementChild!, isIntersecting: true }]));
  expect(m).toHaveAttribute('aria-current', 'true');
  fireEvent.keyDown(list, { key: 'n' });
  expect(heading.scrollIntoView).toHaveBeenCalledTimes(3);
  resize(280, 831);
  expect(nav.querySelectorAll('button')).toHaveLength(8);
  resize(280, 832);
  expect(nav.querySelectorAll('button')).toHaveLength(26);
  resize(260, 624);
  expect(screen.queryByLabelText('Jump to letter')).toBeNull();
  resize(280, 624, 624);
  expect(screen.queryByLabelText('Jump to letter')).toBeNull();
});

it('keeps the alpha viewport but hides cuts below 30 words', () => {
  expect(alpha(29).list).toBeInTheDocument();
  expect(screen.queryByLabelText('Jump to letter')).toBeNull();
});

it('uses groups on tall coarse displays', () => {
  alpha(30, true).resize(320, 900);
  expect(screen.getByLabelText('Jump to letter').querySelectorAll('button')).toHaveLength(8);
});
