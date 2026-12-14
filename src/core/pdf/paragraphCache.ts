import type { PDFDocumentProxy } from 'pdfjs-dist';
import { isAnyPaneScrolling, isAnyPaneZooming, subscribeScrollActivity } from '../../components/viewer/scrollActivity';
import type { PageTextLayout } from './extractParagraphs';
import { extractPageDrawings } from './pageFigures';
import type { PageParagraph } from '../../types';

export type { PageTextLayout } from './extractParagraphs';

/** Pages of paragraph geometry kept for the bilingual panel and the reading lamp. */
export const PARAGRAPH_CACHE_LIMIT = 24;

interface Entry<T> {
  promise: Promise<T>;
  value?: T;
  /** Starts a deferred extraction immediately; a no-op once it has started. */
  start: () => void;
  cancel?: () => void;
}

const documentIds = new WeakMap<PDFDocumentProxy, number>();
let nextDocumentId = 0;

/** Keyed by the open-document instance and the PDF.js proxy, so a reused instance number never aliases. */
function keyOf(doc: PDFDocumentProxy, docInstance: number, pageNumber: number) {
  let id = documentIds.get(doc);
  if (id === undefined) documentIds.set(doc, id = ++nextDocumentId);
  return `${docInstance}:${id}:${pageNumber}`;
}

