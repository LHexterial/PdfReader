import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString,
} from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import type { AnnotationRecord, NormalizedRect } from '../../types';
import { nativeAnnotSignature, normalizedRectToPdfBox } from './annotationCoords';
import type { PdfBox } from './annotationCoords';
import { annotationColors } from './annotationStyles';

export const SUPPORTED_NATIVE_SUBTYPES = new Set([
  'Highlight', 'Underline', 'StrikeOut', 'Square', 'Text',
]);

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

function pdfDate(timestamp: number) {
  const date = new Date(Number.isFinite(timestamp) ? timestamp : Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function fmt(n: number) {
  return Number(n.toFixed(4));
}

function decodePdfString(value: unknown): string {
  if (value instanceof PDFHexString || value instanceof PDFString) return value.decodeText();
  return '';
}

function readNumericArray(array: PDFArray | undefined): number[] {
  if (!array) return [];
  const result: number[] = [];
  for (let i = 0; i < array.size(); i++) {
    const item = array.get(i);
    if (item instanceof PDFNumber) result.push(item.asNumber());
  }
  return result;
}

function removeReplacedAnnots(page: PDFPage, pageNumber: number, replaceIds: ReadonlySet<string>) {
  const annotsObj = page.node.Annots();
  if (!annotsObj) return;
  const { context } = page.doc;
  const kept: PDFRef[] = [];
  let removed = false;
  for (let i = 0; i < annotsObj.size(); i++) {
    const raw = annotsObj.get(i);
    const dict = raw instanceof PDFRef ? context.lookupMaybe(raw, PDFDict) : (raw instanceof PDFDict ? raw : undefined);
    if (!dict) {
      if (raw instanceof PDFRef) kept.push(raw);
      continue;
    }
    const subtypeObj = dict.get(PDFName.of('Subtype'));
    const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';
    if (!SUPPORTED_NATIVE_SUBTYPES.has(subtype)) {
      if (raw instanceof PDFRef) kept.push(raw);
      else kept.push(context.register(dict));
      continue;
    }
    const nm = decodePdfString(dict.get(PDFName.of('NM')));
    const rect = readNumericArray(dict.lookupMaybe(PDFName.of('Rect'), PDFArray));
    const sig = nativeAnnotSignature(pageNumber, subtype, rect);
    if ((nm && replaceIds.has(nm)) || replaceIds.has(sig)) {
      removed = true;
      continue;
    }
    if (raw instanceof PDFRef) kept.push(raw);
    else kept.push(context.register(dict));
  }
  if (!removed) return;
  if (kept.length === 0) {
    page.node.delete(PDFName.of('Annots'));
  } else {
    const nextArray = context.obj(kept);
    page.node.set(PDFName.of('Annots'), nextArray);
  }
}

function unionBox(boxes: readonly PdfBox[]): PdfBox {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

function boxesToQuadPoints(boxes: readonly PdfBox[]): number[] {
  const quads: number[] = [];
  for (const box of boxes) {
    const x1 = fmt(box.x);
    const y1 = fmt(box.y);
    const x2 = fmt(box.x + box.width);
    const y2 = fmt(box.y + box.height);
    // Standard PDF QuadPoints order: top-left, top-right, bottom-left, bottom-right.
    quads.push(x1, y2, x2, y2, x1, y1, x2, y1);
  }
  return quads;
}

function addMarkupAnnotation(page: PDFPage, boxes: readonly PdfBox[], note: AnnotationRecord) {
  const { context } = page.doc;
  const color = annotationColors[note.color].rgb;
  const bounds = unionBox(boxes);
  const pad = note.kind === 'underline' || note.kind === 'strikethrough' ? 1.5 : 0;
  const rect = [
    fmt(bounds.x - pad),
    fmt(bounds.y - pad),
    fmt(bounds.x + bounds.width + pad),
    fmt(bounds.y + bounds.height + pad),
  ];
  const subtype = note.kind === 'highlight' ? 'Highlight'
    : note.kind === 'underline' ? 'Underline'
    : 'StrikeOut';

  let artwork = '';
  let appearance: PDFRef;
  if (note.kind === 'highlight') {
    const gs = context.register(context.obj({
      Type: 'ExtGState',
      ca: 0.34,
      CA: 0.34,
      BM: 'Multiply',
    }));
    const rectsCmd = boxes.map((box) =>
      `${fmt(box.x)} ${fmt(box.y)} ${fmt(box.width)} ${fmt(box.height)} re f`,
    ).join('\n');
    artwork = `q\n/GS1 gs\n${color.join(' ')} rg\n${rectsCmd}\nQ\n`;
    appearance = context.register(context.flateStream(artwork, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: rect,
      Resources: { ExtGState: { GS1: gs } },
    }));
  } else {
    const strokesCmd = boxes.map((box) => {
      const y = fmt(box.y + (note.kind === 'strikethrough' ? box.height / 2 : 0.75));
      return `${fmt(box.x)} ${y} m ${fmt(box.x + box.width)} ${y} l S`;
    }).join('\n');
    artwork = `q\n1.25 w\n${color.join(' ')} RG\n${strokesCmd}\nQ\n`;
    appearance = context.register(context.flateStream(artwork, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: rect,
      Resources: {},
    }));
  }

  const annot = context.obj({
    Type: 'Annot',
    Subtype: subtype,
    Rect: rect,
    QuadPoints: boxesToQuadPoints(boxes),
    P: page.ref,
    F: 4, // Print flag
    C: [...color],
    CA: note.kind === 'highlight' ? 0.34 : 1,
    T: PDFHexString.fromText('LexiPDF'),
    NM: PDFHexString.fromText(note.id),
    M: PDFString.of(pdfDate(note.updatedAt)),
    AP: { N: appearance },
    ...(note.comment.trim() ? { Contents: PDFHexString.fromText(note.comment) } : {}),
  });
  page.node.addAnnot(context.register(annot));
}

function addAreaAnnotation(page: PDFPage, box: PdfBox, note: AnnotationRecord) {
  const { context } = page.doc;
  const color = annotationColors[note.color].rgb;
  const border = 1.5;
  const x1 = fmt(box.x);
  const y1 = fmt(box.y);
  const x2 = fmt(box.x + box.width);
  const y2 = fmt(box.y + box.height);
  const rect = [x1, y1, x2, y2];

  const gsFill = context.register(context.obj({
    Type: 'ExtGState',
    ca: 0.16,
    CA: 0.92,
  }));
  const inset = border / 2;
  const rw = Math.max(0, box.width - border);
  const rh = Math.max(0, box.height - border);
  const artwork = [
    'q',
    '/GS1 gs',
    `${fmt(border)} w`,
    `${color.join(' ')} rg`,
    `${color.join(' ')} RG`,
    `${fmt(box.x + inset)} ${fmt(box.y + inset)} ${fmt(rw)} ${fmt(rh)} re B`,
    'Q',
  ].join('\n') + '\n';

  const appearance = context.register(context.flateStream(artwork, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: rect,
    Resources: { ExtGState: { GS1: gsFill } },
  }));

  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Square',
    Rect: rect,
    P: page.ref,
    F: 4,
    C: [...color],
    IC: [...color],
    CA: 1,
    BS: { W: border, S: 'S' },
    T: PDFHexString.fromText('LexiPDF'),
    NM: PDFHexString.fromText(note.id),
    M: PDFString.of(pdfDate(note.updatedAt)),
    AP: { N: appearance },
    ...(note.comment.trim() ? { Contents: PDFHexString.fromText(note.comment) } : {}),
  });
  page.node.addAnnot(context.register(annot));
}

