import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../../types';
import { pdfRectArrayToNormalizedRect } from './annotationCoords';
import { resolveDestinationTarget } from './outline';
import type { DestinationTarget } from './outline';

export type PdfPageLink =
  | { id: string; kind: 'internal'; pageNumber: number; rect: NormalizedRect; target?: DestinationTarget }
  | { id: string; kind: 'external'; url: string; rect: NormalizedRect };

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function sanitizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export async function extractPageLinks(
  pdfDoc: PDFDocumentProxy,
  page: PDFPageProxy,
): Promise<PdfPageLink[]> {
  if (typeof page.getAnnotations !== 'function') return [];
  const annots = await page.getAnnotations({ intent: 'display' }).catch(() => []);
  if (!annots.length) return [];

  const viewport = page.getViewport({ scale: 1, rotation: 0 });
  const viewBox = Array.isArray(viewport.viewBox) && viewport.viewBox.length >= 4
    ? viewport.viewBox
    : [0, 0, viewport.width, viewport.height];
  const originX = viewBox[0];
  const originY = viewBox[1];
  const pageWidth = viewBox[2] - originX;
  const pageHeight = viewBox[3] - originY;
  if (pageWidth <= 0 || pageHeight <= 0) return [];

  const links: PdfPageLink[] = [];
  for (let i = 0; i < annots.length; i++) {
    const annot = annots[i] as Record<string, unknown>;
    if (annot.subtype !== 'Link') continue;
    if (!Array.isArray(annot.rect)) continue;
    const rect = pdfRectArrayToNormalizedRect(
      annot.rect as number[], pageWidth, pageHeight, { x: originX, y: originY },
    );
    if (!rect || (rect.width <= 0 && rect.height <= 0)) continue;

    const id = typeof annot.id === 'string' && annot.id ? annot.id : `link-${i}`;
    if (annot.dest) {
      const target = await resolveDestinationTarget(pdfDoc, annot.dest);
      if (target) {
        const { pageNumber } = target;
        links.push(target.top !== undefined || target.left !== undefined
          ? { id, kind: 'internal', pageNumber, rect, target }
          : { id, kind: 'internal', pageNumber, rect });
        continue;
      }
    }
    const safeUrl = sanitizeExternalUrl(annot.url ?? annot.unsafeUrl);
    if (safeUrl) {
      links.push({ id, kind: 'external', url: safeUrl, rect });
    }
  }
  return links;
}

/**
 * The navigation rectangle for an internal link: a zero-height line at the destination's position, so
 * PdfViewer scrolls the target into the reading area instead of to the top of its page.
 */
export function linkTargetRect(target: DestinationTarget | undefined): NormalizedRect | undefined {
  if (target?.top === undefined) return undefined;
  return target.left === undefined
    ? { x: 0, y: target.top, width: 1, height: 0 }
    : { x: target.left, y: target.top, width: 0, height: 0 };
}
