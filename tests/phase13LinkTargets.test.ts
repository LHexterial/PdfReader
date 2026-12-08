import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import { extractPageLinks, linkTargetRect } from '../src/core/pdf/links';
import { resolveDestination, resolveDestinationTarget } from '../src/core/pdf/outline';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { loadPageLayout } from '../src/core/pdf/paragraphCache';
import { CAPTION_TAIL, displayTarget, FOOTNOTE_ZONE, isFootnoteTarget, PEEK_LEAD, peekCrop, peekCropFor } from '../src/core/pdf/peekRender';
import {
  buildReferenceIndex, findTextReferences, getReferenceIndex, linesFromTextItems, parseCaption, referenceKey, resolveReference,
} from '../src/core/pdf/referenceIndex';
import type { IndexPage } from '../src/core/pdf/referenceIndex';
import { createHistory, pushHistory, stepHistory } from '../src/store/navigationHistory';
import { DEFAULT_AMBIENCE, initialState, readerReducer, sanitizeAmbience } from '../src/store/readerState';
import type { ReaderState } from '../src/store/readerState';

function mockDoc({ view = [0, 0, 600, 800], numPages = 10 }: { view?: number[]; numPages?: number } = {}) {
  const getPage = vi.fn(async () => ({ view, getViewport: () => ({ width: view[2] - view[0], height: view[3] - view[1] }) }));
  return {
    numPages,
    getPage,
    getDestination: vi.fn(async (name: string) => (name === 'fig3' ? [{ num: 7, gen: 0 }, { name: 'XYZ' }, 72, 600, 0] : null)),
    getPageIndex: vi.fn(async ({ num }: { num: number }) => num - 1),
  };
}

const asDoc = (doc: object) => doc as unknown as PDFDocumentProxy;

