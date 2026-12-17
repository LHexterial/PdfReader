import { TEXT_INDEX_ALGORITHM, type TextIndexRecord } from '../../types/search';
import { searchTokens } from './tokenize';

type Index = Pick<TextIndexRecord, 'postings' | 'vocabulary' | 'pageLengths'>;
export type Encoded = Index & { texts: Blob };

function writeVarint(out: number[], n: number) {
  while (n >= 128) {
    out.push((n & 127) | 128);
    n >>>= 7;
  }
  out.push(n);
}

function readVarint(bytes: Uint8Array, cursor: { position: number }) {
  let value = 0;
  for (let shift = 0; shift <= 28 && cursor.position < bytes.length; shift += 7) {
    const byte = bytes[cursor.position++];
    value |= (byte & 127) << shift;
    if (byte < 128) return value >>> 0;
  }
  throw new RangeError('Invalid posting');
}

export function pageTokensFromText(text: string) {
  const tokens = searchTokens(text, 'text');
  const terms: string[] = [];
  for (const { term, lemma } of tokens) {
    terms.push(term);
    if (lemma && lemma !== term) terms.push(lemma);
  }
  return { terms, length: tokens.length };
}

export function encode(pages: readonly (readonly string[])[], _texts?: readonly string[], lengths?: readonly number[]) {
  const pageLengths = new Uint16Array(pages.length);
  const lists = new Map<string, number[]>();
  pages.forEach((terms, i) => {
    pageLengths[i] = Math.min(65535, lengths?.[i] ?? terms.length);
    for (const term of new Set(terms)) {
      const list = lists.get(term);
      if (list) list.push(i + 1);
      else lists.set(term, [i + 1]);
    }
  });
  const vocabulary = [...lists.keys()].sort();
  const table: number[] = [];
  const blocks: number[] = [];
  for (const term of vocabulary) {
    const start = blocks.length;
    let previous = 0;
    for (const page of lists.get(term)!) {
      writeVarint(blocks, page - previous);
      previous = page;
    }
    writeVarint(table, blocks.length - start);
  }
  const postings = new Uint8Array(table.length + blocks.length);
  postings.set(table);
  postings.set(blocks, table.length);
  return { postings, vocabulary, pageLengths };
}

function lowerBound(words: readonly string[], term: string) {
  let left = 0, right = words.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (words[mid] < term) left = mid + 1;
    else right = mid;
  }
  return left;
}

export function termsWithPrefix(words: readonly string[], prefix: string) {
  const start = lowerBound(words, prefix);
  let end = start;
  while (words[end]?.startsWith(prefix)) end++;
  return words.slice(start, end);
}

// Decode the directory once, leaving posting blocks compressed until requested.
export function postingReader({ postings, vocabulary }: Index) {
  const cursor = { position: 0 };
  const offsets = new Uint32Array(vocabulary.length + 1);
  for (let i = 0; i < vocabulary.length; i++) offsets[i + 1] = offsets[i] + readVarint(postings, cursor);
  const base = cursor.position;
  return (term: string) => {
    const i = lowerBound(vocabulary, term);
    const pages: number[] = [];
    if (vocabulary[i] !== term) return pages;
    const block = { position: base + offsets[i] };
    let page = 0;
    while (block.position < base + offsets[i + 1]) pages.push(page += readVarint(postings, block));
    return pages;
  };
}

export function decode(record: Index) {
  const read = postingReader(record);
  return new Map(record.vocabulary.map(term => [term, read(term)]));
}

export function pagesFor(record: Index, term: string) {
  return postingReader(record)(term);
}

export function pagesForPrefix(record: Index, prefix: string, read = postingReader(record)) {
  return [...new Set(termsWithPrefix(record.vocabulary, prefix).flatMap(read))].sort((a, b) => a - b);
}

export async function compressTexts(pageTexts: readonly string[]) {
  const json = JSON.stringify(pageTexts);
  if (typeof CompressionStream !== 'function') return new Blob([json], { type: 'application/json' });
  const stream = new Response(json).body!.pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(stream).arrayBuffer()], { type: 'application/gzip' });
}

async function bytes(blob: Blob) {
  if (blob.arrayBuffer) return blob.arrayBuffer();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export async function decompressTexts(blob: Blob): Promise<string[]> {
  if (blob.type === 'application/gzip' && typeof DecompressionStream === 'function') {
    const stream = new Response(await bytes(blob)).body!.pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  return JSON.parse(blob.text ? await blob.text() : new TextDecoder().decode(await bytes(blob)));
}

export async function buildIndex(pageTokens: readonly (readonly string[])[], pageTexts: readonly string[],
  lengths?: readonly number[]): Promise<Encoded> {
  return { ...encode(pageTokens, pageTexts, lengths), texts: await compressTexts(pageTexts) };
}

type Source = Pick<TextIndexRecord, 'documentId' | 'pdfHash' | 'builtAt'> & (
  { pageTokens: readonly (readonly string[])[]; pageTexts: readonly string[]; lengths?: readonly number[] }
  | { pages: number; build: (count: number) => Promise<Encoded> }
);

// The worker retains the source pages for cap retries, so only compressed results cross threads.
export async function saveIndexWithCap(source: Source, put: (record: TextIndexRecord) => Promise<void> =
  async record => (await import('../storage/textIndexStorage')).textIndexStorage.put(record)) {
  const { documentId, pdfHash, builtAt } = source;
  const pages = 'pages' in source ? source.pages : source.pageTokens.length;
  let low = 1, high = pages, count = pages;
  let best: TextIndexRecord | undefined;
  while (low <= high) {
    const data = 'build' in source ? await source.build(count) : await buildIndex(
      source.pageTokens.slice(0, count), source.pageTexts.slice(0, count), source.lengths?.slice(0, count));
    const record: TextIndexRecord = { documentId, pdfHash, builtAt, pages, algorithm: TEXT_INDEX_ALGORITHM, ...data };
    if (count < pages) record.partial = { indexedPages: count };
    try {
      await put(record);
      best = record;
      low = count + 1;
    } catch (error) {
      if (!(error instanceof RangeError && error.message === 'text-index-cap')) throw error;
      high = count - 1;
    }
    count = Math.floor((low + high) / 2);
  }
  return best;
}

export function createPageBuffer() {
  const terms: string[][] = [], lengths: number[] = [], texts: string[] = [];
  return {
    add(page: number, text: string) {
      const tokens = pageTokensFromText(text);
      terms[page - 1] = tokens.terms;
      lengths[page - 1] = tokens.length;
      texts[page - 1] = text;
    },
    finish(count = texts.length) {
      return buildIndex(terms.slice(0, count), texts.slice(0, count), lengths.slice(0, count));
    },
  };
}
export { searchTokens };
export const codecUrl = import.meta.url;
