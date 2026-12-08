// @vitest-environment jsdom

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachTextReferences } from '../src/components/viewer/textReferences';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { getPeekState, PEEK_HOVER_DELAY_MS, resetPeeksForTests } from '../src/store/usePeekStore';

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  document.body.replaceChildren();
  pageRenderCache.clearAll();
  resetPeeksForTests();
  vi.useRealTimers();
});

async function attach(runs: Array<{ text: string; rect: DOMRect }>, { emptyBounds = false } = {}) {
  const page = document.createElement('div');
  document.body.append(page);
  page.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  const textDivs = runs.map(({ text, rect }) => {
    const span = document.createElement('span');
    span.textContent = text;
    span.getBoundingClientRect = () => emptyBounds ? new DOMRect() : rect;
    page.append(span);
    return span;
  });
  const ranges = new Map<Node, DOMRect>(textDivs.map((span, index) => [span.firstChild!, runs[index].rect]));
  const getClientRects = vi.fn(function rects(this: Range) {
    const rect = ranges.get(this.startContainer)!;
    const charWidth = rect.width / this.startContainer.textContent!.length;
    return [new DOMRect(rect.left + this.startOffset * charWidth, rect.top,
      (this.endOffset - this.startOffset) * charWidth, rect.height)];
  });
  const original = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: getClientRects });
  const doc = {
    numPages: 2,
    getPage: async (pageNumber: number) => ({
      view: [0, 0, 100, 100],
      getTextContent: async () => ({ items: pageNumber === 1 ? [] : [
        { str: '图 3.4 系统架构', transform: [10, 0, 0, 10, 10, 70], width: 50 },
        { str: 'Figure 3: Overview', transform: [10, 0, 0, 10, 10, 50], width: 70 },
      ] }),
    }),
  } as unknown as PDFDocumentProxy;
  try {
    const attached = attachTextReferences({
      doc, docInstance: 1, pageNumber: 1, windowId: 'pane-a', textDivs, page, signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    return { page, detach: await attached, getClientRects };
  } finally {
    if (original) Object.defineProperty(Range.prototype, 'getClientRects', original);
    else Reflect.deleteProperty(Range.prototype, 'getClientRects');
  }
}

function hover(page: HTMLElement, x: number) {
  page.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 15 }));
  vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS);
}

describe('Phase 13 text reference overlays', () => {
  it.each([
    { prefix: '如图', number: '3.4', label: '图 3.4', left: 19, emptyBounds: false },
    { prefix: 'Figure', number: '3', label: 'Figure 3', left: 10, emptyBounds: true },
  ])('matches $label across spans and excludes the oversized whitespace from pointer hits', async ({
    prefix, number, label, left, emptyBounds,
  }) => {
    const { page, detach, getClientRects } = await attach([
      { text: prefix, rect: new DOMRect(10, 10, 18, 10) },
      { text: ' ', rect: new DOMRect(28, 10, 125, 10) },
      { text: number, rect: new DOMRect(29, 10, 15, 10) },
    ], { emptyBounds });
    try {
      const marks = page.querySelectorAll<HTMLElement>('.text-reference');
      expect(marks).toHaveLength(1);
      expect(parseFloat(marks[0].style.left)).toBeCloseTo(left);
      expect(parseFloat(marks[0].style.width)).toBeCloseTo(44 - left);
      expect(getClientRects).toHaveBeenCalledTimes(2);

      hover(page, 80);
      expect(getPeekState().hover).toBeNull();
      hover(page, 36);
      expect(getPeekState().hover?.subject).toMatchObject({ label, target: { pageNumber: 2 } });
    } finally {
      detach();
    }
  });

  it('infers a space between separated runs on the same line without joining different lines', async () => {
    const { page, detach } = await attach([
      { text: 'Figure', rect: new DOMRect(10, 10, 18, 10) },
      { text: '3', rect: new DOMRect(31, 11, 6, 9) },
      { text: 'Figure', rect: new DOMRect(10, 30, 18, 10) },
      { text: '3', rect: new DOMRect(31, 50, 6, 10) },
    ]);
    try {
      expect(page.querySelectorAll('.text-reference')).toHaveLength(1);
      hover(page, 34);
      expect(getPeekState().hover?.subject).toMatchObject({ label: 'Figure 3' });
    } finally {
      detach();
    }
  });
});
