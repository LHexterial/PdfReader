import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ABBREVIATIONS, splitSentences } from '../src/core/text/sentences';
import { tokenize } from '../src/core/text/tokens';

it('gets at least 97% of whole paragraphs exactly right', () => {
  const cases = readFileSync('design/phase22/corpus/sentences.txt', 'utf8').trim().split('\n').filter(s => !s.startsWith('#'));
  expect(new Set(cases).size).toBe(200);
  const misses = cases.filter(line => {
    const text = line.replaceAll(' ⟂ ', ' ');
    return splitSentences(text).map(s => text.slice(s.start, s.end)).join(' ⟂ ') !== line;
  });
  console.info('Corpus misses', misses);
  expect(misses.length).toBeLessThanOrEqual(6);
});

it('protects abbreviations, initials, decimals and citations', () => {
  for (const abbr of [...ABBREVIATIONS, 'J.', 'A. B.', '3.5', '[12].']) {
    const text = 'See ' + abbr + (abbr === '[12].' ? ' below.' : ' Smith.');
    expect(splitSentences(text)).toEqual([{ start: 0, end: text.length }]);
  }
  expect(splitSentences('')).toEqual([]);
  expect(splitSentences('温度上升。压力稳定。')).toHaveLength(2);
});

it('preserves original offsets through NFKC, joins compounds and skips non-Latin words', () => {
  const text = "Ａ ﬁne high-level test. 中文 O’Brien's mice 42 A12 naïve.";
  const tokens = tokenize(text, splitSentences(text));
  expect(tokens.map(t => t.surface)).toEqual(['fine', 'high-level', 'test', "O’Brien's", 'mice', 'naïve']);
  expect(tokens[3]).toMatchObject({ normalized: "o'brien's", sentence: 1 });
  expect(tokens[4].lemmas).toContain('mouse');
  for (const token of tokens) expect(text.slice(token.start, token.end).normalize('NFKC')).toBe(token.surface);
});
