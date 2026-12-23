import type { PDFDocumentProxy } from 'pdfjs-dist';
import { isAnyPaneScrolling } from '../../components/viewer/scrollActivity';
import { TEXT_INDEX_ALGORITHM } from '../../types/search';
import { readerStorage } from '../storage/db';
import { textIndexStorage } from '../storage/textIndexStorage';
import { hasBibliographyHeading } from '../pdf/referencePatterns';
import { loadPageText } from '../pdf/pageText';
import { readerIdle } from '../pdf/paragraphCache';
import type { Encoded } from './textIndex';
import {
  invalidateFullText, refreshFullTextProgress, registerIndexer, reportIndexerState,
} from './textIndexClient';

export const OPEN_DOC_DELAY_MS = 10_000;
export const BG_IDLE_DELAY_MS = 30_000;
export const INPUT_QUIET_MS = 2_000;
const events = ['pointerdown', 'keydown', 'wheel', 'scroll'];
type Open = { id: string; instance: number; pdfDoc: PDFDocumentProxy };
type View = { opened?: Open; deskOpen: boolean; libraryOpen: boolean };
type Dependencies = {
  openDelay?: number; backgroundDelay?: number; quietDelay?: number;
  idle?: typeof readerIdle;
  linksWorkerFactory?: () => Worker;
  workerFactory?: () => Worker | undefined;
};

