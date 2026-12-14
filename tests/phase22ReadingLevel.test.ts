import { expect, it, vi } from 'vitest';
import { computeReadingLevel, isStale, samplePages, scanReadingLevel, STOP_WORDS, wordsToKnowFirst } from '../src/core/vocab/readingLevel';
import { loadWordTiers } from '../src/core/vocab/wordTiers';
import type { PageTextModel } from '../src/types';
import { readerIdle } from '../src/core/pdf/paragraphCache';

vi.mock('../src/core/pdf/paragraphCache', () => ({ readerIdle: vi.fn(async () => {}) }));

const tiers = await loadWordTiers();
const options = { known: new Set(['adroit']), tiers, comfortableFrom: 95, easyFrom: 98 };
const signal = new AbortController().signal;
const page = (...words: string[]) => ({
  pageNumber: 1, paragraphs: [{ tokens: words.map(normalized => ({ normalized })) }],
} as PageTextModel);
const repeat = (word: string, n: number) => Array<string>(n).fill(word);

it('counts Latin occurrences including unlisted words and excludes stop words and numbers', async () => {
  expect(STOP_WORDS.size).toBeLessThanOrEqual(200);
  const result = await computeReadingLevel([page('the', '123', '中文', 'ability', 'book', 'adroit', 'adroit', 'zzqxx', 'robust')], options, signal);
  expect(result).toMatchObject({ coverage: 4 / 6, recognised: 6, tier: 'cet4', knownVersion: 1, hardWords: [] });
  expect((await computeReadingLevel([], options, signal)).coverage).toBe(0);
});

it('includes exact band boundaries and suppresses hard words below 300', async () => {
  for (const [n, band] of [[294, 'easy'], [293, 'comfortable'], [285, 'comfortable'], [284, 'demanding']] as const) {
    const result = await computeReadingLevel([page(...repeat('book', n), ...repeat('hypotheses', 300 - n))], options, signal);
    expect(result).toMatchObject({ band, coverage: n / 300, hardWords: ['hypothesis'] });
  }
  expect((await computeReadingLevel([page(...repeat('robust', 299))], options, signal)).hardWords).toEqual([]);
});

it('orders by count, then hardest rank, then spelling and limits to twenty', async () => {
  const result = await computeReadingLevel([page(...repeat('book', 290), 'robust', 'robust', 'robust',
    'ubiquitous', 'spurious', 'obsolete', 'adroit', 'acoustic', 'ability', 'hypothesis')], options, signal);
  expect(result.hardWords).toEqual(['robust', 'acoustic', 'spurious', 'ubiquitous', 'obsolete', 'hypothesis']);
  const counts = new Map(Array.from({ length: 25 }, (_, i) => [String(i), i + 1] as const));
  expect(wordsToKnowFirst(counts, { ...options, tiers: { ...tiers, above: () => true } })).toHaveLength(20);
});

it('tracks thresholds by identity and uses strictly more than two percent', async () => {
  const known = new Set(repeat('word', 100).map((w, i) => w + i));
  const result = await computeReadingLevel([], { ...options, known }, signal);
  const current = { ...options, knownVersion: 102 };
  expect(isStale(result, current)).toBe(false);
  expect(isStale(result, { ...current, knownVersion: 97 })).toBe(true);
  expect(isStale(result, { ...current, tier: 'ielts' })).toBe(true);
  expect(isStale(result, { ...current, comfortableFrom: 96 })).toBe(true);
  expect(isStale(result, { ...current, easyFrom: 99 })).toBe(true);
  expect(isStale({ ...result }, current)).toBe(true);
  const empty = await computeReadingLevel([], { ...options, known: new Set() }, signal);
  expect(isStale(empty, { ...current, knownVersion: 0 })).toBe(false);
  expect(isStale(empty, { ...current, knownVersion: 1 })).toBe(true);
});

it('scans all pages through 300 then sixty evenly spaced pages including endpoints', async () => {
  expect(samplePages(300)).toEqual({ pages: Array.from({ length: 300 }, (_, i) => i + 1), sampled: false });
  const load = vi.fn(async (_number: number, _signal: AbortSignal) => page('book'));
  const result = await scanReadingLevel({ numPages: 591, load }, options, signal);
  expect(load.mock.calls).toEqual(Array.from({ length: 60 }, (_, i) => [1 + i * 10, signal]));
  expect(result).toMatchObject({ sampled: true, recognised: 60 });
  expect(isStale(result, { ...options, knownVersion: 1 })).toBe(false);
  expect(vi.mocked(readerIdle).mock.calls.length).toBeGreaterThanOrEqual(60);
});

it('stops after cancellation during load', async () => {
  const controller = new AbortController();
  const load = vi.fn(async () => { controller.abort(); return page('book'); });
  await expect(scanReadingLevel({ numPages: 9, load }, options, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(load).toHaveBeenCalledTimes(1);
});
