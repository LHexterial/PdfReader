import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { OutlineItem } from '../../types';

type PdfOutlineEntry = NonNullable<Awaited<ReturnType<PDFDocumentProxy['getOutline']>>>[number];

export async function resolveDestination(doc: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string'
      ? await doc.getDestination(dest)
      : (Array.isArray(dest) ? dest : null);
    const target: unknown = explicit?.[0];
    let index: number;
    if (typeof target === 'number') {
      index = target;
    } else if (
      target && typeof target === 'object'
      && 'num' in target && typeof target.num === 'number'
      && 'gen' in target && typeof target.gen === 'number'
    ) {
      index = await doc.getPageIndex({ num: target.num, gen: target.gen });
    } else {
      return null;
    }
    return Number.isInteger(index) && index >= 0 && index < doc.numPages ? index + 1 : null;
  } catch {
    return null;
  }
}

export async function readOutline(doc: PDFDocumentProxy): Promise<OutlineItem[]> {
  async function convert(entries: PdfOutlineEntry[], parent: string): Promise<OutlineItem[]> {
    return Promise.all(entries.map(async (entry, index) => {
      const id = `${parent}${index + 1}`;
      const [pageNumber, items] = await Promise.all([
        resolveDestination(doc, entry.dest),
        convert(entry.items, `${id}.`),
      ]);
      return { id, title: entry.title.trim() || 'Untitled section', pageNumber, items };
    }));
  }

  return convert((await doc.getOutline()) ?? [], 'outline-');
}
