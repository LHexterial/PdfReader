import { expect, it } from 'vitest';
import { bm25Score, buildSnippet, FIELD_BOOSTS, parseQuery, rowSnippet } from '../src/core/search/query';
import { createCatalogueEngine } from '../src/core/search/catalogue';
import type { CatalogueRecord } from '../src/types';

function row(quote: string, id: string, updatedAt = 0): CatalogueRecord {
  return { id, kind: 'highlight', documentId: id, fields: { quote }, updatedAt };
}

it('scores five records with field BM25', async () => {
  const records = ['rain rain over water', 'rain falls', 'one two three', 'four five six', 'seven eight nine']
    .map((s, i) => row(s, String(i)));
  // N=5, df=2, avgdl=(4+2+3+3+3)/5=3. IDF=ln(1+3.5/2.5)=0.87546874.
  // 0: 0.87546874 * 4.4/(2 + 1.2*(.25+.75*4/3)) = 1.10058927
  // 1: 0.87546874 * 2.2/(1 + 1.2*(.25+.75*2/3)) = 1.01370064. Others have tf=0.
  expect(bm25Score(2, 2, 5, 4, 3)).toBeCloseTo(1.10058927, 4);
  expect(bm25Score(1, 2, 5, 2, 3)).toBeCloseTo(1.01370064, 4);
  expect(bm25Score(0, 2, 5, 3, 3)).toBe(0);
  const hits = await createCatalogueEngine({ records }).search('rain ', ['highlight'], 5);
  expect(hits).toHaveLength(2);
  expect(hits[0].score).toBeCloseTo(1.10058927 * 2.2 * 1.25, 4);
  expect(hits[1].score).toBeCloseTo(1.01370064 * 2.2 * 1.25, 4);
});

it('applies all eight boosts to the same text', async () => {
  const records = Object.keys(FIELD_BOOSTS).map(f => ({ ...row('', f), fields: { [f]: 'same' } }));
  const hits = await createCatalogueEngine({ records }).search('same', ['highlight'], 9);
  const expected = { note: 3, word: 2.5, quote: 2.2, term: 2.2, bookmark: 1.8, context: 1.6, heading: 1.5, name: 1.5, text: 1 };
  expect(hits.map(h => h.key)).toEqual(Object.keys(expected));
  hits.forEach((h, i) => expect(h.score / hits[8].score).toBeCloseTo(Object.values(expected)[i], 4));
});

it('weights exact forms over lemma and prefix expansions', async () => {
  const engine = createCatalogueEngine({ records: [row('smoothed', 'a'), row('smoothing', 'b')] });
  const [exact, lemma] = await engine.search('smoothed', ['highlight'], 2);
  expect(exact.key).toBe('a');
  expect(exact.score / lemma.score).toBeCloseTo(1.25, 4);
  expect(await engine.search('smoo', ['highlight'], 2)).toHaveLength(2);
  expect(await engine.search('smoo ', ['highlight'], 2)).toHaveLength(0);
  expect(parseQuery('校准').prefix).toBeUndefined();
  expect(parseQuery('42').prefix).toBe('42');
});

it('requires every quoted phrase contiguously, including Han and normalized whitespace', async () => {
  const engine = createCatalogueEngine({ records: [
    row('Ｌabel  \n SMOOTHING 校准误差', 'a'), row('label ... smoothing 校准误差', 'b'),
    row('label smoothing 校准的误差', 'c'), row('label smoothingly 校准误差', 'd'),
  ] });
  const text = '"label smoothing" "校准误差"';
  expect(parseQuery(text).prefix).toBeUndefined();
  expect((await engine.search(text, ['highlight'], 9)).map(r => r.key)).toEqual(['a']);
});

it('cuts the densest plain window at boundaries and merges original offsets', () => {
  const text = 'rare ' + 'before '.repeat(40) + 'rare 校准误差 rare ' + 'after '.repeat(40);
  const { snippet, marks } = buildSnippet(text, ['rare', '校准误差']);
  expect(snippet.length).toBeLessThanOrEqual(160);
  expect(snippet).toMatch(/^…before .* after…$/);
  expect(marks.map(([a, b]) => snippet.slice(a, b))).toEqual(['rare', '校准误差', 'rare']);
  expect(buildSnippet('📖 校准误差 ＦＯＯ', ['校准误差', 'foo'])).toEqual({
    snippet: '📖 校准误差 ＦＯＯ', marks: [[3, 7], [8, 11]],
  });
  expect(buildSnippet('Smoothing', parseQuery('smoo'))).toEqual({ snippet: 'Smoothing', marks: [[0, 9]] });
});

