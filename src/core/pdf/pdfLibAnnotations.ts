import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import type { NormalizedRect, PdfNativeAnnotationSummary } from '../../types';
import { nativeAnnotSignature } from './annotationCoords';
import type { PdfBox } from './annotationCoords';
import { nativeAnnotationKinds } from './nativeAnnotations';
import type { NativeAnnotationDescriptor } from './nativeAnnotations';

function orderedBox({ x, y, width, height }: NormalizedRect) {
  return { x: x + Math.min(width, 0), y: y + Math.min(height, 0), width: Math.abs(width), height: Math.abs(height) };
}

export function visiblePdfBox(page: PDFPage): PdfBox {
  const media = orderedBox(page.getMediaBox());
  const crop = orderedBox(page.getCropBox());
  // Match the intersection used by PDF.js for the selection viewport.
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : media;
}

export function decodePdfString(value: unknown): string {
  if (value instanceof PDFHexString || value instanceof PDFString) return value.decodeText();
  return '';
}

export function readNumericArray(array: PDFArray | undefined): number[] {
  if (!array) return [];
  const result: number[] = [];
  for (let i = 0; i < array.size(); i++) {
    const item = array.get(i);
    if (item instanceof PDFNumber) result.push(item.asNumber());
  }
  return result;
}

function* readNativeAnnotations(pdf: PDFDocument, signal?: AbortSignal) {
  const pages = pdf.getPages();
  for (let index = 0; index < pages.length; index++) {
    signal?.throwIfAborted();
    const page = pages[index];
    const pageNumber = index + 1;
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const raw = annots.get(i);
      const dict = raw instanceof PDFRef ? pdf.context.lookupMaybe(raw, PDFDict) : (raw instanceof PDFDict ? raw : undefined);
      if (!dict) continue;
      const subtypeObj = dict.get(PDFName.of('Subtype'));
      const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';
      const kind = nativeAnnotationKinds.get(subtype);
      if (!kind) continue;
      const rect = readNumericArray(dict.lookupMaybe(PDFName.of('Rect'), PDFArray));
      const nm = decodePdfString(dict.get(PDFName.of('NM')));
      const nativeId = nm || nativeAnnotSignature(pageNumber, subtype, rect);
      yield { page, pageNumber, dict, kind, rect, nativeId };
    }
  }
}

export async function scanPdfLibAnnotations(rawBytes: Uint8Array, signal?: AbortSignal): Promise<PdfNativeAnnotationSummary> {
  const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
  signal?.throwIfAborted();
  const annotIds: string[] = [];
  for (const { nativeId } of readNativeAnnotations(pdf, signal)) annotIds.push(nativeId);
  return { totalCount: annotIds.length, annotIds };
}

export async function extractPdfLibAnnotations(rawBytes: Uint8Array): Promise<NativeAnnotationDescriptor[]> {
  const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
  const descriptors: NativeAnnotationDescriptor[] = [];
  let currentPage: { page: PDFPage; visibleBox: PdfBox } | undefined;
  for (const { page, pageNumber, dict, kind, rect, nativeId } of readNativeAnnotations(pdf)) {
    if (currentPage?.page !== page) {
      currentPage = { page, visibleBox: visiblePdfBox(page) };
    }
    descriptors.push({
      nativeId, pageNumber, kind, rect, visibleBox: currentPage.visibleBox,
      quadPoints: readNumericArray(dict.lookupMaybe(PDFName.of('QuadPoints'), PDFArray)),
      color: readNumericArray(dict.lookupMaybe(PDFName.of('C'), PDFArray)),
      comment: decodePdfString(dict.get(PDFName.of('Contents'))),
    });
  }
  return descriptors;
}
