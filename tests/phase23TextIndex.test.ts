import { expect, it, vi } from 'vitest';
import {
  compressTexts, decode, decompressTexts, encode, pagesFor, pagesForPrefix, pageTokensFromText,
  saveIndexWithCap, termsWithPrefix,
} from '../src/core/search/textIndex';
import type { TextIndexRecord } from '../src/types/search';

it('round trips seeded random postings with duplicate terms and empty pages', () => {
  let seed = 23;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const words = ['ab', 'A', 'abc', '中文', '𠀀', 'z'];
  const pages = Array.from({ length: 600 }, () =>
    Array.from({ length: Math.floor(random() * 8) }, () => words[Math.floor(random() * words.length)]));
  const record = encode(pages);
  const all = decode(record);
  expect(record.vocabulary).toEqual(words.sort());
  for (const word of words) {
    const expected = pages.flatMap((terms, i) => terms.includes(word) ? [i + 1] : []);
    expect(all.get(word)).toEqual(expected);
    expect(pagesFor(record, word)).toEqual(expected);
  }
  expect(pagesFor(record, 'absent')).toEqual([]);
});

it('writes LEB128 byte lengths followed by one-based deltas and finds prefixes', () => {
  const record = encode(Array.from({ length: 130 }, (_, i) => i === 0 ? ['apple', 'ape'] : i === 129 ? ['apple', 'b'] : []));
  expect([...record.postings]).toEqual([1, 3, 2, 1, 1, 129, 1, 130, 1]);
  expect([...encode(Array(128).fill(['a'])).postings.slice(0, 2)]).toEqual([128, 1]);
  expect(termsWithPrefix(record.vocabulary, 'ap')).toEqual(['ape', 'apple']);
  expect(pagesForPrefix(record, 'ap')).toEqual([1, 130]);
  expect(pagesForPrefix(record, 'az')).toEqual([]);
});

it('indexes lemmas without counting them twice and clamps page lengths', () => {
  const page = pageTokensFromText('Smoothed 中文');
  expect(page).toEqual({ terms: ['smoothed', 'smooth', '中文'], length: 2 });
  expect(encode([page.terms], undefined, [page.length]).pageLengths[0]).toBe(2);
  expect(encode([Array(66000).fill('a')]).pageLengths[0]).toBe(65535);
});

it.each(['application/gzip', 'application/json'])('round trips %s texts', async type => {
  if (type === 'application/json') vi.stubGlobal('CompressionStream', undefined);
  try {
    const texts = ['“中文”', '', 'a\nb'];
    const blob = await compressTexts(texts);
    expect(blob.type).toBe(type);
    expect(await decompressTexts(blob)).toEqual(texts);
  } finally { vi.unstubAllGlobals(); }
});

it('persists the longest fitting prefix and distinguishes cap from other failures', async () => {
  const pageTexts = Array.from({ length: 32 }, (_, i) => String(i));
  const input = { documentId: 'a', pdfHash: 'a', builtAt: 1, pageTexts, pageTokens: pageTexts.map(t => [t]) };
  let stored: TextIndexRecord | undefined;
  const put = vi.fn(async (record: TextIndexRecord) => {
    if (record.pageLengths.length > 11) throw new RangeError('text-index-cap');
    stored = record;
  });
  expect(await saveIndexWithCap(input, put)).toBe(stored);
  expect(stored).toMatchObject({ pages: 32, partial: { indexedPages: 11 } });
  expect(await decompressTexts(stored!.texts)).toEqual(pageTexts.slice(0, 11));
  expect(stored!.vocabulary).toHaveLength(11);
  expect(put.mock.calls.length).toBeLessThanOrEqual(6);
  expect(await saveIndexWithCap(input, async () => { throw new RangeError('text-index-cap'); })).toBeUndefined();
  await expect(saveIndexWithCap(input, async () => { throw new RangeError('other'); })).rejects.toThrow('other');
});
