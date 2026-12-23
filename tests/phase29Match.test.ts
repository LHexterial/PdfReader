import { describe, expect, it } from 'vitest';
import { LINKS_ALGORITHM, type PaperIdentity, type PaperLinksRecord, type ReferenceEntry29 } from '../src/core/phase29Contracts';
import { matchConnections } from '../src/core/links/match';
import { breaks, contentWords, entry, title } from '../src/core/links/normalize';
import { extractReferences } from '../src/core/links/references';
import { expectedConnections, library29 } from './fixtures/library29';

function paper(documentId: string, name: string | undefined, identity: Partial<PaperIdentity> = {}, refs: Partial<ReferenceEntry29>[] = []): PaperLinksRecord {
  const norm = title(name ?? '');
  return { documentId, algorithm: LINKS_ALGORITHM, builtAt: 1,
    identity: { source: 'detected', title: name, titleNorm: norm.length >= 24 && contentWords(norm).length >= 4 ? norm : undefined, ...identity },
    refs: refs.map(ref => ({ page: 9, top: .5, ...ref, norm: entry(ref.norm ?? ''), breaks: breaks(ref.norm ?? '') })) };
}
const links = (records: PaperLinksRecord[]) => [...matchConnections(records).cites.values()].flat()
  .map(({ from, to, confidence }) => [from, to, confidence].join(' ')).sort();
const TIDES = 'Reading Maps Along Tidal Rivers', REEF = 'Mapping Coral Reefs From Space';
const cite = (norm: string, more: Partial<ReferenceEntry29> = {}) => ({ norm, ...more });
const tides = (more: Partial<PaperIdentity> = {}, id = 'tides') => paper(id, TIDES, { firstAuthor: 'field', ...more });
const reef = (more: Partial<PaperIdentity> = {}, id = 'reef') => paper(id, REEF, { firstAuthor: 'hill', ...more });
const byField = 'Field, A. ' + TIDES + '. Journal 4', byHill = 'Hill, I. ' + REEF + '. Journal 8';

describe('the fixture library', () => {
  const records = [...library29].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).map(({ id, title: name, author, doi, arxiv, year, lines }) =>
    ({ ...paper(id, name, { doi, arxiv, year, firstAuthor: title(author.split(' ').at(-1)!) }), refs: extractReferences(lines) }));
  const graph = matchConnections(records);

  it('gives exactly the expected connections', () => {
    expect(links(records)).toEqual(expectedConnections.map(({ from, to, confidence }) => [from, to, confidence].join(' ')).sort());
  });
  it('lists every connection from both ends, with the place of its reference', () => {
    const both = [graph.cites, graph.citedBy].map(map => [...map.values()].flat().map(c => c.from + c.to + c.refIndex).sort());
    expect(both[0]).toEqual(both[1]);
    expect(graph.citedBy.get('10')!.map(c => c.from).sort()).toEqual(['07', '08', '12']);
    expect(graph.citedBy.has('09')).toBe(false);
    expect(graph.cites.get('01')![1]).toMatchObject({ to: '03', refIndex: 1, label: '2', page: 2, confidence: 'exact' });
    expect(graph.cites.get('01')![1].top).toBeCloseTo(library29[0].lines[2].top);
  });
});

