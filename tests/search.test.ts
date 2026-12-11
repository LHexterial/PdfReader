// @vitest-environment jsdom

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import {
  decorateMatches, findMatches, groupMatches, indexText, nextMatchIndex, searchDocument,
} from '../src/core/pdf/search';

describe('PDF text search', () => {
  it('preserves text offsets and sentence context in browsers without Intl.Segmenter', async () => {
    vi.stubGlobal('Intl', Object.create(Intl, { Segmenter: { value: undefined } }));
    vi.resetModules();
    try {
      const search = await import('../src/core/pdf/search');
      const { extractContextSentence } = await import('../src/core/text/cleanPdfText');
      const text = 'A coﬀee in Cafe\u0301';
      const index = search.indexText([{ str: text }]);
      const [match] = search.findMatches(index, 1, 'COFFEE IN CAFÉ');
      expect(match.ranges).toEqual([{ run: 0, from: 2, to: text.length }]);
      expect(extractContextSentence('Dr. Chen tested the algorithm. Another test followed.', 'algorithm'))
        .toBe('Dr. Chen tested the algorithm.');
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('finds case-insensitive literal matches and highlights the original snippet text', () => {
    const index = indexText([{ str: `${'before '.repeat(12)}Signal (A+B)? and SIGNAL (a+b)? ${'after '.repeat(12)}` }]);
    const matches = findMatches(index, 3, ' signAL   (a+b)? ');
    expect(matches).toHaveLength(2);
    expect(matches[0].snippet).toMatch(/^….*…$/);
    expect(matches.map((match) => match.snippet.slice(match.snippetStart, match.snippetEnd)))
      .toEqual(['Signal (A+B)?', 'SIGNAL (a+b)?']);
    expect(matches[0]).toMatchObject({ pageNumber: 3, matchIndex: 84, id: '3:84' });
  });

  it('finds phrases across runs and line breaks without injecting spaces inside a word', () => {
    const index = indexText([
      { str: 'Docu' }, { str: 'ment', hasEOL: true }, { str: '  intelligence' },
    ]);
    expect(index.text).toBe('Document intelligence');
    const [match] = findMatches(index, 1, 'document intelligence');
    expect(match.ranges).toMatchObject([
      { run: 0, from: 0, to: 4 }, { run: 1, from: 0, to: 4 }, { run: 2, from: 2, to: 14 },
    ]);
  });

  it('finds composed accents and ligatures while preserving the text layer offsets', () => {
    const raw = 'A coﬀee in Cafe\u0301';
    const [match] = findMatches(indexText([{ str: raw }]), 2, 'COFFEE IN CAFÉ');
    expect(match.ranges).toEqual([{ run: 0, from: 2, to: raw.length }]);
    const span = document.createElement('span');
    span.textContent = raw;
    expect(decorateMatches([span], [raw], [match], match.id)).toEqual([span]);
    expect(span.textContent).toBe(raw);
    expect(span.querySelector('mark.active')?.textContent).toBe('coﬀee in Cafe\u0301');
  });

  it('marks each matching run and selects only the active occurrence', () => {
    const texts = ['pattern ', 'recognition and pattern recognition'];
    const matches = findMatches(indexText(texts.map((str) => ({ str }))), 1, 'pattern recognition');
    const elements = texts.map(() => document.createElement('span'));
    decorateMatches(elements, texts, matches, matches[1].id);
    expect(elements[0].querySelector('mark')?.textContent).toBe('pattern ');
    expect(elements[1].querySelectorAll('mark')).toHaveLength(2);
    expect(elements[1].querySelector('mark.active')?.textContent).toBe('pattern recognition');
    expect(elements.map(({ textContent }) => textContent)).toEqual(texts);
  });

  it('returns no results for blank or absent queries, and wraps keyboard navigation', () => {
    const index = indexText([{ str: 'contents' }]);
    expect(findMatches(index, 1, ' ')).toEqual([]);
    expect(findMatches(index, 1, 'absent')).toEqual([]);
    expect(nextMatchIndex(-1, 1, 3)).toBe(0);
    expect(nextMatchIndex(-1, -1, 3)).toBe(2);
    expect(nextMatchIndex(0, -1, 3)).toBe(2);
    expect(nextMatchIndex(2, 1, 3)).toBe(0);
    expect(nextMatchIndex(-1, 1, 0)).toBe(-1);
  });

  it('extracts each page once, groups in page order, and reuses the index for another query', async () => {
    const doc = {
      numPages: 4,
      getPage: vi.fn(async (number: number) => ({
        getTextContent: async () => ({ items: [
          { type: 'beginMarkedContent' }, { str: number === 2 ? 'other' : 'match match' },
        ] }),
      })),
    };
    const pdf = doc as unknown as PDFDocumentProxy;
    const results = await searchDocument(pdf, 'match');
    expect(results.map(({ pageNumber }) => pageNumber)).toEqual([1, 1, 3, 3, 4, 4]);
    expect([...groupMatches(results).keys()]).toEqual([1, 3, 4]);
    expect((await searchDocument(pdf, 'other')).map(({ pageNumber }) => pageNumber)).toEqual([2]);
    expect(doc.getPage).toHaveBeenCalledTimes(4);
  });

  it('does no extraction for blank or cancelled requests', async () => {
    const doc = { numPages: 500, getPage: vi.fn() };
    const pdf = doc as unknown as PDFDocumentProxy;
    const request = new AbortController();
    request.abort();
    await expect(searchDocument(pdf, '')).resolves.toEqual([]);
    await expect(searchDocument(pdf, 'query', request.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(doc.getPage).not.toHaveBeenCalled();
  });

  it('allows failed extraction to be retried', async () => {
    const doc = {
      numPages: 1,
      getPage: vi.fn().mockRejectedValueOnce(new Error('interrupted')).mockResolvedValue({
        getTextContent: async () => ({ items: [{ str: 'try again' }] }),
      }),
    };
    const pdf = doc as unknown as PDFDocumentProxy;
    await expect(searchDocument(pdf, 'try')).rejects.toThrow('interrupted');
    await expect(searchDocument(pdf, 'try')).resolves.toHaveLength(1);
  });
});
