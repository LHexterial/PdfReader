import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SearchMatch } from '../../types';
import { TextSegmenter } from '../text/segmenter';

const TEXT_OPTIONS = { includeMarkedContent: true, disableNormalization: true };
export { TEXT_OPTIONS };

type TextRun = { str: string; hasEOL?: boolean };
type SourceRange = { run: number; from: number; to: number };
interface PageIndex {
  text: string;
  ranges: (SourceRange | null)[];
}

export interface IndexedMatch extends SearchMatch {
  snippetStart: number;
  snippetEnd: number;
  ranges: SourceRange[];
}

export function indexText(runs: readonly TextRun[]): PageIndex {
  let text = '';
  const ranges: PageIndex['ranges'] = [];
  const addSpace = (range: SourceRange | null) => {
    if (!text || text.endsWith(' ')) return;
    text += ' ';
    ranges.push(range);
  };

  runs.forEach(({ str, hasEOL }, run) => {
    // Segment graphemes so decomposed accents and ligatures retain their original DOM offsets.
    for (const { segment, index } of graphemes.segment(str)) {
      const range = { run, from: index, to: index + segment.length };
      for (const char of segment.normalize('NFKC')) {
        if (/\s/u.test(char)) {
          addSpace(range);
        } else {
          text += char;
          for (let i = 0; i < char.length; i++) ranges.push(range);
        }
      }
    }
    if (hasEOL) addSpace(null);
  });

  return { text, ranges };
}

const graphemes = new TextSegmenter(undefined, { granularity: 'grapheme' });

export function normalizeQuery(query: string) {
  return query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function findMatches(index: PageIndex, pageNumber: number, rawQuery: string): IndexedMatch[] {
  const query = normalizeQuery(rawQuery);
  if (!query) return [];
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches: IndexedMatch[] = [];
  for (const match of index.text.matchAll(new RegExp(literal, 'giu'))) {
    const start = match.index;
    const end = start + match[0].length;
    const before = Math.max(0, start - 43);
    const after = Math.min(index.text.trimEnd().length, end + 53);
    const prefix = before ? '…' : '';
    const suffix = after < index.text.trimEnd().length ? '…' : '';
    const ranges: SourceRange[] = [];
    for (let i = start; i < end; i++) {
      const range = index.ranges[i];
      if (!range) continue;
      const last = ranges.at(-1);
      if (last && last.run === range.run && range.from <= last.to) {
        last.to = Math.max(last.to, range.to);
      } else {
        ranges.push({ ...range });
      }
    }
    matches.push({
      id: `${pageNumber}:${start}`,
      pageNumber,
      matchIndex: start,
      query: rawQuery.trim(),
      snippet: prefix + index.text.slice(before, after) + suffix,
      snippetStart: prefix.length + start - before,
      snippetEnd: prefix.length + end - before,
      ranges,
    });
  }
  return matches;
}

const documentIndexes = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageIndex>>>();

async function getIndex(doc: PDFDocumentProxy, pageNumber: number) {
  let pages = documentIndexes.get(doc);
  if (!pages) {
    pages = new Map();
    documentIndexes.set(doc, pages);
  }
  const existing = pages.get(pageNumber);
  if (existing) return existing;
  const cache = pages;
  const pending = doc.getPage(pageNumber)
    .then((page) => page.getTextContent(TEXT_OPTIONS))
    .then(({ items }) => indexText(items.filter((item) => 'str' in item)))
    .catch((error: unknown) => {
      cache.delete(pageNumber);
      throw error;
    });
  pages.set(pageNumber, pending);
  return pending;
}

export async function searchDocument(
  doc: PDFDocumentProxy,
  query: string,
  signal?: AbortSignal,
): Promise<IndexedMatch[]> {
  if (!normalizeQuery(query)) return [];
  let next = 1;
  const pageMatches: IndexedMatch[][] = new Array(doc.numPages);
  await Promise.all(Array.from({ length: Math.min(doc.numPages, 4) }, async () => {
    while (next <= doc.numPages) {
      signal?.throwIfAborted();
      const pageNumber = next++;
      const index = await getIndex(doc, pageNumber);
      signal?.throwIfAborted();
      pageMatches[pageNumber - 1] = findMatches(index, pageNumber, query);
    }
  }));
  return pageMatches.flat();
}

export function groupMatches(matches: readonly IndexedMatch[]) {
  const groups = new Map<number, IndexedMatch[]>();
  for (const match of matches) {
    let group = groups.get(match.pageNumber);
    if (!group) groups.set(match.pageNumber, group = []);
    group.push(match);
  }
  return groups;
}

export function nextMatchIndex(current: number, step: 1 | -1, count: number) {
  if (!count) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

export function decorateMatches(
  divs: readonly HTMLElement[],
  strings: readonly string[],
  matches: readonly IndexedMatch[],
  activeId: string | null,
): HTMLElement[] {
  const byRun = new Map<number, Array<SourceRange & { id: string }>>();
  for (const { ranges, id } of matches) {
    for (const range of ranges) {
      let items = byRun.get(range.run);
      if (!items) byRun.set(range.run, items = []);
      items.push({ ...range, id });
    }
  }

  const modified: HTMLElement[] = [];
  byRun.forEach((ranges, run) => {
    const div = divs[run];
    if (!div) return;
    const text = strings[run];
    const content = document.createDocumentFragment();
    let offset = 0;
    for (const { from, to, id } of ranges) {
      if (to <= offset) {
        if (id === activeId) {
          const previous = content.lastElementChild;
          if (previous) previous.classList.add('active');
        }
        continue;
      }
      content.append(text.slice(offset, from));
      const mark = document.createElement('mark');
      mark.className = id === activeId ? 'pdf-match active' : 'pdf-match';
      mark.textContent = text.slice(Math.max(offset, from), to);
      content.append(mark);
      offset = to;
    }
    content.append(text.slice(offset));
    div.replaceChildren(content);
    modified.push(div);
  });
  return modified;
}