describe('matching by title', () => {
  const from = (norm: string, more?: Partial<ReferenceEntry29>, identity?: Partial<PaperIdentity>) =>
    links([paper('a', undefined, {}, [cite(norm, more)]), tides(identity)]);
  const linked = ['a tides title'];

  it.each([
    ['APA', 'Field, A., & Chen, B. (2020). Reading maps along tidal rivers. Journal of Maps, 4(2), 10–24.'],
    ['IEEE', 'A. Field and B. Chen, “Reading maps along tidal rivers,” J. Maps, vol. 4, pp. 10–24, 2020.'],
    ['ACM', 'Anna Field and Ben Chen. 2020. Reading Maps Along Tidal Rivers. J. Maps 4, 2 (2020), 10–24.'],
    ['Elsevier', 'A. Field, B. Chen, Reading maps along tidal rivers, J. Maps 4 (2020) 10–24.'],
    ['Springer', 'Field, A., Chen, B.: Reading maps along tidal rivers. J. Maps 4, 10–24 (2020)'],
    ['Vancouver', 'Field A, Chen B: Reading maps along tidal rivers. J Maps 2020, 4:10–24.'],
    ['MLA', 'Field, Anna, et al. "Reading Maps Along Tidal Rivers." Journal of Maps 4.2 (2020): 10-24.'],
    ['GB/T 7714', 'FIELD A, CHEN B. Reading maps along tidal rivers[J]. Journal of Maps, 2020, 4(2): 10-24.'],
    ['a wrapped line', 'Field, A. (2020). Reading maps along ti-\ndal\nrivers. Journal of Maps, 4(2), 10–24.'],
    ['the title at the end', 'Field, A. (2020). Reading maps along tidal rivers'],
  ])('finds the title in %s', (_, text) => expect(from(text)).toEqual(linked));

  it.each([
    ['a longer title', 'Field, A. (2020). Reading maps along tidal rivers for young sailors. Journal 4.'],
    ['a longer word', 'Field, A. Reading maps along tidal riversides. Journal 4'],
    ['a longer start', 'Field, A. (2020). On reading maps along tidal rivers. Journal 4.'],
    ['a subtitle', 'Field, A. (2020). Reading maps along tidal rivers: a second look. Journal 4.'],
    ['a dash and a subtitle', 'Field, A. (2020). Reading maps along tidal rivers – a second look. Journal 4.'],
    ['a title after a colon', 'Field, A. (2020). Lost at sea: reading maps along tidal rivers. Journal 4.'],
    ['a word in between', 'Field, A. Reading maps along the tidal rivers. Journal 4'],
    ['another author', 'Moss, K. (2020). Reading maps along tidal rivers. Journal 4.'],
    ['a longer family name', 'Fielding, K. (2020). Reading maps along tidal rivers. Journal 4.'],
    ['no author', 'Reading maps along tidal rivers. Journal 4, 2020.'],
    ['a comment', 'Field, A. (2020). Comment on “Reading maps along tidal rivers”. Journal 5.'],
    ['a correction', 'Field, A. (2020). Correction to: “Reading maps along tidal rivers.” Journal 5.'],
    ['a second part', 'Field, A. (2020). Reading maps along tidal rivers. Part II. Journal 5.'],
    ['a later visit', 'Field, A. (2020). Reading maps along tidal rivers, revisited. Journal 5.'],
  ])('leaves %s unmatched', (_, text) => expect(from(text)).toEqual([]));

  it('needs a known first author here', () => {
    expect(from(byField, {}, { firstAuthor: undefined })).toEqual([]);
  });
  it('drops a title whose identifier says otherwise', () => {
    expect(from(byField, { doi: '10.5555/other' }, { doi: '10.5555/tides' })).toEqual([]);
    expect(from(byField, { arxiv: '1810.04805' }, { arxiv: '1810.04806' })).toEqual([]);
    // A preprint's own DOI is one more name of the paper.
    expect(from(byField, { doi: '10.48550/arxiv.1810.04805' }, { doi: '10.5555/tides' })).toEqual(linked);
    expect(from(byField, { arxiv: '1810.04805' }, { doi: '10.5555/tides' })).toEqual(linked);
  });
  it('waits for a record that knows where titles end', () => {
    const old = { ...paper('a', undefined, {}, [cite(byField)]) };
    old.refs = old.refs.map(({ breaks: _, ...ref }) => ref);
    expect(links([old, tides()])).toEqual([]);
  });
  it('does not take the end of a shortened entry for the end of a title', () => {
    const start = 'Field, A. ' + 'Moss, K. '.repeat(100);
    for (let length = 340; length < 400; length++) {
      const text = start.slice(0, length).trimEnd() + '. ' + TIDES + ' for sailors. Journal';
      expect(from(text)).toEqual([]);
    }
  });
  it('finds titles that start with small words', () => {
    const survey = paper('s', 'A Survey of the Changing Northern Shorelines', { firstAuthor: 'snow' });
    expect(links([paper('a', undefined, {}, [cite('Snow, K. A survey of the changing northern shorelines. 2020')]), survey])).toEqual(['a s title']);
  });
  it('allows a year of difference, and no more', () => {
    const cited = (year?: number) => from(byField, { year }, { year: 2020 });
    expect([cited(2019), cited(2021), cited(undefined)]).toEqual(Array(3).fill(linked));
    expect([cited(2018), cited(2022)]).toEqual([[], []]);
  });
  it('lets the year choose between two editions, and drops the entry when it cannot', () => {
    const editions = [tides({ year: 2010 }, 'old'), tides({ year: 2020 }, 'new')];
    expect(links([paper('a', undefined, {}, [cite(byField, { year: 2020 })]), ...editions])).toEqual(['a new title']);
    expect(links([paper('a', undefined, {}, [cite(byField)]), ...editions])).toEqual([]);
  });
  it('drops an entry naming two papers, and ignores short titles', () => {
    const records = [tides(), reef(), paper('intro', 'Introduction', { firstAuthor: 'gray' })];
    expect(links([paper('a', undefined, {}, [cite(byField + '. ' + byHill)]), ...records])).toEqual([]);
    expect(links([paper('a', undefined, {}, [cite('Gray, F. Introduction. 2020')]), ...records])).toEqual([]);
  });
  it("ignores the paper's own title, and still finds the one it cites", () => {
    // A running header can end up inside an entry.
    const own = { ...tides({}, 'a'), refs: paper('a', undefined, {}, [cite(byHill + '. ' + byField), cite(byField)]).refs };
    expect(links([own, reef()])).toEqual(['a reef title']);
  });
});

