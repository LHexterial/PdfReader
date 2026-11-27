import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { AnnotationRecord, NormalizedRect, PdfNativeAnnotationSummary } from '../../types';
import { createId } from '../../utils/id';
import { cleanPdfText } from '../text/cleanPdfText';
import {
  nativeAnnotSignature, pdfQuadPointsToNormalizedRects, pdfRectArrayToNormalizedRect,
} from './annotationCoords';
import { nearestAnnotationColor } from './annotationStyles';
import { nativeAnnotationKinds, SUPPORTED_NATIVE_SUBTYPES } from './nativeAnnotations';
import type { NativeAnnotationDescriptor } from './nativeAnnotations';
import { pdfInteropClient } from './pdfInteropClient';

interface TextItemBox {
  str: string;
  rect: NormalizedRect;
}

async function readPageTextBoxes(page: PDFPageProxy): Promise<TextItemBox[]> {
  try {
    const [content, viewport] = await Promise.all([
      page.getTextContent(),
      Promise.resolve(page.getViewport({ scale: 1, rotation: 0 })),
    ]);
    const originX = viewport.viewBox[0] ?? 0;
    const originY = viewport.viewBox[1] ?? 0;
    const pageWidth = (viewport.viewBox[2] ?? viewport.width) - originX;
    const pageHeight = (viewport.viewBox[3] ?? viewport.height) - originY;
    if (pageWidth <= 0 || pageHeight <= 0) return [];
    const boxes: TextItemBox[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [, , , scaleY, tx, ty] = item.transform;
      const h = Math.max(Math.abs(item.height || scaleY || 10), 4);
      const w = Math.max(item.width || 0, 1);
      const rect = pdfRectArrayToNormalizedRect([tx, ty, tx + w, ty + h], pageWidth, pageHeight, { x: originX, y: originY });
      if (rect) boxes.push({ str: item.str, rect });
    }
    return boxes;
  } catch {
    return [];
  }
}

function overlaps(a: NormalizedRect, b: NormalizedRect): boolean {
  const xOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const yOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (xOverlap <= 0 || yOverlap <= 0) return false;
  const minH = Math.min(a.height, b.height);
  return minH <= 0 ? true : yOverlap / minH >= 0.3;
}

function extractQuoteFromBoxes(rects: readonly NormalizedRect[], items: readonly TextItemBox[]): string {
  if (!rects.length || !items.length) return '';
  const picked = items.filter((item) => rects.some((rect) => overlaps(rect, item.rect)));
  if (!picked.length) return '';
  return cleanPdfText(picked.map((item) => item.str).join(' '));
}

function pdfJsAnnotId(pageNumber: number, annot: Record<string, unknown>): string {
  const subtype = String(annot.subtype ?? '');
  const rect = Array.isArray(annot.rect) ? annot.rect as number[] : [];
  if (typeof annot.id === 'string' && annot.id && !/^\d+R$/.test(annot.id)) return annot.id;
  return nativeAnnotSignature(pageNumber, subtype, rect);
}

function pdfJsQuadPoints(quadPoints: unknown): number[] {
  if (quadPoints instanceof Float32Array) return Array.from(quadPoints);
  if (!Array.isArray(quadPoints)) return [];
  return (quadPoints as unknown[]).flat(2).flatMap((point) => {
    if (point && typeof point === 'object' && 'x' in point && 'y' in point) {
      return [Number(point.x), Number(point.y)];
    }
    return [Number(point)];
  });
}

/**
 * Look for supported annotations through PDF.js before loading canonical PDF IDs.
 */
