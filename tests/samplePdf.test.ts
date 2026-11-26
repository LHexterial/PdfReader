import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { readPageGeometry } from '../src/core/pdf/document';
import { readOutline } from '../src/core/pdf/outline';
import { createSamplePdf, SAMPLE_OUTLINE, SAMPLE_TITLE } from '../src/core/pdf/samplePdf';
import { searchDocument } from '../src/core/pdf/search';

const packageDirectory = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

describe('the built-in reader edition', () => {
  it('generates a stable four-page document with its own metadata and embedded outline', async () => {
    const bytes = await createSamplePdf();
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(await createSamplePdf()).toEqual(bytes);
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(4);
    expect(parsed.getTitle()).toBe(SAMPLE_TITLE);
    const task = getDocument({
      data: bytes.slice(),
      standardFontDataUrl: join(packageDirectory, 'standard_fonts') + '/',
    });

    try {
      const doc = await task.promise;
      const dimensions = await readPageGeometry(doc, new AbortController().signal);
      expect(dimensions).toEqual(Array(4).fill({ width: 612, height: 792, rotation: 0 }));
      const outline = await readOutline(doc);
      expect(outline.map(({ title, pageNumber }) => [title, pageNumber]))
        .toEqual(SAMPLE_OUTLINE.map(({ title, pageNumber }) => [title, pageNumber]));
      const phrases = ['glyph', 'optical character recognition', 'provenance', 'observable behavior'];
      for (const [index, phrase] of phrases.entries()) {
        const matches = await searchDocument(doc, phrase);
        expect(matches.some(({ pageNumber }) => pageNumber === index + 1)).toBe(true);
      }
    } finally {
      await task.destroy();
    }
  });
});
