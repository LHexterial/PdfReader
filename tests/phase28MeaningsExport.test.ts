import 'fake-indexeddb/auto';
import { PDFDict, PDFDocument, PDFHexString, PDFName } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAnnotatedPdf } from '../src/core/pdf/exportPdf';
import { extractNativeAnnotations } from '../src/core/pdf/importPdfAnnotations';
import { exportAnnotationsMarkdown } from '../src/core/storage/exporters';
import type { AnnotationRecord } from '../src/types';
import { createSamplePdf } from './fixtures/samplePdf';

const base: AnnotationRecord = {
  id: 'a', documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber', quote: 'First.', comment: '',
  rects: [{ x: .1, y: .15, width: .5, height: .04 }], createdAt: 1, updatedAt: 1,
};
const notes: AnnotationRecord[] = [
  base,
  { ...base, id: 'b', color: 'mint', kind: 'underline', quote: 'Second.', createdAt: 2 },
  { ...base, id: 'c', color: 'rose', kind: 'area', quote: '', comment: 'A figure', createdAt: 3 },
  { ...base, id: 'd', pageNumber: 2, kind: 'note', quote: '', comment: 'Why?', createdAt: 4 },
];
const meanings = { amber: 'Claim', mint: '研究 方法' };

async function subjects(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().flatMap((page) => (page.node.Annots()?.asArray() ?? []).flatMap((ref) => {
    const dict = pdf.context.lookup(ref, PDFDict);
    const kind = dict.get(PDFName.of('Subtype'))?.toString();
    if (kind === '/Link' || kind === '/Popup') return [];
    const subject = dict.get(PDFName.of('Subj'));
    return [[kind, subject instanceof PDFHexString ? subject.decodeText() : subject]];
  }));
}

async function read(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), disableWorker: true, verbosity: 0 } as Parameters<typeof getDocument>[0]);
  const pdf = await task.promise;
  try { return await extractNativeAnnotations(bytes, pdf, 'doc'); } finally { await task.destroy(); }
}

describe('PDF subject (R18)', () => {
  it('writes each named colour as /Subj on every kind, and nothing for an unnamed one', async () => {
    const bytes = await exportAnnotatedPdf(await createSamplePdf(), notes, { subjects: meanings });
    expect(await subjects(bytes)).toEqual([
      ['/Highlight', 'Claim'], ['/Underline', '研究 方法'], ['/Square', undefined], ['/Text', 'Claim'],
    ]);
  });

  it('writes no /Subj without meanings, and import never reads one back', async () => {
    const plain = await exportAnnotatedPdf(await createSamplePdf(), notes);
    expect((await subjects(plain)).every(([, subject]) => subject === undefined)).toBe(true);
    const named = await exportAnnotatedPdf(await createSamplePdf(), notes, { subjects: meanings });
    const strip = (records: readonly AnnotationRecord[]) => records.map(({ kind, color, comment }) => ({ kind, color, comment }));
    const [a, b] = await Promise.all([plain, named].map(read));
    expect(b.records.length).toBeGreaterThan(2);
    expect(JSON.stringify(b)).not.toContain('Claim');
    expect(strip(b.records)).toEqual(strip(a.records));
  });
});

describe('Markdown', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('is unchanged without meanings, even with grouping on', () => {
    for (const preset of ['standard', 'obsidian', 'outline'] as const) {
      expect(exportAnnotationsMarkdown('Paper', notes, preset, { groupByMeaning: true })).toBe(exportAnnotationsMarkdown('Paper', notes, preset));
    }
    expect(exportAnnotationsMarkdown('Paper', notes, 'standard', { meanings })).toBe(exportAnnotationsMarkdown('Paper', notes));
  });

  it('groups by meaning in the colours’ order, then Other, keeping every note and its page', () => {
    for (const preset of ['standard', 'obsidian', 'outline'] as const) {
      const text = exportAnnotationsMarkdown('Paper', notes, preset, { meanings, groupByMeaning: true, otherLabel: '其他' });
      expect(text.match(/^## .*$/gm)).toEqual(['## Claim', '## 研究 方法', '## 其他']);
      for (const words of ['First.', 'Second.', 'A figure', 'Why?']) expect(text.split(words)).toHaveLength(2);
      expect(text.indexOf('Why?')).toBeLessThan(text.indexOf('## 研究'));
    }
    expect(exportAnnotationsMarkdown('Paper', notes, 'standard', { meanings, groupByMeaning: true })).toContain('### Page 2 · ');
  });

  it('leaves out a heading for a meaning no note uses', () => {
    const text = exportAnnotationsMarkdown('Paper', [base], 'standard', { meanings, groupByMeaning: true });
    expect(text.match(/^## .*$/gm)).toEqual(['## Claim']);
  });

  it('gives Obsidian the meaning as tag and callout title', () => {
    const text = exportAnnotationsMarkdown('Paper', notes, 'obsidian', { meanings: { ...meanings, rose: '2026', sky: 'Unused' } });
    expect(text).toContain('  - pdf-notes\n  - claim\n  - 研究-方法\n');
    expect(text).toMatch(/> \[!\w+\] Claim\n/);
    // Digits alone aren't a tag in Obsidian, and a colour no note has isn't one either.
    expect(text).not.toMatch(/ {2}- (2026|unused)/);
    expect(text).toContain('#p2');
  });

  it('keeps a meaning from breaking out of its line', () => {
    const text = exportAnnotationsMarkdown('Paper', [base], 'obsidian', { meanings: { amber: '# [x](y) *z*' }, groupByMeaning: true });
    expect(text).not.toMatch(/\[x\]\(y\)/);
  });
});
