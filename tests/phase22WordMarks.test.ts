import { createTierSource, loadTierMeanings, loadWordTiers } from '../src/core/vocab/wordTiers';
import { expect, it } from 'vitest';
import { splitSentences } from '../src/core/text/sentences';
import { tokenize } from '../src/core/text/tokens';
import { computeWordMarks } from '../src/core/vocab/wordMarks';
import type { VocabEntry } from '../src/types';

const rect = { x: 0, y: 0, width: 1, height: 1 };
const entry = (normalized: string): VocabEntry => ({ normalized, id: normalized, word: normalized,
  summaryZh: '词', createdAt: 0, updatedAt: 0, documentId: 'own', pageNumber: 2, rects: [rect] });
const tier = { level: 'cet4' as const, above: () => true, meaning: () => '义' };
function marks(text: string, options: Partial<Parameters<typeof computeWordMarks>[1]> = {}) {
  const sentences = splitSentences(text);
  return computeWordMarks({ pageNumber: 2, paragraphs: [{ index: 3, text, sentences, rect,
    tokens: tokenize(text, sentences) }] }, { documentId: 'other', saved: new Map(), known: new Set(), terms: [], ...options });
}

it('keeps only the original spot at home and the first lemma elsewhere, even when known', () => {
  const mouse = entry('mouse');
  const inputs = { saved: new Map([['mouse', mouse]]), known: new Set(['mouse']), tier };
  expect(marks('Mice mouse.', { ...inputs, documentId: 'own' })).toMatchObject([{ spot: true, hidden: true, entry: mouse }]);
  expect(marks('Mice mouse.', inputs)).toMatchObject([{ kind: 'saved', key: 'mouse', token: 0, hidden: true }]);
  expect(marks('Mice mouse.', { ...inputs, documentId: 'own', saved: new Map([['mouse', { ...mouse, pageNumber: 1 }]]) }))
    .toMatchObject([{ kind: 'saved', token: 0 }]);
});

it('reserves repeated term runs before saved and suggested words, outside the definition only', () => {
  const terms = [{ id: 'term', term: 'field mouse', tokens: ['field', 'mouse'], caseSensitive: false,
    definedAt: { page: 2, paragraph: 3, sentence: 0 } }];
  const result = marks('Field mice. Field mice field mice. Wave wave.', {
    terms, tier, saved: new Map([['mouse', entry('mouse')]]), known: new Set(['field']),
  });
  expect(result).toMatchObject([{ kind: 'saved', token: 1 }, { kind: 'term', token: 2, length: 2 },
    { kind: 'suggested', token: 6 }]);
  expect(marks('Field mice field mice.', { terms: [{ ...terms[0], definedAt: undefined }], tier })).toHaveLength(1);
});

it('requires exact acronym case and a tier meaning, and stops at sentence boundaries', () => {
  const terms = [{ id: 'fft', term: 'FFT', tokens: ['FFT'], caseSensitive: true }];
  expect(marks('fft FFT FFT.', { terms, tier: { ...tier, meaning: () => undefined } })).toMatchObject([{ token: 1, kind: 'term' }]);
  expect(marks('Field. Mouse.', { terms: [{ ...terms[0], tokens: ['field', 'mouse'], caseSensitive: false }] })).toEqual([]);
});

it('keeps 25 candidates, falls back to saved only at 26 and caps saved marks at 60', () => {
  const words = Array.from({ length: 70 }, (_, i) => 'item' + String.fromCharCode(97 + i % 26) + 'z'.repeat(Math.floor(i / 26)));
  expect(marks(words.slice(0, 25).join(' '), { tier })).toHaveLength(25);
  expect(marks(words.slice(0, 26).join(' '), { tier, saved: new Map([[words[0], entry(words[0])]]) })).toHaveLength(1);
  expect(marks(words.join(' '), { saved: new Map(words.map(w => [w, entry(w)])) })).toHaveLength(60);
});

it('uses only the dictionary lemma for IELTS suggestions', async () => {
  const tier = createTierSource('ielts', await loadWordTiers(), await loadTierMeanings());
  const common = 'interest finally mother cover river writer supply proper render honest imply eventually lonely';
  expect(marks(common, { tier })).toEqual([]);
  expect(marks('Aberrations', { tier })).toMatchObject([{ kind: 'suggested', key: 'aberration', label: '离开正路' }]);
  expect(marks('Aberrations', { tier, known: new Set(['aberrations']) })).toEqual([]);
  expect(marks('Aberrations', { tier, known: new Set(['aberration']) })).toEqual([]);
});

it('keeps a local saved spot from receiving a second single-word term mark', () => {
  const terms = [{ id: 'm', term: 'mouse', tokens: ['mouse'], caseSensitive: false }];
  const saved = new Map([['mouse', entry('mouse')]]);
  expect(marks('Mice', { terms, saved, documentId: 'own' })).toMatchObject([{ kind: 'saved', spot: true }]);
  expect(marks('Mice', { terms, saved })).toMatchObject([{ kind: 'term' }]);
});