function addStickyNoteAnnotation(page: PDFPage, box: PdfBox, note: AnnotationRecord, bounds: PdfBox) {
  const { context } = page.doc;
  const color = annotationColors[note.color].rgb;
  const size = Math.min(16, bounds.width, bounds.height);
  const x = Math.max(bounds.x, Math.min(box.x + box.width, bounds.x + bounds.width - size));
  const y = Math.max(bounds.y, Math.min(box.y + box.height - size, bounds.y + bounds.height - size));
  const artwork = `${color.join(' ')} rg\n0 0 16 16 re f\n0.15 g\n3 10 10 1 re f\n3 6 7 1 re f\n`;
  const appearance = context.register(context.flateStream(artwork, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 16, 16], Resources: {},
  }));
  const annotation = context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [fmt(x), fmt(y), fmt(x + size), fmt(y + size)],
    P: page.ref,
    F: 4,
    Name: 'Comment',
    Contents: PDFHexString.fromText(note.comment),
    T: PDFHexString.fromText('LexiPDF'),
    C: [...color],
    NM: PDFHexString.fromText(note.id),
    M: PDFString.of(pdfDate(note.updatedAt)),
    AP: { N: appearance },
  });
  page.node.addAnnot(context.register(annotation));
}

export interface ExportPdfOptions {
  replaceNativeAnnotIds?: ReadonlySet<string>;
}

export async function exportAnnotatedPdf(
  rawBytes: Uint8Array,
  annotations: readonly AnnotationRecord[],
  options?: ExportPdfOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
  const pages = pdf.getPages();
  const bounds = pages.map(visiblePdfBox);

  if (options?.replaceNativeAnnotIds?.size) {
    pages.forEach((page, index) => {
      removeReplacedAnnots(page, index + 1, options.replaceNativeAnnotIds!);
    });
  }

  for (const note of annotations) {
    const page = pages[note.pageNumber - 1];
    if (!page || !note.rects.length) continue;
    const visible = bounds[note.pageNumber - 1];
    const boxes = note.rects.map((rect) =>
      normalizedRectToPdfBox(rect, visible.width, visible.height, page.getRotation().angle, visible));
    switch (note.kind) {
      case 'highlight':
      case 'underline':
      case 'strikethrough':
        addMarkupAnnotation(page, boxes, note);
        break;
      case 'area':
        addAreaAnnotation(page, boxes[0], note);
        break;
      case 'note':
        addStickyNoteAnnotation(page, boxes[0], note, visible);
        break;
    }
  }
  // Untouched links, widgets, and non-replaced annotations remain intact.
  const bytes = await pdf.save();
  return bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : Uint8Array.from(bytes);
}
