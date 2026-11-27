import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } from 'pdf-lib';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { AnnotationKind, AnnotationRecord, NormalizedRect, PdfNativeAnnotationSummary } from '../../types';
import { cleanPdfText } from '../text/cleanPdfText';
import {
  nativeAnnotSignature, pdfQuadPointsToNormalizedRects, pdfRectArrayToNormalizedRect,
} from './annotationCoords';
import { nearestAnnotationColor } from './annotationStyles';
import { SUPPORTED_NATIVE_SUBTYPES, visiblePdfBox } from './exportPdf';
import { createId } from '../../utils/id';

function subtypeToKind(subtype: string): AnnotationKind | undefined {
  switch (subtype) {
    case 'Highlight': return 'highlight';
    case 'Underline': return 'underline';
    case 'StrikeOut': return 'strikethrough';
    case 'Square': return 'area';
    case 'Text': return 'note';
    default: return undefined;
  }
}

function decodeText(value: unknown): string {
  if (value instanceof PDFHexString || value instanceof PDFString) return value.decodeText();
  return '';
}

function readNumbers(array: PDFArray | undefined): number[] {
  if (!array) return [];
  const numbers: number[] = [];
  for (let i = 0; i < array.size(); i++) {
    const item = array.get(i);
    if (item instanceof PDFNumber) numbers.push(item.asNumber());
  }
  return numbers;
}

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

/**
 * Scan a PDF for supported native annotations (Highlight, Underline, StrikeOut, Square, Text).
 * Uses pdf-lib when unencrypted so /NM IDs match exportAnnotatedPdf identically; falls back to PDF.js.
 */
export async function scanNativeAnnotations(
  pdfDoc: PDFDocumentProxy,
  rawBytes?: Uint8Array,
  signal?: AbortSignal,
): Promise<PdfNativeAnnotationSummary> {
  if (rawBytes) {
    try {
      const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
      signal?.throwIfAborted();
      const annotIds: string[] = [];
      const pages = pdf.getPages();
      for (let index = 0; index < pages.length; index++) {
        signal?.throwIfAborted();
        const page = pages[index];
        const annots = page.node.Annots();
        if (!annots) continue;
        for (let i = 0; i < annots.size(); i++) {
          const raw = annots.get(i);
          const dict = raw instanceof PDFRef ? pdf.context.lookupMaybe(raw, PDFDict) : (raw instanceof PDFDict ? raw : undefined);
          if (!dict) continue;
          const subtypeObj = dict.get(PDFName.of('Subtype'));
          const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';
          if (!SUPPORTED_NATIVE_SUBTYPES.has(subtype)) continue;
          const nm = decodeText(dict.get(PDFName.of('NM')));
          const rect = readNumbers(dict.lookupMaybe(PDFName.of('Rect'), PDFArray));
          annotIds.push(nm || nativeAnnotSignature(index + 1, subtype, rect));
        }
      }
      return { totalCount: annotIds.length, annotIds };
    } catch (error) {
      if (signal?.aborted) throw error;
      // Fall back to PDF.js (e.g. encrypted PDFs that pdf-lib cannot decrypt).
    }
  }

  const annotIds: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    signal?.throwIfAborted();
    const page = await pdfDoc.getPage(pageNumber);
    const annots = await page.getAnnotations({ intent: 'display' }).catch(() => []);
    for (const annot of annots as Record<string, unknown>[]) {
      const subtype = String(annot.subtype ?? '');
      if (!SUPPORTED_NATIVE_SUBTYPES.has(subtype)) continue;
      annotIds.push(pdfJsAnnotId(pageNumber, annot));
    }
  }
  return { totalCount: annotIds.length, annotIds };
}

