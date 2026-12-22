import type { PDFDocumentProxy } from 'pdfjs-dist';
import { SCRUB_RENDER_PRIORITY } from '../phase28Contracts';
import type { ScrubPreview } from '../phase28Contracts';
import pageRenderCache from './pageRenderCache';
import { PEEK_MAX_PIXELS, PeekBitmapCache, renderPeekPage } from './peekRender';

/** Phase 28 W3 · small page previews for the margin map's scrub card (R13). */

/** The card's band width in CSS pixels: 176 less its padding. */
export const SCRUB_WIDTH = 160;
/** Half a peek's: a sixteenth of the canvas pixel limit. */
export const SCRUB_MAX_PIXELS = PEEK_MAX_PIXELS / 2;
export const SCRUB_CACHE = { pages: 16, bytes: 8 * 1024 * 1024 } as const;

export interface ScrubSource {
  doc: PDFDocumentProxy;
  docInstance: number;
  /** The pane's view rotation: the preview shows the page as the pane will. */
  rotation: number;
  suppressMarkupAnnotations?: boolean;
}

/** Whole pages, whatever band was asked for, so moving within a page never renders again. */
const pages = new PeekBitmapCache(SCRUB_CACHE.pages, SCRUB_CACHE.bytes);

/** The one render in flight, shared by every pane. The latest request wins; anything older resolves to undefined. */
let running: { docInstance: number; controller: AbortController; settled: Promise<void> } | undefined;
let latest = 0;

function cancel() {
  latest++;
  running?.controller.abort();
}

pageRenderCache.onDocumentCleared((docInstance) => {
  if (docInstance === undefined || running?.docInstance === docInstance) cancel();
  if (docInstance === undefined) pages.clear();
  else pages.clearDocument(docInstance);
});

export function createScrubPreview({ doc, docInstance, rotation, suppressMarkupAnnotations }: ScrubSource): ScrubPreview & {
  /** Stops the render in flight, leaving the pages already drawn. */
  cancel(): void;
} {
  return {
    /** The caller owns the bitmap and closes it. Undefined when a newer request replaced this one or nothing drew. */
    async request(page, band) {
      if (typeof createImageBitmap !== 'function') return;
      cancel();
      const mine = latest;
      while (running) {
        await running.settled;
        if (mine !== latest) return;
      }
      const controller = new AbortController();
      const work = renderPeekPage(doc, page, SCRUB_WIDTH, controller.signal, {
        docInstance, rotation, suppressMarkupAnnotations,
        priority: SCRUB_RENDER_PRIORITY, maxPixels: SCRUB_MAX_PIXELS, cache: pages,
      });
      const job = running = {
        docInstance, controller,
        settled: work.then(() => undefined, () => undefined).then(() => { if (running === job) running = undefined; }),
      };
      try {
        const { canvas, width, height } = await work;
        if (mine !== latest) return;
        const top = Math.round(Math.max(0, Math.min(1, band.top)) * height);
        const rows = Math.max(1, Math.min(height - top, Math.round(band.height * height)));
        const bitmap = await createImageBitmap(canvas, 0, Math.min(top, height - 1), width, rows);
        if (mine === latest) return bitmap;
        bitmap.close();
      } catch {
        // Replaced, or a page that can't be drawn: the card keeps its lines of type.
      }
    },
    cancel,
    clear() {
      cancel();
      pages.clearDocument(docInstance);
    },
  };
}