describe('Phase 13 resolveDestinationTarget', () => {
  it('maps XYZ left/top into normalized top-left page coordinates', async () => {
    const doc = mockDoc();
    await expect(resolveDestinationTarget(asDoc(doc), [4, { name: 'XYZ' }, 150, 600, 1.25]))
      .resolves.toEqual({ pageNumber: 5, top: 0.25, left: 0.25 });
  });

  it('returns the page only for XYZ with a null top and left, and for Fit / FitB / FitV', async () => {
    const doc = mockDoc();
    await expect(resolveDestinationTarget(asDoc(doc), [1, { name: 'XYZ' }, null, null, null])).resolves.toEqual({ pageNumber: 2 });
    await expect(resolveDestinationTarget(asDoc(doc), [1, { name: 'Fit' }])).resolves.toEqual({ pageNumber: 2 });
    await expect(resolveDestinationTarget(asDoc(doc), [1, { name: 'FitB' }])).resolves.toEqual({ pageNumber: 2 });
    await expect(resolveDestinationTarget(asDoc(doc), [1, { name: 'FitV' }, 100])).resolves.toEqual({ pageNumber: 2 });
    // No coordinates means no page needs to be read.
    expect(doc.getPage).not.toHaveBeenCalled();
  });

  it('keeps only the known coordinate when XYZ gives a top without a left', async () => {
    await expect(resolveDestinationTarget(asDoc(mockDoc()), [0, { name: 'XYZ' }, null, 400, null]))
      .resolves.toEqual({ pageNumber: 1, top: 0.5 });
  });

  it('reads the top of FitH and FitBH, and the top-left corner of FitR', async () => {
    const doc = asDoc(mockDoc());
    await expect(resolveDestinationTarget(doc, [2, { name: 'FitH' }, 200])).resolves.toEqual({ pageNumber: 3, top: 0.75 });
    await expect(resolveDestinationTarget(doc, [2, { name: 'FitBH' }, 800])).resolves.toEqual({ pageNumber: 3, top: 0 });
    await expect(resolveDestinationTarget(doc, [2, { name: 'FitR' }, 60, 100, 300, 720]))
      .resolves.toEqual({ pageNumber: 3, top: expect.closeTo(0.1, 9), left: expect.closeTo(0.1, 9) });
  });

  it('resolves named destinations through object references', async () => {
    const doc = mockDoc();
    await expect(resolveDestinationTarget(asDoc(doc), 'fig3')).resolves.toEqual({ pageNumber: 7, top: 0.25, left: 0.12 });
    await expect(resolveDestinationTarget(asDoc(doc), 'missing')).resolves.toBeNull();
  });

  it('honours an offset page origin (MediaBox not at 0,0) and clamps outside coordinates', async () => {
    const doc = asDoc(mockDoc({ view: [100, 200, 700, 1000] }));
    await expect(resolveDestinationTarget(doc, [0, { name: 'XYZ' }, 400, 800, 0])).resolves.toEqual({ pageNumber: 1, top: 0.25, left: 0.5 });
    await expect(resolveDestinationTarget(doc, [0, { name: 'XYZ' }, 0, 5000, 0])).resolves.toEqual({ pageNumber: 1, top: 0, left: 0 });
  });

  it('rejects out-of-range pages and falls back to the page when its box cannot be read', async () => {
    const doc = mockDoc({ numPages: 3 });
    await expect(resolveDestinationTarget(asDoc(doc), [9, { name: 'XYZ' }, 0, 0, 0])).resolves.toBeNull();
    doc.getPage.mockRejectedValueOnce(new Error('broken page'));
    await expect(resolveDestinationTarget(asDoc(doc), [1, { name: 'FitH' }, 10])).resolves.toEqual({ pageNumber: 2 });
  });

  it('keeps resolveDestination backward compatible and page-only (it never loads a page)', async () => {
    const doc = mockDoc();
    await expect(resolveDestination(asDoc(doc), [4, { name: 'XYZ' }, 150, 600, 0])).resolves.toBe(5);
    await expect(resolveDestination(asDoc(doc), 'fig3')).resolves.toBe(7);
    await expect(resolveDestination(asDoc(doc), 'missing')).resolves.toBeNull();
    expect(doc.getPage).not.toHaveBeenCalled();
  });

  it('attaches the target to internal links and turns it into a navigation line', async () => {
    const doc = asDoc(mockDoc());
    const page = {
      getViewport: () => ({ width: 600, height: 800, viewBox: [0, 0, 600, 800] }),
      getAnnotations: async () => [
        { id: 'a', subtype: 'Link', rect: [10, 10, 50, 30], dest: [4, { name: 'XYZ' }, null, 200, null] },
        { id: 'b', subtype: 'Link', rect: [10, 40, 50, 60], dest: [5, { name: 'Fit' }] },
      ],
    } as unknown as PDFPageProxy;
    const [withTop, pageOnly] = await extractPageLinks(doc, page);
    expect(withTop).toMatchObject({ kind: 'internal', pageNumber: 5, target: { pageNumber: 5, top: 0.75 } });
    expect(pageOnly).toEqual(expect.objectContaining({ kind: 'internal', pageNumber: 6 }));
    expect(pageOnly).not.toHaveProperty('target');
    expect(linkTargetRect({ pageNumber: 5, top: 0.75 })).toEqual({ x: 0, y: 0.75, width: 1, height: 0 });
    expect(linkTargetRect({ pageNumber: 5, top: 0.2, left: 0.3 })).toEqual({ x: 0.3, y: 0.2, width: 0, height: 0 });
    expect(linkTargetRect({ pageNumber: 5 })).toBeUndefined();
  });
});

