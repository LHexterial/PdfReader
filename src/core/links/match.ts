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
const preprint = /^10\.(?:48550|1101|21203|31234|31219|26434|2139)\//;
/** Different numbers of one kind are different papers. A preprint's own DOI doesn't contradict the publisher's. */
const differ = (a: { doi?: string; arxiv?: string }, b: { doi?: string; arxiv?: string }) =>
  a.arxiv !== undefined && b.arxiv !== undefined && a.arxiv !== b.arxiv
  || a.doi !== undefined && b.doi !== undefined && a.doi !== b.doi && !preprint.test(a.doi) && !preprint.test(b.doi);
// "Comment on: Title" and "Title. Part II" name another paper than "Title".
const about = /\b(?:comments?|commentary|corrections?|corrigendum|errat(?:um|a)|addendum|repl(?:y|ies)|responses?|rejoinder|retraction|reviews?|discussion)(?: (?:on|to|of|for|the|article|paper))*$/;
const sequel = /^(?:part|ii|iii|iv|revisited|continued|comments?|corrigendum|errat(?:um|a)|addendum|reply|response|rejoinder|retraction)\b/;
const add = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const values = map.get(key);
  if (values) values.push(value);
  else map.set(key, [value]);
};

/**
 * Plan W1 · which papers here cite which. Pure. Pass the most recently opened first: of several files of one paper,
 * the first is the target. An entry that could mean two papers gives no connection. Without an identifier, an entry
 * must hold the whole title between punctuation, and the first author's family name.
 */
export const matchConnections: MatchConnections = records => {
  const byDoi = new Map<string, number[]>();
  const byArxiv = new Map<string, number[]>();
  // Titles by their first content word, with the two words after it: the plan's three-token shingle.
  const byWord = new Map<string, { second: string; third: string; start: number; length: number; index: number }[]>();
  records.forEach(({ identity: { doi, arxiv, titleNorm } }, index) => {
    if (doi) add(byDoi, doi, index);
    if (arxiv) add(byArxiv, arxiv, index);
    const [start] = titleNorm ? contentWords(titleNorm) : [];
    if (!titleNorm || !start) return;
    const words = titleNorm.split(' ');
    const at = words.indexOf(start);
    const [first, second, third] = words.slice(at);
    if (third) add(byWord, first, { second, third, start: at, length: words.length, index });
  });

  /** The one paper the found files are, unless they are several. */
  function target(found: number[], agree: (a: PaperLinksRecord, b: PaperLinksRecord) => boolean) {
    const first = Math.min(...found);
    return found.every(index => agree(records[index], records[first])) ? records[first] : undefined;
  }
  function titled(from: PaperLinksRecord, ref: PaperLinksRecord['refs'][number]) {
    const { norm, year, breaks } = ref;
    if (!breaks) return;
    const words = norm.split(' ');
    const found: number[] = [];
    for (let i = 0; i < words.length - 2; i++) {
      for (const { second, third, start, length, index } of byWord.get(words[i]) ?? []) {
        if (words[i + 1] !== second || words[i + 2] !== third || found.includes(index)) continue;
        const { identity } = records[index];
        const { titleNorm, firstAuthor } = identity;
        if (!titleNorm || !firstAuthor || differ(ref, identity)) continue;
        if (year && identity.year && Math.abs(year - identity.year) > 1) continue;
        const at = i - start, end = at + length;
        if (!breaks.includes(at) || !breaks.includes(end) || words.slice(at, end).join(' ') !== titleNorm) continue;
        const before = words.slice(0, at).join(' '), after = words.slice(end).join(' ');
        // The author stands outside the title, usually before it.
        if (!(' ' + before + ' | ' + after + ' ').includes(' ' + firstAuthor + ' ') || about.test(before) || sequel.test(after)) continue;
        if (!samePaper(from, records[index])) found.push(index);
      }
    }
    return found.length ? target(found, samePaper) : undefined;
  }

  const cites = new Map<string, Connection[]>();
  const citedBy = new Map<string, Connection[]>();
  for (const from of records) {
    from.refs.forEach((ref, refIndex) => {
      const { doi, arxiv, label, page, top } = ref;
      const exact = [...(doi && byDoi.get(doi) || []), ...(arxiv && byArxiv.get(arxiv) || [])];
      // An identifier settles what the entry means, even when that is this paper or two different ones.
      const to = exact.length ? target(exact, sameTitle) : titled(from, ref);
      if (!to || samePaper(from, to)) return;
      const connection: Connection = { from: from.documentId, to: to.documentId, refIndex, label, page, top,
        confidence: exact.length ? 'exact' : 'title' };
      add(cites, connection.from, connection);
      add(citedBy, connection.to, connection);
    });
  }
  return { cites, citedBy, builtAt: Date.now() };
};
