import { spanRects } from '../text/spanRects';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CitationLedger, CitationOccurrence, CitingRect, GetCitationLedger } from '../phase24Contracts';
import { extractPageLinks } from './links';
import pageRenderCache from './pageRenderCache';
import {
  cachedLines, findTextReferences, getReferenceIndex, INDEX_SLICE_MS, linesFromTextItems, nextIdle,
  peekReferenceIndex, referenceAt, referenceKey,
} from './referenceIndex';
import type { IndexLine, ReferenceIndex } from './referenceIndex';

export type { CitationLedger, CitationOccurrence } from '../phase24Contracts';

type Occurrences = Map<string, CitationOccurrence[]>;

function append(map: Occurrences, key: string, occurrence: CitationOccurrence) {
  const list = map.get(key) ?? [];
  list.push(occurrence);
  map.set(key, list);
}

function scanLine(index: ReferenceIndex, found: Occurrences, pageNumber: number, { top, text }: IndexLine) {
  if (!text.includes('[')) return;
  const counts = new Map<string, number>();
  for (const match of findTextReferences(text)) {
    const start = Math.max(0, Math.min(text.length - 200, Math.floor((match.start + match.end) / 2) - 100));
    for (const key of new Set(match.keys)) {
      const entry = index.entries.get(key);
      if (entry?.kind !== 'reference') continue;
      // The bibliography's own number is not a citation.
      if (!match.start && entry.pageNumber === pageNumber && entry.top === top) continue;
      const ordinalOnLine = counts.get(key) ?? 0;
      counts.set(key, ordinalOnLine + 1);
      append(found, key, { pageNumber, top, snippet: text.slice(start, start + 200), viaLink: false, ordinalOnLine });
    }
  }
}

async function build(doc: PDFDocumentProxy, instance: number, signal: AbortSignal): Promise<CitationLedger> {
  const index = await getReferenceIndex(doc, instance);
  const citedBy: Occurrences = new Map();
  signal.throwIfAborted();
  // Without bibliography targets neither text nor annotations can resolve.
  if (!index.size || ![...index.entries.values()].some(entry => entry.kind === 'reference')) return { citedBy };

  let deadline = await nextIdle(signal);
  let start = performance.now();
  const exhausted = () => performance.now() - start >= INDEX_SLICE_MS / 2 || (deadline && deadline.timeRemaining() < 1);
  async function resume() {
    deadline = await nextIdle(signal);
    start = performance.now();
  }
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    if (exhausted()) await resume();
    signal.throwIfAborted();
    const page = await doc.getPage(pageNumber).catch(() => undefined);
    if (!page) continue;
    signal.throwIfAborted();
    let lines = cachedLines(doc, instance, pageNumber);
    if (!lines) {
      const content = await page.getTextContent().catch(() => undefined);
      if (exhausted()) await resume();
      lines = content ? linesFromTextItems(content.items, page.view ?? [0, 0, 1, 1]) : [];
    }
    const found: Occurrences = new Map();
    for (const line of lines) {
      if (exhausted()) await resume();
      scanLine(index, found, pageNumber, line);
    }
    const links = await extractPageLinks(doc, page).catch(() => []);
    signal.throwIfAborted();
    for (const link of links) {
      if (exhausted()) await resume();
      if (link.kind !== 'internal' || !link.target) continue;
      const key = referenceAt(index, link.target);
      const top = link.rect.y;
      if (!key || found.get(key)?.some(item => !item.viaLink && Math.abs(item.top - top) <= .01)) continue;
      const nearest = lines.reduce<IndexLine | undefined>((best, line) =>
        !best || Math.abs(line.top - top) < Math.abs(best.top - top) ? line : best, undefined);
      append(found, key, { pageNumber, top, snippet: nearest?.text.slice(0, 200) ?? '', viaLink: true });
    }
    for (const [key, occurrences] of found) {
      for (const item of occurrences.sort((a, b) => a.top - b.top)) append(citedBy, key, item);
    }
  }
  return { citedBy };
}

const cache = new Map<number, { ready: Promise<CitationLedger>; controller?: AbortController }>();
function remove(instance: number) {
  cache.get(instance)?.controller?.abort();
  cache.delete(instance);
}

pageRenderCache.onDocumentCleared(instance => {
  if (instance === undefined) for (const id of cache.keys()) remove(id);
  else remove(instance);
});

export const getCitationLedger: GetCitationLedger = (doc, instance) => {
  let handle = cache.get(instance);
  if (handle) cache.delete(instance);
  else if (peekReferenceIndex(instance)?.size === 0) {
    // An already indexed document with no targets needs no cancellable background job.
    handle = { ready: Promise.resolve({ citedBy: new Map() }) };
  } else {
    const controller = new AbortController();
    const ready = build(doc, instance, controller.signal);
    handle = { controller, ready };
    ready.catch(() => { if (cache.get(instance) === handle) remove(instance); });
  }
  cache.set(instance, handle);
  if (cache.size > 3) remove(cache.keys().next().value!);
  return handle.ready;
};

/** Resolve geometry only when the reader steps to a citation. */
export const citingRect: CitingRect = (model, lines, occurrence, label) => {
  if (model.pageNumber !== occurrence.pageNumber || !label) return;
  const key = referenceKey('reference', label.replace(/^\[(\d+)\]$/, '$1'));
  // Rank the marker itself, since a sentence can start several lines before it.
  const candidates = [];
  for (const paragraph of model.paragraphs) {
    for (const { start, end } of paragraph.sentences) {
      const sentence = paragraph.text.slice(start, end);
      const matches = findTextReferences(sentence).filter(match => match.keys.includes(key));
      if (!matches.length && occurrence.viaLink && sentence.normalize('NFKC').includes(label)) {
        const [line] = spanRects(paragraph, start, end, lines);
        if (line) candidates.push({ paragraph, start, end, line });
      }
      for (const match of matches) {
        const [line] = spanRects(paragraph, start + match.start, start + match.end, lines);
        if (line) candidates.push({ paragraph, start, end, line });
      }
    }
  }
  const distance = (y: number) => Math.abs(y - occurrence.top);
  candidates.sort((a, b) => distance(a.line.y) - distance(b.line.y) || a.line.x - b.line.x);
  const first = candidates[0];
  if (!first) return;
  const nth = candidates[occurrence.ordinalOnLine ?? 0];
  const { paragraph, start, end } = nth?.line.y === first.line.y ? nth : first;
  const rects = spanRects(paragraph, start, end, lines);
  if (!rects.length) return;
  const x = Math.min(...rects.map(rect => rect.x));
  const y = Math.min(...rects.map(rect => rect.y));
  return { x, y, width: Math.max(...rects.map(rect => rect.x + rect.width)) - x,
    height: Math.max(...rects.map(rect => rect.y + rect.height)) - y };
};