describe('Phase 13 peek crop', () => {
  const pageRatio = 800 / 600;

  it('starts the band 8% above the target with the card aspect ratio', () => {
    const crop = peekCropFor({ pageNumber: 4, top: 0.5 }, 360 / 240, { pageRatio });
    expect(crop.pageNumber).toBe(4);
    expect(crop.top).toBeCloseTo(0.5 - PEEK_LEAD, 6);
    expect(crop.height).toBeCloseTo(1 / (1.5 * pageRatio), 6);
  });

  it('pulls the band back inside the page near either edge and shows the page top without a position', () => {
    const height = 1 / (1.5 * pageRatio);
    expect(peekCrop({ pageNumber: 1, top: 0.02 }, 1.5, { pageRatio }).top).toBe(0);
    expect(peekCrop({ pageNumber: 1, top: 0.99 }, 1.5, { pageRatio }).top).toBeCloseTo(1 - height, 6);
    expect(peekCrop({ pageNumber: 1 }, 1.5, { pageRatio })).toEqual({ pageNumber: 1, top: 0, height });
    // A very wide card never asks for more than the whole page.
    expect(peekCrop({ pageNumber: 1, top: 0.4 }, 0.1, { pageRatio })).toEqual({ pageNumber: 1, top: 0, height: 1 });
  });

  it('shows only the footnote strip for a same-page target in the bottom quarter', () => {
    expect(isFootnoteTarget({ pageNumber: 3, top: 0.9 }, 3)).toBe(true);
    expect(isFootnoteTarget({ pageNumber: 3, top: 0.9 }, 2)).toBe(false);
    expect(isFootnoteTarget({ pageNumber: 3, top: FOOTNOTE_ZONE - 0.01 }, 3)).toBe(false);
    const strip = peekCrop({ pageNumber: 3, top: 0.9 }, 1.5, { pageRatio, sourcePage: 3 });
    expect(strip.top).toBeCloseTo(0.885, 6);
    expect(strip.top + strip.height).toBeCloseTo(1, 6);
    // The same target seen from another page is an ordinary preview.
    expect(peekCrop({ pageNumber: 3, top: 0.9 }, 1.5, { pageRatio, sourcePage: 1 }).height).toBeCloseTo(0.5, 6);
  });

  it('ends the band just under a figure caption so the figure above it shows', () => {
    const height = 1 / (1.5 * pageRatio);
    const crop = peekCrop({ pageNumber: 3, top: 0.6 }, 1.5, { pageRatio, captionBelow: true });
    expect(crop.top + crop.height).toBeCloseTo(0.6 + CAPTION_TAIL, 6);
    expect(peekCrop({ pageNumber: 3, top: 0.1 }, 1.5, { pageRatio, captionBelow: true }).top).toBe(0);
    // A caption in the bottom quarter of its own page is still a figure, not a footnote.
    expect(peekCrop({ pageNumber: 3, top: 0.9 }, 1.5, { pageRatio, sourcePage: 3, captionBelow: true }).height)
      .toBeCloseTo(height, 6);
  });

  it('maps targets onto pages displayed with their own /Rotate', () => {
    const target = { pageNumber: 2, top: 0.2, left: 0.3 };
    expect(displayTarget(target, 0)).toBe(target);
    expect(displayTarget(target, 180)).toEqual({ pageNumber: 2, top: 0.8, left: 0.7 });
    expect(displayTarget(target, 90)).toEqual({ pageNumber: 2, top: 0.3, left: 0.8 });
    expect(displayTarget(target, 270)).toEqual({ pageNumber: 2, top: 0.7, left: 0.2 });
    expect(displayTarget({ pageNumber: 2, top: 0.2 }, 90)).toEqual({ pageNumber: 2 });
  });
});

