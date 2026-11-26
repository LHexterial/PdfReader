import { BlendMode, PDFDocument, PDFHexString, rgb } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import type { AnnotationRecord, NormalizedRect } from '../../types';
import { normalizedRectToPdfBox } from './annotationCoords';
import { annotationColors } from './annotationStyles';

function orderedBox({ x, y, width, height }: NormalizedRect) {
  return { x: x + Math.min(width, 0), y: y + Math.min(height, 0), width: Math.abs(width), height: Math.abs(height) };
}

function visibleBox(page: PDFPage) {
  const media = orderedBox(page.getMediaBox());
  const crop = orderedBox(page.getCropBox());
  // Match the intersection used by PDF.js for the selection viewport.
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : media;
}

function addComment(page: PDFPage, box: NormalizedRect, note: AnnotationRecord, bounds: NormalizedRect) {
  const { context } = page.doc;
  const color = annotationColors[note.color].rgb;
  const size = Math.min(16, bounds.width, bounds.height);
  const x = Math.max(bounds.x, Math.min(box.x + box.width, bounds.x + bounds.width - size));
  const y = Math.max(bounds.y, Math.min(box.y + box.height - size, bounds.y + bounds.height - size));
  // Reuse the printed marker artwork as the interactive annotation's appearance.
  const artwork = `${color.join(' ')} rg\n0 0 16 16 re f\n0.15 g\n3 10 10 1 re f\n3 6 7 1 re f\n`;
  const appearance = context.register(context.flateStream(artwork, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 16, 16], Resources: {},
  }));
  const annotation = context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [x, y, x + size, y + size],
    P: page.ref,
    Name: 'Comment',
    Contents: PDFHexString.fromText(note.comment),
    T: PDFHexString.fromText('LexiPDF'),
    C: [...color],
    NM: PDFHexString.fromText(note.id),
    AP: { N: appearance },
  });
  page.node.addAnnot(context.register(annotation));

  if (note.kind === 'note') {
    page.drawRectangle({ x, y, width: size, height: size, color: rgb(...color) });
    for (const [left, bottom, width, height] of [[3, 10, 10, 1], [3, 6, 7, 1]]) {
      const scale = size / 16;
      page.drawRectangle({
        x: x + left * scale, y: y + bottom * scale, width: width * scale, height: height * scale,
        color: rgb(.15, .15, .15),
      });
    }
  }
}

export async function exportAnnotatedPdf(
  rawBytes: Uint8Array, annotations: readonly AnnotationRecord[],
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.load(rawBytes, { updateMetadata: false });
  const pages = pdf.getPages();
  const bounds = pages.map(visibleBox);
  for (const note of annotations) {
    const page = pages[note.pageNumber - 1];
    if (!page || !note.rects.length) continue;
    const visible = bounds[note.pageNumber - 1];
    const boxes = note.rects.map((rect) =>
      normalizedRectToPdfBox(rect, visible.width, visible.height, page.getRotation().angle, visible));
    const color = rgb(...annotationColors[note.color].rgb);
    for (const box of boxes) {
      switch (note.kind) {
        case 'highlight':
          page.drawRectangle({ ...box, color, opacity: .34, blendMode: BlendMode.Multiply });
          break;
        case 'area':
          page.drawRectangle({ ...box, color, opacity: .16, borderColor: color, borderWidth: 1.5 });
          break;
        case 'underline':
        case 'strikethrough': {
          const y = box.y + (note.kind === 'strikethrough' ? box.height / 2 : 0);
          page.drawLine({ start: { x: box.x, y }, end: { x: box.x + box.width, y }, color, thickness: 1.25 });
          break;
        }
      }
    }
    if (note.kind === 'note' || note.comment.trim()) addComment(page, boxes[0], note, visible);
  }
  // Existing links, widgets, and annotations remain on their original pages.
  const bytes = await pdf.save();
  return bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : Uint8Array.from(bytes);
}