/**
 * Extract all supported native PDF annotations into LexiPDF AnnotationRecord entries.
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

  async function getTextBoxes(pageNumber: number) {
    let boxes = textCache.get(pageNumber);
    if (!boxes) {
      const page = await pdfDoc.getPage(pageNumber);
      boxes = await readPageTextBoxes(page);
      textCache.set(pageNumber, boxes);
    }
    return boxes;
  }

  try {
    const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
    const pages = pdf.getPages();
    for (let index = 0; index < pages.length; index++) {
      const pageNumber = index + 1;
      const page = pages[index];
      const annots = page.node.Annots();
      if (!annots) continue;
      const visible = visiblePdfBox(page);
      for (let i = 0; i < annots.size(); i++) {
        const raw = annots.get(i);
        const dict = raw instanceof PDFRef ? pdf.context.lookupMaybe(raw, PDFDict) : (raw instanceof PDFDict ? raw : undefined);
        if (!dict) continue;
        const subtypeObj = dict.get(PDFName.of('Subtype'));
        const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';
        const kind = subtypeToKind(subtype);
        if (!kind) continue;
        const rectArr = readNumbers(dict.lookupMaybe(PDFName.of('Rect'), PDFArray));
        const nm = decodeText(dict.get(PDFName.of('NM')));
        const nativeId = nm || nativeAnnotSignature(pageNumber, subtype, rectArr);
        nativeIds.push(nativeId);
        if (alreadyImportedIds?.has(nativeId)) continue;

        const quadArr = readNumbers(dict.lookupMaybe(PDFName.of('QuadPoints'), PDFArray));
        let rects = quadArr.length >= 8
          ? pdfQuadPointsToNormalizedRects(quadArr, visible.width, visible.height, visible)
          : [];
        if (!rects.length) {
          const single = pdfRectArrayToNormalizedRect(rectArr, visible.width, visible.height, visible);
          if (single) rects = [single];
        }
        if (!rects.length) continue;

        const rgb = readNumbers(dict.lookupMaybe(PDFName.of('C'), PDFArray));
        const color = nearestAnnotationColor(rgb);
        const comment = decodeText(dict.get(PDFName.of('Contents')));
        let quote = '';
        if (kind === 'highlight' || kind === 'underline' || kind === 'strikethrough') {
          quote = extractQuoteFromBoxes(rects, await getTextBoxes(pageNumber));
        }

        records.push({
          id: createId(),
          documentId,
          pageNumber,
          kind,
          color,
          rects,
          quote,
          comment,
          sourcePdfAnnotId: nativeId,
          createdAt: now + records.length,
          updatedAt: now + records.length,
        });
      }
    }
    return { records, nativeIds };
  } catch {
    // Fallback for encrypted PDFs via PDF.js annotations.
  }

  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    const originX = viewport.viewBox[0] ?? 0;
    const originY = viewport.viewBox[1] ?? 0;
    const pageWidth = (viewport.viewBox[2] ?? viewport.width) - originX;
    const pageHeight = (viewport.viewBox[3] ?? viewport.height) - originY;
    const annots = await page.getAnnotations({ intent: 'display' }).catch(() => []);
    for (const annot of annots as Record<string, unknown>[]) {
      const subtype = String(annot.subtype ?? '');
      const kind = subtypeToKind(subtype);
      if (!kind) continue;
      const nativeId = pdfJsAnnotId(pageNumber, annot);
      nativeIds.push(nativeId);
      if (alreadyImportedIds?.has(nativeId)) continue;

      const quadPoints = Array.isArray(annot.quadPoints)
        ? (annot.quadPoints as unknown[]).flatMap((pt) =>
          Array.isArray(pt) ? pt.flatMap((v) => (typeof v === 'object' && v && 'x' in v && 'y' in v ? [(v as { x: number; y: number }).x, (v as { x: number; y: number }).y] : [Number(v)]))
          : [Number(pt)])
        : [];
      let rects = quadPoints.length >= 8
        ? pdfQuadPointsToNormalizedRects(quadPoints, pageWidth, pageHeight, { x: originX, y: originY })
        : [];
      if (!rects.length && Array.isArray(annot.rect)) {
        const single = pdfRectArrayToNormalizedRect(annot.rect as number[], pageWidth, pageHeight, { x: originX, y: originY });
        if (single) rects = [single];
      }
      if (!rects.length) continue;

      const colorArr = annot.color instanceof Uint8ClampedArray || Array.isArray(annot.color)
        ? Array.from(annot.color as ArrayLike<number>)
        : undefined;
      const color = nearestAnnotationColor(colorArr);
      const contentsObj = annot.contentsObj as { str?: string } | undefined;
      const comment = typeof contentsObj?.str === 'string'
        ? contentsObj.str
        : (typeof annot.contents === 'string' ? annot.contents : '');
      let quote = '';
      if (kind === 'highlight' || kind === 'underline' || kind === 'strikethrough') {
        quote = extractQuoteFromBoxes(rects, await getTextBoxes(pageNumber));
      }

      records.push({
        id: createId(),
        documentId,
        pageNumber,
        kind,
        color,
        rects,
        quote,
        comment,
        sourcePdfAnnotId: nativeId,
        createdAt: now + records.length,
        updatedAt: now + records.length,
      });
    }
  }
  return { records, nativeIds };
}
