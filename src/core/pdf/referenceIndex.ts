import type { SubscribeReferenceProgress } from '../phase24Contracts';
import { cleanPdfText } from '../text/cleanPdfText';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pageRenderCache from './pageRenderCache';
import { peekPageLayout } from './paragraphCache';

/**
 * Text-pattern reference index for PDFs without link annotations (Word exports, OCR): figure / table / algorithm /
 * equation captions and numbered bibliography entries, so "Figure 3" or "[12]" in the body can be previewed.
 * Accuracy over coverage: anything that cannot be placed unambiguously is left out.
 */

export type ReferenceKind = 'figure' | 'table' | 'algorithm' | 'equation' | 'reference';

export interface ReferenceEntry {
  caption?: string;
  text?: string;
  kind: ReferenceKind;
  /** Normalized label: "3", "3.2", "s1", "4", "iv" or a citation number. */
  label: string;
  pageNumber: number;
  /** Normalized position of the caption or entry line on the unrotated page (0 = top). */
  top: number;
}

export interface FigureEntry {
  key: string;                // referenceKey(kind, label)
  kind: 'figure' | 'table' | 'algorithm';
  label: string;              // normalized, as ReferenceEntry.label
  caption: string;            // ReferenceEntry.caption ?? ''
  pageNumber: number;
  top: number;                // caption line top, normalized, unrotated
}

export interface ReferenceIndex {
  readonly figures: readonly FigureEntry[];
  entries: ReadonlyMap<string, ReferenceEntry>;
  get size(): number;
}

/** One text line of a page, in reading order. */
export interface IndexLine {
  text: string;
  /** Normalized top of the line on the unrotated page. */
  top: number;
  /** Font height as a fraction of the page height. */
  fontSize: number;
}

export interface IndexPage {
  pageNumber: number;
  lines: readonly IndexLine[];
}

export interface TextReferenceMatch {
  start: number;
  end: number;
  /** The text as written, e.g. "Fig. 3a" or "[3–5]". */
  label: string;
  /** Index keys to try in order; the first that resolves wins. */
  keys: string[];
}

const KIND_BY_PREFIX: Record<string, ReferenceKind> = {
  figure: 'figure', fig: 'figure', figs: 'figure', '图': 'figure',
  table: 'table', tab: 'table', '表': 'table',
  algorithm: 'algorithm', alg: 'algorithm', '算法': 'algorithm',
  equation: 'equation', eq: 'equation', eqn: 'equation', '公式': 'equation',
};

function kindOf(prefix: string): ReferenceKind | undefined {
  return KIND_BY_PREFIX[prefix.toLowerCase().replace(/\.$/, '')];
}

export function referenceKey(kind: ReferenceKind, label: string) {
  return `${kind}:${label.toLowerCase().replace(/[()\s]/g, '').replace(/．/g, '.')}`;
}

// Captions: a line that starts with the prefix and a number followed by punctuation (English) or by
// punctuation / whitespace (Chinese). Roman numerals are accepted for IEEE-style "TABLE IV" lines.
const EN_CAPTION = /^\s*(Figure|Fig\.|Table|Algorithm|Equation)\s*(S?\d+(?:\.\d+)*[a-z]?|\(\d+\)|[IVXL]+)\s*(?:[:.：．|]|$)/i;
const ZH_CAPTION = /^\s*(图|表|算法|公式)\s*(S?\d+(?:[.．-]\d+)*[a-z]?|\(\d+\))(?:\s|[:.：．、]|$)/;
const REFERENCES_HEADING = /^\s*(?:[\dIVX]+\.?\s+)?(References|Bibliography|Works Cited|参考文献)\s*$/i;
const END_REFERENCES_HEADING = /^\s*(?:(?:\d+(?:\.\d+)*|[IVXL]+)\.?\s+)?(?:(?:Appendix|Appendices|Supplementary|Acknowledg(?:e)?ments?)\b|附录|致谢)/i;
const BRACKET_ENTRY = /^\s*\[(\d{1,4})\]/;
const DOTTED_ENTRY = /^\s*(\d{1,4})\.\s+\S/;

