// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAutoScroll, resetAutoScrollForTests, startAutoScroll } from '../src/components/viewer/autoScrollState';
import { MarginMap } from '../src/components/viewer/MarginMap';
import { clearPaneScrolling, markPaneScrolling } from '../src/components/viewer/scrollActivity';
import { useSkimCoverage } from '../src/components/viewer/skim/coverage';
import SkimChip from '../src/components/viewer/SkimChip';
import SkimLayer from '../src/components/viewer/SkimLayer';
import { useColumnView } from '../src/components/viewer/useColumnView';
import { READING_LINE_RATIO as GEOMETRY_LINE } from '../src/components/viewer/geometry';
import { READING_LINE_RATIO } from '../src/components/viewer/skim/useSkimKeys';
import { planSkim } from '../src/core/pdf/skimPlan';
import { splitSentences } from '../src/core/text/sentences';
import { tokenize } from '../src/core/text/tokens';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, initialState, resolveAmbience, type OpenDocument } from '../src/store/readerState';
import { endSkim, getSkim, startSkim, useSkimming } from '../src/store/skimView';
import { AnnotationProvider } from '../src/store/useAnnotationStore';
import { BookmarkProvider } from '../src/store/useBookmarkStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { OutlineItem, PageTextModel } from '../src/types';
import type { PageTextLayout } from '../src/core/pdf/paragraphCache';
import { outline as headings, paperLayout } from './fixtures/paperLayout';

const empty = vi.hoisted(() => new Set<number>());
vi.mock('../src/core/pdf/paragraphCache', async original => {
  const { paperLayout: pages } = await import('./fixtures/paperLayout');
  const layout = (page: number): PageTextLayout => empty.has(page) ? { paragraphs: [], visualLines: [] } : pages[page - 1];
  return {
    ...await original<typeof import('../src/core/pdf/paragraphCache')>(),
    peekPageLayout: (_doc: unknown, _instance: number, page: number) => layout(page),
    loadPageLayout: async (_doc: unknown, _instance: number, page: number) => layout(page),
    peekPageDrawings: () => undefined,
    loadPageDrawings: async () => ({ images: [], forms: [], shapes: [] }),
    readerIdle: async () => undefined,
  };
});
vi.mock('../src/core/pdf/pageText', async () => {
  const { paperLayout: pages } = await import('./fixtures/paperLayout');
  const { splitSentences: split } = await import('../src/core/text/sentences');
  const { tokenize: tokens } = await import('../src/core/text/tokens');
  return {
    loadPageText: async (_doc: unknown, _instance: number, page: number): Promise<PageTextModel> => ({
      pageNumber: page,
      paragraphs: empty.has(page) ? [] : pages[page - 1].paragraphs.map(p => {
        const sentences = split(p.text);
        return { ...p, sentences, tokens: tokens(p.text, sentences) };
      }),
    }),
  };
});

const PAGE = { width: 612, height: 792 };
const VIEW = 1000;
const outline: OutlineItem[] = headings.map((h, i) => ({ id: `h${i}`, title: h.title, pageNumber: h.pageNumber, top: h.top, items: [] }));
const models = paperLayout.map((layout, i) => ({
  layout, figures: [], headingsTop: headings.filter(h => h.pageNumber === i + 1).map(h => h.top),
  model: { pageNumber: i + 1, paragraphs: layout.paragraphs.map(p => {
    const sentences = splitSentences(p.text);
    return { ...p, sentences, tokens: tokenize(p.text, sentences) };
  }) },
}));
const plan = (page: number) => planSkim(models[page - 1]);
const reader = () => document.querySelector<HTMLElement>('.reader-scroll')!;
const pageNode = (page: number) => reader().querySelector<HTMLElement>(`.pdf-page[data-page-number="${page}"]`)!;
const lineTop = (page: number, y: number) => (page - 1) * PAGE.height + y * PAGE.height - VIEW * .38;