export async function scanNativeAnnotations(
  pdfDoc: PDFDocumentProxy,
  rawBytes?: Uint8Array,
  signal?: AbortSignal,
): Promise<PdfNativeAnnotationSummary> {
  signal?.throwIfAborted();
  const annotIds: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    signal?.throwIfAborted();
    const annots = await page.getAnnotations({ intent: 'display' }).catch(() => []);
    signal?.throwIfAborted();
    for (const annot of annots as Record<string, unknown>[]) {
      if (SUPPORTED_NATIVE_SUBTYPES.has(String(annot.subtype ?? ''))) {
        annotIds.push(pdfJsAnnotId(pageNumber, annot));
      }
    }
  }
  const summary = { totalCount: annotIds.length, annotIds };
  if (!summary.totalCount || !rawBytes) return summary;
  try {
    return await pdfInteropClient.scan(rawBytes, signal);
  } catch {
    signal?.throwIfAborted();
    // PDF.js can still report annotations from encrypted PDFs and parse failures.
    return summary;
  }
}

async function* extractPdfJsAnnotations(pdfDoc: PDFDocumentProxy): AsyncGenerator<NativeAnnotationDescriptor> {
  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    const x = viewport.viewBox[0] ?? 0;
    const y = viewport.viewBox[1] ?? 0;
    const visibleBox = {
      x, y, width: (viewport.viewBox[2] ?? viewport.width) - x, height: (viewport.viewBox[3] ?? viewport.height) - y,
    };
    const annots = await page.getAnnotations({ intent: 'display' }).catch(() => []);
    for (const annot of annots as Record<string, unknown>[]) {
      const kind = nativeAnnotationKinds.get(String(annot.subtype ?? ''));
      if (!kind) continue;
      const color = annot.color instanceof Uint8ClampedArray || Array.isArray(annot.color)
        ? Array.from(annot.color as ArrayLike<number>)
        : undefined;
      const contentsObj = annot.contentsObj as { str?: string } | undefined;
      const comment = typeof contentsObj?.str === 'string'
        ? contentsObj.str
        : (typeof annot.contents === 'string' ? annot.contents : '');
      yield {
        nativeId: pdfJsAnnotId(pageNumber, annot), pageNumber, kind, visibleBox, color, comment,
        rect: Array.isArray(annot.rect) ? annot.rect as number[] : [],
        quadPoints: pdfJsQuadPoints(annot.quadPoints),
      };
    }
  }
}

/**
 * Extract supported native PDF annotations into LexiPDF AnnotationRecord entries.
 */
export async function extractNativeAnnotations(
  rawBytes: Uint8Array,
  pdfDoc: PDFDocumentProxy,
  documentId: string,
  alreadyImportedIds?: ReadonlySet<string>,
): Promise<{ records: AnnotationRecord[]; nativeIds: string[] }> {
  const now = Date.now();
  const records: AnnotationRecord[] = [];
  const nativeIds: string[] = [];
  const textCache = new Map<number, TextItemBox[]>();
  const descriptors = await pdfInteropClient.extract(rawBytes).catch(() => extractPdfJsAnnotations(pdfDoc));

  for await (const { nativeId, pageNumber, kind, visibleBox, rect, quadPoints, color, comment } of descriptors) {
    nativeIds.push(nativeId);
    if (alreadyImportedIds?.has(nativeId)) continue;

    const { width, height } = visibleBox;
    const rects = pdfQuadPointsToNormalizedRects(quadPoints, width, height, visibleBox);
    if (!rects.length) {
      const single = pdfRectArrayToNormalizedRect(rect, width, height, visibleBox);
      if (!single) continue;
      rects.push(single);
    }
    let quote = '';
    if (kind === 'highlight' || kind === 'underline' || kind === 'strikethrough') {
      let boxes = textCache.get(pageNumber);
      if (!boxes) {
        boxes = await readPageTextBoxes(await pdfDoc.getPage(pageNumber));
        textCache.set(pageNumber, boxes);
      }
      quote = extractQuoteFromBoxes(rects, boxes);
    }

    records.push({
      id: createId(),
      documentId,
      pageNumber,
      kind,
      color: nearestAnnotationColor(color),
      rects,
      quote,
      comment,
      sourcePdfAnnotId: nativeId,
      createdAt: now + records.length,
      updatedAt: now + records.length,
    });
  }
  return { records, nativeIds };
}
