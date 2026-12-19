import { expect, it } from 'vitest';
import { extractAbstract } from '../src/core/pdf/abstract';
import { splitSentences } from '../src/core/text/sentences';
import { expectedAbstract, outline, paperLayout } from './fixtures/paperLayout';

function page(texts: string[], pageNumber = 1) {
  return { pageNumber, paragraphs: texts.map((text, index) => ({
    text, index, rect: paperLayout[0].paragraphs[index].rect, tokens: [], sentences: splitSentences(text),
  })) };
}

it('strips a joined heading and stops before the next section', () => {
  expect(extractAbstract([page(paperLayout[0].paragraphs.map(p => p.text))], outline))
    .toEqual({ pageNumber: 1, paragraphs: [1], text: expectedAbstract });
});

it('accepts 摘要 and follows continuation text through page two', () => {
  const top = paperLayout[0].paragraphs[0].rect.y;
  expect(extractAbstract([page(['摘要', '第一句。']), page(['第二句。', '引言'], 2)], [
    { title: '摘要', pageNumber: 1, top },
    { title: '引言', pageNumber: 2, top: paperLayout[0].paragraphs[1].rect.y },
  ])).toEqual({ text: '第一句。 第二句。', pageNumber: 1, paragraphs: [1] });
});

it('uses only 60–400 words after author lines on page one', () => {
  for (const count of [40, 60, 400, 401]) {
    const text = 'we '.repeat(count).trim();
    expect(extractAbstract([page(['Title', 'Authors', text])], [])?.text)
      .toBe(count >= 60 && count <= 400 ? text : undefined);
  }
});

it('cuts at a sentence boundary', () => {
  const text = 'Long enough. ' + 'Information '.repeat(140) + 'End.';
  expect(extractAbstract([page(['Title', 'Authors', text])], [])?.text).toBe('Long enough.');
});

it('recognizes eligible prose after merged title and authors', () => {
  const front = paperLayout[0].paragraphs[0].text;
  expect(extractAbstract([page([front, expectedAbstract])], [])).toBeUndefined();
  const text = expectedAbstract + ' Results are reproducible.';
  expect(extractAbstract([page([front, text])], [])).toEqual({ pageNumber: 1, paragraphs: [1], text });
});
