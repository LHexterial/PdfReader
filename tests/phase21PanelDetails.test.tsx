// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderProvider } from '../src/store/useReaderStore';
import { paragraphHasAnnotation } from '../src/components/translation/PageBilingualPanel';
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
});
