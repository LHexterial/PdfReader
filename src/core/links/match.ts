import type { Connection, MatchConnections, PaperLinksRecord } from '../phase29Contracts';
import { contentWords } from './normalize';

const share = (a: PaperLinksRecord, b: PaperLinksRecord, id: 'doi' | 'arxiv') =>
  a.identity[id] !== undefined && a.identity[id] === b.identity[id];
/** Two files of one paper. */
const samePaper = (a: PaperLinksRecord, b: PaperLinksRecord) => a === b || share(a, b, 'doi') || share(a, b, 'arxiv');
/** A first page can name another paper's identifier, so files that share one must not disagree about the title. */
const sameTitle = (a: PaperLinksRecord, b: PaperLinksRecord) => {
  const one = a.identity.titleNorm, two = b.identity.titleNorm;
  return !one || !two || one.includes(two) || two.includes(one);
};
const add = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const values = map.get(key);
  if (values) values.push(value);
  else map.set(key, [value]);
};

/**
 * Plan W1 · which papers here cite which. Pure. Pass the most recently opened first: of several files of one paper,
 * the first is the target. An entry that could mean two papers gives no connection.
 */
export const matchConnections: MatchConnections = records => {
  const byDoi = new Map<string, number[]>();
  const byArxiv = new Map<string, number[]>();
  // Titles by their first content word, with the two words after it: the plan's three-token shingle.
  const byWord = new Map<string, { second: string; third: string; index: number }[]>();
  records.forEach(({ identity: { doi, arxiv, titleNorm } }, index) => {
    if (doi) add(byDoi, doi, index);
    if (arxiv) add(byArxiv, arxiv, index);
    const [start] = titleNorm ? contentWords(titleNorm) : [];
    if (!titleNorm || !start) return;
    const words = titleNorm.split(' ');
    const [first, second, third] = words.slice(words.indexOf(start));
    if (third) add(byWord, first, { second, third, index });
  });

  /** The one paper the found files are, unless they are several. */
  function target(found: number[], agree: (a: PaperLinksRecord, b: PaperLinksRecord) => boolean) {
    const first = Math.min(...found);
    return found.every(index => agree(records[index], records[first])) ? records[first] : undefined;
  }
  function titled(from: PaperLinksRecord, norm: string, year?: number) {
    const words = norm.split(' ');
    const found: number[] = [];
    let text: string | undefined;
    for (let i = 0; i < words.length - 2; i++) {
      for (const { second, third, index } of byWord.get(words[i]) ?? []) {
        if (words[i + 1] !== second || words[i + 2] !== third || found.includes(index)) continue;
        const { identity } = records[index];
        if (year && identity.year && Math.abs(year - identity.year) > 1) continue;
        text ??= ' ' + norm + ' ';
        if (text.includes(' ' + identity.titleNorm + ' ') && !samePaper(from, records[index])) found.push(index);
      }
    }
    return found.length ? target(found, samePaper) : undefined;
  }

  const cites = new Map<string, Connection[]>();
  const citedBy = new Map<string, Connection[]>();
  for (const from of records) {
    from.refs.forEach(({ doi, arxiv, norm, year, label, page, top }, refIndex) => {
      const exact = [...(doi && byDoi.get(doi) || []), ...(arxiv && byArxiv.get(arxiv) || [])];
      // An identifier settles what the entry means, even when that is this paper or two different ones.
      const to = exact.length ? target(exact, sameTitle) : titled(from, norm, year);
      if (!to || samePaper(from, to)) return;
      const connection: Connection = { from: from.documentId, to: to.documentId, refIndex, label, page, top,
        confidence: exact.length ? 'exact' : 'title' };
      add(cites, connection.from, connection);
      add(citedBy, connection.to, connection);
    });
  }
  return { cites, citedBy, builtAt: Date.now() };
};
