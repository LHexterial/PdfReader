import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import { readOutline } from '../src/core/pdf/outline';

describe('PDF outline', () => {
  it('resolves named destinations, direct references, and numeric page indices recursively', async () => {
    const ref = { num: 11, gen: 0 };
    const doc = {
      numPages: 8,
      getOutline: vi.fn().mockResolvedValue([
        { title: ' Chapter One ', dest: 'chapter', items: [
          { title: 'Subsection', dest: [4, { name: 'Fit' }], items: [] },
        ] },
        { title: 'Appendix', dest: [{ num: 22, gen: 0 }], items: [] },
      ]),
      getDestination: vi.fn().mockResolvedValue([ref]),
      getPageIndex: vi.fn().mockImplementation(({ num }: { num: number }) => Promise.resolve(num === 11 ? 1 : 7)),
    };
    expect(await readOutline(doc as unknown as PDFDocumentProxy)).toEqual([
      { id: 'outline-1', title: 'Chapter One', pageNumber: 2, items: [
        { id: 'outline-1.1', title: 'Subsection', pageNumber: 5, items: [] },
      ] },
      { id: 'outline-2', title: 'Appendix', pageNumber: 8, items: [] },
    ]);
    expect(doc.getDestination).toHaveBeenCalledWith('chapter');
    expect(doc.getPageIndex).toHaveBeenCalledWith(ref);
  });

  it('retains entries and children when a destination is broken, external, or out of range', async () => {
    const doc = {
      numPages: 3,
      getOutline: async () => [
        { title: '', dest: 'missing', items: [{ title: 'Child', dest: [1], items: [] }] },
        { title: 'Out of range', dest: [3], items: [] },
        { title: 'External', dest: null, items: [] },
      ],
      getDestination: vi.fn().mockRejectedValue(new Error('bad named destination')),
    };
    const result = await readOutline(doc as unknown as PDFDocumentProxy);
    expect(result.map(({ pageNumber }) => pageNumber)).toEqual([null, null, null]);
    expect(result[0].title).toBe('Untitled section');
    expect(result[0].items[0].pageNumber).toBe(2);
  });

  it('returns an empty array when there are no bookmarks', async () => {
    const doc = { getOutline: async () => null };
    await expect(readOutline(doc as unknown as PDFDocumentProxy)).resolves.toEqual([]);
  });
});
