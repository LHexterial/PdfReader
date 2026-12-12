// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { type ReactNode } from 'react';
import CommandPalette from '../src/components/layout/CommandPalette';
import ToolbarCustomizeTray from '../src/components/annotations/ToolbarCustomizeTray';
import { DEFAULT_TOOLBAR_ITEMS } from '../src/components/annotations/toolbarRegistry';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { BookmarkProvider } from '../src/store/useBookmarkStore';
import { VocabProvider } from '../src/store/useVocabStore';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderProvider } from '../src/store/useReaderStore';
import { paragraphHasAnnotation } from '../src/components/translation/PageBilingualPanel';
import { Thumbnails } from '../src/components/viewer/Thumbnails';
import { denormalizeRect } from '../src/core/pdf/zoom';
import { StudyThread } from '../src/components/translation/StudyThread';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';

const opened: OpenDocument = {
  instance: 1, rawBytes: new Uint8Array(), pdfDoc: {} as OpenDocument['pdfDoc'], pages: [], outline: [],
  docMeta: { id: 'panel-details', name: 'Paper.pdf', size: 1000, numPages: 1, lastPage: 1, lastOpenedAt: 1 },
};

function Shell({ children }: { children: ReactNode }) {
  return <ReaderProvider><HistoryProvider><TranslationProvider><AnnotationProvider><BookmarkProvider><VocabProvider>
    {children}
  </VocabProvider></BookmarkProvider></AnnotationProvider></TranslationProvider></HistoryProvider></ReaderProvider>;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 21 panel details', () => {
  it('separates only subsequent user turns with a decorative dinkus', async () => {
    let store!: ReturnType<typeof useTranslationActions>;
    function Thread() {
      store = useTranslationActions();
      return <StudyThread />;
    }
    const { container } = render(<TranslationProvider><Thread /></TranslationProvider>);
    await act(async () => {
      store.lookup('abstract');
      await store.askFollowUp('Meaning?');
    });
    expect(container.querySelectorAll('li[data-role=user]')).toHaveLength(1);
    expect(container.querySelector('.study-dinkus')).toBeNull();
    await act(async () => {
      await store.askFollowUp('Context?');
      await store.askFollowUp('Other uses?');
    });
    expect(container.querySelectorAll('li.study-dinkus[aria-hidden=true] > [data-ornament=dinkus]')).toHaveLength(2);
    expect(container.querySelectorAll('.study-dinkus + [data-role=user]')).toHaveLength(2);
  });

  it('stretches a fixed-stroke bracket beside each saved quote', async () => {
    let actions!: ReturnType<typeof useAnnotationActions>;
    function Notes() {
      actions = useAnnotationActions();
      return <AnnotationsPanel opened={opened} />;
    }
    const { container } = render(<ReaderProvider><AnnotationProvider><Notes /></AnnotationProvider></ReaderProvider>);
    const documentId = opened.docMeta.id;
    await act(async () => {
      await actions.openDocument(documentId);
      for (const quote of ['Brief', 'A much longer passage. '.repeat(10)]) {
        await actions.create({ documentId, pageNumber: 1, kind: 'highlight', color: 'amber', quote, comment: '',
          rects: [{ x: .1, y: .1, width: .2, height: .02 }] });
      }
    });
    const brackets = container.querySelectorAll('.study-quote > [data-ornament=margin-bracket][data-fixed-stroke]');
    expect(brackets).toHaveLength(2);
    for (const bracket of brackets) {
      expect(bracket.querySelector('svg')).toHaveAttribute('preserveAspectRatio', 'none');
      expect(bracket.querySelector('svg')).toHaveAttribute('stroke-width', '1.5');
    }
  });

  it('matches at least 30% of any highlight rect on the same page, excluding edge contacts', () => {
    const rect = { x: .1, y: .2, width: .3, height: .1 };
    const paragraph = { pageNumber: 2, rect };
    const mark = { pageNumber: 2, kind: 'highlight' as const, rects: [rect] };
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, pageNumber: 1 }])).toBe(false);
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, kind: 'area' }])).toBe(false);
    const edge = { ...rect, x: .4 };
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, rects: [edge] }])).toBe(false);
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, rects: [{ ...rect, x: .311 }] }])).toBe(false);
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, rects: [edge, { ...rect, x: .31 }] }])).toBe(true);
    expect(paragraphHasAnnotation(paragraph, [{ ...mark, rects: [{ ...rect, width: 0 }] }])).toBe(false);
  });

  it('matches only interior note anchors and compares rotated highlights in unrotated page space', () => {
    const rect = { x: .1, y: .2, width: .3, height: .1 };
    const paragraph = { pageNumber: 1, rect };
    const point = { x: .2, y: .25, width: 0, height: 0 };
    const note = { pageNumber: 1, kind: 'note' as const, rects: [point] };
    expect(paragraphHasAnnotation(paragraph, [note])).toBe(true);
    expect(paragraphHasAnnotation(paragraph, [{ ...note, rects: [{ ...point, y: .2 }] }])).toBe(false);
    for (const rotation of [90, 180, 270]) {
      const display = denormalizeRect(rect, rotation);
      const saved = denormalizeRect(display, -rotation);
      expect(paragraphHasAnnotation(paragraph, [{ ...note, kind: 'highlight', rects: [saved] }])).toBe(true);
    }
  });

  it('keeps type lines until the thumbnail finishes and uses a file icon on failure', async () => {
    let enter!: (target: Element) => void;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        enter = (target) => callback([{ target, isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    let finishRender!: () => void;
    const promise = new Promise<void>((resolve) => { finishRender = resolve; });
    const page = { rotate: 0, getViewport: () => ({ width: 90, height: 110 }),
      render: vi.fn(() => ({ promise, cancel: vi.fn() })) };
    const pdfDoc = { getPage: vi.fn().mockResolvedValueOnce(page).mockRejectedValueOnce(new Error('Unavailable')) };
    const pages = [{ width: 612, height: 792, rotation: 0 }];
    const props = { currentPage: 1, goToPage: vi.fn(), opened: { ...opened, pages,
      pdfDoc: pdfDoc as unknown as OpenDocument['pdfDoc'] } };
    const { container, rerender } = render(<Thumbnails {...props} rotation={0} />);
    const lines = () => container.querySelector('.thumb-paper .thumb-type-lines');
    expect(lines()).toBeInTheDocument();
    act(() => enter(container.querySelector('[data-thumbnail]')!));
    await waitFor(() => expect(page.render).toHaveBeenCalledOnce());
    expect(lines()).toBeInTheDocument();
    await act(async () => finishRender());
    expect(lines()).toBeNull();
    expect(container.querySelector('canvas')).not.toHaveAttribute('hidden');
    rerender(<Thumbnails {...props} rotation={90} />);
    await waitFor(() => expect(container.querySelector('.thumb-paper svg')).toBeInTheDocument());
    expect(lines()).toBeNull();
  });

  it('shows the dot grid only during a drag from the tray or the toolbar', () => {
    const { container } = render(<ToolbarCustomizeTray opened={opened} focused={false}
      items={DEFAULT_TOOLBAR_ITEMS} onDone={vi.fn()} />, { wrapper: Shell });
    const row = container.querySelector('.top-annotation-tools')!;
    for (const selector of ['.toolbar-tray-cell:not(.in-bar)', '[data-toolbar-item]']) {
      fireEvent.pointerDown(container.querySelector(selector)!, { button: 0, isPrimary: true, pointerId: 1, clientX: 0 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 2 });
      expect(row).not.toHaveAttribute('data-dragging');
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 20 });
      expect(row).toHaveAttribute('data-dragging');
      fireEvent.pointerCancel(window, { pointerId: 1 });
      expect(row).not.toHaveAttribute('data-dragging');
    }
    const css = readFileSync('src/components/annotations/ToolbarCustomizeTray.css', 'utf8');
    expect(css).toContain('var(--motif-dot-grid)');
    expect(css).toMatch(/:has\(\[data-dragging\]\)::before\s*\{\s*opacity: 1/);
  });

  it('shows flipped halftone dots only when the palette has more results below', () => {
    const { getByRole } = render(<CommandPalette onClose={vi.fn()} />, { wrapper: Shell });
    const results = getByRole('listbox');
    expect(results.nextElementSibling).toHaveClass('palette-shade');
    expect(results).not.toHaveAttribute('data-overflow-bottom');
    Object.defineProperties(results, { scrollHeight: { value: 600 }, clientHeight: { value: 400 } });
    fireEvent.resize(window);
    expect(results).toHaveAttribute('data-overflow-bottom');
    fireEvent.scroll(results, { target: { scrollTop: 200 } });
    expect(results).not.toHaveAttribute('data-overflow-bottom');
    const css = readFileSync('src/components/layout/CommandPalette.css', 'utf8');
    expect(css).toMatch(/\.palette-results\[data-overflow-bottom\] \+ \.palette-shade::before\s*\{[^}]*var\(--motif-halftone-fade\)[^}]*scaleY\(-1\)/);
  });
});