describe('matching by identifier', () => {
  const doi = '10.5555/reef', arxiv = '1810.04805';
  const from = (...refs: Partial<ReferenceEntry29>[]) => paper('a', undefined, {}, refs);
  it('needs no title, and wins over one', () => {
    expect(links([from(cite(byField, { doi, year: 1990 })), reef({ doi }), tides()])).toEqual(['a reef exact']);
  });
  it('points at the most recently opened of several files, whichever identifier they share', () => {
    for (const id of [{ doi }, { arxiv }]) {
      expect(links([reef(id, 'later'), reef(id, 'earlier'), from(cite('Hill', id), cite(byHill))])).toEqual(['a later exact', 'a later title']);
    }
  });
  it('takes a preprint and its published version for one paper when an entry names both', () => {
    const files = [reef({ doi }, 'published'), reef({ arxiv }, 'preprint')];
    expect(links([...files, from(cite('Hill', { doi, arxiv }))])).toEqual(['a published exact']);
    expect(links([...files, from(cite(byHill))])).toEqual([]);
  });
  it('drops an identifier that two different papers carry', () => {
    expect(links([reef({ arxiv }), tides({ arxiv }), from(cite(byHill, { arxiv }))])).toEqual([]);
  });
  it('makes no connection between a paper and itself or its other file', () => {
    const { refs } = from(cite(byHill, { doi }), cite(byHill));
    expect(links([{ ...reef({ doi }, 'later'), refs }, { ...reef({ doi }, 'earlier'), refs }])).toEqual([]);
  });
  it('trusts no identifier when an entry holds two, or one cut by a line break', () => {
    const read = (text: string) => extractReferences(['References', '[1] ' + text.split('\n')[0], ...text.split('\n').slice(1), '[2] End.']
      .map((line, i) => ({ page: 1, text: line, top: .1 + i / 20, left: .1, height: .01 })))[0];
    expect(read('Hill, I. Reefs. doi:10.5555/reef')).toMatchObject({ doi });
    expect(read('Hill, I. Reefs. doi:10.5555/reef. Moss, K. doi:10.5555/moss').doi).toBeUndefined();
    expect(read('Hill, I. arXiv:1810.04805 and arXiv:1810.04806').arxiv).toBeUndefined();
    expect(read('Hill, I. Reefs. https://doi.org/10.1145/3292500.\n3330701').doi).toBeUndefined();
  });
});

it.runIf(process.env.LEXIPDF_PERF === '1')('matches 500 documents of 60 references within 60 ms', () => {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const words = (n: number) => Array.from({ length: n }, () => 'w' + next(4000).toString(36) + 'ord').join(' ');
  const names = Array.from({ length: 500 }, () => 'A study of ' + words(7));
  const records = names.map((name, i) => paper('d' + i, name, { year: 2000 + i % 20, firstAuthor: 'n' + i, doi: i % 3 ? '10.1/' + i : undefined },
    Array.from({ length: 60 }, (_, j) => {
      const cited = j < 6 ? next(500) : undefined;
      return { doi: j % 4 || cited !== undefined ? undefined : '10.9/' + j, year: cited === undefined ? 2001 : 2000 + cited % 20,
        norm: ['n' + cited, words(3), cited === undefined ? words(9) : names[cited], 'journal of', words(6), '12, 100-110, 2001'].join('. ') };
    })));
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now();
    expect(matchConnections(records).cites.size).toBeGreaterThan(450);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.info('Matching median (ms)', times[7]);
  expect(times[7]).toBeLessThanOrEqual(60);
});
