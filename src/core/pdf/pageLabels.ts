import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Phase 28 R25 · one cache of each document's /PageLabels, shared by quotes, the page finder and drag-out quotes.
 * Resolves to null when the document has none or they can't be read.
 */
const cache = new WeakMap<PDFDocumentProxy, Promise<string[] | null>>();

export function getPageLabels(doc: PDFDocumentProxy): Promise<string[] | null> {
  let labels = cache.get(doc);
  if (!labels) cache.set(doc, labels = doc.getPageLabels().catch(() => null));
  return labels;
}