describe('Phase 13 text reference index', () => {
  const line = (text: string, top: number, fontSize = 10) => ({ text, top, fontSize });
  const body = (count: number) => Array.from({ length: count }, (_, index) => line(`Body text line ${index}`, 0.1 + index * 0.01));
  const item = (str: string, x: number, y: number, size = 10, extra: object = {}) => ({
    str, transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5, height: size, ...extra,
  });

  it('parses English, Chinese and IEEE-style captions and ignores prose', () => {
    expect(parseCaption('Figure 3: Overview of the system')).toEqual({ kind: 'figure', label: '3' });
    expect(parseCaption('Fig. 2. Results')).toEqual({ kind: 'figure', label: '2' });
    expect(parseCaption('Table 3.2: Ablation')).toEqual({ kind: 'table', label: '3.2' });
    expect(parseCaption('Figure S1. Supplement')).toEqual({ kind: 'figure', label: 's1' });
    expect(parseCaption('Equation (4): Loss')).toEqual({ kind: 'equation', label: '4' });
    expect(parseCaption('Algorithm 1: Training loop')).toEqual({ kind: 'algorithm', label: '1' });
    expect(parseCaption('TABLE IV')).toEqual({ kind: 'table', label: 'iv' });
    expect(parseCaption('图 3 系统架构')).toEqual({ kind: 'figure', label: '3' });
    expect(parseCaption('表2：实验结果')).toEqual({ kind: 'table', label: '2' });
    expect(parseCaption('Figure 3 shows the overall architecture')).toBeUndefined();
    expect(parseCaption('As shown in Figure 3: the')).toBeUndefined();
    expect(parseCaption('Figure I: not a table')).toBeUndefined();
  });

  it('indexes captions and numbered references after the last References heading', () => {
    const pages: IndexPage[] = [
      { pageNumber: 1, lines: [...body(20), line('References are discussed later', 0.5)] },
      { pageNumber: 2, lines: [...body(10), line('Figure 3: Architecture', 0.62, 9)] },
      { pageNumber: 3, lines: [...body(5), line('Table 1: Datasets', 0.2, 9)] },
      { pageNumber: 9, lines: [line('References', 0.1, 12), line('[1] A. Author. A paper.', 0.15, 9), line('[2] B. Author.', 0.2, 9)] },
      { pageNumber: 10, lines: [line('[12] C. Author. Later work.', 0.05, 9)] },
    ];
    const index = buildReferenceIndex(pages);
    expect(index.entries.get(referenceKey('figure', '3'))).toEqual({ kind: 'figure', label: '3', pageNumber: 2, top: 0.62 });
    expect(index.entries.get(referenceKey('table', '1'))).toMatchObject({ pageNumber: 3, top: 0.2 });
    expect(index.entries.get(referenceKey('reference', '1'))).toMatchObject({ pageNumber: 9, top: 0.15 });
    expect(index.entries.get(referenceKey('reference', '12'))).toMatchObject({ pageNumber: 10, top: 0.05 });
    expect(index.size).toBe(5);
  });

  it('prefers the smaller-font caption among repeats and gives up when that does not decide it', () => {
    const decided = buildReferenceIndex([
      { pageNumber: 1, lines: [...body(30), line('Figure 2. Listed in the list of figures', 0.3, 10)] },
      { pageNumber: 5, lines: [line('Figure 2. Real caption', 0.7, 8.5)] },
    ]);
    expect(decided.entries.get(referenceKey('figure', '2'))).toMatchObject({ pageNumber: 5, top: 0.7 });
    const ambiguous = buildReferenceIndex([
      { pageNumber: 1, lines: [...body(30), line('Figure 2. First', 0.3, 8)] },
      { pageNumber: 5, lines: [line('Figure 2. Second', 0.7, 8)] },
    ]);
    expect(ambiguous.entries.has(referenceKey('figure', '2'))).toBe(false);
    expect(ambiguous.size).toBe(0);
  });

  it('drops citation numbers listed twice and keeps one numbering style', () => {
    const index = buildReferenceIndex([{ pageNumber: 4, lines: [
      line('Bibliography', 0.05), line('1. First entry', 0.1), line('2. Second entry', 0.15), line('2. Duplicate', 0.2),
      line('[3] bracket style is ignored', 0.25),
    ] }]);
    expect(index.entries.get(referenceKey('reference', '1'))).toMatchObject({ pageNumber: 4, top: 0.1 });
    expect(index.entries.has(referenceKey('reference', '2'))).toBe(false);
    expect(index.entries.has(referenceKey('reference', '3'))).toBe(false);
  });

  it.each(['Appendix A: Extra data', 'Appendices', 'Supplementary Materials', 'Acknowledgments', '附录 A', '致谢'])(
    'stops scanning dotted bibliography entries at %s',
    (heading) => {
      const index = buildReferenceIndex([
        { pageNumber: 4, lines: [line('References', 0.05), line('1. First citation', 0.1)] },
        { pageNumber: 5, lines: [
          line('2. Second citation', 0.1), line(heading, 0.3), line('1. First item', 0.4), line('2. Second item', 0.5),
        ] },
      ]);
      expect([...index.entries.values()]).toEqual([
        { kind: 'reference', label: '1', pageNumber: 4, top: 0.1 },
        { kind: 'reference', label: '2', pageNumber: 5, top: 0.1 },
      ]);
    },
  );

  it('resolves the smaller caption across cached and uncached pages and keeps a cached standalone citation label', async () => {
    const items = [
      [item('Figure 2. Listed at body size', 50, 700, 10)],
      [...body(8).map(({ text }, index) => item(text, 50, 740 - index * 20)),
        item('Figure 2. Real caption', 50, 400, 8.5)],
      [item('References', 50, 700), item('[12]', 50, 650), item('Author and title', 50, 630)],
    ];
    const getPage = vi.fn(async (pageNumber: number) => ({
      view: [0, 0, 600, 800],
      getViewport: () => ({ width: 600, height: 800, convertToViewportPoint: (x: number, y: number) => [x, 800 - y] }),
      getTextContent: async () => ({ items: items[pageNumber - 1] }),
    }));
    const doc = asDoc({ numPages: items.length, getPage });
    const instance = 13;
    try {
      await loadPageLayout(doc, instance, 1);
      const bibliography = await loadPageLayout(doc, instance, 3);
      expect(bibliography.visualLines).toContainEqual(expect.objectContaining({ text: '[12]', noise: true }));
      getPage.mockClear();

      const index = await getReferenceIndex(doc, instance);
      expect(getPage).toHaveBeenCalledExactlyOnceWith(2);
      expect(index.entries.get('figure:2')).toMatchObject({ pageNumber: 2, top: 1 - 408.5 / 800 });
      expect(index.entries.get('reference:12')).toMatchObject({ pageNumber: 3 });
    } finally {
      pageRenderCache.clearDocument(instance);
    }
  });

  it('finds figure, table and citation references in body text', () => {
    const text = 'As Fig. 3a and Table 2 show [12], prior work [3–5] and [3, 7] differ (see 图 4).';
    const matches = findTextReferences(text);
    expect(matches.map(({ label }) => label)).toEqual(['Fig. 3a', 'Table 2', '[12]', '[3–5]', '[3, 7]', '图 4']);
    expect(matches[0].keys).toEqual(['figure:3a', 'figure:3']);
    expect(matches[3].keys).toEqual(['reference:3', 'reference:4', 'reference:5']);
    expect(matches[4].keys).toEqual(['reference:3', 'reference:7']);
    expect(text.slice(matches[1].start, matches[1].end)).toBe('Table 2');
    expect(findTextReferences('Figures 4 and Eq. 2')).toEqual([
      expect.objectContaining({ label: 'Figures 4', keys: ['figure:4'] }),
      expect.objectContaining({ label: 'Eq. 2', keys: ['equation:2'] }),
    ]);
  });

  it('resolves the first indexed key and returns nothing when none is indexed', () => {
    const index = buildReferenceIndex([{ pageNumber: 2, lines: [line('Figure 3: Caption', 0.4)] }]);
    expect(resolveReference(index, ['figure:3a', 'figure:3'])).toMatchObject({ pageNumber: 2 });
    expect(resolveReference(index, ['figure:9'])).toBeUndefined();
  });

  it('matches and resolves Chinese references with S prefixes, hyphens and fullwidth dots', () => {
    const index = buildReferenceIndex([{ pageNumber: 2, lines: [
      line('图 S1 补充数据', 0.1), line('图 3-2：系统架构', 0.2), line('表 2-1 实验结果', 0.3), line('公式 2．3：损失函数', 0.4),
    ] }]);
    const matches = findTextReferences('参见图 S1、图 3-2、表 2-1 和公式 2．3');
    expect(matches.map(({ label }) => label)).toEqual(['图 S1', '图 3-2', '表 2-1', '公式 2．3']);
    expect(matches.map(({ keys }) => resolveReference(index, keys)?.label)).toEqual(['s1', '3-2', '2-1', '2.3']);
  });

  it('groups text items into reading-order lines with their top and font size', () => {
    const lines = linesFromTextItems([
      item('Figure', 50, 700), item('3:', 85, 700), item('Overview', 105, 700, 10, { hasEOL: true }),
      item('Second line', 50, 686),
      // A big jump back to the left on the same baseline is the next column.
      item('Left again', 20, 686),
    ], [0, 0, 600, 800]);
    expect(lines.map(({ text }) => text)).toEqual(['Figure 3: Overview', 'Second line', 'Left again']);
    expect(lines[0].top).toBeCloseTo(1 - 710 / 800, 6);
    expect(lines[0].fontSize).toBe(10 / 800);
  });

  it('indexes a Word-exported Chinese caption with oversized space items', () => {
    const lines = linesFromTextItems([
      item('图', 50, 700, 10, { width: 10 }),
      item(' ', 60, 700, 10, { width: 60 }),
      item('3.4', 61, 700),
      item(' ', 76, 700, 10, { width: 125 }),
      item('记录管理与数据概览用例图', 77, 700),
      item(' ', 142, 700, 10, { width: 60, hasEOL: true }),
      item('下一行', 145, 700),
    ], [0, 0, 600, 800]);
    expect(lines.map(({ text }) => text)).toEqual(['图 3.4 记录管理与数据概览用例图', '下一行']);
    const index = buildReferenceIndex([{ pageNumber: 4, lines }]);
    expect(index.entries.get('figure:3.4')).toEqual({ kind: 'figure', label: '3.4', pageNumber: 4, top: lines[0].top });
  });
});

