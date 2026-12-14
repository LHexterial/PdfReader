// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { knownWordsStorage } from '../src/core/storage/db';
import { effectiveKnown, formatKnownList, parseKnownList } from '../src/core/vocab/knownWords';
import { loadWordTiers } from '../src/core/vocab/wordTiers';
import { createHistoryStore } from '../src/store/useHistoryStore';
import * as store from '../src/store/useKnownWords';
import { getWordMarkInputs } from '../src/store/wordMarkSources';
import type { VocabEntry } from '../src/types';

const entries = [
  { normalized: 'books', lemma: 'book', review: { stability: 90 } },
  { normalized: 'quick', review: { stability: 89.99 } },
  { normalized: 'slow', review: { stability: 91 } },
] as VocabEntry[];
const records = {
  word: { lemma: 'word', source: 'reader', at: 1 },
  apple: { lemma: 'apple', source: 'import', at: 2 },
  gone: { lemma: 'gone', source: 'reader', at: 3, removedAt: 4 },
} as const;
const known = () => getWordMarkInputs('pdf').known;

beforeEach(async () => {
  store.setKnownVocabulary([], true);
  await knownWordsStorage.put(records);
  await store.loadKnownWords(true);
  const history = createHistoryStore();
  const detach = store.attachKnownHistory(history);
  return () => { detach(); history.dispose(); };
});

it('reads TXT and multiline CSV, deduplicating recognised rows after lemmatisation', async () => {
  const text = '\uFEFF # comment\r\n\n"Hypotheses","a, ""quote""\nbook"\nHypothesis\n123\n中文\n@\na\n' + 'x'.repeat(49);
  expect(parseKnownList(text, await loadWordTiers())).toEqual({ lemmas: ['hypothesis'], recognised: 2, skipped: 5 });
  expect(parseKnownList("DON’T\rwell-known\n,missing\n\n")).toEqual({ lemmas: ["don't", 'well-known'], recognised: 2, skipped: 1 });
});

it('unions mature cards at 90 days and exports only active records', () => {
  expect(effectiveKnown(Object.values(records), entries, true)).toEqual(new Set(['apple', 'word', 'book', 'slow']));
  expect(formatKnownList(Object.values(records))).toBe('apple\nword\n');
  store.setKnownVocabulary(entries, true);
  expect(store.knownVersion()).toBe(4);
  expect(known().has('book')).toBe(true);
  store.setKnownVocabulary(entries, false);
  expect(known()).toEqual(new Set(['apple', 'word']));
});

it('queues imports and writes sync tombstones, undo and redo in document history', async () => {
  const history = createHistoryStore();
  const detach = store.attachKnownHistory(history);
  history.setActiveDocument('pdf');
  const mark = store.markKnown('gone');
  expect(await store.importLemmas(['gone', 'word', 'new', 'new', '123'])).toBe(1);
  await mark;
  expect(history.getSnapshot().toast?.key).toBe('gloss.markedKnown');
  expect(history.getSnapshot().toast?.action).toBeDefined();
  await history.undo();
  const removed = (await knownWordsStorage.get()).gone;
  expect(removed.removedAt).toBeGreaterThan(removed.at);
  expect(known().has('new')).toBe(true);
  await history.redo();
  expect((await knownWordsStorage.get()).gone.at).toBeGreaterThan(removed.removedAt!);
  await store.markUnknown('word');
  expect(history.getSnapshot().toast?.key).toBe('gloss.markedUnknown');
  await history.undo();
  await store.clearAll();
  expect(history.getSnapshot().undoLabel?.key).toBe('history.actionClearKnown');
  expect(store.knownVersion()).toBe(0);
  await history.undo();
  expect(store.exportText()).toBe('apple\ngone\nnew\nword\n');
  detach();
  history.dispose();
});

it('offers desk undo for marks and clear without a document', async () => {
  const history = createHistoryStore();
  const detach = store.attachKnownHistory(history);
  await store.markKnown('desk');
  history.getSnapshot().toast!.action!.onAction();
  await store.loadKnownWords();
  expect(known().has('desk')).toBe(false);
  await store.clearAll();
  expect(history.getSnapshot().toast?.key).toBe('known.cleared');
  history.getSnapshot().toast!.action!.onAction();
  await store.loadKnownWords();
  expect(store.exportText()).toBe('apple\nword\n');
  expect(history.getSnapshot().canUndo).toBe(false);
  detach();
  history.dispose();
});

it('publishes only successful writes and recovers the queue', async () => {
  vi.spyOn(knownWordsStorage, 'put').mockRejectedValueOnce(Error('write'));
  await expect(store.clearAll()).rejects.toThrow('write');
  expect(store.knownVersion()).toBe(2);
  await store.markUnknown('apple');
  expect(store.knownVersion()).toBe(1);
  vi.restoreAllMocks();
});
