import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';
import { LINKS_ALGORITHM, type LinksRequest, type LinksResponse, type PaperLinksRecord } from '../phase29Contracts';
import { loadFirstPages } from '../pdf/citationMeta';
import { linesFromTextItems, INDEX_SLICE_MS } from '../pdf/referenceIndex';
import { paperLinksStorage } from '../storage/paperLinksStorage';
import { paperIdentity } from './identity';
import { END_REFERENCES_HEADING, hasBibliographyHeading, REFERENCES_HEADING } from '../pdf/referencePatterns';
import type { LinkLine } from './references';

type Meta = Pick<PdfDocumentMeta, 'id' | 'name' | 'citation'>;
type Checkpoint = () => Promise<void>;

export async function needsLinks(meta: Meta) {
  const saved = await paperLinksStorage.get(meta.id);
  return saved?.algorithm !== LINKS_ALGORITHM || (meta.citation?.updatedAt ?? 0) > saved.builtAt
    || isCitationRecord(meta.citation) !== (saved.identity.source === 'citation');
}

export function fallbackStart(count: number) {
  return Math.floor(count * .75) + 1;
}

export async function indexedHeading(pages: readonly string[], checkpoint: Checkpoint) {
  let since = performance.now();
  for (let i = pages.length - 1; i >= 0; i--) {
    if (performance.now() - since >= INDEX_SLICE_MS / 2) {
      await checkpoint();
      since = performance.now();
    }
    if (hasBibliographyHeading(pages[i])) return i + 1;
  }
}

function extract(worker: Worker, request: Extract<LinksRequest, { kind: 'extract' }>, signal: AbortSignal) {
  let abort: () => void;
  return new Promise<PaperLinksRecord>((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = worker.onmessageerror = reject;
    worker.onmessage = ({ data }: MessageEvent<LinksResponse>) => {
      if (data.kind === 'extracted' && data.record.documentId === request.documentId) resolve(data.record);
      else reject(new Error('Unexpected links response'));
    };
    worker.postMessage(request);
  }).finally(() => {
    signal.removeEventListener('abort', abort);
    worker.terminate();
  });
}

export async function runLinksStage(meta: Meta, doc: PDFDocumentProxy, signal: AbortSignal,
  checkpoint: Checkpoint, heading?: number,
  factory = () => new Worker(new URL('./linksWorker.ts', import.meta.url), { type: 'module' })) {
  await checkpoint();
  const front = await loadFirstPages(doc, signal, checkpoint);
  await checkpoint();
  const pageOne = await doc.getPage(1);
  const annotations = await pageOne.getAnnotations({ intent: 'display' }).catch(() => []);
  await checkpoint();
  const identity = paperIdentity(meta.name, front, meta.citation,
    annotations.map(a => a.url ?? a.unsafeUrl).filter(url => typeof url === 'string'));
  const lines: LinkLine[] = [];
  let inside = false;
  bibliography: for (let page = heading ?? fallbackStart(doc.numPages); page <= doc.numPages; page++) {
    await checkpoint();
    let geometry = front.lines[page - 1];
    if (!geometry) {
      const proxy = await doc.getPage(page);
      signal.throwIfAborted();
      const { items } = await proxy.getTextContent();
      await checkpoint();
      geometry = linesFromTextItems(items, proxy.view);
    }
    for (const line of geometry) {
      if (REFERENCES_HEADING.test(line.text)) inside = true;
      if (inside && END_REFERENCES_HEADING.test(line.text)) break bibliography;
      lines.push({ page, top: line.top, left: line.left ?? 0, height: line.fontSize, text: line.text });
    }
  }
  await checkpoint();
  const record = await extract(factory(), { kind: 'extract', documentId: meta.id, identity, lines }, signal);
  await checkpoint();
  await paperLinksStorage.put(record);
}