describe('Phase 13 precise history anchors', () => {
  it('records the departure reading line and restores it when stepping back', () => {
    let history = pushHistory(createHistory(3), 3, 40, undefined, { y: 0.62 });
    expect(history.entries).toEqual([{ page: 3, anchor: { y: 0.62 } }, { page: 40 }]);
    const back = stepHistory(history, -1, { page: 40, y: 0.3 })!;
    expect(back.entry).toEqual({ page: 3, anchor: { y: 0.62 } });
    // Leaving page 40 stored where the reader was, so forward returns there too.
    expect(back.history.entries[1]).toEqual({ page: 40, anchor: { y: 0.3 } });
    history = pushHistory(back.history, 3, 9, undefined, { y: 0.1 });
    expect(history.entries).toEqual([{ page: 3, anchor: { y: 0.1 } }, { page: 9 }]);
    // An anchor on another page is ignored rather than mislabelled.
    expect(stepHistory(history, -1, { page: 2, y: 0.5 })!.history.entries[1]).toEqual({ page: 9 });
  });

  it('turns a stored anchor into navigation.anchorY and marks history steps', () => {
    const opened = { instance: 1, docMeta: { numPages: 60 } } as unknown as NonNullable<ReaderState['opened']>;
    let state: ReaderState = { ...initialState(), opened, currentPage: 3, history: createHistory(3) };
    state = readerReducer(state, { type: 'go', page: 40, fromAnchor: { page: 3, y: 0.62 } });
    expect(state.history.entries[0]).toEqual({ page: 3, anchor: { y: 0.62 } });
    expect(state.navigation.fromHistory).toBeUndefined();
    state = readerReducer(state, { type: 'history-step', delta: -1, currentAnchor: { page: 40, y: 0.2 } });
    expect(state.currentPage).toBe(3);
    expect(state.navigation).toMatchObject({ anchorY: 0.62, fromHistory: true });
    expect(state.navigation.rect).toBeUndefined();
    // A departure anchor from a different page than the one being left is not recorded.
    state = readerReducer(state, { type: 'go', page: 20, fromAnchor: { page: 4, y: 0.5 } });
    expect(state.history.entries.find((entry) => entry.page === 3)).toEqual({ page: 3, anchor: { y: 0.62 } });
  });

  it('defaults the Phase 13 preferences on and sanitizes them field by field', () => {
    expect(DEFAULT_AMBIENCE.marginMap).toBe(true);
    expect(DEFAULT_AMBIENCE.peek).toEqual({ enabled: true, textReferences: true });
    expect(sanitizeAmbience({ marginMap: 'yes', peek: { enabled: false, textReferences: 3 } }))
      .toMatchObject({ marginMap: true, peek: { enabled: false, textReferences: true } });
    expect(sanitizeAmbience({ peek: null })?.peek).toEqual({ enabled: true, textReferences: true });
  });
});
