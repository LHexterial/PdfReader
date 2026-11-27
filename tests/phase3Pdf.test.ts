import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import {
  degrees, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream,
} from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { denormalizeRect, normalizedRectToPdfBox } from '../src/core/pdf/annotationCoords';
import { exportAnnotatedPdf } from '../src/core/pdf/exportPdf';
import type { AnnotationRecord, AnchorRect, NormalizedRect } from '../src/types';
import { normalizeSelectionRect } from '../src/utils/selection';

const rotations = [0, 90, 180, 270];
const coordinates = ['x', 'y', 'width', 'height'] as const;
const canonical = { x: .125, y: .25, width: .25, height: .125 };
const pageBounds: AnchorRect = { left: 17, top: 41, width: 400, height: 736, right: 417, bottom: 777 };
const displayedAt = (box: NormalizedRect) => ({
  left: pageBounds.left + box.x * pageBounds.width,
  right: pageBounds.left + (box.x + box.width) * pageBounds.width,
  top: pageBounds.top + box.y * pageBounds.height,
  bottom: pageBounds.top + (box.y + box.height) * pageBounds.height,
});

describe('annotation coordinates', () => {
  it.each([
    [0, [.125, .25, .25, .125]],
    [90, [.625, .125, .125, .25]],
    [180, [.625, .625, .25, .125]],
    [270, [.25, .625, .125, .25]],
  ])('is the exact inverse of the selection transform at %d degrees', (rotation, expected) => {
    const shown = denormalizeRect(canonical, rotation);
    expect(coordinates.map((key) => shown[key])).toEqual(expected);
    expect(denormalizeRect(canonical, rotation - 360)).toEqual(shown);
    for (const rect of [canonical, { x: 0, y: 0, width: 1, height: 1 }, { x: 1, y: 0, width: 0, height: 0 },
      { x: .287, y: .403, width: .072, height: .592 }]) {
      const screen = denormalizeRect(rect, rotation);
      const roundTrip = normalizeSelectionRect(displayedAt(screen), pageBounds, rotation);
      for (const key of coordinates) expect(roundTrip[key]).toBeCloseTo(rect[key], 14);
    }
  });

  it.each(rotations)('converts to default PDF user space under an intrinsic %d degree rotation', (rotation) => {
    expect(normalizedRectToPdfBox(canonical, 320, 600, rotation)).toEqual({
      x: 40, y: 375, width: 80, height: 75,
    });
    expect(normalizedRectToPdfBox(canonical, 320, 600, rotation, { x: -52, y: 29 })).toEqual({
      x: -12, y: 404, width: 80, height: 75,
    });
  });
});

function note(pageNumber: number, kind: AnnotationRecord['kind'], color: AnnotationRecord['color'],
  rect: NormalizedRect, comment = ''): AnnotationRecord {
  return { id: `${pageNumber}-${kind}`, documentId: 'fixture', pageNumber, kind, color, rects: [rect],
    quote: '', comment, createdAt: 1, updatedAt: 1 };
}

