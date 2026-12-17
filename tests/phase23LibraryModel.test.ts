import { expect, it } from 'vitest';
import { budget } from './budget';
import { buildCards, filterCards, readingLog, sortCards } from '../src/core/library/libraryModel';
import { newReview } from '../src/core/vocab/fsrs';
import type { AnnotationRecord, LibraryCardModel, PdfDocumentMeta, ReadingSession, VocabEntry } from '../src/types';

const doc = (id: string, lastPage = 0): PdfDocumentMeta =>
  ({ id, name: id, lastPage, numPages: 100, size: 1, lastOpenedAt: 10 });
const session = (documentId: string, startedAt: number, activeSeconds: number): ReadingSession => ({
  id: String(startedAt), documentId, documentName: documentId, startedAt, endedAt: startedAt + activeSeconds * 1000,
  activeSeconds, pagesVisited: startedAt, annotationsCreated: 0, wordsSaved: [],
});
const note = (documentId: string, id: number): AnnotationRecord => ({
  id: String(id), documentId, kind: 'highlight', pageNumber: 1, color: 'amber', rects: [],
  createdAt: 1, updatedAt: 1, quote: 'text', comment: '',
});
const word = (documentId: string, id: number): VocabEntry => ({
  id: String(id), word: 'book', normalized: 'book', summaryZh: '', createdAt: 1, updatedAt: 1,
  contexts: [{ id: String(id), sentence: 'book', wordStart: 0, wordLength: 4, documentId, documentName: documentId,
    pageNumber: 1, addedAt: 1, source: 'saved' }],
  review: { ...newReview(), state: 'review', due: 10 },
});
const live = { id: 'live', name: 'Shelf', createdAt: 1, updatedAt: 1, order: 0 };
const empty = { sessions: [], vocab: [], annotations: [], cachedIds: [], collections: [] };
const ids = (cards: LibraryCardModel[]) => cards.map(c => c.meta.id).join('');

it('builds 200 cards from 10k annotations and 5k words in at most 30 ms', () => {
  const documents = Array.from({ length: 200 }, (_, i) => ({ ...doc(String(i)), collections: ['live'] }));
  const input = { documents, collections: [live], cachedIds: new Set(documents.map(d => d.id)),
    sessions: documents.map(d => session(d.id, 1, 60)),
    annotations: Array.from({ length: 10000 }, (_, i) => note(String(i % 200), i)),
    vocab: Array.from({ length: 5000 }, (_, i) => word(String(i % 200), i)) };
  const start = performance.now();
  const cards = buildCards(input);
  const elapsed = performance.now() - start;
  console.info('buildCards (200 documents)', elapsed.toFixed(2), 'ms');
  expect(elapsed).toBeLessThanOrEqual(budget(30));
  expect(cards).toHaveLength(200);
  expect(cards.every(c => c.notes === 50 && c.words === 25 && c.due === 25 && c.secondsOnDevice === 60)).toBe(true);
});

it('sums stored seconds, logs newest first and counts only primary, scheduled due words', () => {
  const sessions = [session('a', 1, 17), session('b', 2, 24), session('a', 3, 95)];
  const multiple = word('b', 1);
  multiple.contexts!.push({ ...word('a', 2).contexts![0], primary: true });
  const vocab = [multiple, { ...word('a', 3), review: undefined },
    { ...word('a', 4), contexts: undefined, contextSentence: 'a book', documentId: 'b' },
    { ...word('a', 5), review: { ...multiple.review!, due: 11 } }];
  const [a, b] = buildCards({ ...empty, documents: [doc('a'), doc('b')], sessions, vocab, now: 10 });
  expect(a).toMatchObject({ secondsOnDevice: 112, words: 3, due: 1, addedAt: 10 });
  expect(b).toMatchObject({ secondsOnDevice: 24, words: 1, due: 1 });
  expect(readingLog(sessions, 'a')).toEqual([{ startedAt: 3, activeSeconds: 95, pages: 3 },
    { startedAt: 1, activeSeconds: 17, pages: 1 }]);
});

it('applies R8, progress boundaries, live tabs and AND facets', () => {
  const cards = buildCards({ ...empty, documents: [
    { ...doc('a', 1), pinned: true, collections: ['live', 'gone'] }, doc('b', 97), doc('c', 98),
    { ...doc('d', 20), finishedAt: 0 }, doc('e', 50), doc('f', 0.9), doc('g', 120), { ...doc('h'), numPages: 0 },
    doc('i', 97.9),
  ], cachedIds: ['b', 'd'], sessions: [{ ...session('e', 1, 2), finishedDocument: true }],
  collections: { live, gone: { ...live, id: 'gone', removedAt: 0 } } });
  expect(cards[6].progress).toBe(1);
  expect(cards[7].progress).toBe(0);
  expect(ids(filterCards(cards, [], 'all'))).toBe('abcdefghi');
  expect(ids(filterCards(cards, [], 'pinned'))).toBe('a');
  expect(ids(filterCards(cards, [], 'live'))).toBe('a');
  expect(ids(filterCards(cards, [], 'gone'))).toBe('');
  expect(ids(filterCards(cards, ['in-progress'], 'all'))).toBe('abi');
  expect(ids(filterCards(cards, ['finished'], 'all'))).toBe('cdeg');
  expect(ids(filterCards(cards, ['not-here'], 'all'))).toBe('acefghi');
  expect(ids(filterCards(cards, new Set(['not-here', 'finished']), 'all'))).toBe('ceg');
  expect(ids(filterCards(cards, ['not-here', 'in-progress'], 'all'))).toBe('ai');
  expect(filterCards(cards, ['finished', 'in-progress'], 'all')).toEqual([]);
});

it('sorts all six ways with pins first, recency ties and numeric names without mutating', () => {
  const cards = buildCards({ ...empty, documents: [
    { ...doc('a', 20), name: 'Part 10', lastOpenedAt: 2, addedAt: 5 },
    { ...doc('b', 10), name: 'part 2', lastOpenedAt: 3, addedAt: 7 },
    { ...doc('c', 30), name: 'Part 9', lastOpenedAt: 1, addedAt: 6 },
    { ...doc('x'), pinned: true, pinnedAt: 2 }, { ...doc('y'), pinned: true, pinnedAt: 5 },
    { ...doc('z'), pinned: true, pinnedAt: 5, lastOpenedAt: 15 },
  ], sessions: [session('a', 1, 3), session('b', 2, 1), session('c', 3, 2)],
  vocab: [word('a', 1), word('c', 2)] });
  expect(ids(sortCards(cards, 'recent'))).toBe('zyxbac');
  expect(ids(sortCards(cards, 'progress'))).toBe('zyxcab');
  expect(ids(sortCards(cards, 'name'))).toBe('zyxbca');
  expect(ids(sortCards(cards, 'time'))).toBe('zyxacb');
  expect(ids(sortCards(cards, 'due'))).toBe('zyxacb');
  expect(ids(sortCards(cards, 'added'))).toBe('zyxbca');
  expect(ids(cards)).toBe('abcxyz');
});
