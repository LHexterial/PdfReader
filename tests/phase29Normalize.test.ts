import { expect, it } from 'vitest';
import { arxiv, doi, entry, title } from '../src/core/links/normalize';
import { paperIdentity } from '../src/core/links/identity';
import { library29 } from './fixtures/library29';

it('folds Unicode and joins broken words without erasing ordinary separators', () => {
  expect(title('  Ｆíｅld： ﬁsh–ﬂows，水位。 co\u00adoperate Hy-\r\n phen ')).toBe('field fish flows 水位 cooperate hyphen');
  expect(entry('A'.repeat(500))).toHaveLength(400);
  expect(title('Time-series / new data')).toBe('time series new data');
});

it('finds stable identifiers and excludes punctuation outside a DOI', () => {
  expect(doi('https://doi.org/10.5555/AbC(1)).')).toBe('10.5555/abc(1)');
  expect(doi('DOI：１０．１２３４／ＲＩＶＥＲ。')).toBe('10.1234/river');
  expect(doi('10.123/short')).toBeUndefined();
  expect(arxiv('ARXIV: 1706.03762v7.')).toBe('1706.03762');
  expect(arxiv('https://arxiv.org/abs/hep-th/9901001v3')).toBe('hep-th/9901001');
  expect(arxiv('https://arxiv.org/pdf/2204.1234v1.pdf')).toBe('2204.1234');
  expect(arxiv('J. 1234.5678, vol. 2')).toBeUndefined();
});

const first = { info: {}, lines: [[{ text: 'doi:10.2222/demo', top: .1, fontSize: .02 }]] };
it('honours edited and cleared citation fields, then PDF detection and finally the file name', () => {
  const citation = { type: 'article', authors: ['Ben Chén'], title: 'Tracking Sediment Through River Deltas',
    doi: '10.3333/Edited', edited: ['doi'], updatedAt: 1, key: 'chen' } as const;
  const identity = paperIdentity('file.pdf', first, { ...citation, authors: [...citation.authors], edited: ['doi'] });
  expect(identity).toMatchObject({ titleNorm: 'tracking sediment through river deltas', doi: '10.3333/edited',
    source: 'citation', firstAuthor: 'chen' });
  expect(paperIdentity('file.pdf', first, { ...citation, authors: [], doi: undefined, edited: ['doi'] }).doi).toBeUndefined();
  expect(paperIdentity('file.pdf', first, { cleared: true, updatedAt: 2 }).doi).toBe('10.2222/demo');
  const fallback = paperIdentity('A Long Enough Name Without Metadata.pdf', { lines: [], info: {} }, undefined,
    ['https://arxiv.org/abs/1706.03762v1']);
  expect(fallback).toMatchObject({ source: 'name', arxiv: '1706.03762' });
  expect(fallback.titleNorm).toBeUndefined();
});

it.each(library29)('identifies paper $id without taking identifiers from its bibliography', paper => {
  const pages = { lines: [paper.first, paper.lines].map(lines => lines.map(l => ({ ...l, fontSize: l.height }))),
    info: { Title: paper.title, Author: paper.author, CreationDate: 'D:' + paper.year + '0101' } };
  const identity = paperIdentity(paper.id + '.pdf', pages);
  expect(identity).toMatchObject({ title: paper.title, year: paper.year, source: 'detected' });
  expect(identity.doi).toBe(paper.doi);
  expect(identity.arxiv).toBe(paper.arxiv);
  expect(identity.titleNorm).toBe(['05', '06', '12'].includes(paper.id) ? undefined : title(paper.title));
});

it('takes no identifier from a first page that names several other papers', () => {
  const page = (...text: string[]) => ({ info: {}, lines: [text.map((value, i) =>
    ({ text: value, top: .1 + i * .05, fontSize: i ? .012 : .03 }))] });
  const body = page('A Fine Study of Many River Deltas', 'Anna Field', 'Abstract',
    'We extend BERT (arXiv:1810.04805) and GPT', 'following arXiv:2005.14165 closely, see 10.1000/one and 10.1000/two.');
  expect(paperIdentity('x.pdf', body)).toMatchObject({ arxiv: undefined, doi: undefined });
  // Links must not settle what the text leaves open, and several links are as unclear as several mentions.
  expect(paperIdentity('x.pdf', body, undefined, ['https://doi.org/10.1000/one']).doi).toBeUndefined();
  const plain = page('A Fine Study of Many River Deltas', 'Anna Field');
  expect(paperIdentity('x.pdf', plain, undefined, ['https://doi.org/10.1000/one', 'https://doi.org/10.1000/ONE']).doi).toBe('10.1000/one');
  expect(paperIdentity('x.pdf', plain, undefined, ['https://doi.org/10.1000/one', 'https://doi.org/10.1000/two']).doi).toBeUndefined();
});
