import { expect, it } from 'vitest';
import { searchTokens } from '../src/core/search/tokenize';
import type { SearchField, SearchToken } from '../src/types';

// Frozen search fixture. All ranges are half-open offsets into the input.
const fixture: [string, SearchField, SearchToken[]][] = [
  ['We smoothed.', 'text', [
    { term: 'we', start: 0, end: 2 }, { term: 'smoothed', lemma: 'smooth', start: 3, end: 11 },
  ]],
  ['Children ran', 'note', [
    { term: 'children', lemma: 'child', start: 0, end: 8 }, { term: 'ran', lemma: 'run', start: 9, end: 12 },
  ]],
  ['ＦＯＯ ﬁle', 'word', [
    { term: 'foo', start: 0, end: 3 }, { term: 'file', start: 4, end: 7 },
  ]],
  ['v２０２６.07', 'quote', [
    { term: 'v', start: 0, end: 1 }, { term: '2026', start: 1, end: 5 }, { term: '07', start: 6, end: 8 },
  ]],
  ['机器学习', 'text', [
    { term: '机器', start: 0, end: 2, han: true }, { term: '器学', start: 1, end: 3, han: true },
    { term: '学习', start: 2, end: 4, han: true },
  ]],
  ['📖书', 'note', [{ term: '书', start: 2, end: 3, han: true }]],
  ['Transformer 模型', 'text', [
    { term: 'transformer', lemma: 'transform', start: 0, end: 11 }, { term: '模型', start: 12, end: 14, han: true },
  ]],
  ['阅读灯', 'name', [
    { term: '阅读', start: 0, end: 2, han: true }, { term: '读灯', start: 1, end: 3, han: true },
    { term: 'ydd', start: 0, end: 3 },
  ]],
  ['模型，书', 'heading', [
    { term: '模型', start: 0, end: 2, han: true }, { term: 'mx', start: 0, end: 2 },
    { term: '书', start: 3, end: 4, han: true }, { term: 's', start: 3, end: 4 },
  ]],
  ['𠀀中文42', 'note', [
    { term: '𠀀中', start: 0, end: 3, han: true }, { term: '中文', start: 2, end: 4, han: true },
    { term: '42', start: 4, end: 6 },
  ]],
];

it.each(fixture)('freezes %s in %s', (text, field, tokens) => {
  expect(searchTokens(text, field)).toStrictEqual(tokens);
});