/** Resolves once no pane is scrolling or zooming and the browser is idle. */
function whenIdle(run: () => void): () => void {
  let cancelIdle: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  let done = false;
  const attempt = () => {
    if (done) return;
    if (isAnyPaneScrolling() || isAnyPaneZooming()) {
      unsubscribe ??= subscribeScrollActivity(attempt);
      return;
    }
    unsubscribe?.();
    unsubscribe = undefined;
    const fire = () => {
      cancelIdle = undefined;
      if (isAnyPaneScrolling() || isAnyPaneZooming()) attempt();
      else if (!done) {
        done = true;
        run();
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(fire, { timeout: 600 });
      cancelIdle = () => window.cancelIdleCallback?.(id);
    } else {
      const id = window.setTimeout(fire, 32);
      cancelIdle = () => window.clearTimeout(id);
    }
  };
  attempt();
  return () => {
    done = true;
    cancelIdle?.();
    unsubscribe?.();
  };
}

function createPageCache<T>(extract: (doc: PDFDocumentProxy, pageNumber: number, key: string) => Promise<T>) {
  const entries = new Map<string, Entry<T>>();

  function touch(key: string, entry: Entry<T>) {
    entries.delete(key);
    entries.set(key, entry);
    while (entries.size > PARAGRAPH_CACHE_LIMIT) entries.delete(entries.keys().next().value!);
  }

  function peek(doc: PDFDocumentProxy, docInstance: number, pageNumber: number): T | undefined {
    return entries.get(keyOf(doc, docInstance, pageNumber))?.value;
  }

  function load(
    doc: PDFDocumentProxy, docInstance: number, pageNumber: number, { idle = false }: { idle?: boolean } = {},
  ): Promise<T> {
    const key = keyOf(doc, docInstance, pageNumber);
    const existing = entries.get(key);
    if (existing) {
      touch(key, existing);
      if (!idle) existing.start();
      return existing.promise;
    }
    let begin!: () => void;
    let abort!: (error: unknown) => void;
    let cancelWait: (() => void) | undefined;
    const ready = new Promise<void>((resolve, reject) => { begin = resolve; abort = reject; });
    let started = false;
    const entry: Entry<T> = {
      start() {
        if (started) return;
        started = true;
        cancelWait?.();
        begin();
      },
      cancel() {
        if (started) return;
        started = true;
        cancelWait?.();
        abort(new DOMException('Page layout was cleared', 'AbortError'));
      },
      promise: ready.then(() => extract(doc, pageNumber, key)).then((value) => {
        entry.value = value;
        return value;
      }, (error: unknown) => {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      }),
    };
    touch(key, entry);
    if (idle) cancelWait = whenIdle(() => entry.start());
    else entry.start();
    return entry.promise;
  }

  /** The pending or finished extraction for a page, without starting or reordering anything. */
  function pending(doc: PDFDocumentProxy, docInstance: number, pageNumber: number): Promise<T> | undefined {
    return entries.get(keyOf(doc, docInstance, pageNumber))?.promise;
  }

  /** Keeps a value extracted elsewhere, but only while there is room: it never evicts a page being read. */
  function offer(doc: PDFDocumentProxy, docInstance: number, pageNumber: number, value: T) {
    const key = keyOf(doc, docInstance, pageNumber);
    if (entries.has(key) || entries.size >= PARAGRAPH_CACHE_LIMIT) return;
    entries.set(key, { promise: Promise.resolve(value), value, start: () => undefined });
  }

  function clear(prefix = '') {
    for (const [key, entry] of entries) {
      if (!key.startsWith(prefix)) continue;
      entries.delete(key);
      entry.cancel?.();
    }
  }

  return { peek, load, pending, offer, clear };
}

/** Layouts a whole-document scan is extracting beside the cache; a reader asking for one meanwhile shares it. */
const scanning = new Map<string, Promise<PageTextLayout>>();

function extractLayout(doc: PDFDocumentProxy, pageNumber: number) {
  return Promise.all([doc.getPage(pageNumber), import('./extractParagraphs')])
    .then(([page, { extractPageLayout }]) => extractPageLayout(page, pageNumber));
}

const layouts = createPageCache((doc, pageNumber, key) => scanning.get(key) ?? extractLayout(doc, pageNumber));

/** Drawing geometry is loaded independently of text, only for the reading lamp. */
const drawings = createPageCache((doc, pageNumber) => doc.getPage(pageNumber).then(extractPageDrawings));

export const peekPageLayout: (doc: PDFDocumentProxy, docInstance: number, pageNumber: number) => PageTextLayout | undefined
  = layouts.peek;

/**
 * Paragraphs and line pitch for one page, shared by every consumer. `idle` extractions wait until scrolling and
 * zooming settle and the main thread is idle; a later immediate request for the same page starts it at once.
 */
export const loadPageLayout: (
  doc: PDFDocumentProxy, docInstance: number, pageNumber: number, options?: { idle?: boolean },
) => Promise<PageTextLayout> = layouts.load;

// Hydrated IDs share the layout's lifetime and are computed only for bilingual requests.
const hydrated = new WeakMap<PageTextLayout, Promise<PageParagraph[]>>();

export async function loadHashedPageParagraphs(doc: PDFDocumentProxy, docInstance: number, pageNumber: number) {
  const layout = await loadPageLayout(doc, docInstance, pageNumber);
  let paragraphs = hydrated.get(layout);
  if (!paragraphs) {
    paragraphs = import('./extractParagraphs')
      .then(({ hydratePageParagraphs }) => hydratePageParagraphs(layout.paragraphs, pageNumber))
      .catch((error: unknown) => {
        hydrated.delete(layout);
        throw error;
      });
    hydrated.set(layout, paragraphs);
  }
  return paragraphs;
}

export const peekPageDrawings = drawings.peek;
export const loadPageDrawings = drawings.load;

// The lazy text model shares layout lifetime without a static dependency.
let clearText: ((instance?: number) => void) | undefined;
export function registerPageTextClear(clear: typeof clearText) { clearText = clear; }

export function clearParagraphCache() {
  clearText?.();
  layouts.clear();
  drawings.clear();
  scanning.clear();
}

export function clearDocumentParagraphCache(docInstance: number) {
  clearText?.(docInstance);
  const prefix = `${docInstance}:`;
  layouts.clear(prefix);
  drawings.clear(prefix);
  for (const key of scanning.keys()) if (key.startsWith(prefix)) scanning.delete(key);
}

/** Resolves when the reader is idle or the caller aborts. Check the signal before continuing. */
export function readerIdle(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      signal.removeEventListener('abort', abort);
      resolve();
    };
    let cancel: (() => void) | undefined;
    const abort = () => {
      cancel?.();
      finish();
    };
    signal.addEventListener('abort', abort, { once: true });
    cancel = whenIdle(finish);
  });
}

/**
 * A page's layout for a whole-document scan (Phase 15 inferred outline): the cached one when present, otherwise
 * extracted beside the cache, so a scan never evicts the pages being read.
 */
export async function scanPageLayout(doc: PDFDocumentProxy, docInstance: number, pageNumber: number) {
  const cached = layouts.pending(doc, docInstance, pageNumber);
  if (cached) return cached;
  const key = keyOf(doc, docInstance, pageNumber);
  const inflight = scanning.get(key);
  if (inflight) return inflight;
  const extraction = extractLayout(doc, pageNumber);
  scanning.set(key, extraction);
  try {
    const layout = await extraction;
    if (scanning.get(key) === extraction) layouts.offer(doc, docInstance, pageNumber, layout);
    return layout;
  } finally {
    if (scanning.get(key) === extraction) scanning.delete(key);
  }
}
