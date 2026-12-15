import type { SearchField, SearchToken } from '../../types';
import { searchTokens } from './tokenize';

export const FIELD_BOOSTS = {
  note: 3, word: 2.5, quote: 2.2, term: 2.2, bookmark: 1.8,
  context: 1.6, heading: 1.5, name: 1.5, text: 1,
} satisfies Record<SearchField, number>;

export type ParsedTerm = Pick<SearchToken, 'term' | 'lemma' | 'han'>;
export interface ParsedQuery {
  raw: string;
  terms: ParsedTerm[];
  phrases: string[][];
  prefix?: string;
}

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');

export function parseQuery(raw: string): ParsedQuery {
  const phrases: string[][] = [];
  const terms: ParsedTerm[] = [];
  const rest = raw.replace(/"([^"]*)"/gu, (_, phrase: string) => {
    const tokens = searchTokens(phrase, 'text');
    if (tokens.length) {
      phrases.push(tokens.map(t => t.term));
      terms.push(...tokens);
    }
    return ' ';
  });
  const words = searchTokens(rest, 'text');
  const last = words.at(-1);
  const prefix = last && !last.han && !/[\s"]$/u.test(raw) ? last.term : undefined;
  return { raw, phrases, terms: terms.concat(words), prefix };
}

// Verify the original separators as well as word boundaries. Bigrams overlap,
// so joining the parsed tokens would duplicate characters in Han phrases.
export function phrasePatterns(query: ParsedQuery): RegExp[] {
  const patterns: RegExp[] = [];
  for (const [, phrase] of query.raw.matchAll(/"([^"]*)"/gu)) {
    if (!searchTokens(phrase, 'text').length) continue;
    const text = normalize(phrase);
    const left = /^[\p{Script=Latin}\d]/u.test(text) ? '(?<![\\p{Script=Latin}\\p{M}\\d])' : '';
    const right = /[\p{Script=Latin}\d]$/u.test(text) ? '(?![\\p{Script=Latin}\\p{M}\\d])' : '';
    patterns.push(new RegExp(left + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + right, 'u'));
  }
  return patterns;
}

export function matchesPhrases(fields: readonly string[], patterns: readonly RegExp[]) {
  return patterns.every(pattern => fields.some(text => pattern.test(normalize(text))));
}

export function bm25Score(tf: number, df: number, count: number, length: number, average: number,
  field: SearchField = 'text', exact = false): number {
  if (!tf || !df || !average) return 0;
  const idf = Math.log1p((count - df + 0.5) / (df + 0.5));
  return idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * length / average))
    * FIELD_BOOSTS[field] * (exact ? 1.25 : 1);
}

export function matchesTerm(token: ParsedTerm, word: ParsedTerm, prefix?: string) {
  return token.term === word.term || token.lemma === word.term || word.lemma === token.term
    || (!!word.lemma && token.lemma === word.lemma)
    || (word.term === prefix && token.term.startsWith(prefix));
}

export function buildSnippet(text: string, query: ParsedQuery | readonly string[], maxLength = 160,
  field: SearchField = 'text'): { snippet: string; marks: [number, number][] } {
  const limit = Math.min(160, Math.floor(maxLength));
  if (limit < 3) return { snippet: text.length <= limit ? text : limit > 0 ? '…' : '', marks: [] };
  const parsed = 'terms' in query ? query : parseQuery(query.join(' ') + ' ');
  const hits = searchTokens(text, field)
    .filter(t => parsed.terms.some(q => matchesTerm(t, q, parsed.prefix)))
    .sort((a, b) => a.start - b.start);
  let start = 0, end = text.length;
  if (end > limit) {
    const width = limit - 2;
    let best = 0, first = 0, last = 0;
    for (let i = 0, j = 0; i < hits.length; i++) {
      while (j <= i && hits[i].end - hits[j].start > width) j++;
      if (i - j + 1 > best) {
        best = i - j + 1;
        first = hits[j].start;
        last = hits[i].end;
      }
    }
    start = Math.max(0, Math.min(end - width, Math.floor((first + last - width) / 2)));
    end = start + width;
    const inside = (i: number) => i > 0 && i < text.length &&
      /[\p{Script=Latin}\p{M}\d]/u.test(text[i - 1]) && /[\p{Script=Latin}\p{M}\d]/u.test(text[i]);
    while (start < first && (inside(start) || /\s/u.test(text[start]))) start++;
    while (end > last && (inside(end) || /\s/u.test(text[end - 1]))) end--;
    if (end <= start) end = start + width;
    if (/[\uDC00-\uDFFF]/u.test(text[start])) start++;
    if (/[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
  }
  const snippet = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  const marks: [number, number][] = [];
  const offset = (start ? 1 : 0) - start;
  for (const hit of hits) {
    if (hit.start >= end || hit.end <= start) continue;
    const a = Math.max(start, hit.start) + offset, b = Math.min(end, hit.end) + offset;
    const prev = marks.at(-1);
    if (prev && a <= prev[1]) prev[1] = Math.max(prev[1], b);
    else marks.push([a, b]);
  }
  return { snippet, marks };
}

export { parseQuery as parse, buildSnippet as snippet };