export function parseCaption(text: string): { kind: ReferenceKind; label: string } | undefined {
  const match = EN_CAPTION.exec(text) ?? ZH_CAPTION.exec(text);
  if (!match) return undefined;
  const kind = kindOf(match[1]);
  if (!kind) return undefined;
  const raw = match[2];
  // Roman numerals only make sense for tables; "Figure I" is far more likely prose.
  if (/^[IVXL]+$/i.test(raw) && (kind !== 'table' || !/^[IVXL]+$/.test(raw))) return undefined;
  return { kind, label: raw.replace(/[()]/g, '').replace(/[．]/g, '.').toLowerCase() };
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function displayEquation(line: IndexLine, previous?: IndexLine) {
  const number = /(?:^|\s)\((\d+(?:\.\d+)*)\)$/.exec(line.text);
  if (!number) return;
  // PDF producers often draw the right-aligned number as a separate run beyond the column gap.
  const formula = number.index ? line.text.slice(0, number.index)
    : previous && Math.abs(line.top - previous.top) <= line.fontSize * .4 ? previous.text : '';
  if (/\S\s*[=≈≡≤≥]\s*\S/u.test(formula)) return { kind: 'equation' as const, label: number[1] };
}

/**
 * Builds the index from page lines. A caption label seen more than once keeps only the single occurrence set in a
 * smaller-than-body font; a citation number listed twice is dropped. Nothing ambiguous is ever indexed.
 */
export function buildReferenceIndex(pages: readonly IndexPage[]): ReferenceIndex {
  let bodySize: number | undefined;
  const measureBody = () => median(pages.flatMap((page) => page.lines.map((line) => line.fontSize)).filter((size) => size > 0));
  const captions = new Map<string, Array<ReferenceEntry & { fontSize: number }>>();
  let referencesAt: { page: number; line: number } | undefined;

  for (const page of pages) {
    page.lines.forEach((line, index) => {
      if (REFERENCES_HEADING.test(line.text)) referencesAt = { page: page.pageNumber, line: index };
      const caption = parseCaption(line.text) ?? displayEquation(line, page.lines[index - 1]);
      if (!caption) return;
      const key = referenceKey(caption.kind, caption.label);
      const list = captions.get(key) ?? [];
      let text = line.text;
      for (let i = index + 1; i < page.lines.length && text.length < 300; i++) {
        const next = page.lines[i];
        const previous = page.lines[i - 1];
        const gap = next.top - previous.top;
        if (gap <= 0 || gap >= 1.5 * previous.fontSize || parseCaption(next.text) || REFERENCES_HEADING.test(next.text)) break;
        text += '\n' + next.text;
      }
      list.push({ ...caption, caption: cleanPdfText(text).slice(0, 300), pageNumber: page.pageNumber, top: line.top, fontSize: line.fontSize });
      captions.set(key, list);
    });
  }

  const entries = new Map<string, ReferenceEntry>();
  const figures: FigureEntry[] = [];
  for (const [key, list] of captions) {
    let chosen = list.length === 1 ? list[0] : undefined;
    if (!chosen) {
      const size = bodySize ??= measureBody();
      const small = list.filter((item) => item.fontSize > 0 && item.fontSize < size * 0.97);
      if (small.length === 1) chosen = small[0];
    }
    if (chosen) {
      const { fontSize: _fontSize, ...entry } = chosen;
      // Keep the enumerable shape used by Phase 13 consumers.
      Object.defineProperty(entry, 'caption', { enumerable: false });
      entries.set(key, entry);
      const { kind, label, pageNumber, top } = entry;
      if (kind !== 'equation' && kind !== 'reference') {
        figures.push({ key, kind, label, pageNumber, top, caption: entry.caption ?? '' });
      }
    }
  }

  if (referencesAt) {
    const citations = new Map<string, ReferenceEntry | null>();
    let style: 'bracket' | 'dotted' | undefined;
    let current: ReferenceEntry | null = null;
    let text = '';
    const finish = () => {
      if (current) Object.defineProperty(current, 'text', { value: cleanPdfText(text).slice(0, 600) });
    };
    bibliography: for (const page of pages) {
      if (page.pageNumber < referencesAt.page) continue;
      const start = page.pageNumber === referencesAt.page ? referencesAt.line + 1 : 0;
      for (const line of page.lines.slice(start)) {
        if (END_REFERENCES_HEADING.test(line.text)) break bibliography;
        const bracket = BRACKET_ENTRY.exec(line.text);
        const dotted = bracket ? null : DOTTED_ENTRY.exec(line.text);
        const number = bracket?.[1] ?? dotted?.[1];
        if (!number) {
          if (current && text.length < 600) text += '\n' + line.text;
          continue;
        }
        // The list uses one numbering style; the first entry fixes it, so stray "3. Results" lines are ignored.
        const lineStyle = bracket ? 'bracket' : 'dotted';
        style ??= lineStyle;
        if (style !== lineStyle) continue;
        const label = String(Number(number));
        const key = referenceKey('reference', label);
        finish();
        text = line.text;
        current = citations.has(key) ? null : { kind: 'reference', label, pageNumber: page.pageNumber, top: line.top };
        citations.set(key, current);
      }
    }
    finish();
    for (const [key, entry] of citations) if (entry) entries.set(key, entry);
  }

  figures.sort((a, b) => a.pageNumber - b.pageNumber || a.top - b.top);
  return { figures, entries, get size() { return entries.size; } };
}

const EN_REFERENCE = /\b(Figures?|Figs?\.|Tables?|Tab\.|Algorithms?|Alg\.|Equations?|Eqs?\.|Eqn\.)\s?(S?\d+(?:\.\d+)*[a-z]?|[IVXL]+\b)/g;
const ZH_REFERENCE = /(图|表|算法|公式)\s?(S?\d+(?:[.．-]\d+)*[a-z]?)/g;
const CITATION = /\[(\d{1,4}(?:\s*[,–—-]\s*\d{1,4})*)\]/g;
const MAX_CITATION_RANGE = 50;

function singular(prefix: string) {
  return prefix.replace(/s(\.?)$/i, '$1').replace(/^Eqn/i, 'eq');
}

/** Finds figure / table / citation references in a run of body text. Equation "(4)" forms are left alone. */
export function findTextReferences(text: string): TextReferenceMatch[] {
  const matches: TextReferenceMatch[] = [];
  for (const pattern of [EN_REFERENCE, ZH_REFERENCE]) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const kind = kindOf(singular(match[1]));
      if (!kind) continue;
      const raw = match[2];
      if (/^[IVXL]+$/.test(raw) && kind !== 'table') continue;
      const label = raw.toLowerCase();
      const keys = [referenceKey(kind, label)];
      // "Fig. 3a" falls back to "Figure 3" when the panel letter has no caption of its own.
      if (/\d[a-z]$/.test(label)) keys.push(referenceKey(kind, label.slice(0, -1)));
      matches.push({ start: match.index, end: match.index + match[0].length, label: match[0], keys });
    }
  }
  CITATION.lastIndex = 0;
  for (let match = CITATION.exec(text); match; match = CITATION.exec(text)) {
    const keys: string[] = [];
    for (const part of match[1].split(',')) {
      const [from, to] = part.split(/[–—-]/).map((value) => Number(value.trim()));
      if (to !== undefined && Number.isFinite(to) && to >= from && to - from <= MAX_CITATION_RANGE) {
        for (let number = from; number <= to; number++) keys.push(referenceKey('reference', String(number)));
      } else if (Number.isFinite(from)) {
        keys.push(referenceKey('reference', String(from)));
      }
    }
    if (keys.length) matches.push({ start: match.index, end: match.index + match[0].length, label: match[0], keys });
  }
  return matches.sort((a, b) => a.start - b.start);
}

