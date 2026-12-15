import {
  TEXT_INDEX_ALGORITHM, type FullTextEngine, type FullTextHit, type IndexProgress, type SearchToken, type TextIndexRecord,
} from '../../types/search';
import { readerStorage, textIndexStorage } from '../storage/db';
import type { postingReader } from './textIndex';
type Tokenizer = typeof import('./tokenize').searchTokens;

const capacity = 24;
const empty = (): IndexProgress => ({ done: 0, total: 0, running: false, enabled: true, partial: [], bytes: 0 });
let progress = empty();
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;
let revision = 0;

function publish(patch: Partial<IndexProgress>) {
  progress = { ...progress, ...patch };
  for (const listener of listeners) listener();
}

export function reportIndexerState(patch: Partial<Pick<IndexProgress, 'running' | 'enabled' | 'total'>>) {
  publish(patch);
}

export function registerIndexer(cancel?: () => void) {
  stop = cancel;
}

export async function refreshFullTextProgress(): Promise<IndexProgress> {
  const ticket = ++revision;
  const [sizes, ids] = await Promise.all([textIndexStorage.sizes(), readerStorage.listCachedDocumentIds()]);
  if (ticket === revision) publish({ done: sizes.count, bytes: sizes.bytes, partial: sizes.partial, total: ids.length });
  return progress;
}

type Word = SearchToken & { prefix?: boolean };
type Range = [number, number];
const fold = (text: string) => text.normalize('NFKC').toLowerCase();

function parse(text: string, searchTokens: Tokenizer) {
  const phrases: string[] = [];
  const rest = text.replace(/"([^"]+)"/g, (_, phrase: string) => {
    phrases.push(fold(phrase));
    return ' ';
  });
  const words: Word[] = searchTokens(rest, 'text');
  const last = words.at(-1);
  if (last && !last.han && last.end === rest.length) last.prefix = true;
  for (const phrase of phrases) words.push(...searchTokens(phrase, 'text'));
  return { words, phrases, han: [...rest.matchAll(/\p{Script=Han}+/gu)].map(match => match[0]) };
}

function verify(text: string, query: ReturnType<typeof parse>, searchTokens: Tokenizer) {
  const normalized = fold(text);
  const collapsed = normalized.replace(/\s+/gu, ' ');
  if (!query.phrases.every(p => collapsed.includes(p.replace(/\s+/gu, ' ')))
    || !query.han.every(h => normalized.includes(h))) return;
  const tokens = searchTokens(text, 'text');
  const ranges: Range[] = [];
  const exact: boolean[] = [];
  for (const word of query.words) {
    const before = ranges.length;
    let literal = false;
    for (const token of tokens) {
      if (token.term === word.term) literal = true;
      else if (!(word.prefix && token.term.startsWith(word.term)) && token.lemma !== word.term
        && (!word.lemma || (word.lemma !== token.lemma && word.lemma !== token.term))) continue;
      ranges.push([token.start, token.end]);
    }
    if (before === ranges.length) return;
    exact.push(literal);
  }
  return { ranges, exact };
}

function snippet(text: string, ranges: Range[]) {
  ranges.sort((a, b) => a[0] - b[0]);
  // A sliding window leaves one character at either edge for truncation.
  let best = 0, anchor = 0;
  for (let i = 0, j = 0; i < ranges.length; i++) {
    while (j < ranges.length && ranges[j][1] - ranges[i][0] <= 158) j++;
    if (j - i > best) {
      best = j - i;
      anchor = Math.floor((ranges[i][0] + ranges[j - 1][1]) / 2);
    }
  }
  let start = 0, end = text.length;
  if (end > 160) {
    start = Math.max(0, Math.min(anchor - 79, end - 158));
    end = start + 158;
    const inside = (i: number) => /[\p{Script=Latin}\d]/u.test(text[i - 1] ?? '') && /[\p{Script=Latin}\d]/u.test(text[i] ?? '');
    while (start < anchor && inside(start)) start++;
    while (end > anchor && inside(end)) end--;
    if (start === end) { start = Math.max(0, anchor - 79); end = start + 158; }
    if (/[\uDC00-\uDFFF]/.test(text[start])) start++;
    if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  }
  const leading = start ? '…' : '';
  const offset = leading.length - start;
  const marks: Range[] = [];
  for (const [a, b] of ranges) {
    if (a >= end || b <= start) continue;
    const left = Math.max(start, a) + offset, right = Math.min(end, b) + offset;
    const prev = marks.at(-1);
    if (prev && prev[1] >= left) prev[1] = Math.max(prev[1], right);
    else marks.push([left, right]);
  }
  return { snippet: leading + text.slice(start, end) + (end < text.length ? '…' : ''), marks };
}

type Options = {
  storage?: Pick<typeof textIndexStorage, 'ids' | 'get'>;
  onCandidates?: () => void;
};
type Entry = { record: TextIndexRecord; read?: ReturnType<typeof postingReader>; texts?: Promise<string[]> };

