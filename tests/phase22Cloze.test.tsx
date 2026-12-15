// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ReviewDeck from '../src/components/vocab/ReviewDeck';
import { chooseFace, suggestedGrade } from '../src/components/vocab/clozeFace';
import { clozeRotationStorage } from '../src/core/storage/db';
import { newReview } from '../src/core/vocab/fsrs';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { VocabContext, VocabEntry } from '../src/types';
import { setMotionPreference } from '../src/utils/motion';

const rect = { x: .2, y: .3, width: .1, height: .05 };
const first: VocabContext = {
  id: 'first', sentence: 'The result holds across all five seeds.', wordStart: 4, wordLength: 6,
  documentName: 'Paper', documentId: 'doc', pageNumber: 3, rects: [rect], addedAt: 1, source: 'saved', primary: true,
};
const second = { ...first, id: 'second', sentence: 'One result was reported in the appendix.',
  documentName: 'Other', documentId: 'other', pageNumber: 7, primary: false };
const review = { ...newReview(), state: 'review' as const, reps: 1, stability: 7, difficulty: 5 };
const entry: VocabEntry = { word: 'result', id: 'word', normalized: 'result', createdAt: 1, updatedAt: 1,
  summaryZh: '结果', review, contexts: [first, second] };
const setReview = vi.fn();
const goToPage = vi.fn();
const openRecent = vi.fn(async () => true);
const close = vi.fn();
vi.mock('../src/store/useVocabStore', () => ({
  useVocabStore: () => ({ entries: [entry] }),
  useVocabActions: () => ({ setReview, focus: vi.fn() }),
}));

function mount(typing = false) {
  const reader = { state: { preferences: { vocabulary: { clozeTyping: typing } }, tabs: [], opened: { docMeta: { id: 'doc' } } },
    cachedRecentIds: new Set(['other']), recents: [{ id: 'other' }], goToPage, openRecent };
  return render(<ReaderContext.Provider value={reader as unknown as ReaderStoreValue}>
    <ReviewDeck onClose={close} />
  </ReaderContext.Provider>);
}
const press = (key: string) => fireEvent.keyDown(screen.getByRole('dialog'), { key });
const blank = () => screen.findByRole('img', { name: 'Blank, 6 letters, starts with r' });

beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  await clozeRotationStorage.put({});
  localStorage.clear();
  entry.contexts = [first, second];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  setMotionPreference('system');
});

it('uses two mature faces in three, skipping short and unlocated contexts', () => {
  for (const state of ['new', 'learning', 'review', 'relearning'] as const) {
    const faces = [1, 2, 3].map(reps => chooseFace({ ...entry, review: { ...review, state, reps } }, {}).face);
    expect(faces).toEqual(state === 'new' || state === 'learning'
      ? ['meaning', 'meaning', 'meaning'] : ['cloze', 'cloze', 'meaning']);
  }
  expect(chooseFace({ ...entry, contexts: [{ ...first, sentence: 'The result matters.' },
    { ...second, wordStart: -1 }] }, {}).face).toBe('meaning');
  expect(chooseFace(entry, { word: 'first' })).toEqual({ face: 'cloze', context: second });
});

it('reserves the hidden word, reveals without grading and rotates only after grading across sessions', async () => {
  const deck = mount();
  const gap = await blank();
  expect(gap.querySelector('.cloze-fill')).toHaveTextContent('result');
  expect(screen.getByText(/A sentence you met/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Pronounce/ })).toBeNull();
  press(' ');
  expect(gap).toHaveAttribute('data-revealed');
  expect(gap).not.toHaveAttribute('aria-label');
  expect(gap).not.toHaveAttribute('role');
  expect(await clozeRotationStorage.get()).toEqual({});
  expect(localStorage.getItem('lexipdf:hint:cloze')).toBeNull();
  press('4');
  await waitFor(async () => expect(await clozeRotationStorage.get()).toEqual({ word: 'first' }));
  expect(setReview).toHaveBeenCalledOnce();
  deck.unmount();
  mount();
  expect((await blank()).parentElement).toHaveTextContent('appendix');
  expect(screen.queryByText(/A sentence you met/)).toBeNull();
});

