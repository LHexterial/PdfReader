// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { detectTerms, scanDocumentTerms } from '../src/core/text/terms';
import type { TextParagraph } from '../src/types';

function paragraph(text: string): TextParagraph {
  return { text, index: 3, rect: { x: 0, y: .4, width: 1, height: .1 }, tokens: [], sentences: [{ start: 0, end: text.length }] };
}

it('scores exact term and expansion pairs across the original corpus', () => {
  const lines = readFileSync('design/phase22/corpus/terms.txt', 'utf8').trim().split(/\r?\n/);
  let tp = 0, fp = 0, fn = 0, negatives = 0;
  for (const line of lines) {
    const [sentence, pair] = line.slice(2).split(' => ');
    expect(line.startsWith(pair ? '+ ' : '- ')).toBe(true);
    const actual = detectTerms(paragraph(sentence), 1).map(t => t.term + ' | ' + t.expansion);
    if (!pair) negatives++;
    else if (actual.includes(pair)) tp++;
    else fn++;
    fp += actual.filter(value => value !== pair).length;
  }
  const precision = tp / (tp + fp), recall = tp / (tp + fn);
  console.info({ tp, fp, fn, negatives, precision, recall });
  expect(tp + fn).toBeGreaterThanOrEqual(60);
  expect(negatives).toBeGreaterThanOrEqual(40);
  expect(precision).toBeGreaterThanOrEqual(.9);
  expect(recall).toBeGreaterThanOrEqual(.8);
});

it('matches both orders, full-width Chinese, or and i.e. with stable singular ids', () => {
  const forms = ['Large Language Models (LLMs)', 'LLM (large language model)', '大语言模型（LLM）',
    'LLM, or large language model, works.', 'LLM, i.e. large language model.'];
  const terms = forms.map((s, i) => detectTerms(paragraph(s), i + 1)[0]);
  expect(terms.map(t => t.term)).toEqual(forms.map(() => 'LLM'));
  expect(new Set(terms.map(t => t.id)).size).toBe(1);
  expect(terms[2].expansion).toBe('大语言模型');
  expect(detectTerms(paragraph('See (2019), (see §3), (p < 0.05), (123), (X).'), 1)).toEqual([]);
});

it('keeps the first position, stops before references and respects abort', async () => {
  const block = paragraph('Intro. Local Map (LM) then Long March (LM).');
  block.sentences = [{ start: 0, end: 6 }, { start: 7, end: block.text.length }];
  const load = vi.fn(async (pageNumber: number) => ({ pageNumber, paragraphs: [block] }));
  const controller = new AbortController();
  const source = { numPages: 4, load };
  expect(await scanDocumentTerms(source, { page: 3 }, controller.signal)).toMatchObject([{
    expansion: 'Local Map', firstPage: 1, firstTop: .4, definedAt: { page: 1, paragraph: 3, sentence: 1 },
  }]);
  expect(load).toHaveBeenCalledTimes(2);
  controller.abort();
  await expect(scanDocumentTerms(source, undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
});