function engine({ storage = textIndexStorage, onCandidates }: Options = {}) {
  const cache = new Map<string, Entry>();
  function remember(record: TextIndexRecord) {
    const id = record.documentId;
    const previous = cache.get(id);
    const entry = previous?.record.builtAt === record.builtAt ? previous : { record };
    cache.delete(id);
    cache.set(id, entry);
    if (cache.size > capacity) cache.delete(cache.keys().next().value!);
    return entry;
  }
  function texts(record: TextIndexRecord) {
    const entry = remember(record);
    return entry.texts ??= import('./textIndex').then(codec => codec.decompressTexts(record.texts));
  }

  async function search(text: string, limit: number, signal?: AbortSignal) {
    const hits: FullTextHit[] = [];
    const none = { hits, total: 0, documents: 0 };
    if (!progress.enabled || !text.trim()) return none;
    signal?.throwIfAborted();
    const { postingReader, pagesForPrefix, searchTokens } = await import('./textIndex');
    const query = parse(text, searchTokens);
    if (!query.words.length) return none;
    const ids = await storage.ids();
    signal?.throwIfAborted();
    const records = await Promise.all(ids.map(id => cache.get(id)?.record ?? storage.get(id)));
    const df = query.words.map(() => 0);
    let pages = 0, length = 0;
    const candidates: { record: TextIndexRecord; page: number; score: number }[] = [];
    for (const record of records) {
      signal?.throwIfAborted();
      if (!record || record.algorithm !== TEXT_INDEX_ALGORITHM || record.pdfHash !== record.documentId) continue;
      pages += record.pageLengths.length;
      for (const n of record.pageLengths) length += n;
      const entry = cache.get(record.documentId) ?? { record };
      const read = entry.read ??= postingReader(record);
      const sets = query.words.map(({ term, lemma, prefix }, i) => {
        const matches = new Set(prefix ? pagesForPrefix(record, term, read) : read(term));
        if (lemma) for (const p of read(lemma)) matches.add(p);
        df[i] += matches.size;
        return matches;
      });
      for (const page of sets[0]) {
        if (sets.every(set => set.has(page))) candidates.push({ record, page, score: 0 });
      }
      if (records.length <= capacity) cache.set(record.documentId, entry);
    }
    const idf = df.map(n => Math.log(1 + (pages - n + 0.5) / (n + 0.5)));
    const weight = idf.reduce((sum, n) => sum + n, 0);
    for (const item of candidates) {
      const dl = item.record.pageLengths[item.page - 1];
      item.score = 2.2 / (1 + 1.2 * (0.25 + 0.75 * dl * pages / (length || 1)));
    }
    candidates.sort((a, b) => b.score - a.score);
    onCandidates?.();
    const groups = new Map<TextIndexRecord, typeof candidates>();
    for (const candidate of candidates) {
      const list = groups.get(candidate.record);
      if (list) list.push(candidate);
      else groups.set(candidate.record, [candidate]);
    }
    const docs = [...groups.keys()];
    const matched = new Set<string>();
    // Verify complete documents in bounded batches. Continue past phrase false positives.
    for (let i = 0; i < docs.length; i += capacity) {
      signal?.throwIfAborted();
      const batch = docs.slice(i, i + capacity);
      const loaded = await Promise.all(batch.map(texts));
      signal?.throwIfAborted();
      if (!progress.enabled) return none;
      batch.forEach((record, j) => {
        const { documentId } = record;
        for (const { page, score } of groups.get(record)!) {
          const value = loaded[j][page - 1];
          if (!value) continue;
          const match = verify(value, query, searchTokens);
          if (!match) continue;
          const bonus = match.exact.reduce((sum, exact, k) => sum + (exact ? idf[k] * 0.25 : 0), 0);
          hits.push({ documentId, page, score: score * (weight + bonus), ...snippet(value, match.ranges) });
          matched.add(documentId);
        }
      });
      if (hits.length >= limit) break;
    }
    hits.sort((a, b) => b.score - a.score);
    return { hits: hits.slice(0, limit), total: hits.length, documents: matched.size };
  }
  const api: FullTextEngine = {
    search,
    async pageText(documentId, page) {
      if (!progress.enabled) return;
      const record = cache.get(documentId)?.record ?? await storage.get(documentId);
      if (record) return (await texts(record))[page - 1];
    },
    progress: () => progress,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  return { api, cache };
}

export function createFullTextEngine(options?: Options): FullTextEngine {
  return engine(options).api;
}

const shared = engine();
export const fullTextEngine: FullTextEngine = shared.api;

export function invalidateFullText(id: string) {
  shared.cache.delete(id);
}

export async function removeFullTextIndex(): Promise<void> {
  stop?.();
  reportIndexerState({ enabled: false, running: false });
  await textIndexStorage.clear();
  shared.cache.clear();
  await refreshFullTextProgress();
}