function opened(): OpenDocument {
  return {
    instance: 1, pdfDoc: {} as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: 'paper', name: 'Paper.pdf', size: 1, numPages: 8, lastOpenedAt: 1, lastPage: 1 },
    pages: paperLayout.map(() => ({ ...PAGE, rotation: 0 })), outline,
  };
}

let goToPage: ReturnType<typeof vi.fn>;
let setPreferences: ReturnType<typeof vi.fn>;
let history!: ReturnType<typeof useHistoryActions>;

function Coverage() {
  const pages = useSkimCoverage('pane');
  return <output data-testid="coverage">{pages ? [...pages].join(',') : 'none'}</output>;
}

function Pane({ doc, active }: { doc: OpenDocument; active: ReadonlySet<number> }) {
  const skimming = useSkimming('pane');
  history = useHistoryActions();
  return <main className="reader-scroll" data-window-id="pane" data-active-window="true" tabIndex={-1}>
    {doc.pages.map((_, i) => <div className="pdf-page-slot" key={i}>
      <div className="pdf-page" data-page-number={i + 1}><a href="#ref">[1]</a></div>
      {skimming && <SkimLayer opened={doc} pageNumber={i + 1} rotation={0} paneId="pane" active={active.has(i + 1)} />}
    </div>)}
    <Coverage />
  </main>;
}

function setup(active = new Set([2, 3, 4])) {
  goToPage = vi.fn();
  setPreferences = vi.fn();
  const store = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }), goToPage, setPreferences } as unknown as ReaderStoreValue;
  const doc = opened();
  const view = render(<HistoryProvider><ReaderContext.Provider value={store}><AnnotationProvider>
    <Pane doc={doc} active={active} />
  </AnnotationProvider></ReaderContext.Provider></HistoryProvider>);
  const node = reader();
  let top = 0;
  let left = 0;
  Object.defineProperties(node, {
    scrollTop: { get: () => top, set: (value: number) => { top = value; }, configurable: true },
    scrollLeft: { get: () => left, set: (value: number) => { left = value; }, configurable: true },
    clientHeight: { value: VIEW, configurable: true },
    clientWidth: { value: PAGE.width, configurable: true },
    scrollHeight: { value: PAGE.height * 8, configurable: true },
  });
  const scrollTo = vi.fn((options: ScrollToOptions) => {
    top = options.top ?? top;
    left = options.left ?? left;
  });
  node.scrollTo = scrollTo as unknown as typeof node.scrollTo;
  return { view, node, scrollTo, doc, store, setTop: (value: number) => { top = value; } };
}

beforeEach(() => {
  empty.clear();
  localStorage.clear();
  resetAutoScrollForTests();
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.pdf-page-slot') ? PAGE.width : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.pdf-page-slot') ? PAGE.height : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.pdf-page')) {
      const page = Number(this.dataset.pageNumber);
      return new DOMRect(0, (page - 1) * PAGE.height - this.closest('.reader-scroll')!.scrollTop, PAGE.width, PAGE.height);
    }
    return new DOMRect(0, 0, PAGE.width, VIEW);
  });
});

afterEach(() => {
  act(() => endSkim());
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.querySelectorAll('body > [aria-live]').forEach(node => node.remove());
});

async function skim(active?: Set<number>) {
  const result = setup(active);
  act(() => startSkim('pane'));
  await waitFor(() => expect(reader().querySelectorAll('.skim-layer mask')).toHaveLength((active ?? new Set([2, 3, 4])).size));
  return result;
}

const space = (init: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key: ' ', ...init });

