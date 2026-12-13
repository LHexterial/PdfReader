// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { replayFirstSteps } from '../src/components/layout/firstStepsState';
import {
  closeReviewDeck, getReviewDeckOpen, getReviewDeckOptions, openReviewDeck, subscribeReviewDeck,
} from '../src/components/vocab/reviewDeckState';
import { DEFAULT_VOCABULARY, resolveVocabulary } from '../src/core/vocab/vocabularyPreferences';
import { useOnceHint } from '../src/store/onceHints';
import {
  announceKnown, emitSavedGlossSeen, getTermPeekHandler, getWordMarkInputs, registerTermPeekHandler,
  setDocumentTerms, setKnownSource, setTierSource, subscribeKnownAnnouncements, subscribeSavedGlossSeen,
  subscribeWordMarkInputs,
} from '../src/store/wordMarkSources';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('defaults to quiet glosses and clamps thresholds, flags and tier', () => {
  expect(resolveVocabulary()).toEqual({
    clozeTyping: false, suggestGlosses: false, matureAsKnown: true, showReadingLevel: true,
    comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
  });
  expect(resolveVocabulary({ comfortableFrom: 100, easyFrom: 20 })).toMatchObject({ comfortableFrom: 99, easyFrom: 100 });
  expect(resolveVocabulary({ comfortableFrom: 0, easyFrom: 0 })).toMatchObject({ comfortableFrom: 90, easyFrom: 95 });
  expect(resolveVocabulary({ comfortableFrom: 96, easyFrom: 95 }).easyFrom).toBe(97);
  expect(resolveVocabulary({ easyFrom: 120 }).easyFrom).toBe(100);
  expect(resolveVocabulary({ glossTier: 'ielts', matureAsKnown: false })).toEqual({
    ...DEFAULT_VOCABULARY, glossTier: 'ielts', matureAsKnown: false,
  });
  expect(resolveVocabulary({ glossTier: 'unknown' as never, comfortableFrom: NaN, easyFrom: Infinity,
    clozeTyping: 1 as never })).toEqual(DEFAULT_VOCABULARY);
});

function fail(): never { throw new Error('Subscriber failed'); }

it('keeps stable per-document snapshots and publishes each input revision synchronously', () => {
  const before = getWordMarkInputs('one');
  const unsubscribe = subscribeWordMarkInputs(fail);
  const versions: number[] = [];
  const stop = subscribeWordMarkInputs(() => versions.push(getWordMarkInputs('one').version));
  const known = new Set(['term']);
  const tier = { level: 'gre' as const, above: () => false, meaning: () => undefined };
  const terms = [{ id: 'a', term: 'LLM', tokens: ['LLM'], caseSensitive: true }];
  setDocumentTerms('one', terms);
  setKnownSource(known);
  setTierSource(tier);
  const current = getWordMarkInputs('one');
  expect(current).toEqual({ known, tier, terms, version: before.version + 3 });
  expect(getWordMarkInputs('one')).toBe(current);
  expect(getWordMarkInputs('two').terms).toEqual([]);
  setDocumentTerms('one', []);
  expect(getWordMarkInputs('one')).toBe(getWordMarkInputs('two'));
  stop();
  unsubscribe();
  setTierSource(undefined);
  setKnownSource(new Set());
  expect(versions).toEqual([1, 2, 3, 4].map((i) => before.version + i));
});

it('isolates event listeners, unsubscribes and replaces the peek handler', () => {
  const known = vi.fn();
  const seen = vi.fn();
  const stops = [subscribeKnownAnnouncements(fail), subscribeSavedGlossSeen(fail),
    subscribeKnownAnnouncements(known), subscribeSavedGlossSeen(seen)];
  const event = { normalized: 'term', documentId: 'doc', pageNumber: 1, sentence: 'Term.', wordStart: 0, wordLength: 4, rects: [] };
  const version = getWordMarkInputs('doc').version;
  announceKnown({ lemma: 'term' });
  expect(known).toHaveBeenCalledWith({ lemma: 'term' });
  emitSavedGlossSeen(event);
  expect(seen).toHaveBeenCalledWith(event);
  stops.forEach((stop) => stop());
  announceKnown({ lemma: 'term' });
  emitSavedGlossSeen(event);
  expect(known).toHaveBeenCalledOnce();
  expect(seen).toHaveBeenCalledOnce();
  expect(getWordMarkInputs('doc').version).toBe(version);
  const handler = { open: vi.fn(), close: vi.fn() };
  registerTermPeekHandler(handler);
  expect(getTermPeekHandler()).toBe(handler);
  registerTermPeekHandler();
  expect(getTermPeekHandler()).toBeUndefined();
});

it('opens preview and returns to ordinary review on a no-argument open', () => {
  const notify = vi.fn();
  const stop = subscribeReviewDeck(notify);
  const options = { mode: 'preview' as const, documentId: 'doc', lemmas: ['term'] };
  openReviewDeck(options);
  expect(getReviewDeckOpen()).toBe(true);
  expect(getReviewDeckOptions()).toEqual(options);
  openReviewDeck();
  expect(notify).toHaveBeenCalledOnce();
  closeReviewDeck();
  openReviewDeck();
  expect(getReviewDeckOptions()).toEqual({ mode: 'review' });
  closeReviewDeck();
  stop();
});

it('spends hints independently and resets mounted hints on First steps replay', () => {
  const { result } = renderHook(() => [useOnceHint('cloze'), useOnceHint('term-peek')]);
  expect(result.current.map((hint) => hint.show)).toEqual([true, true]);
  act(() => result.current[0].spend());
  expect(result.current.map((hint) => hint.show)).toEqual([false, true]);
  act(() => result.current[1].spend());
  expect(localStorage.getItem('lexipdf:hint:cloze')).toBe('done');
  expect(localStorage.getItem('lexipdf:hint:term-peek')).toBe('done');
  act(replayFirstSteps);
  expect(result.current.map((hint) => hint.show)).toEqual([true, true]);
});

it('treats unavailable hint storage as spent on read and write', () => {
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
  const { result, rerender } = renderHook(() => useOnceHint('cloze'));
  expect(result.current.show).toBe(false);
  read.mockRestore();
  rerender();
  expect(result.current.show).toBe(true);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
  act(() => result.current.spend());
  expect(result.current.show).toBe(false);
  act(replayFirstSteps);
});

const loaded = vi.hoisted(() => vi.fn());
vi.mock('../src/components/learning/VocabularyRuntime', () => {
  loaded('vocabulary');
  return { default: () => null };
});
vi.mock('../src/components/learning/GlossaryRuntime', () => {
  loaded('glossary');
  return { default: () => null };
});

it('loads both background runtimes only after the shell idle callback', async () => {
  const idle: Array<() => void> = [];
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn));
  vi.stubGlobal('cancelIdleCallback', vi.fn());
  render(createElement(App));
  expect(loaded).not.toHaveBeenCalled();
  await act(async () => { idle.forEach((fn) => fn()); });
  await waitFor(() => expect(loaded).toHaveBeenCalledTimes(2));
  expect(loaded).toHaveBeenCalledWith('vocabulary');
  expect(loaded).toHaveBeenCalledWith('glossary');
});
