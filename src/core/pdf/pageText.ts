import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageTextModel, PageTextSource, TextSpan } from '../../types';
import { sentenceSteps } from '../text/sentences';
import { tokenSteps } from '../text/tokens';
import { loadPageLayout, PARAGRAPH_CACHE_LIMIT, readerIdle, registerPageTextClear } from './paragraphCache';
import { INDEX_SLICE_MS } from './referenceIndex';

interface Entry {
  doc: PDFDocumentProxy;
  instance: number;
  page: number;
  value?: PageTextModel;
  promise: Promise<PageTextModel>;
  controller: AbortController;
  readers: number;
}

// Insertion order is the LRU. At most 24 comparisons, without assigning IDs to proxies.
const cache = new Set<Entry>();
function find(doc: PDFDocumentProxy, instance: number, page: number) {
  for (const item of cache) if (item.doc === doc && item.instance === instance && item.page === page) return item;
}

registerPageTextClear(instance => {
  for (const item of cache) {
    if (instance !== undefined && instance !== item.instance) continue;
    cache.delete(item);
    item.controller.abort();
  }
});

export function peekPageText(doc: PDFDocumentProxy, docInstance: number, page: number): PageTextModel | undefined {
  return find(doc, docInstance, page)?.value;
}

async function build(doc: PDFDocumentProxy, instance: number, page: number, signal: AbortSignal) {
  const layout = await loadPageLayout(doc, instance, page, { idle: true });
  const result: PageTextModel = { pageNumber: page, paragraphs: [] };
  async function resume() {
    await readerIdle(signal);
    signal.throwIfAborted();
    return performance.now() + INDEX_SLICE_MS - 1;
  }
  let deadline = await resume();
  for (const paragraph of layout.paragraphs) {
    if ('noise' in paragraph && paragraph.noise) continue;
    if (performance.now() >= deadline) deadline = await resume();
    const { index, text, rect } = paragraph;
    const sentences: TextSpan[] = [];
    for (const _ of sentenceSteps(text, sentences)) {
      if (performance.now() >= deadline) deadline = await resume();
    }
    const tokens = [];
    for (const token of tokenSteps(text, sentences)) {
      if (token) tokens.push(token);
      if (performance.now() >= deadline) deadline = await resume();
    }
    result.paragraphs.push({ index, text, rect, sentences, tokens });
  }
  return result;
}

export async function loadPageText(doc: PDFDocumentProxy, docInstance: number, page: number, signal?: AbortSignal): Promise<PageTextModel> {
  signal?.throwIfAborted();
  let item = find(doc, docInstance, page);
  if (item) cache.delete(item);
  else {
    const controller = new AbortController();
    const promise = build(doc, docInstance, page, controller.signal);
    const entry: Entry = { doc, instance: docInstance, page, promise, controller, readers: 0 };
    promise.then(value => { entry.value = value; }, () => cache.delete(entry));
    item = entry;
  }
  cache.add(item);
  if (cache.size > PARAGRAPH_CACHE_LIMIT) cache.delete(cache.values().next().value!);
  // Scans and split panes can share work but cancel independently.
  item.readers++;
  let abort!: () => void;
  try {
    if (!signal) return await item.promise;
    return await Promise.race([item.promise, new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    })]);
  } finally {
    signal?.removeEventListener('abort', abort);
    if (!--item.readers && !item.value) {
      cache.delete(item);
      item.controller.abort();
    }
  }
}

export function createPageTextSource(doc: PDFDocumentProxy, docInstance: number): PageTextSource {
  return { numPages: doc.numPages, load: (page, signal) => loadPageText(doc, docInstance, page, signal) };
}