it('cuts padded, rounded holes for every planned rect and shades the rest at the lamp dim', async () => {
  await skim(new Set([3]));
  const svg = pageNode(3).parentElement!.querySelector('.skim-layer')!;
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(svg).toHaveAttribute('viewBox', `0 0 ${PAGE.width} ${PAGE.height}`);
  expect(svg.querySelectorAll('feGaussianBlur')).toHaveLength(1);
  expect(svg.querySelector('feGaussianBlur')).toHaveAttribute('stdDeviation', '3');
  const rects = plan(3).flatMap(block => block.rects);
  const holes = [...svg.querySelectorAll('mask g rect')];
  expect(holes).toHaveLength(rects.length);
  expect(holes[0]).toHaveAttribute('x', (rects[0].x * PAGE.width - 2).toFixed(1));
  expect(holes[0]).toHaveAttribute('height', (rects[0].height * PAGE.height + 4).toFixed(1));
  expect(holes.every(hole => hole.getAttribute('rx') === '3')).toBe(true);
  expect(svg.querySelector('.skim-shade')).toHaveAttribute('opacity', String(resolveAmbience({ ...DEFAULT_PREFERENCES, ambience: DEFAULT_AMBIENCE }).lamp.dim));
  // Only visible pages ±1 are masked; the layer never draws inside the page itself.
  expect(pageNode(3).querySelector('.skim-layer')).toBeNull();
  expect(pageNode(2).parentElement!.querySelector('.skim-layer')).toBeNull();
});

it('steps down the left column, across to the right column, on to the next page and back', async () => {
  const { scrollTo, setTop } = await skim();
  setTop(lineTop(3, 0));
  const order = [...plan(3).map(block => ({ page: 3, block })), ...plan(4).slice(0, 2).map(block => ({ page: 4, block }))];
  const tops = order.map(({ page, block }) => Math.max(0, lineTop(page, Math.min(...block.rects.map(r => r.y)))));
  for (let i = 0; i < order.length; i++) {
    await act(async () => { space(); });
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(i + 1));
  }
  expect(scrollTo.mock.calls.map(([options]) => options.top)).toEqual(tops);
  // The right column's heading sits above the reading line, and is still visited after the left column.
  expect(order[6].block.kind).toBe('heading');
  expect(order[6].block.rects[0].x).toBeGreaterThan(.5);
  await act(async () => { space({ shiftKey: true }); });
  await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(order.length + 1));
  expect(scrollTo.mock.lastCall![0].top).toBe(tops.at(-2));
  await act(async () => { fireEvent.keyDown(window, { key: 'PageUp' }); });
  await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(order.length + 2));
  expect(scrollTo.mock.lastCall![0].top).toBe(tops.at(-3));
});

it('steps to the same reading line the viewer uses', () => {
  expect(READING_LINE_RATIO).toBe(GEOMETRY_LINE);
});

it('starts from the reading line after the reader scrolls away', async () => {
  const { scrollTo, setTop } = await skim();
  setTop(lineTop(3, 0));
  await act(async () => { space(); });
  await waitFor(() => expect(scrollTo).toHaveBeenCalledOnce());
  // Scrolled by hand past page three: the next block is the first below the line on page four.
  setTop(lineTop(4, 0));
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 5_000);
  await act(async () => { space(); });
  await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
  expect(scrollTo.mock.lastCall![0].top).toBe(lineTop(4, Math.min(...plan(4)[0].rects.map(r => r.y))));
});

it('takes the page keys before hand-panning and auto-scroll, which stays paused', async () => {
  act(() => startAutoScroll());
  expect(getAutoScroll().playing).toBe(true);
  await skim();
  expect(getAutoScroll()).toMatchObject({ active: true, playing: false });
  const handPan = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
  document.addEventListener('keydown', handPan);
  expect(space()).toBe(false);
  expect(fireEvent.keyDown(window, { key: 'PageDown' })).toBe(false);
  expect(handPan).not.toHaveBeenCalled();
  expect(getAutoScroll().playing).toBe(false);
  document.removeEventListener('keydown', handPan);
  // Text fields keep their Space.
  const field = document.createElement('textarea');
  document.body.append(field);
  expect(fireEvent.keyDown(field, { key: ' ' })).toBe(true);
  field.remove();
});

