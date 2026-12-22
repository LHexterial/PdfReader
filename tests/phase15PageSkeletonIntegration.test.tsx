// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PdfPage } from '../src/components/viewer/PdfPage';
import { PageSkeleton } from '../src/components/viewer/PageSkeleton';
import type { PageTextLayout } from '../src/core/pdf/paragraphCache';
import pageRenderCache, { PageRenderCache } from '../src/core/pdf/pageRenderCache';
import { initialState } from '../src/store/readerState';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { setMotionPreference } from '../src/utils/motion';

const neighbor = vi.hoisted(() => ({ layout: undefined as PageTextLayout | undefined }));
vi.mock('../src/core/pdf/paragraphCache', async original => ({
  ...await original<typeof import('../src/core/pdf/paragraphCache')>(),
  peekPageLayout: (_doc: unknown, _instance: number, number: number) => number === 2 ? neighbor.layout : undefined,
}));
vi.mock('pdfjs-dist', () => ({ TextLayer: class {} }));

const pageRender = vi.fn(() => ({ promise: Promise.resolve(), cancel() {} }));
const doc = {
  numPages: 1,
  getPage: async () => ({
    rotate: 0,
    getViewport: () => ({ width: 400, height: 600, scale: 1, rotation: 0, userUnit: 1 }),
    render: pageRender,
  }),
} as unknown as PDFDocumentProxy;

const drawImage = vi.fn();

beforeEach(() => {
  pageRender.mockClear();
  drawImage.mockClear();
  setMotionPreference('full');
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value() {
      return [{ finished: new Promise(() => {}), effect: { getComputedTiming: () => ({ endTime: 160 }) } }];
    },
  });
});

afterEach(() => {
  cleanup();
  pageRenderCache.clearAll();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
  setMotionPreference('system');
});

const cached = (rotation: number, scaleKey: string) => {
  pageRenderCache.setBitmap({ docInstance: 1, pageNumber: 1, rotation, scaleKey, dpr: 1, suppressMarkupAnnotations: false },
    { close() {} } as ImageBitmap, 400, 600);
};
const getRenderPriority = () => 0;

function page(scale = 1, rotation = 0) {
  return <ReaderContext.Provider value={{ state: initialState(), setRightTab: vi.fn() } as unknown as ReaderStoreValue}><PdfPage doc={doc} docInstance={1} documentId="paper" number={1} geometry={{ width: 400, height: 600, rotation: 0 }}
    scale={scale} rotation={rotation} dpr={1} isVisible={false} active paneScrollKey="page"
    getRenderPriority={getRenderPriority} t={(key) => key} activeMatch={null} onMatchReady={() => {}} /></ReaderContext.Provider>;
}

it('does not mount or fade a skeleton over an exact cached bitmap on mount, zoom or rotation', () => {
  cached(0, '1.000');
  cached(0, '2.000');
  cached(90, '2.000');
  const view = render(page());
  const stage = () => view.container.querySelector('.pdf-canvas-stage');
  expect(stage()).toHaveAttribute('data-painted', 'true');
  expect(view.container.querySelector('.page-skeleton')).toBeNull();
  view.rerender(page(2));
  expect(stage()).toHaveAttribute('data-painted', 'true');
  expect(view.container.querySelector('.page-skeleton')).toBeNull();
  view.rerender(page(2, 90));
  expect(stage()).toHaveAttribute('data-painted', 'true');
  expect(view.container.querySelector('.page-skeleton')).toBeNull();
  expect(drawImage).toHaveBeenCalledTimes(3);
  expect(pageRender).not.toHaveBeenCalled();
});

it('uses a fallback on the first commit without mounting the skeleton', async () => {
  cached(0, '0.750');
  const view = render(page());
  expect(view.container.querySelector('.pdf-canvas-stage')).toHaveAttribute('data-painted', 'true');
  expect(view.container.querySelector('.page-skeleton')).toBeNull();
  await act(async () => {});
  expect(view.container.querySelector('.page-skeleton')).toBeNull();
  expect(pageRender).toHaveBeenCalledOnce();
});

it('uses two skeleton columns if the adjacent page has a gutter split by full-width content', () => {
  const line = (x: number, y: number) => ({
    text: 'Body', rect: { x, y, width: 0.34, height: 0.02 }, baseline: y + 0.02, fontHeight: 0.02, noise: false, mathLike: false,
  });
  neighbor.layout = {
    paragraphs: [], visualLines: [line(0.1, 0.2), line(0.55, 0.2), line(0.1, 0.62), line(0.55, 0.62)],
    columnGutters: [{ left: 0.46, right: 0.54, top: 0.18, bottom: 0.35 }, { left: 0.47, right: 0.55, top: 0.6, bottom: 0.8 }],
  };
  const view = render(<PageSkeleton doc={doc} docInstance={1} number={1} rotation={0} />);
  const offsets = [...view.container.querySelectorAll<HTMLElement>('i:not([data-heading])')].map((bar) => bar.style.left);
  expect(new Set(offsets).size).toBe(2);
});

it('does not reorder cached bitmaps when a placeholder checks for a fallback', () => {
  const cache = new PageRenderCache({ maxPages: 2 });
  const key = { docInstance: 1, pageNumber: 1, rotation: 0, scaleKey: '1.000', dpr: 1, suppressMarkupAnnotations: false };
  const old = { close: vi.fn() } as unknown as ImageBitmap;
  cache.setBitmap(key, old, 100, 100);
  cache.setBitmap({ ...key, pageNumber: 2 }, { close() {} } as ImageBitmap, 100, 100);
  expect(cache.hasFallbackBitmap({ ...key, scaleKey: '2.000' })).toBe(true);
  cache.setBitmap({ ...key, pageNumber: 3 }, { close() {} } as ImageBitmap, 100, 100);
  expect(old.close).toHaveBeenCalledOnce();
  expect(cache.hasBitmap(key)).toBe(false);
  cache.clearAll();
});