it('switches on C before reveal and jumps to the selected cached document with a marker', async () => {
  mount();
  await blank();
  press('c');
  expect((await blank()).parentElement).toHaveAttribute('data-state', 'entering');
  press(' ');
  press('c');
  press('J');
  expect(close).toHaveBeenCalledOnce();
  expect(openRecent).toHaveBeenCalledWith({ id: 'other' }, { page: 7, rect });
  await waitFor(() => expect(goToPage).toHaveBeenCalledWith(7, rect, true));
});

it.each(['system', 'reduced'] as const)('swaps immediately with %s reduced motion and leaves an unlinked folio inert', async mode => {
  vi.stubGlobal('matchMedia', () => ({ matches: mode === 'system' }));
  setMotionPreference(mode);
  entry.contexts = [first, { ...second, documentId: undefined }];
  mount();
  await blank();
  press('j');
  expect(goToPage).toHaveBeenCalledWith(3, rect, true);
  close.mockClear();
  press('C');
  expect((await blank()).parentElement).not.toHaveAttribute('data-state');
  expect(screen.getByText(/Other ·/).closest('button')).toBeNull();
  press('j');
  expect(close).not.toHaveBeenCalled();
});

it('persists the selected context and lets the reader override a verdict and undo the grade', async () => {
  mount(true);
  await screen.findByRole('textbox');
  fireEvent.click(screen.getByRole('button', { name: 'Another sentence' }));
  const field = screen.getByRole('textbox');
  fireEvent.change(field, { target: { value: 'reason' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(document.querySelector('.cloze-verdict')).toHaveAttribute('data-grade', '1');
  press('4');
  await waitFor(async () => expect(await clozeRotationStorage.get()).toEqual({ word: 'second' }));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'z', ctrlKey: true });
  expect(setReview).toHaveBeenLastCalledWith(entry, review);
  expect(document.querySelector('.cloze-gap[data-revealed]')?.parentElement).toHaveTextContent('appendix');
});

it.each([['result', 3], ['Result', 3], ['results', 3], ['resukt', 2], ['resul', 2],
  ['resulxt', 2], ['reason', 1], ['', undefined]] as const)('checks "%s" without auto-grading', async (typed, grade) => {
  mount(true);
  const input = await screen.findByRole('textbox', { name: /Type the missing word/ });
  expect(fireEvent.keyDown(input, { key: ' ' })).toBe(true);
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: typed } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(document.querySelector('.cloze-gap[data-revealed]')).toBeTruthy();
  expect(document.querySelector('.cloze-verdict')?.getAttribute('data-grade')).toBe(grade?.toString());
  if (grade) expect(screen.getByRole('status')).toHaveTextContent(['', 'Not this time. Suggested grade: Again',
    'Close. Suggested grade: Hard', 'Right. Suggested grade: Good'][grade]);
  else expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(setReview).not.toHaveBeenCalled();
  expect(suggestedGrade('data', 'dta')).toBe(1);
});

it.each(['click', ' ', 'Enter'])('checks the active field when revealing via %j outside it', async key => {
  mount(true);
  const input = await screen.findByRole('textbox');
  fireEvent.change(input, { target: { value: 'result' } });
  const show = screen.getByRole('button', { name: /Show answer/ });
  show.focus();
  if (key === 'click') fireEvent.click(show);
  else fireEvent.keyDown(show, { key });
  expect(document.querySelector('.cloze-verdict')).toHaveAttribute('data-grade', '3');
});

it('leaves Another sentence to native activation and clears the previous answer', async () => {
  mount(true);
  const input = await screen.findByRole('textbox');
  const icon = document.querySelector('.cloze-icon svg')!;
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  expect(icon.querySelector('title')).toBeNull();
  fireEvent.change(input, { target: { value: 'result' } });
  const next = screen.getByRole('button', { name: 'Another sentence' });
  next.focus();
  expect(fireEvent.keyDown(next, { key: ' ' })).toBe(true);
  expect(document.querySelector('.cloze-gap[data-revealed]')).toBeNull();
  fireEvent.click(next);
  expect(screen.getByRole('textbox')).toHaveValue('');
  press(' ');
  expect(document.querySelector('.cloze-verdict')).toBeNull();
});

it.each([' ', 'Enter'])('respects Close on the meaning face for %j', async key => {
  entry.contexts = [];
  mount();
  const button = screen.getByRole('button', { name: /Close/ });
  button.focus();
  expect(fireEvent.keyDown(button, { key })).toBe(true);
  expect(screen.getByRole('button', { name: /Show answer/ })).toBeVisible();
  fireEvent.click(button);
  expect(close).toHaveBeenCalledOnce();
});