it('breaks score ties at 30 days then by edit time without overriding boosts', async () => {
  const day = 86_400_000, now = 100 * day;
  const documents = [30, 1, 31, 40].map((age, i) => ({ id: String(i), name: 'doc', size: 1,
    lastPage: 1, numPages: 1, lastOpenedAt: now - age * day }));
  const records = [row('test', '0', 8), row('test', '1', 5), row('test', '2', 10),
    { ...row('', '3'), kind: 'note' as const, fields: { note: 'test' } }];
  const engine = createCatalogueEngine({ records, documents, now: () => now });
  const hits = await engine.search('test', ['note', 'highlight'], 4);
  expect(hits.map(h => h.key)).toEqual(['3', '0', '1', '2']);
});

it('keeps Latin words and digits whole and rebases every row mark without changing the preview', () => {
  const prefix = '…a very long introduction 1234567890 ';
  const text = prefix + 'label smoothing';
  const marks: [number, number][] = [[prefix.length, prefix.length + 5], [prefix.length + 6, text.length]];
  expect(rowSnippet(text, marks, 7)).toEqual({ snippet: '…label smoothing', marks: [[1, 6], [7, 16]] });
  const row = rowSnippet(text, marks, 16);
  expect(row.snippet).toBe('…1234567890 label smoothing');
  expect(row.marks.map(([a, b]) => row.snippet.slice(a, b))).toEqual(['label', 'smoothing']);
  expect(marks[0][0]).toBe(prefix.length);
  expect(rowSnippet('a', [[0, 1]])).toEqual({ snippet: 'a', marks: [[0, 1]] });
  expect(rowSnippet(text, [])).toEqual({ snippet: text, marks: [] });
});

it('cuts Han at a character without splitting a supplementary character', () => {
  const prefix = '前'.repeat(50) + '𠀀' + '中'.repeat(23);
  const text = prefix + '两个字';
  const row = rowSnippet(text, [[prefix.length, text.length]]);
  expect(row).toEqual({ snippet: '…' + '中'.repeat(23) + '两个字', marks: [[24, 27]] });
});

it('cleans punctuation in both the engine window and its shorter row', () => {
  const text = 'x'.repeat(90) + '., “' + '前'.repeat(72) + 'a ' + '后'.repeat(200);
  const hit = buildSnippet(text, parseQuery('a'));
  expect(hit.snippet).toMatch(/^…前/);
  expect(hit.snippet.slice(...hit.marks[0])).toBe('a');
  expect(rowSnippet('…. ， test', [[5, 9]])).toEqual({ snippet: '…test', marks: [[1, 5]] });
  expect(rowSnippet('previous。 “label', [[11, 16]], 3)).toEqual({ snippet: '…label', marks: [[1, 6]] });
});

it('retains the marked start of a match longer than the preview budget', () => {
  const hit = buildSnippet('before '.repeat(42) + 'a'.repeat(200), parseQuery('a'));
  expect(hit.snippet.length).toBeLessThanOrEqual(160);
  expect(hit.snippet.slice(...hit.marks[0])).toBe('a'.repeat(158));
});

it('shows a phrase at character 250 in a 300-character note without shortening its preview', () => {
  const quote = 'text '.repeat(49) + 'see label smoothing' + ' end'.repeat(9);
  expect(quote).toHaveLength(300);
  const preview = buildSnippet(quote, parseQuery('label smoothing'), 160, 'quote');
  const row = rowSnippet(preview.snippet, preview.marks);
  expect(preview.marks[0][0]).toBeGreaterThan(25);
  expect(row.marks[0][0]).toBeLessThanOrEqual(25);
  expect(row.marks.map(([a, b]) => row.snippet.slice(a, b))).toEqual(['label', 'smoothing']);
});
