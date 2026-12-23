import { describe, expect, it } from 'vitest';
import { LINKS_ALGORITHM, type PaperIdentity, type PaperLinksRecord, type ReferenceEntry29 } from '../src/core/phase29Contracts';
import { matchConnections } from '../src/core/links/match';
import { contentWords, entry, title } from '../src/core/links/normalize';
import { extractReferences } from '../src/core/links/references';
import { expectedConnections, library29 } from './fixtures/library29';

function paper(documentId: string, name: string | undefined, identity: Partial<PaperIdentity> = {}, refs: Partial<ReferenceEntry29>[] = []): PaperLinksRecord {
  const norm = title(name ?? '');
  return { documentId, algorithm: LINKS_ALGORITHM, builtAt: 1,
    identity: { source: 'detected', title: name, titleNorm: norm.length >= 24 && contentWords(norm).length >= 4 ? norm : undefined, ...identity },
    refs: refs.map(ref => ({ page: 9, top: .5, ...ref, norm: entry(ref.norm ?? '') })) };
}
const links = (records: PaperLinksRecord[]) => [...matchConnections(records).cites.values()].flat()
  .map(({ from, to, confidence }) => [from, to, confidence].join(' ')).sort();
const TIDES = 'Reading Maps Along Tidal Rivers', REEF = 'Mapping Coral Reefs From Space';
const cite = (norm: string, more: Partial<ReferenceEntry29> = {}) => ({ norm, ...more });

describe('the fixture library', () => {
  const records = [...library29].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).map(({ id, title: name, doi, arxiv, year, lines }) =>
    ({ ...paper(id, name, { doi, arxiv, year }), refs: extractReferences(lines) }));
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
  it('needs the whole title on word boundaries', () => {
    const tides = paper('tides', TIDES);
    const from = (norm: string) => links([paper('a', undefined, {}, [cite(norm)]), tides]);
    expect(from('Field, A. Reading maps along tidal rivers. Journal 4')).toEqual(['a tides title']);
    expect(from('Field, A. Reading maps along tidal riversides. Journal 4')).toEqual([]);
    expect(from('Field, A. Reading maps along the tidal rivers')).toEqual([]);
    expect(from('Field, A. Proofreading maps along tidal rivers')).toEqual([]);
  });
  it('finds titles that start with small words', () => {
    const survey = paper('s', 'A Survey of the Changing Northern Shorelines');
    expect(links([paper('a', undefined, {}, [cite('Snow. A survey of the changing northern shorelines. 2020')]), survey])).toEqual(['a s title']);
  });
  it('allows a year of difference, and no more', () => {
    const tides = paper('tides', TIDES, { year: 2020 });
    const from = (year?: number) => links([paper('a', undefined, {}, [cite(TIDES, { year })]), tides]);
    expect([from(2019), from(2021), from(undefined)]).toEqual(Array(3).fill(['a tides title']));
    expect([from(2018), from(2022)]).toEqual([[], []]);
  });
  it('lets the year choose between two editions, and drops the entry when it cannot', () => {
    const editions = [paper('old', TIDES, { year: 2010 }), paper('new', TIDES, { year: 2020 })];
    expect(links([paper('a', undefined, {}, [cite(TIDES, { year: 2020 })]), ...editions])).toEqual(['a new title']);
    expect(links([paper('a', undefined, {}, [cite(TIDES)]), ...editions])).toEqual([]);
  });
  it('drops an entry naming two papers, and ignores short titles', () => {
    const records = [paper('tides', TIDES), paper('reef', REEF), paper('intro', 'Introduction')];
    expect(links([paper('a', undefined, {}, [cite(TIDES + '. ' + REEF)]), ...records])).toEqual([]);
    expect(links([paper('a', undefined, {}, [cite('Gray. Introduction. 2020')]), ...records])).toEqual([]);
  });
  it("ignores the paper's own title, and still finds the one it cites", () => {
    // A running header can end up inside an entry.
    const records = [paper('a', TIDES, {}, [cite('Hill. ' + REEF + ' 12 ' + TIDES), cite(TIDES)]), paper('reef', REEF)];
    expect(links(records)).toEqual(['a reef title']);
  });
});

describe('matching by identifier', () => {
  it('needs no title, and wins over one', () => {
    const records = [paper('reef', REEF, { doi: '10.5555/reef' }), paper('tides', TIDES)];
    expect(links([paper('a', undefined, {}, [cite(TIDES, { doi: '10.5555/reef', year: 1990 })]), ...records])).toEqual(['a reef exact']);
  });
  it('points at the most recently opened of several files, whichever identifier they share', () => {
    for (const id of [{ doi: '10.5555/reef' }, { arxiv: '1810.04805' }]) {
      const files = [paper('later', REEF, id), paper('earlier', REEF, id)];
      expect(links([...files, paper('a', undefined, {}, [cite('Hill', id), cite(REEF)])])).toEqual(['a later exact', 'a later title']);
    }
  });
  it('takes a preprint and its published version for one paper when an entry names both', () => {
    const files = [paper('published', REEF, { doi: '10.5555/reef' }), paper('preprint', REEF, { arxiv: '1810.04805' })];
    expect(links([...files, paper('a', undefined, {}, [cite('Hill', { doi: '10.5555/reef', arxiv: '1810.04805' })])])).toEqual(['a published exact']);
    expect(links([...files, paper('a', undefined, {}, [cite(REEF)])])).toEqual([]);
  });
  it('drops an identifier that two different papers carry', () => {
    const files = [paper('reef', REEF, { arxiv: '1810.04805' }), paper('tides', TIDES, { arxiv: '1810.04805' })];
    expect(links([...files, paper('a', undefined, {}, [cite('Hill. ' + REEF, { arxiv: '1810.04805' })])])).toEqual([]);
  });
  it('makes no connection between a paper and itself or its other file', () => {
    const id = { doi: '10.5555/reef' };
    expect(links([paper('later', REEF, id, [cite(REEF, id), cite(REEF)]), paper('earlier', REEF, id, [cite(REEF, id), cite(REEF)])])).toEqual([]);
  });
});

it.runIf(process.env.LEXIPDF_PERF === '1')('matches 500 documents of 60 references within 60 ms', () => {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const words = (n: number) => Array.from({ length: n }, () => 'w' + next(4000).toString(36) + 'ord').join(' ');
  const names = Array.from({ length: 500 }, () => 'A study of ' + words(7));
  const records = names.map((name, i) => paper('d' + i, name, { year: 2000 + i % 20, doi: i % 3 ? '10.1/' + i : undefined },
    Array.from({ length: 60 }, (_, j) => {
      const cited = j < 6 ? next(500) : undefined;
      return { doi: j % 4 ? undefined : '10.9/' + j, year: cited === undefined ? 2001 : 2000 + cited % 20,
        norm: [words(4), cited === undefined ? words(9) : names[cited], 'journal of', words(6), '12 100 110 2001'].join(' ') };
    })));
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now();
    expect(matchConnections(records).cites.size).toBeGreaterThan(450);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.info('Matching median (ms)', times[7]);
  expect(times[7]).toBeLessThanOrEqual(60);
});
