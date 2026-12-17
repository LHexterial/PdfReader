import { expect, it, vi } from 'vitest';
import { budget } from './budget';
import { buildIndex, pageTokensFromText } from '../src/core/search/textIndex';
import { createFullTextEngine, reportIndexerState } from '../src/core/search/textIndexClient';
import type { TextIndexRecord } from '../src/types/search';

async function fixture(docs: string[][], onCandidates?: () => void) {
  const records = new Map<string, TextIndexRecord>();
  await Promise.all(docs.map(async (pages, i) => {
    const tokens = pages.map(pageTokensFromText);
    const record = await buildIndex(tokens.map(t => t.terms), pages, tokens.map(t => t.length));
    records.set(String(i), {
      documentId: String(i), pdfHash: String(i), algorithm: 1, builtAt: i, pages: pages.length, ...record,
    });
  }));
  const get = vi.fn(async (id: string) => records.get(id));
  const storage = { get, ids: async () => docs.map((_, i) => String(i)) };
  return { engine: createFullTextEngine({ storage, onCandidates }), get };
}

it('verifies contiguous phrases, Han runs, lemmas and the trailing prefix on 200 documents', async () => {
  let candidates = 0;
  const docs = Array.from({ length: 200 }, (_, i) => [
    '中文论文 两个字 label smoothing calibration ' + i,
    'label and smoothing 两个 分开 个字',
    'smoothed',
  ]);
  const { engine } = await fixture(docs, () => { candidates = performance.now(); });
  const start = performance.now();
  const result = await engine.search('"label smoothing"', 20);
  const elapsed = performance.now() - candidates;
  console.info('200 docs / 600 pages (ms)', { candidates: candidates - start, snippets: elapsed });
  expect(candidates - start).toBeLessThanOrEqual(budget(60));
  expect(elapsed).toBeLessThanOrEqual(budget(40));
  expect(result.hits).toHaveLength(20);
  expect(result.documents).toBe(result.total);
  for (const hit of result.hits) {
    expect(hit.page).toBe(1);
    expect(hit.marks.map(([a, b]) => hit.snippet.slice(a, b))).toEqual(['label', 'smoothing']);
  }
  expect((await engine.search('中文', 20)).hits).toHaveLength(20);
  expect((await engine.search('两个字', 20)).hits.map(h => h.page)).toEqual(Array(20).fill(1));
  expect((await engine.search('smoothed', 600)).total).toBe(600);
  expect((await engine.search('calib', 20)).hits).toHaveLength(20);
  expect((await engine.search('calib ', 20)).total).toBe(0);
});

it('matches quoted phrases across line breaks and repeated spaces', async () => {
  const { engine } = await fixture([['label\nsmoothing', 'label   smoothing', 'label and smoothing']]);
  expect((await engine.search('"label smoothing"', 3)).hits.map(hit => hit.page)).toEqual([1, 2]);
  expect((await engine.search('"label   smoothing"', 3)).total).toBe(2);
});

it('uses corpus df, binary tf, indexed lengths and a literal bonus', async () => {
  const { engine } = await fixture([['smoothed', 'smoothing', 'smoothed smoothed', 'unknown']]);
  const { hits } = await engine.search('smoothed ', 10);
  expect(hits.map(h => h.page)).toEqual([1, 2, 3]);
  const idf = Math.log(1 + 1.5 / 3.5);
  expect(hits[0].score).toBeCloseTo(1.25 * idf * 2.2 / (1 + 1.2 * (0.25 + 0.75 / 1.25)));
  expect(hits[0].score / hits[1].score).toBeCloseTo(1.25);
});

it('cuts a dense plain-text window, preserves original offsets and merges overlapping Han marks', async () => {
  const text = 'label ' + 'context '.repeat(60) + 'ＬＡＢＥＬ smoothing 两个字 ' + 'context '.repeat(50);
  const { engine } = await fixture([[text]]);
  const { hits: [hit] } = await engine.search('"label smoothing" 两个字', 1);
  expect(hit.snippet.length).toBeLessThanOrEqual(160);
  expect(hit.snippet).toMatch(/^…[^<>]*…$/);
  expect(hit.marks.map(([a, b]) => hit.snippet.slice(a, b))).toEqual(['ＬＡＢＥＬ', 'smoothing', '两个字']);
});

it('retains only the 24 most recently used documents and supports cancellation and disable', async () => {
  const { engine, get } = await fixture(Array.from({ length: 25 }, (_, i) => ['page one', String(i)]));
  for (let i = 0; i < 24; i++) expect(await engine.pageText(String(i), 2)).toBe(String(i));
  expect(await engine.pageText('0', 1)).toBe('page one');
  await engine.pageText('24', 1);
  await engine.pageText('0', 1);
  expect(get).toHaveBeenCalledTimes(25);
  await engine.pageText('1', 1);
  expect(get).toHaveBeenCalledTimes(26);
  await expect(engine.search('page', 2, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  const changed = vi.fn();
  const unsubscribe = engine.subscribe(changed);
  reportIndexerState({ enabled: false });
  expect(await engine.search('page', 2)).toEqual({ hits: [], total: 0, documents: 0 });
  unsubscribe();
  reportIndexerState({ enabled: true });
  expect(changed).toHaveBeenCalledTimes(1);
});