function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>(resolve => {
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

let serial = 0;
function pageProcessor(worker: Worker | undefined, signal: AbortSignal, codec: typeof import('./textIndex')) {
  if (!worker) return { ...codec.createPageBuffer(), dispose() {} };
  const job = ++serial;
  let rejectPending: ((reason: unknown) => void) | undefined;
  function abort() {
    worker!.postMessage({ type: 'abort', job });
    rejectPending?.(signal.reason);
  }
  signal.addEventListener('abort', abort, { once: true });
  // Only one pending request. The acknowledgement provides backpressure between idle slices.
  function send<T>(message: object) {
    signal.throwIfAborted();
    return new Promise<T>((resolve, reject) => {
      rejectPending = reject;
      worker!.onerror = reject;
      worker!.onmessage = ({ data }) => {
        if (data.job !== job) return;
        if (data.type === 'error') reject(new Error('Index worker failed'));
        else {
          const { postings, vocabulary, pageLengths, texts } = data;
          resolve({ postings, vocabulary, pageLengths, texts } as T);
        }
      };
      worker!.postMessage({ job, ...message, codecUrl: codec.codecUrl });
    });
  }
  return {
    add: (page: number, text: string) => send<void>({ type: 'index-page', page, text }),
    finish: (count: number) => send<Encoded>({ type: 'finish', count }),
    dispose() {
      signal.removeEventListener('abort', abort);
      worker!.terminate();
    },
  };
}

async function backgroundText(doc: PDFDocumentProxy, page: number, signal: AbortSignal) {
  const proxy = await doc.getPage(page);
  try {
    signal.throwIfAborted();
    const { items } = await proxy.getTextContent();
    return items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('');
  } finally {
    proxy.cleanup();
  }
}

async function withPdf(id: string, signal: AbortSignal, run: (doc: PDFDocumentProxy) => Promise<void>) {
  const bytes = await readerStorage.getDocumentBytes(id);
  if (!bytes) return;
  const { loadPdf } = await import('../pdf/loadPdf');
  signal.throwIfAborted();
  const task = loadPdf(bytes);
  let doc: (PDFDocumentProxy & { destroy?: () => Promise<void> }) | undefined;
  let cleanup: Promise<void> | undefined;
  // Current PDF.js owns destruction on the loading task. Older proxies expose it directly.
  function destroy() {
    cleanup ??= doc?.destroy ? doc.destroy() : task.destroy();
    return cleanup;
  }
  signal.addEventListener('abort', destroy, { once: true });
  try {
    doc = await task.promise;
    signal.throwIfAborted();
    await run(doc);
  } finally {
    signal.removeEventListener('abort', destroy);
    await destroy();
  }
}

export function createTextIndexer({
  openDelay = OPEN_DOC_DELAY_MS, backgroundDelay = BG_IDLE_DELAY_MS, quietDelay = INPUT_QUIET_MS,
  idle = readerIdle, linksWorkerFactory,
  workerFactory = () => typeof Worker === 'function'
    ? new Worker(new URL('./textIndexWorker.ts', import.meta.url), { type: 'module' }) : undefined,
}: Dependencies = {}) {
  let view: View = { deskOpen: true, libraryOpen: false };
  let enabled = false, openedOnly = false;
  const canExtract = !!linksWorkerFactory || typeof Worker === 'function';
  let readingSince = 0, lastInput = 0;
  let controller: AbortController | undefined;
  let tail = Promise.resolve();
  const capped = new Map<string, number>();
  const input = () => { lastInput = Date.now(); };

  async function gate(background: boolean, signal: AbortSignal, initial = false) {
    for (;;) {
      signal.throwIfAborted();
      const quiet = background ? lastInput + quietDelay : 0;
      const deadline = initial && !view.deskOpen && !view.libraryOpen
        ? background ? Math.max(lastInput, readingSince) + backgroundDelay : readingSince + openDelay
        : 0;
      const remaining = Math.max(quiet, deadline) - Date.now();
      if (remaining > 0) await wait(remaining, signal);
      else if (isAnyPaneScrolling()) await wait(32, signal);
      else return;
    }
  }

  async function index(id: string, doc: PDFDocumentProxy, signal: AbortSignal, open?: Open) {
    // Keep the shared lemmatizer in its own module. Otherwise the worker's tokenizer
    // would import the DOM-dependent app entry containing getLemmaCandidates.
    const [codec] = await Promise.all([import('./textIndex'), import('../text/lemmatizer')]);
    signal.throwIfAborted();
    let heading: number | undefined;
    const processor = pageProcessor(workerFactory(), signal, codec);
    try {
      for (let page = 1; page <= doc.numPages; page++) {
        await gate(!open, signal);
        await idle(signal);
        await gate(!open, signal);
        const text = open
          ? (await loadPageText(doc, open.instance, page, signal)).paragraphs.map(p => p.text).join('\n')
          : await backgroundText(doc, page, signal);
        await gate(!open, signal);
        if (canExtract && hasBibliographyHeading(text)) heading = page;
        await processor.add(page, text);
      }
      const record = await codec.saveIndexWithCap({
        documentId: id, pdfHash: id, builtAt: Date.now(), pages: doc.numPages,
        async build(count) {
          await gate(!open, signal);
          return processor.finish(count);
        },
      }, async result => {
        await gate(!open, signal);
        if (!open && !(await readerStorage.listCachedDocumentIds()).includes(id)) throw new Error('PDF evicted');
        signal.throwIfAborted();
        await textIndexStorage.put(result);
        invalidateFullText(id);
      });
      const status = await refreshFullTextProgress();
      if (!record || record.partial) capped.set(id, status.bytes);
      else capped.delete(id);
      return heading;
    } finally {
      processor.dispose();
    }
  }

  async function backfill(id: string, signal: AbortSignal, active?: Open) {
    const meta = await readerStorage.getDocument(id);
    if (!meta) return;
    const stage = await import('../links/linksStage');
    if (!await stage.needsLinks(meta)) return;
    await gate(!active, signal, true);
    const checkpoint = checkpoints(!active, signal);
    await checkpoint();
    const record = await textIndexStorage.get(id);
    let heading: number | undefined;
    if (record && !record.partial && record.pdfHash === id) {
      const { decompressTexts } = await import('./textIndex');
      const pages = await decompressTexts(record.texts).catch(() => []);
      await checkpoint();
      heading = await stage.indexedHeading(pages, checkpoint);
    }
    await checkpoint();
    const process = (doc: PDFDocumentProxy) =>
      stage.runLinksStage(meta, doc, signal, checkpoint, heading, linksWorkerFactory);
    if (active) await process(active.pdfDoc);
    else await withPdf(id, signal, process);
  }

  function checkpoints(background: boolean, signal: AbortSignal) {
    return async () => {
      await gate(background, signal);
      await idle(signal);
      await gate(background, signal);
    };
  }

  async function run(signal: AbortSignal) {
    const { opened, deskOpen } = view;
    const open = deskOpen ? undefined : opened;
    if (!enabled) {
      if (open && canExtract) await backfill(open.id, signal, open);
      return;
    }
    const status = await refreshFullTextProgress();
    const cached = new Set(await readerStorage.listCachedDocumentIds());
    const docs = (await readerStorage.listDocuments()).filter(d => cached.has(d.id) && d.id !== open?.id)
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    const pending: string[] = [];
    for (const { id } of open ? [open, ...docs] : docs) {
      signal.throwIfAborted();
      const active = id === open?.id ? open : undefined;
      const cappedOut = (capped.get(id) ?? Infinity) <= status.bytes;
      const record = cappedOut ? undefined : await textIndexStorage.get(id);
      if (cappedOut || (record?.algorithm === TEXT_INDEX_ALGORITHM && record.pdfHash === id &&
        !(active && record.partial && status.bytes < 64 * 1024 * 1024))) {
        if (canExtract) pending.push(id);
        continue;
      }
      await gate(!active, signal, true);
      if (!active) {
        await idle(signal);
        await gate(true, signal, true);
      }
      signal.throwIfAborted();
      reportIndexerState({ running: true });
      try {
        const process = async (doc: PDFDocumentProxy) => {
          const heading = await index(id, doc, signal, active);
          if (!canExtract) return;
          const meta = await readerStorage.getDocument(id);
          if (!meta) return;
          const { runLinksStage } = await import('../links/linksStage');
          await runLinksStage(meta, doc, signal, checkpoints(!active, signal), heading, linksWorkerFactory);
        };
        if (active) await process(active.pdfDoc);
        else await withPdf(id, signal, process);
      } catch (error) {
        if (signal.aborted) throw error;
        // A password-protected or damaged PDF must not prevent indexing the rest.
      } finally {
        reportIndexerState({ running: false });
      }
    }
    for (const id of pending) {
      signal.throwIfAborted();
      try {
        await backfill(id, signal, id === open?.id ? open : undefined);
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
  }

  function restart() {
    controller?.abort();
    if (!enabled && !openedOnly) return;
    controller = new AbortController();
    const { signal } = controller;
    tail = tail.then(() => {
      if (!signal.aborted) return run(signal);
    }).catch(() => { /* Storage may be unavailable. Retry on the next library change. */ });
  }

  function setEnabled(value: boolean, onlyOpened = false) {
    if (enabled === value && openedOnly === onlyOpened) return;
    openedOnly = onlyOpened;
    enabled = value;
    if (enabled) {
      readingSince = Date.now();
      for (const event of events) window.addEventListener(event, input, { passive: true, capture: true });
      registerIndexer(() => setEnabled(false));
    } else {
      for (const event of events) window.removeEventListener(event, input, true);
      registerIndexer();
      capped.clear();
    }
    reportIndexerState({ enabled, running: false });
    restart();
  }

  return {
    setEnabled,
    update(next: View) {
      if (view.opened?.instance !== next.opened?.instance || view.deskOpen !== next.deskOpen) readingSince = Date.now();
      view = next;
      restart();
    },
    removed(ids: string[]) {
      ids.forEach(invalidateFullText);
      if (enabled) restart();
      else void refreshFullTextProgress().catch(() => undefined);
    },
  };
}

let singleton: ReturnType<typeof createTextIndexer> | undefined;
export function getTextIndexer() {
  return singleton ??= createTextIndexer();
}
