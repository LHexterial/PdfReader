// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ReviewDeck from '../src/components/vocab/ReviewDeck';
import { closeReviewDeck, openReviewDeck } from '../src/components/vocab/reviewDeckState';
import { getDatabase, knownWordsStorage, vocabStorage } from '../src/core/storage/db';
import { customDictionary } from '../src/core/translation/customDict';
import { newReview } from '../src/core/vocab/fsrs';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import { VocabProvider } from '../src/store/useVocabStore';
import { setMotionPreference } from '../src/utils/motion';

const sentence = 'The first result held across five seeds.';
const rect = { x: .1, y: .2, width: .7, height: .1 };
vi.mock('../src/core/pdf/pageText', () => ({
  peekPageText: (_doc: unknown, _instance: number, page: number) => page === 1 ? undefined : {
    paragraphs: [{ text: page === 2 ? sentence : 'Another result.', rect, sentences: [{ start: 0, end: sentence.length }],
      tokens: [{ sentence: 0, lemmas: ['result'] }] }],
  },
}));
const close = vi.fn();
const fetchSpy = vi.fn(() => { throw new Error('unexpected network request'); });
const press = (key: string) => fireEvent.keyDown(screen.getByRole('dialog'), { key });

function mount(lemmas: string[]) {
  openReviewDeck({ mode: 'preview', documentId: 'paper', lemmas });
  const reader = { recents: [], state: { preferences: {}, tabs: [], opened: {
    docMeta: { id: 'paper', name: 'Paper' }, instance: 1, pdfDoc: { numPages: 3 },
  } } };
  return render(<ReaderContext.Provider value={reader as unknown as ReaderStoreValue}>
    <VocabProvider><ReviewDeck onClose={close} /></VocabProvider>
  </ReaderContext.Provider>);
}

beforeEach(async () => {
  await (await getDatabase()).clear('vocab');
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  cleanup();
  closeReviewDeck();
  setMotionPreference('system');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('filters local meanings, saves the first sentence and marks known without changing FSRS or fetching', async () => {
  const review = { ...newReview(), state: 'review' as const, reps: 5 };
  await vocabStorage.save({ id: 'a', word: 'ability', normalized: 'ability', createdAt: 1, updatedAt: 1, summaryZh: '能力', review });
  vi.spyOn(customDictionary, 'lookup').mockImplementation(async ([word]) =>
    word === 'result' ? { word, zh: 'custom result' } : undefined);
  const deck = mount(['result', 'zxqmissing', 'ability', 'abandonment']);
  expect(await screen.findByText('3 words in Paper that may be new to you')).toBeVisible();
  expect(document.querySelector('[data-ornament="spot-words-first"]')).toHaveAttribute('data-still');
  press(' ');
  expect(screen.getByText('custom result')).toBeVisible();
  expect(screen.getByText(sentence)).toBeVisible();
  expect(document.querySelector('.preview-card')).toHaveAttribute('data-state', 'entering');
  expect(document.querySelector('.review-grades')).toBeNull();
  press('s');
  expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled());
  const saved = (await vocabStorage.list()).find(e => e.word === 'result');
  expect(saved?.contexts?.[0]).toMatchObject({ source: 'saved', sentence, documentId: 'paper', documentName: 'Paper',
    pageNumber: 2, wordStart: 10, wordLength: 6, rects: [rect] });
  expect(saved?.review).toBeUndefined();
  press('ArrowRight');
  expect(screen.getByText('能力')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
  expect(document.querySelector('.review-sentence')).toBeNull();
  press('K');
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'I know this' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled();
  });
  expect((await knownWordsStorage.get()).ability.source).toBe('reader');
  press(' ');
  expect(screen.getByText('Short meaning from the word list')).toBeVisible();
  press(' ');
  expect(screen.getByText('You saved 1 and marked 1 as known')).toBeVisible();
  expect(document.querySelector('[data-ornament="words-first"]')).not.toHaveAttribute('data-still');
  expect((await vocabStorage.get('a'))?.review).toEqual(review);
  fireEvent.click(screen.getByRole('button', { name: 'Back to the document' }));
  expect(close).toHaveBeenCalledOnce();
  deck.unmount();
  closeReviewDeck();
  mount(['ability']);
  await screen.findByText('1 word in Paper that may be new to you');
  press(' ');
  press(' ');
  expect(document.querySelector('[data-ornament="words-first"]')).toHaveAttribute('data-still');
});

it('shows finished art under reduced motion', async () => {
  setMotionPreference('reduced');
  mount(['robust']);
  fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(document.querySelector('[data-ornament="words-first"]')).toHaveAttribute('data-still');
});

it('shows the empty state when no local meaning exists', async () => {
  mount(['zxqmissing']);
  expect(await screen.findByText('No unfamiliar words found in this document')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
});

it('leaves Space on Save word to the focused button without advancing', async () => {
  mount(['robust']);
  fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
  const save = screen.getByRole('button', { name: 'Save word' });
  save.focus();
  expect(fireEvent.keyDown(save, { key: ' ' })).toBe(true);
  fireEvent.keyUp(save, { key: ' ' });
  fireEvent.click(save); // jsdom does not synthesize a button click on keyup.
  expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
  expect(screen.getByText('robust')).toBeVisible();
});
