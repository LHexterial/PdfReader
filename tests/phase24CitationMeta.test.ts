import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it, vi } from 'vitest';
import { detectCitation, loadFirstPages } from '../src/core/pdf/citationMeta';
import { papers30 } from './fixtures/papers30';

it.each(papers30)('reads $template without mutation', paper => {
  const before = JSON.stringify(paper);
  const result = detectCitation(paper, 'file.pdf');
  expect(detectCitation(paper, 'other.pdf')).toEqual(result);
  expect(JSON.stringify(paper)).toEqual(before);
  const { title, year, firstAuthorFamily } = paper.expected;
  expect(result.record).toMatchObject({ title, year });
  const author = result.record.authors[0];
  expect(/\p{Script=Han}/u.test(author) ? author[0] : author.split(' ').at(-1)).toBe(firstAuthorFamily);
});

it('reads identifiers across two pages and limits venue to page one', () => {
  const records = papers30.map(paper => detectCitation(paper, '').record);
  expect(records[1]).toMatchObject({ doi: '10.1234/tile', type: 'inproceedings', authors: ['Ari Khan', 'Pia Rose'] });
  expect(records[7].doi).toBe('10.5555/S.219');
  expect(records[12].arxiv).toBe('2403.01234v2');
  expect(records[17].arxiv).toBe('cond-mat/0405123');
  expect(records[18].arxiv).toBe('math/0607123');
  expect(records[28]).toMatchObject({ type: 'article', authors: ['Diana King', 'Art Webb'] });
  expect(records[13].type).toBe('thesis');
  expect(detectCitation({ lines: [[], papers30[1].lines[0]], info: {} }, '').record.venue).toBeUndefined();
});

it('leaves unknown fields empty and caps author lists', () => {
  expect(detectCitation({ info: { Title: 'C:\\draft' }, lines: [] }, 'file.pdf')).toEqual({
    record: { title: '', authors: [], key: 'ref', type: 'misc' }, found: [],
  });
  const info = { Author: 'Jay May;'.repeat(101) };
  expect(detectCitation({ lines: [], info }, '').record.authors).toHaveLength(100);
});

it('loads only two pages and respects abort before and during PDF reads', async () => {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Tiny');
  for (const text of ['First', 'Second', 'Third']) pdf.addPage().drawText(text, { x: 50, y: 750 });
  const task = getDocument({ data: await pdf.save(), useSystemFonts: true });
  try {
    const doc = await task.promise;
    const pages = await loadFirstPages(doc);
    expect(pages.info.Title).toBe('Tiny');
    expect(pages.lines.map(lines => lines[0].text)).toEqual(['First', 'Second']);
    const getPage = vi.spyOn(doc, 'getPage');
    const controller = new AbortController();
    const pending = loadFirstPages(doc, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(loadFirstPages(doc, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(getPage).not.toHaveBeenCalled();
  } finally {
    await task.destroy();
  }
});

it('stops title search at the byline and ignores larger later headings', () => {
  const lines = [[
    { text: 'Study of Tides', top: .1, fontSize: .025 },
    { text: 'Eva Li', top: .2, fontSize: .015 },
    { text: 'Results', top: .4, fontSize: .03 },
  ]];
  expect(detectCitation({ lines, info: {} }, '').record).toMatchObject({ title: 'Study of Tides', authors: ['Eva Li'] });
});

const row = (text: string, top = .3) => ({ text, top, fontSize: .012 });

it.each(['References', '7. Bibliography', '参考文献'])('stops at %s even across pages', heading => {
  const lines = [[row('Abstract'), row(heading, .7)], [row('doi:10.1234/other', .05), row('arXiv:9901.1234', .95)]];
  expect(detectCitation({ lines, info: {} }, '').found).toEqual([]);
});

it('ignores prose, inline identifiers and wrapped citations in body text', () => {
  const lines = [[row('This paper revisits arXiv:2301.12345 and doi:10.1234/other.'),
    row('We compare two algorithms.'), row('Introduction'), row('doi:10.1234/other', .6)],
    [row('arXiv:2301.12345'), row('See 10.1234/other', .92)]];
  expect(detectCitation({ lines, info: {} }, '').found).toEqual([]);
  expect(detectCitation({ lines: [[row('We compare two algorithms.')]], info: {} }, '').record.title).toBe('');
});

it('recognizes old arXiv years and second-page publication stamps', () => {
  const lines = [[row('Analytical Engines Lab · arXiv:2401.01234v2')], [row('https://doi.org/10.1234/item', .94)]];
  expect(detectCitation({ lines, info: {} }, '').record).toMatchObject({ arxiv: '2401.01234v2', doi: '10.1234/item' });
  expect(detectCitation({ lines: [[row('arXiv:hep-th/9701234v2')]], info: {} }, '').record)
    .toMatchObject({ arxiv: 'hep-th/9701234v2', year: 1997 });
});

it('keeps title words and abbreviations distinct from bibliography headings and prose', () => {
  const title = 'Reference Models for U.S. Cities';
  expect(detectCitation({ lines: [[row(title), row('Abstract', .4)]], info: {} }, '').record.title).toBe(title);
});

it('reads a bracketed DOI in a journal issue header without its closing delimiter', () => {
  const lines = [[row('2025,36(4):1489−1529 [doi: 10.13328/j.cnki.jos.007268] [CSTR: 32375.14.jos.007268]', .04)]];
  expect(detectCitation({ lines, info: {} }, '').record.doi).toBe('10.13328/j.cnki.jos.007268');
});