it('ends at the clicked paragraph with the landing marker, but not on a link or a selection', async () => {
  const { setTop } = await skim();
  setTop(lineTop(3, 0));
  const paragraph = paperLayout[2].paragraphs[2];
  const point = {
    clientX: (paragraph.rect.x + paragraph.rect.width / 2) * PAGE.width,
    clientY: (2 * PAGE.height - lineTop(3, 0)) + (paragraph.rect.y + paragraph.rect.height / 2) * PAGE.height,
  };
  fireEvent.click(pageNode(3).querySelector('a')!, point);
  expect(getSkim()).not.toBeNull();
  const selection = vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection);
  fireEvent.click(pageNode(3), point);
  expect(getSkim()).not.toBeNull();
  selection.mockRestore();
  fireEvent.click(pageNode(3), { ...point, button: 1 });
  expect(getSkim()).not.toBeNull();
  act(() => { fireEvent.click(pageNode(3), point); });
  expect(getSkim()).toBeNull();
  expect(goToPage).toHaveBeenCalledWith(3, paragraph.rect, true, undefined, 'pane');
  expect(setPreferences).not.toHaveBeenCalled();
});

it('ends on Esc unless a dialog, peek card or text field has it, and never writes the lamp preference', async () => {
  await skim();
  const peek = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'peek-card' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(getSkim()).not.toBeNull();
  peek.remove();
  const dialog = document.body.appendChild(document.createElement('dialog'));
  dialog.setAttribute('open', '');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(getSkim()).not.toBeNull();
  dialog.remove();
  act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
  expect(getSkim()).toBeNull();
  expect(setPreferences).not.toHaveBeenCalled();
  const source = readFileSync('src/components/viewer/PdfViewer.tsx', 'utf8');
  expect(source).toContain("focusLayers && lampMode !== 'off' && !skimming");
  expect(readFileSync('src/App.tsx', 'utf8')).toContain('useLayoutEffect(endSkim, [activeWindowId, openedInstance, deskOpen, focused]);');
});

it('covers sections whose headings pass the reading line, and clears them when skim ends', async () => {
  const { setTop } = await skim();
  // The pass starts with the reading line on page one, below its headings.
  const crossed = (from: number, to: number) => [...new Set(headings
    .filter(h => h.pageNumber + h.top > from && h.pageNumber + h.top <= to).map(h => h.pageNumber))];
  const start = 1 + (VIEW * .38) / PAGE.height;
  setTop(lineTop(3, .5));
  act(() => { markPaneScrolling('pane'); });
  act(() => { clearPaneScrolling('pane'); });
  expect(screen.getByTestId('coverage')).toHaveTextContent(crossed(start, 3.5).join(','));
  expect(crossed(start, 3.5)).toEqual([2, 3]);
  // Scrolling back covers nothing new; passing again only adds what is crossed.
  setTop(lineTop(2, .5));
  act(() => { markPaneScrolling('pane'); });
  act(() => { clearPaneScrolling('pane'); });
  setTop(lineTop(5, .5));
  act(() => { markPaneScrolling('pane'); });
  act(() => { clearPaneScrolling('pane'); });
  expect(screen.getByTestId('coverage')).toHaveTextContent([...new Set([...crossed(start, 3.5), ...crossed(2.5, 5.5)])].join(','));
  act(() => endSkim());
  expect(screen.getByTestId('coverage')).toHaveTextContent('none');
});

it('fills covered sections on the margin map, under its marks', () => {
  const doc = opened();
  const offsets = { tops: doc.pages.map((_, i) => i * 100), heights: doc.pages.map(() => 100), total: 800 };
  const store = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }) } as unknown as ReaderStoreValue;
  const { container } = render(<ReaderContext.Provider value={store}><AnnotationProvider><BookmarkProvider>
    <MarginMap opened={doc} offsets={offsets} railHeight={800} topInset={0} root={{ current: null }} matches={[]}
      rotation={0} touch={false} paneScrollKey="pane" onNavigate={() => {}} covered={new Set([3, 5])} />
  </BookmarkProvider></AnnotationProvider></ReaderContext.Provider>);
  const bands = [...container.querySelectorAll<HTMLElement>('.margin-map-covered')];
  expect(bands.map(band => band.style.transform)).toEqual(['translateY(200px)', 'translateY(400px)']);
  expect(bands.at(-1)!.nextElementSibling).toHaveClass('margin-map-viewport');
});

