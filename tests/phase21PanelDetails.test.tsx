// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderProvider } from '../src/store/useReaderStore';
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
});
