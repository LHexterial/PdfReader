// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    const task = Promise.withResolvers<void>();
    const page = { rotate: 0, getViewport: () => ({ width: 90, height: 110 }),
      render: vi.fn(() => ({ promise: task.promise, cancel: vi.fn() })) };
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
    await act(async () => task.resolve());
    expect(lines()).toBeNull();
    expect(container.querySelector('canvas')).not.toHaveAttribute('hidden');
    rerender(<Thumbnails {...props} rotation={90} />);
    await waitFor(() => expect(container.querySelector('.thumb-paper svg')).toBeInTheDocument());
    expect(lines()).toBeNull();
  });
});
