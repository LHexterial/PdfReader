import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { OutlineItem } from '../../types';

type PdfOutlineEntry = NonNullable<Awaited<ReturnType<PDFDocumentProxy['getOutline']>>>[number];

/** Where an internal destination points: a page plus, when the destination names one, a position on it. */
export interface DestinationTarget {
  pageNumber: number;
  /** Normalized vertical position of the target on the unrotated page (0 = top). XYZ / FitH / FitBH / FitR only. */
  top?: number;
  /** Normalized horizontal position of the target on the unrotated page (0 = left). XYZ / FitR only. */
  left?: number;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

/** The user-space coordinates a destination array names, by its fit type. */
function destinationPoint(explicit: readonly unknown[]): { x?: number; y?: number } {
  const fit = explicit[1];
  const name = fit && typeof fit === 'object' && 'name' in fit && typeof fit.name === 'string' ? fit.name : undefined;
  const args = explicit.slice(2);
  switch (name) {
    case 'XYZ': return { x: finite(args[0]) ? args[0] : undefined, y: finite(args[1]) ? args[1] : undefined };
    case 'FitH':
    case 'FitBH': return { y: finite(args[0]) ? args[0] : undefined };
    // FitR left bottom right top: the rectangle's top-left corner is what the reader should see first.
    case 'FitR': return { x: finite(args[0]) ? args[0] : undefined, y: finite(args[3]) ? args[3] : undefined };
    default: return {};
  }
}

/** The page's visible box [x1, y1, x2, y2] in PDF user space, honouring an offset origin. */
async function pageBox(doc: PDFDocumentProxy, pageNumber: number): Promise<number[] | null> {
  const page = await doc.getPage(pageNumber);
  const view = (page as { view?: unknown }).view;
  if (Array.isArray(view) && view.length >= 4 && view.slice(0, 4).every(finite)) return view as number[];
  const viewport = page.getViewport({ scale: 1, rotation: 0 });
  if (Array.isArray(viewport.viewBox) && viewport.viewBox.length >= 4) return viewport.viewBox;
  return [0, 0, viewport.width, viewport.height];
}

async function resolveExplicit(
  doc: PDFDocumentProxy, dest: unknown,
): Promise<{ pageNumber: number; explicit: readonly unknown[] } | null> {
  const explicit: readonly unknown[] | null = typeof dest === 'string'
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
  return Number.isInteger(index) && index >= 0 && index < doc.numPages ? { pageNumber: index + 1, explicit: explicit! } : null;
}

/**
 * Resolves a named or explicit destination to its page and, for XYZ / FitH / FitBH / FitR destinations,
 * its normalized position on the unrotated page (the same top-left convention as annotationCoords.ts).
 * Fit / FitB / FitV, and XYZ with null coordinates, return the page only.
 */
export async function resolveDestinationTarget(doc: PDFDocumentProxy, dest: unknown): Promise<DestinationTarget | null> {
  try {
    const resolved = await resolveExplicit(doc, dest);
    if (!resolved) return null;
    const { pageNumber, explicit } = resolved;
    const point = destinationPoint(explicit);
    if (point.x === undefined && point.y === undefined) return { pageNumber };
    const box = await pageBox(doc, pageNumber).catch(() => null);
    if (!box) return { pageNumber };
    const [x1, y1, x2, y2] = box;
    const originX = Math.min(x1, x2);
    const originY = Math.min(y1, y2);
    const width = Math.abs(x2 - x1);
    const height = Math.abs(y2 - y1);
    if (width <= 0 || height <= 0) return { pageNumber };
    const target: DestinationTarget = { pageNumber };
    if (point.y !== undefined) target.top = clamp01(1 - (point.y - originY) / height);
    if (point.x !== undefined) target.left = clamp01((point.x - originX) / width);
    return target;
  } catch {
    return null;
  }
}

/**
 * Page-only destination lookup for existing callers (outline, thumbnails). It shares resolveDestinationTarget's
 * page resolution but skips the page-box read, so reading a long outline never loads pages.
 */
export async function resolveDestination(doc: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    return (await resolveExplicit(doc, dest))?.pageNumber ?? null;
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