export function resolveReference(index: ReferenceIndex, keys: readonly string[]): ReferenceEntry | undefined {
  for (const key of keys) {
    const entry = index.entries.get(key);
    if (entry) return entry;
  }
  return undefined;
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/** Groups a page's text items into reading-order lines with their top position and font size. */
export function linesFromTextItems(items: readonly unknown[], view: readonly number[]): IndexLine[] {
  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = view;
  const originY = Math.min(y1, y2);
  const pageHeight = Math.abs(y2 - y1) || 1;
  const pageWidth = Math.abs(x2 - x1) || 1;
  const lines: IndexLine[] = [];
  let current: { text: string; baseline: number; size: number; right: number } | undefined;
  let pendingSpace = false;
  const flush = () => {
    if (current && current.text.trim()) {
      lines.push({
        text: current.text.trim(),
        top: Math.max(0, Math.min(1, 1 - (current.baseline + current.size - originY) / pageHeight)),
        fontSize: current.size / pageHeight,
      });
    }
    current = undefined;
    pendingSpace = false;
  };
  for (const raw of items) {
    const item = raw as TextItemLike;
    if (typeof item.str !== 'string' || !Array.isArray(item.transform)) continue;
    if (!item.str.trim()) {
      // Word exports can give spaces widths that overlap the next text run.
      if (item.hasEOL) flush();
      else if (current && item.str) pendingSpace = true;
      continue;
    }
    const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = item.transform;
    const size = Math.hypot(c, d) || Math.hypot(a, b) || item.height || 0;
    if (current) {
      const sameLine = Math.abs(y - current.baseline) <= Math.max(1, current.size * 0.5);
      // A jump far back to the left, or a wide gap, starts a new line (columns, tables).
      const backwards = x < current.right - current.size * 2;
      const gap = x - current.right > Math.max(current.size * 3, pageWidth * 0.06);
      if (!sameLine || backwards || gap) flush();
    }
    if (!current) current = { text: item.str, baseline: y, size, right: x + (item.width ?? 0) };
    else {
      const spaced = (pendingSpace || x - current.right > current.size * 0.15)
        && !current.text.endsWith(' ') && !item.str.startsWith(' ');
      current.text += (spaced ? ' ' : '') + item.str;
      current.right = Math.max(current.right, x + (item.width ?? 0));
      current.size = Math.max(current.size, size);
    }
    pendingSpace = false;
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}

const listeners = new Map<number, Set<(done: number, total: number) => void>>();
export const subscribeReferenceProgress: SubscribeReferenceProgress = (instance, listener) => {
  const total = handles.get(instance)?.total;
  if (total !== undefined) {
    listener(total, total);
    return () => {};
  }
  const group = listeners.get(instance) ?? new Set();
  listeners.set(instance, group);
  group.add(listener);
  return () => {
    group.delete(listener);
    if (!group.size && listeners.get(instance) === group) listeners.delete(instance);
  };
};

interface IndexHandle {
  result?: ReferenceIndex;
  total?: number;
  ready: Promise<ReferenceIndex>;
  controller: AbortController;
}

const handles = new Map<number, IndexHandle>();
const MAX_INDEXED_DOCUMENTS = 3;
/** Each idle slice works on pages for at most this long. */
export const INDEX_SLICE_MS = 8;

export function nextIdle(signal: AbortSignal): Promise<IdleDeadline | undefined> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const done = (deadline?: IdleDeadline) => {
      signal.removeEventListener('abort', abort);
      resolve(deadline);
    };
    let cancel: () => void;
    const abort = () => {
      cancel();
      reject(signal.reason);
    };
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(done, { timeout: 2000 });
      cancel = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => done(), 16);
      cancel = () => clearTimeout(id);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Lines from the shared paragraph cache when the lamp or bilingual panel already extracted the page. */
export function cachedLines(doc: PDFDocumentProxy, docInstance: number, pageNumber: number): IndexLine[] | undefined {
  const layout = peekPageLayout(doc, docInstance, pageNumber);
  // Visual lines can interleave or even merge columns. Use PDF reading order there.
  if (layout?.columnGutters?.length) return;
  const lines = layout?.visualLines;
  return lines?.filter((line) => !line.noise || BRACKET_ENTRY.test(line.text))
    .map((line) => ({ text: line.text, top: line.rect.y, fontSize: line.fontHeight }));
}

async function indexDocument(doc: PDFDocumentProxy, docInstance: number, signal: AbortSignal): Promise<ReferenceIndex> {
  const pages: IndexPage[] = [];
  let deadline = await nextIdle(signal);
  let sliceStart = performance.now();
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const elapsed = performance.now() - sliceStart;
    const remaining = deadline ? deadline.timeRemaining() : INDEX_SLICE_MS - elapsed;
    if (elapsed >= INDEX_SLICE_MS || remaining <= 1) {
      listeners.get(docInstance)?.forEach((notify) => notify(pageNumber - 1, doc.numPages));
      deadline = await nextIdle(signal);
      sliceStart = performance.now();
    }
    if (signal.aborted) throw signal.reason;
    const cached = cachedLines(doc, docInstance, pageNumber);
    if (cached) {
      pages.push({ pageNumber, lines: cached });
      continue;
    }
    try {
      // Raw text, not loadPageLayout: indexing every page must not churn the lamp's 24-page layout cache.
      const page = await doc.getPage(pageNumber);
      signal.throwIfAborted();
      const content = await page.getTextContent();
      signal.throwIfAborted();
      const view = Array.isArray((page as { view?: number[] }).view) ? (page as { view: number[] }).view : [0, 0, 1, 1];
      pages.push({ pageNumber, lines: linesFromTextItems(content.items, view) });
    } catch {
      // A page with an unreadable text stream simply contributes nothing.
    }
  }
  signal.throwIfAborted();
  return buildReferenceIndex(pages);
}

