// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, initialState, type OpenDocument } from '../src/store/readerState';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';

const snapshot = { documentId: 'paper', annotations: [{ comment: 'Margin', pageNumber: 1, rects: [] }] };
vi.mock('../src/core/pdf/paragraphCache', async importOriginal => ({
  ...await importOriginal<typeof import('../src/core/pdf/paragraphCache')>(),
  peekPageLayout: () => ({
    columnGutters: [{ left: 0.46, right: 0.54, top: 0.1, bottom: 0.9 }],
    visualLines: [0.1, 0.54].map(x => ({ rect: { x, y: 0.2, width: 0.36, height: 0.02 } })),
  }),
}));
vi.mock('pdfjs-dist', () => ({
  TextLayer: class { async render() {} update() {} cancel() {} },
}));
vi.mock('../src/store/useAnnotationStore', async importOriginal => ({
  ...await importOriginal<typeof import('../src/store/useAnnotationStore')>(),
  useAnnotationActions: () => ({
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
  }),
}));

afterEach(() => {
  cleanup();
  pageRenderCache.clearAll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('draws once for room, never for showing notes or toggling room in manual zoom', async () => {
  class Observer { observe() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(748);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(668);
  HTMLElement.prototype.scrollTo = vi.fn();
  const draw = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const sheet = { width: 612, height: 792, rotation: 0 };
  const opened = {
    instance: 1, docMeta: { id: 'paper', numPages: 1 }, pages: [sheet], outline: [],
    pdfDoc: { getPage: async () => ({
      rotate: 0, streamTextContent: () => new ReadableStream(), render: draw,
      getViewport: ({ scale }: { scale: number }) => ({
        width: sheet.width * scale, height: sheet.height * scale, scale, rotation: 0, userUnit: 1,
      }),
    }) },
  } as unknown as OpenDocument;
  const setPreferences = vi.fn<(patch: Partial<ReaderPreferences>) => void>();
  const viewer = (patch: Partial<ReaderPreferences>, currentPage = 1) => {
    const store = {
      state: { ...initialState({ ...DEFAULT_PREFERENCES, ...patch }), currentPage },
      setVisiblePage: vi.fn(), setEffectiveScale: vi.fn(), setPreferences,
    };
    return <ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
      <PdfViewer opened={opened} />
    </ReaderContext.Provider>;
  };
  const { container, rerender } = render(viewer({ ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, marginNotes: 'off' } } }));
  const reader = container.querySelector('.reader-scroll')!;
  const page = container.querySelector<HTMLElement>('.pdf-page')!;
  const original = page.style.width;
  await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
  expect(reader).not.toHaveAttribute('data-marginalia');
  rerender(viewer({}));
  await waitFor(() => expect(reader).toHaveAttribute('data-marginalia', 'ticks'));
  expect(page.style.width).toBe(original);
  expect(draw).toHaveBeenCalledTimes(1);
  rerender(viewer({ notesRoom: true }));
  await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
  expect(reader).toHaveAttribute('data-marginalia', 'notes');
  expect(page.style.width).toBe('153px');
  rerender(viewer({}));
  expect(page.style.width).toBe(original);
  rerender(viewer({ fitMode: 'manual', scale: 2 }));
  await waitFor(() => expect(page.style.width).toBe('1224px'));
  expect(reader).not.toHaveAttribute('data-marginalia');
  await act(async () => {});
  const count = draw.mock.calls.length;
  rerender(viewer({ fitMode: 'manual', scale: 2, notesRoom: true }));
  await act(async () => {});
  expect(draw).toHaveBeenCalledTimes(count);
  expect(page.style.width).toBe('1224px');

  rerender(viewer({}));
  await act(async () => { reader.dispatchEvent(new Event('lexipdf:fit-column')); });
  const column = setPreferences.mock.calls.at(-1)![0];
  expect(column.fitMode).toBe('manual');
  rerender(viewer(column));
  expect(reader).toHaveAttribute('data-column-view', 'on');
  const columnWidth = page.style.width;
  rerender(viewer({ ...column, notesRoom: true }));
  expect(reader).toHaveAttribute('data-column-view', 'on');
  expect(page.style.width).toBe(columnWidth);

  const spread = { ...opened, pages: [{ ...sheet, width: 500 }, sheet, sheet] };
  const double = { viewMode: 'double', doublePageCover: true } as const;
  opened.pages = spread.pages;
  rerender(viewer(double));
  const rows = container.querySelectorAll('.page-row');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveAttribute('data-marginalia', 'notes');
  expect(rows[1]).not.toHaveAttribute('data-marginalia');
  expect(reader).toHaveAttribute('data-marginalia', 'notes');
  rerender(viewer(double, 2));
  expect(reader).not.toHaveAttribute('data-marginalia');
});