it('announces skim in the tool chip slot, hints once and says when a page has no text', async () => {
  empty.add(3);
  const first = render(<HistoryProvider><Probe /><SkimChip /></HistoryProvider>);
  expect(await screen.findByText('Space moves to the next first sentence. Click any paragraph to read from there.', { selector: '[role="status"]' })).toBeInTheDocument();
  expect(history.getSnapshot().toast?.key).toBe('skim.hint');
  expect(screen.getByRole('group', { name: 'Skimming' })).toHaveClass('tool-mode-chip');
  const exit = screen.getByRole('button', { name: 'Read (Esc)' });
  expect(exit).toHaveAttribute('aria-keyshortcuts', 'Escape');
  act(() => startSkim('pane'));
  act(() => { fireEvent.click(exit); });
  expect(getSkim()).toBeNull();
  first.unmount();
  expect(document.body.querySelector(':scope > [aria-live="polite"]')).toHaveTextContent('Skim off');

  render(<SkimChip />);
  expect(await screen.findByText('Skim on. Space moves to the next first sentence.')).toBeInTheDocument();
  setup(new Set([3]));
  act(() => startSkim('pane'));
  expect(await screen.findByText('Some pages have no text to skim')).toBeInTheDocument();
  expect(pageNode(3).parentElement!.querySelector('.skim-layer mask')).toBeNull();
});

function Probe() {
  history = useHistoryActions();
  return null;
}

it('lets skim take the page keys from column paging in its pane', async () => {
  const applyZoom = vi.fn();
  const doc = {} as PDFDocumentProxy;
  const pages = [{ ...PAGE, rotation: 0 }];
  let toggle!: ReturnType<typeof useColumnView>['toggle'];
  function Columns() {
    const root = useRef<HTMLDivElement>(null);
    const slots = useRef<HTMLElement[]>([]);
    const view = useColumnView({
      root, slots, doc, docInstance: 2, pages, rotation: 0, scale: 1,
      fitMode: 'fit-width', paging: true, deskOpen: false, activeWindow: true, columnScrollBehavior: () => undefined,
      readingPage: () => 1, applyZoom, scrollTo: vi.fn(), bounce: vi.fn(), onStructureChange: vi.fn(),
    });
    toggle = view.toggle;
    return <main className="reader-scroll" data-window-id="pane" data-active-window="true" ref={root}>
      <div className="pdf-page" data-page-number="1" ref={node => { if (node) slots.current[0] = node; }} />
    </main>;
  }
  render(<Columns />);
  await act(async () => { toggle(() => null); });
  await waitFor(() => expect(applyZoom).toHaveBeenCalled());
  expect(fireEvent.keyDown(window, { key: 'PageDown' })).toBe(false);
  act(() => startSkim('pane'));
  expect(fireEvent.keyDown(window, { key: 'PageDown' })).toBe(true);
});

it('retries a rejected page load without discarding successful plans', async () => {
  const { loadSkimPlan } = await import('../src/components/viewer/skim/plans');
  const pages = await import('../src/core/pdf/pageText');
  const load = vi.spyOn(pages, 'loadPageText').mockRejectedValueOnce(new Error('temporary'));
  const source = { pdfDoc: {} as PDFDocumentProxy, instance: 99, outline: [], pageCount: 8 };
  try {
    expect(await loadSkimPlan(source, 3)).toBeNull();
    const retry = loadSkimPlan(source, 3);
    expect(await retry).not.toBeNull();
    expect(loadSkimPlan(source, 3)).toBe(retry);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    load.mockRestore();
  }
});
