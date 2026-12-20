import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfPageLink } from './links';
import { BitmapWork } from './bitmapWork';
import { traceReading } from './readingTrace';
import { rasterSize, renderBitmap } from './render';
import { normalizeRotation } from './zoom';

export interface PageRenderKey {
  docInstance: number;
  pageNumber: number;
  scaleKey: string;
  rotation: number;
  dpr: number;
  suppressMarkupAnnotations: boolean;
}

interface CachedBitmap {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  byteSize: number;
  docInstance: number;
  pageNumber: number;
  rotation: number;
  suppressMarkupAnnotations: boolean;
}

interface BitmapBudget {
  maxPages: number;
  maxBytes: number;
}

export const desktopBitmapBudget = { maxPages: 64, maxBytes: 300 * 1024 * 1024 };
export const touchBitmapBudget = { maxPages: 12, maxBytes: 64 * 1024 * 1024 };
const MAX_LINK_PAGES = 200;

function bitmapKey(key: PageRenderKey) {
  const { docInstance, pageNumber, scaleKey, rotation, dpr, suppressMarkupAnnotations } = key;
  return `${docInstance}:${pageNumber}:${scaleKey}:${rotation}:${dpr}:${suppressMarkupAnnotations}`;
}

export class PageRenderCache {
  private readonly bitmaps = new Map<string, CachedBitmap>();
  private readonly links = new Map<string, { docInstance: number; links: PdfPageLink[] }>();
  private readonly documentClearListeners = new Set<(docInstance: number | undefined) => void>();
  private bytes = 0;
  private budget: BitmapBudget;
  readonly work = new BitmapWork(() => this.budget.maxBytes);

  constructor(budget: Partial<BitmapBudget> = {}) {
    this.budget = { ...desktopBitmapBudget, ...budget };
  }

  setBudget(budget: BitmapBudget) {
    this.budget = budget;
    this.evictBitmaps();
  }

  getBitmap(key: PageRenderKey) {
    const id = bitmapKey(key);
    const entry = this.bitmaps.get(id);
    if (entry) this.touchBitmap(id, entry);
    return entry;
  }

  hasBitmap(key: PageRenderKey) {
    return this.bitmaps.has(bitmapKey(key));
  }

  setBitmap(key: PageRenderKey, bitmap: ImageBitmap, width: number, height: number) {
    const id = bitmapKey(key);
    const { docInstance, pageNumber, rotation, suppressMarkupAnnotations } = key;
    const byteSize = width * height * 4;
    const existing = this.bitmaps.get(id);
    if (existing) {
      this.removeBitmap(id, existing, existing.bitmap !== bitmap);
    }
    if (byteSize > this.budget.maxBytes || this.budget.maxPages < 1) {
      bitmap.close?.();
      return;
    }
    this.bytes += byteSize;
    traceReading('cache', undefined, this.bytes);
    this.bitmaps.set(id, { bitmap, width, height, byteSize, docInstance, pageNumber, rotation, suppressMarkupAnnotations });
    this.evictBitmaps();
  }

  findFallbackBitmap(docInstance: number, pageNumber: number, rotation: number, suppressMarkupAnnotations: boolean) {
    const match = this.fallbackEntry(docInstance, pageNumber, rotation, suppressMarkupAnnotations);
    if (match) this.touchBitmap(...match);
    return match?.[1];
  }

  /** Checks a first-paint placeholder without reordering the render cache. */
  hasFallbackBitmap({ docInstance, pageNumber, rotation, suppressMarkupAnnotations }: PageRenderKey) {
    return this.fallbackEntry(docInstance, pageNumber, rotation, suppressMarkupAnnotations) !== undefined;
  }

  private fallbackEntry(docInstance: number, pageNumber: number, rotation: number, suppressMarkupAnnotations: boolean) {
    let match: [string, CachedBitmap] | undefined;
    for (const pair of this.bitmaps) {
      const [, entry] = pair;
      if (entry.docInstance === docInstance && entry.pageNumber === pageNumber && entry.rotation === rotation
        && entry.suppressMarkupAnnotations === suppressMarkupAnnotations) match = pair;
    }
    return match;
  }

