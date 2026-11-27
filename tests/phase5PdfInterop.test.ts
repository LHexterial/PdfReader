import { PDFDict, PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import {
  normalizedRectToPdfBox, pdfBoxToNormalizedRect, pdfQuadPointsToNormalizedRects,
} from '../src/core/pdf/annotationCoords';
import { nearestAnnotationColor } from '../src/core/pdf/annotationStyles';
import { exportAnnotatedPdf } from '../src/core/pdf/exportPdf';
import { extractNativeAnnotations, scanNativeAnnotations } from '../src/core/pdf/importPdfAnnotations';
import { createSamplePdf } from '../src/core/pdf/samplePdf';
import type { AnnotationRecord } from '../src/types';

describe('Phase 5 PDF coordinate inversion & color mapping', () => {
  it('inverts normalizedRectToPdfBox accurately including non-zero CropBox origins', () => {
    const rect = { x: 0.125, y: 0.2, width: 0.35, height: 0.08 };
    const origin = { x: 24, y: 36 };
    const box = normalizedRectToPdfBox(rect, 500, 700, 0, origin);
    const roundTrip = pdfBoxToNormalizedRect(box, 500, 700, origin);
    expect(roundTrip.x).toBeCloseTo(rect.x, 6);
    expect(roundTrip.y).toBeCloseTo(rect.y, 6);
    expect(roundTrip.width).toBeCloseTo(rect.width, 6);
    expect(roundTrip.height).toBeCloseTo(rect.height, 6);
  });

  it('parses PDF QuadPoints regardless of vertex ordering', () => {
    const rects = pdfQuadPointsToNormalizedRects(
      [100, 620, 300, 620, 100, 600, 300, 600],
      500, 800,
    );
    expect(rects).toHaveLength(1);
    expect(rects[0].x).toBeCloseTo(0.2, 6);
    expect(rects[0].width).toBeCloseTo(0.4, 6);
    expect(rects[0].y).toBeCloseTo(1 - 620 / 800, 6);
    expect(rects[0].height).toBeCloseTo(20 / 800, 6);
  });

  it('maps arbitrary [0..1] and [0..255] RGB colors to nearest LexiPDF palette color', () => {
    expect(nearestAnnotationColor([1, 0.9, 0.2])).toBe('amber');
    expect(nearestAnnotationColor([80, 210, 140])).toBe('mint');
    expect(nearestAnnotationColor([0.2, 0.65, 0.95])).toBe('sky');
    expect(nearestAnnotationColor([235, 100, 130])).toBe('rose');
    expect(nearestAnnotationColor([0.62, 0.45, 0.9])).toBe('violet');
    expect(nearestAnnotationColor(undefined)).toBe('amber');
  });
});

describe('Phase 5 bidirectional standard PDF annotations round-trip', () => {
  it('writes standard editable PDF annotations, imports them back, and replaces edited/deleted ones without touching links', async () => {
    const baseBytes = await createSamplePdf();
    // Attach a /Link annotation on page 1 to verify link preservation on re-export.
    const baseDoc = await PDFDocument.load(baseBytes);
    const page1 = baseDoc.getPages()[0];
    const linkAnnot = baseDoc.context.register(baseDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [50, 50, 180, 70],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: 'https://example.com' },
    }));
    page1.node.addAnnot(linkAnnot);
    const pdfWithLink = Uint8Array.from(await baseDoc.save());

    const initialAnnotations: AnnotationRecord[] = [
      {
        id: 'annot-hl',
        documentId: 'doc-1',
        pageNumber: 1,
        kind: 'highlight',
        color: 'amber',
        rects: [{ x: 0.1, y: 0.15, width: 0.5, height: 0.04 }],
        quote: 'Document Intelligence',
        comment: 'Key opening phrase',
        createdAt: 100,
        updatedAt: 100,
      },
      {
        id: 'annot-ul',
        documentId: 'doc-1',
        pageNumber: 1,
        kind: 'underline',
        color: 'sky',
        rects: [{ x: 0.1, y: 0.25, width: 0.35, height: 0.03 }],
        quote: 'Underline phrase',
        comment: '',
        createdAt: 200,
        updatedAt: 200,
      },
      {
        id: 'annot-st',
        documentId: 'doc-1',
        pageNumber: 1,
        kind: 'strikethrough',
        color: 'rose',
        rects: [{ x: 0.1, y: 0.32, width: 0.3, height: 0.03 }],
        quote: 'Strike phrase',
        comment: '',
        createdAt: 300,
        updatedAt: 300,
      },
      {
        id: 'annot-area',
        documentId: 'doc-1',
        pageNumber: 2,
        kind: 'area',
        color: 'mint',
        rects: [{ x: 0.2, y: 0.3, width: 0.4, height: 0.2 }],
        quote: '',
        comment: 'Diagram region',
        createdAt: 400,
        updatedAt: 400,
      },
      {
        id: 'annot-note',
        documentId: 'doc-1',
        pageNumber: 2,
        kind: 'note',
        color: 'violet',
        rects: [{ x: 0.65, y: 0.4, width: 0, height: 0 }],
        quote: '',
        comment: '中文批注 ✨',
        createdAt: 500,
        updatedAt: 500,
      },
    ];

    const exportedBytes = await exportAnnotatedPdf(pdfWithLink, initialAnnotations);

    // Verify exported PDF contains real standard PDF annotation dictionaries + AP streams.
    const inspected = await PDFDocument.load(exportedBytes);
    const subtypes: string[] = [];
    for (const page of inspected.getPages()) {
      const annots = page.node.Annots();
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i++) {
        const raw = annots.get(i);
        const dict = raw instanceof PDFRef ? inspected.context.lookupMaybe(raw, PDFDict) : undefined;
        if (!dict) continue;
        const subtype = dict.get(PDFName.of('Subtype'));
        if (subtype instanceof PDFName) subtypes.push(subtype.decodeText());
        if (subtype instanceof PDFName && subtype.decodeText() !== 'Link') {
          expect(dict.get(PDFName.of('AP'))).toBeDefined();
          expect(dict.get(PDFName.of('NM'))).toBeDefined();
        }
      }
    }
    expect(subtypes).toEqual(expect.arrayContaining(['Link', 'Highlight', 'Underline', 'StrikeOut', 'Square', 'Text']));

    // Scan and import via PDF.js + pdf-lib round-trip.
    const loadingTask = getDocument({ data: exportedBytes.slice(), disableWorker: true, verbosity: 0 } as Parameters<typeof getDocument>[0]);
    const pdfDoc = await loadingTask.promise;
    try {
      const summary = await scanNativeAnnotations(pdfDoc, exportedBytes);
      expect(summary.totalCount).toBe(5);
      expect(summary.annotIds).toEqual(expect.arrayContaining(['annot-hl', 'annot-ul', 'annot-st', 'annot-area', 'annot-note']));

      const imported = await extractNativeAnnotations(exportedBytes, pdfDoc, 'doc-reopened');
      expect(imported.records).toHaveLength(5);
      expect(imported.records.map((r) => r.kind)).toEqual(['highlight', 'underline', 'strikethrough', 'area', 'note']);
      expect(imported.records.find((r) => r.kind === 'note')?.comment).toBe('中文批注 ✨');
      expect(imported.records.find((r) => r.kind === 'highlight')?.comment).toBe('Key opening phrase');

      // Re-importing with alreadyImportedIds should import 0 duplicates.
      const deduped = await extractNativeAnnotations(exportedBytes, pdfDoc, 'doc-reopened', new Set(imported.nativeIds));
      expect(deduped.records).toHaveLength(0);

      // Now edit 1 color and delete 1 annotation, then re-export replacing imported native IDs.
      const edited = imported.records
        .filter((r) => r.kind !== 'strikethrough')
        .map((r) => r.kind === 'highlight' ? { ...r, color: 'violet' as const, comment: 'Updated note' } : r);
      const reExported = await exportAnnotatedPdf(exportedBytes, edited, {
        replaceNativeAnnotIds: new Set(imported.nativeIds),
      });

      const finalDoc = await PDFDocument.load(reExported);
      const finalSubtypes: string[] = [];
      for (const page of finalDoc.getPages()) {
        const annots = page.node.Annots();
        if (!annots) continue;
        for (let i = 0; i < annots.size(); i++) {
          const raw = annots.get(i);
          const dict = raw instanceof PDFRef ? finalDoc.context.lookupMaybe(raw, PDFDict) : undefined;
          const st = dict?.get(PDFName.of('Subtype'));
          if (st instanceof PDFName) finalSubtypes.push(st.decodeText());
        }
      }
      // Link preserved + 4 annotations (StrikeOut deleted, no ghost duplicates).
      expect(finalSubtypes.filter((s) => s === 'Link')).toHaveLength(1);
      expect(finalSubtypes.filter((s) => s === 'StrikeOut')).toHaveLength(0);
      expect(finalSubtypes.filter((s) => s !== 'Link')).toHaveLength(4);
    } finally {
      await loadingTask.destroy();
    }
  });
});