/**
 * The document's reference index, built once per open instance in idle time (one short slice of pages at a time).
 * The promise rejects if the document is evicted before indexing finishes.
 */
export function getReferenceIndex(doc: PDFDocumentProxy, docInstance: number): Promise<ReferenceIndex> {
  const existing = handles.get(docInstance);
  if (existing) {
    handles.delete(docInstance);
    handles.set(docInstance, existing);
    return existing.ready;
  }
  const controller = new AbortController();
  const ready = indexDocument(doc, docInstance, controller.signal).then((result) => {
    controller.signal.throwIfAborted();
    const handle = handles.get(docInstance)!;
    handle.result = result;
    handle.total = doc.numPages;
    const group = listeners.get(docInstance);
    listeners.delete(docInstance);
    group?.forEach((notify) => notify(doc.numPages, doc.numPages));
    return result;
  });
  ready.catch(() => {
    if (handles.get(docInstance)?.ready === ready) handles.delete(docInstance);
  });
  handles.set(docInstance, { ready, controller });
  while (handles.size > MAX_INDEXED_DOCUMENTS) {
    const [oldest, handle] = handles.entries().next().value!;
    handle.controller.abort();
    handles.delete(oldest);
    listeners.delete(oldest);
  }
  return ready;
}

function clearReferenceIndexes(docInstance?: number) {
  if (docInstance === undefined) {
    for (const handle of handles.values()) handle.controller.abort();
    handles.clear();
    listeners.clear();
  } else {
    listeners.delete(docInstance);
    handles.get(docInstance)?.controller.abort();
    handles.delete(docInstance);
  }
}

pageRenderCache.onDocumentCleared(clearReferenceIndexes);

export function resetReferenceIndexesForTests() {
  clearReferenceIndexes();
}

export function peekReferenceIndex(instance: number) {
  return handles.get(instance)?.result;
}

/** Lazily group destinations by page so link-heavy documents do not rescan the bibliography per link. */
const destinations = new WeakMap<ReferenceIndex, Map<number, ReferenceEntry[]>>();
export function referenceAt(index: ReferenceIndex | undefined, target: { pageNumber: number; top?: number }) {
  if (!index || target.top === undefined) return;
  let pages = destinations.get(index);
  if (!pages) {
    pages = new Map();
    for (const entry of index.entries.values()) {
      if (entry.kind !== 'reference') continue;
      const entries = pages.get(entry.pageNumber) ?? [];
      entries.push(entry);
      pages.set(entry.pageNumber, entries);
    }
    destinations.set(index, pages);
  }
  let nearest: ReferenceEntry | undefined;
  let distance = 0.01;
  for (const entry of pages.get(target.pageNumber) ?? []) {
    const gap = Math.abs(entry.top - target.top);
    if (gap <= distance) {
      nearest = entry;
      distance = gap;
    }
  }
  return nearest && referenceKey('reference', nearest.label);
}