describe('annotated PDF export', () => {
  it('writes all five kinds, preserves existing annotations and text, and aligns with PDF.js on rotated clips', async () => {
    const original = await PDFDocument.create();
    original.setTitle('Original title');
    for (const [index, rotation] of rotations.entries()) {
      const page = original.addPage([500, 500]);
      page.setMediaBox(-50, -50, 500, 500);
      if (index === 2) page.setCropBox(-100, -20, 370, 320); // Intersects the media box at x = -50.
      else if (index === 3) page.setCropBox(340, 300, -320, -320); // Opposite corners in reverse order.
      else page.setCropBox(20, -20, 320, 320);
      page.setRotation(degrees(rotation));
      page.node.set(PDFName.of('UserUnit'), original.context.obj(2));
      page.drawText(`Original text ${index + 1}`, { x: 70, y: 210, size: 14 });
    }
    const link = original.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [70, 210, 190, 228], Border: [0, 0, 0],
      Dest: [original.getPage(1).ref, 'Fit'],
    });
    original.getPage(0).node.addAnnot(original.context.register(link));
    const source = await original.save();
    const before = source.slice();
    const anchor = { x: .5, y: .5, width: 0, height: 0 };
    const exported = await exportAnnotatedPdf(source, [
      ...rotations.flatMap((_, index) => [
        note(index + 1, 'highlight', 'amber', canonical, index === 0 ? '高亮评论' : ''),
        note(index + 1, 'note', 'violet', anchor, `便签 ${index + 1} 📝`),
      ]),
      note(1, 'underline', 'mint', canonical),
      note(1, 'strikethrough', 'sky', canonical),
      note(1, 'area', 'rose', { x: .25, y: .125, width: .25, height: .125 }, '框选说明'),
      note(99, 'note', 'amber', anchor, 'Outside page range'),
    ]);
    expect(source).toEqual(before);
    const reopened = await PDFDocument.load(exported, { updateMetadata: false });
    expect(reopened.getTitle()).toBe('Original title');
    expect(reopened.getPageCount()).toBe(4);
    expect(reopened.getPage(0).node.Annots()?.asArray().map((ref) => reopened.context.lookup(ref, PDFDict)
      .lookup(PDFName.of('Subtype'), PDFName).asString())).toEqual([
      '/Link', '/Highlight', '/Text', '/Underline', '/StrikeOut', '/Square',
    ]);

    const page0Annots = reopened.getPage(0).node.Annots()!.asArray()
      .map((ref) => reopened.context.lookup(ref, PDFDict));
    const page0Highlight = page0Annots.find((dict) =>
      dict.lookupMaybe(PDFName.of('NM'), PDFHexString)?.decodeText() === '1-highlight')!;
    expect(page0Highlight.lookup(PDFName.of('Rect'), PDFArray).asRectangle()).toEqual({
      x: 60, y: 180, width: 80, height: 40,
    });
    expect(page0Highlight.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'))).toBeInstanceOf(PDFRawStream);
    const page0Area = page0Annots.find((dict) =>
      dict.lookupMaybe(PDFName.of('NM'), PDFHexString)?.decodeText() === '1-area')!;
    expect(page0Area.lookup(PDFName.of('Rect'), PDFArray).asRectangle()).toEqual({
      x: 100, y: 220, width: 80, height: 40,
    });

    const packageDirectory = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
    const task = getDocument({ data: exported.slice(), standardFontDataUrl: join(packageDirectory, 'standard_fonts') + '/' });
    try {
      const pdf = await task.promise;
      for (const [index, rotation] of rotations.entries()) {
        const page = await pdf.getPage(index + 1);
        expect(page.rotate).toBe(rotation);
        expect((await page.getTextContent()).items).toEqual(expect.arrayContaining([
          expect.objectContaining({ str: `Original text ${index + 1}` }),
        ]));
        const parsed = reopened.getPage(index);
        const annotations = parsed.node.Annots()!;
        const sticky = annotations.asArray().map((ref) => reopened.context.lookup(ref, PDFDict)).find((dict) =>
          dict.lookupMaybe(PDFName.of('NM'), PDFHexString)?.decodeText() === `${index + 1}-note`)!;
        const coords = sticky.lookup(PDFName.of('Rect'), PDFArray).asRectangle();
        expect(sticky.lookup(PDFName.of('T'), PDFHexString).decodeText()).toBe('LexiPDF');
        expect(sticky.lookup(PDFName.of('Contents'), PDFHexString).decodeText()).toBe(`便签 ${index + 1} 📝`);
        expect(sticky.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'))).toBeInstanceOf(PDFRawStream);
        expect(await page.getAnnotations()).toEqual(expect.arrayContaining([
          expect.objectContaining({ subtype: 'Text', titleObj: expect.objectContaining({ str: 'LexiPDF' }),
            contentsObj: expect.objectContaining({ str: `便签 ${index + 1} 📝` }) }),
          ...(index === 0 ? [expect.objectContaining({ subtype: 'Link', dest: expect.any(Array) }),
            expect.objectContaining({ subtype: 'Highlight', contentsObj: expect.objectContaining({ str: '高亮评论' }) }),
            expect.objectContaining({ subtype: 'Square', contentsObj: expect.objectContaining({ str: '框选说明' }) })] : []),
        ]));

        // Compare the highlight and note anchors against the real viewer transform, including
        // a reader-applied rotation and the page's own CropBox, UserUnit, and Rotate entries.
        const [left, bottom, right, top] = page.view;
        const x = left + (right - left) * canonical.x;
        const y = top - (top - bottom) * (canonical.y + canonical.height);
        const highlightAnnot = annotations.asArray().map((ref) => reopened.context.lookup(ref, PDFDict)).find((dict) =>
          dict.lookupMaybe(PDFName.of('NM'), PDFHexString)?.decodeText() === `${index + 1}-highlight`)!;
        const hlRect = highlightAnnot.lookup(PDFName.of('Rect'), PDFArray).asRectangle();
        expect(hlRect.x).toBeCloseTo(x, 4);
        expect(hlRect.y).toBeCloseTo(y, 4);
        const viewport = page.getViewport({ scale: 1.25, rotation: rotation + 90 });
        const point = viewport.convertToViewportPoint(coords.x, coords.y + coords.height);
        const shown = denormalizeRect(anchor, rotation + 90);
        expect(point[0] / viewport.width).toBeCloseTo(shown.x, 12);
        expect(point[1] / viewport.height).toBeCloseTo(shown.y, 12);
      }
    } finally {
      await task.destroy();
    }
  });

  it('rejects bytes that are not a PDF', async () => {
    await expect(exportAnnotatedPdf(Uint8Array.of(0, 1, 2), [])).rejects.toThrow();
  });
});
