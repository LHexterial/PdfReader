import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Dimensions } from './zoom';

export interface PageGeometry extends Dimensions {
  rotation: number;
}

export async function readPageGeometry(doc: PDFDocumentProxy, signal: AbortSignal) {
  const pages: PageGeometry[] = new Array(doc.numPages);
  let next = 1;
  await Promise.all(Array.from({ length: Math.min(doc.numPages, 8) }, async () => {
    while (next <= doc.numPages) {
      signal.throwIfAborted();
      const pageNumber = next++;
      const page = await doc.getPage(pageNumber);
      const { width, height, rotation } = page.getViewport({ scale: 1 });
      pages[pageNumber - 1] = { width, height, rotation };
    }
  }));
  signal.throwIfAborted();
  return pages;
}