  /**
   * Read-only lookup for previews: the sharpest cached bitmap of the page at the given view rotation.
   * Unlike findFallbackBitmap it leaves the LRU order alone, so a peek never keeps an off-screen page alive.
   */
  peekBitmap(docInstance: number, pageNumber: number, rotation: number) {
    let best: CachedBitmap | undefined;
    for (const entry of this.bitmaps.values()) {
      if (entry.docInstance === docInstance && entry.pageNumber === pageNumber && entry.rotation === rotation
        && (!best || entry.width > best.width)) best = entry;
    }
    return best;
  }

  getLinks(docInstance: number, pageNumber: number) {
    const id = `${docInstance}:${pageNumber}`;
    const entry = this.links.get(id);
    if (entry) {
      this.links.delete(id);
      this.links.set(id, entry);
    }
    return entry?.links;
  }

  setLinks(docInstance: number, pageNumber: number, links: PdfPageLink[]) {
    const id = `${docInstance}:${pageNumber}`;
    this.links.delete(id);
    this.links.set(id, { docInstance, links });
    if (this.links.size > MAX_LINK_PAGES) this.links.delete(this.links.keys().next().value!);
  }

  /** Lazy caches subscribe here. An undefined instance means every document was cleared. */
  onDocumentCleared(listener: (docInstance: number | undefined) => void): () => void {
    this.documentClearListeners.add(listener);
    return () => { this.documentClearListeners.delete(listener); };
  }

  clearDocument(docInstance: number) {
    for (const [id, entry] of this.bitmaps) {
      if (entry.docInstance === docInstance) this.removeBitmap(id, entry);
    }
    for (const [id, entry] of this.links) {
      if (entry.docInstance === docInstance) this.links.delete(id);
    }
    for (const listener of this.documentClearListeners) listener(docInstance);
  }

  clearAll() {
    for (const [id, entry] of this.bitmaps) this.removeBitmap(id, entry);
    this.links.clear();
    for (const listener of this.documentClearListeners) listener(undefined);
  }

  private touchBitmap(id: string, entry: CachedBitmap) {
    this.bitmaps.delete(id);
    this.bitmaps.set(id, entry);
  }

  private evictBitmaps() {
    for (const [id, entry] of this.bitmaps) {
      if (this.bitmaps.size <= this.budget.maxPages && this.bytes <= this.budget.maxBytes) break;
      this.removeBitmap(id, entry);
    }
  }

  private removeBitmap(id: string, entry: CachedBitmap, close = true) {
    this.bitmaps.delete(id);
    this.bytes -= entry.byteSize;
    traceReading('cache', undefined, this.bytes);
    if (close) entry.bitmap.close?.();
  }
}

export function supportsBitmapCache() {
  return typeof createImageBitmap === 'function';
}

export async function renderPageToBitmap(
  doc: PDFDocumentProxy, pageNumber: number, scale: number, rotation: number, dpr: number,
  suppressMarkupAnnotations: boolean, signal: AbortSignal,
) {
  signal.throwIfAborted();
  const page = await doc.getPage(pageNumber);
  signal.throwIfAborted();
  const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
  const { pixelWidth, pixelHeight } = rasterSize(viewport.width, viewport.height, dpr);
  const scratch = document.createElement('canvas');
  const release = pageRenderCache.work.reserve('scratch', pixelWidth * pixelHeight * 4);
  if (!release) return;
  try {
    const task = renderBitmap(page, scratch, viewport, dpr, suppressMarkupAnnotations);
    const cancel = () => task.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await task.promise;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    signal.throwIfAborted();
    const { width, height } = scratch;
    const bitmap = await pageRenderCache.work.copy(scratch);
    if (!bitmap) return;
    if (signal.aborted) {
      bitmap.close?.();
      signal.throwIfAborted();
    }
    return { bitmap, width, height };
  } finally {
    scratch.width = scratch.height = 0;
    release();
  }
}

const pageRenderCache = new PageRenderCache();
export { pageRenderCache };
export default pageRenderCache;
