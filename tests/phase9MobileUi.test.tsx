// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { STAGE_INSET_COMPACT } from '../src/core/pdf/zoom';
import { annotationStorage, getDatabase, readerStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { sha256 } from '../src/utils/sha256';

const pdf = vi.hoisted(() => ({ load: vi.fn(), draw: vi.fn(), destroy: vi.fn() }));
vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    textDivs: HTMLElement[] = [];
    textContentItemsStr: string[] = [];
    constructor(private options: { container: HTMLDivElement }) {}
    render() {
      const span = document.createElement('span');
      span.textContent = 'The architecture is robust.';
      this.options.container.append(span);
      this.textDivs = [span];
      this.textContentItemsStr = ['The architecture is robust.'];
      return Promise.resolve();
    }
    cancel() {}
  },
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: (bytes: Uint8Array) => {
    const source = bytes[0];
    pdf.load(source);
    return {
      destroy: async () => { pdf.destroy(source); },
      promise: Promise.resolve({
        numPages: 2,
        getOutline: async () => null,
        getPage: async () => ({
          rotate: 0,
          getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
            width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1, viewBox: [0, 0, 600, 800],
            convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale],
          }),
          streamTextContent: () => new ReadableStream(),
          getAnnotations: async () => [{ id: 'link', subtype: 'Link', rect: [80, 500, 140, 520], url: 'https://example.org/' }],
          render: ({ canvas }: { canvas: HTMLCanvasElement }) => {
            pdf.draw(canvas);
            return { promise: Promise.resolve(), cancel: vi.fn() };
          },
          getTextContent: async () => ({
            items: [{ str: 'The architecture is robust.', transform: [12, 0, 0, 12, 72, 700], width: 160, height: 12, hasEOL: true }],
          }),
        }),
      }),
    };
  },
}));

let width = 390;
let coarse = true;
const viewport = Object.assign(new EventTarget(), { height: 740, offsetTop: 0, scale: 1, width: 390, offsetLeft: 0 });
const observe = vi.fn();
const scrollTo = vi.fn(function (this: HTMLElement, options: ScrollToOptions) {
  if (options.left !== undefined) this.scrollLeft = Math.max(0, options.left);
  if (options.top !== undefined) this.scrollTop = Math.max(0, options.top);
});

beforeEach(async () => {
  width = 390;
  coarse = true;
  Object.assign(viewport, { height: 740, offsetTop: 0 });
  vi.clearAllMocks();
  vi.stubGlobal('innerHeight', 740);
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)' ? coarse : width <= Number(/max-width: (\d+)px/.exec(query)?.[1]),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('IntersectionObserver', class {
    constructor(_callback: IntersectionObserverCallback, options: IntersectionObserverInit) { observe(options.rootMargin); }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(650);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.reader-scroll')) return new DOMRect(0, 48, width, 650);
    const stage = this.closest<HTMLElement>('.reader-scroll');
    if (stage && this.matches('.pdf-page')) {
      const pageWidth = parseFloat(this.style.width);
      const pageHeight = parseFloat(this.style.height);
      const inset = coarse || width <= 760 ? 8 : 24;
      const stageWidth = Math.max(width, pageWidth + inset * 2);
      return new DOMRect((stageWidth - pageWidth) / 2 - stage.scrollLeft, 48 + inset - stage.scrollTop, pageWidth, pageHeight);
    }
    if (stage && this.matches('.page-stack')) return new DOMRect(-stage.scrollLeft, 48 - stage.scrollTop, width, 1000);
    return new DOMRect();
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('annotations'),
    db.clear('translationCache'), db.clear('bookmarks'), db.clear('vocab'),
  ]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
});

afterEach(async () => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  await new Promise((resolve) => setTimeout(resolve, 15));
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openFile(source = 1) {
  const file = new File([new Uint8Array([source])], `Mobile ${source}.pdf`, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([source]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
}

async function openReader() {
  render(<App />);
  expect(screen.queryByRole('navigation', { name: 'Mobile reading controls' })).toBeNull();
  openFile();
  const reader = await screen.findByRole('main', { name: 'PDF pages' });
  await waitFor(() => expect(pdf.draw).toHaveBeenCalledTimes(2));
  const page = reader.querySelector<HTMLElement>('.pdf-page')!;
  return { reader, page, shell: reader.closest<HTMLElement>('.app-shell')!, canvas: page.querySelector('canvas')! };
}

function selectPdfText(page: HTMLElement) {
  const span = page.querySelector('.textLayer span')!;
  fireEvent.pointerDown(span, { pointerType: 'touch' });
  fireEvent.pointerCancel(span, { pointerType: 'touch' });
  // Safari can deliver the actual selection after pointercancel.
  const range = document.createRange();
  range.setStart(span.firstChild!, 4);
  range.setEnd(span.firstChild!, 16);
  Object.assign(range, { getClientRects: () => [new DOMRect(115, 190, 88, 14)] });
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent(document, new Event('selectionchange'));
}

function finger(identifier: number, clientX: number, clientY = 280) {
  return { identifier, clientX, clientY };
}

function tap(target: Element, touch = finger(1, 180)) {
  fireEvent.touchStart(target, { touches: [touch] });
  fireEvent.touchEnd(target, { touches: [], changedTouches: [touch] });
}

async function afterTap() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
}

describe('Phase 9 mobile reading workspace', () => {
  it('keeps the selection sheet through a small scroll and keyboard resize, and saves annotations on HTTP', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const { reader, page, shell } = await openReader();
    const docId = await sha256(new Uint8Array([1]));
    selectPdfText(page);
    const sheet = await screen.findByRole('region', { name: 'Selected text tools and translation' });
    expect(sheet).toHaveAttribute('data-sheet', 'true');
    expect(sheet).not.toHaveAttribute('data-placement');
    expect(within(sheet).getAllByRole('button', { name: /^Highlight / })).toHaveLength(5);

    fireEvent.pointerDown(page, { pointerType: 'touch' });
    reader.scrollTop += 23;
    fireEvent.scroll(reader);
    fireEvent.pointerCancel(page, { pointerType: 'touch' });
    expect(sheet).toBeInTheDocument();
    Object.assign(viewport, { height: 320, offsetTop: 60 });
    viewport.dispatchEvent(new Event('resize'));
    expect(shell.style.getPropertyValue('--visual-viewport-height')).toBe('320px');
    expect(shell.style.getPropertyValue('--visual-viewport-top')).toBe('60px');
    expect(shell.style.getPropertyValue('--visual-viewport-bottom')).toBe('360px');
    expect(sheet).toBeInTheDocument();

    const highlight = within(sheet).getByRole('button', { name: 'Highlight Amber' });
    await waitFor(() => expect(highlight).toBeEnabled());
    fireEvent.click(highlight);
    await waitFor(async () => expect(await annotationStorage.list(docId)).toMatchObject([
      { id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
        kind: 'highlight', quote: 'architecture' },
    ]));
    await waitFor(() => expect(sheet).not.toBeInTheDocument());

    selectPdfText(page);
    expect(await screen.findByRole('region', { name: 'Selected text tools and translation' })).toBeInTheDocument();
    reader.scrollTop += 24;
    fireEvent.scroll(reader);
    expect(screen.queryByRole('region', { name: 'Selected text tools and translation' })).toBeNull();
    window.getSelection()?.removeAllRanges();
    selectPdfText(page);
    expect(await screen.findByRole('region', { name: 'Selected text tools and translation' })).toBeInTheDocument();
    fireEvent.click(reader);
    expect(screen.queryByRole('region', { name: 'Selected text tools and translation' })).toBeNull();
  });

  it('opens Outline, Translate, Notes and Vocabulary with mutually exclusive drawers', async () => {
    await openReader();
    const bar = within(await screen.findByRole('navigation', { name: 'Mobile reading controls' }));
    const outline = bar.getByRole('button', { name: 'Outline' });
    fireEvent.click(outline);
    expect(outline).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('complementary', { name: 'Document navigation' })).toBeVisible();

    for (const label of ['Translate', 'Notes', 'Vocabulary']) {
      const button = bar.getByRole('button', { name: label });
      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(outline).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('complementary', { name: 'Document navigation' })).toBeNull();
      const inspector = within(await screen.findByRole('complementary', { name: 'Reader inspector' }));
      expect(inspector.getByRole('tab', { name: label })).toHaveAttribute('aria-selected', 'true');
    }
    fireEvent.click(outline);
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Document navigation' })).toBeVisible();
  });

  it('keeps the buffer bar visible in mobile focus mode and restores the open drawer', async () => {
    const { reader, page, shell } = await openReader();
    const bar = await screen.findByRole('navigation', { name: 'Mobile reading controls' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Notes' }));
    const inspector = await screen.findByRole('complementary', { name: 'Reader inspector' });

    fireEvent.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    expect(shell).toHaveAttribute('data-focus-mode', 'true');
    expect(bar).not.toBeInTheDocument();
    expect(inspector).not.toBeVisible();
    expect(reader).toBeVisible();
    const buffers = within(screen.getByRole('navigation', { name: 'Open documents' }));
    expect(buffers.getByRole('tab', { name: 'Mobile 1.pdf', selected: true })).toBeVisible();

    selectPdfText(page);
    const selection = await screen.findByRole('region', { name: 'Selected text tools and translation' });
    expect(within(selection).queryByRole('button', { name: 'Pin translation to inspector' })).toBeNull();
    expect(within(selection).queryByRole('button', { name: 'Add note to selection' })).toBeNull();
    fireEvent.keyDown(reader, { key: 'Escape' });
    expect(selection).not.toBeInTheDocument();
    expect(shell).toHaveAttribute('data-focus-mode', 'true');

    fireEvent.click(buffers.getByRole('button', { name: 'Exit focus mode' }));
    expect(shell).not.toHaveAttribute('data-focus-mode');
    expect(inspector).toBeVisible();
    expect(within(inspector).getByRole('tab', { name: 'Notes', selected: true })).toBeVisible();
    expect(await screen.findByRole('navigation', { name: 'Mobile reading controls' })).toBeVisible();
  });

  it('hides and restores both bars on a center tap while preserving link, note and selection taps', async () => {
    await annotationStorage.save({
      id: 'sticky', documentId: await sha256(new Uint8Array([1])), pageNumber: 1, kind: 'note', color: 'amber',
      rects: [{ x: .25, y: .25, width: 0, height: 0 }], quote: '', comment: 'Read this again',
      createdAt: 1, updatedAt: 1,
    });
    const { page, shell } = await openReader();
    const header = shell.querySelector('.reader-chrome')!;
    const bar = await screen.findByRole('navigation', { name: 'Mobile reading controls' });
    const link = await within(page).findByRole('link', { name: /Open external link/ });
    const note = await screen.findByRole('button', { name: 'Edit sticky note' });
    tap(link);
    tap(note);
    await afterTap();
    expect(shell).not.toHaveAttribute('data-immersive');
    fireEvent.click(note);
    const annotations = screen.getByRole('region', { name: 'Annotation actions' });
    expect(annotations).toHaveAttribute('data-sheet', 'true');
    expect(within(annotations).getByRole('textbox', { name: 'Comment on sticky note' })).toHaveFocus();
    fireEvent.click(within(annotations).getByRole('button', { name: 'Close annotation popover' }));
    tap(page, finger(1, 12));
    await afterTap();
    expect(shell).not.toHaveAttribute('data-immersive');
    selectPdfText(page);
    expect(await screen.findByRole('region', { name: 'Selected text tools and translation' })).toBeVisible();
    tap(page);
    await afterTap();
    expect(shell).not.toHaveAttribute('data-immersive');
    fireEvent.click(screen.getByRole('button', { name: 'Close selected text tools' }));
    window.getSelection()?.removeAllRanges();

    tap(page);
    await afterTap();
    expect(shell).toHaveAttribute('data-immersive', 'true');
    expect(header).toHaveAttribute('inert');
    expect(bar).toHaveAttribute('inert');
    tap(page);
    await afterTap();
    expect(shell).not.toHaveAttribute('data-immersive');
    expect(header).not.toHaveAttribute('inert');
    expect(bar).not.toHaveAttribute('inert');
    fireEvent.click(within(bar).getByRole('button', { name: 'Enter immersive reading, page 1 of 2' }));
    expect(shell).toHaveAttribute('data-immersive', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(shell).not.toHaveAttribute('data-immersive');
  });

  it('previews a pinch without redrawing the canvas, then redraws once at the anchored zoom', async () => {
    const { reader, page, shell, canvas } = await openReader();
    Object.defineProperty(reader, 'scrollWidth', {
      get: () => Math.max(reader.clientWidth, Math.round(parseFloat(page.style.width) + 2 * STAGE_INSET_COMPACT)),
    });
    expect(observe).toHaveBeenLastCalledWith('320px 0px');
    expect(canvas.width).toBe(748);
    reader.scrollTop = 100;
    const before = page.getBoundingClientRect();
    const pinched = [finger(1, 130), finger(2, 230)];
    const spread = [finger(1, 105, 297), finger(2, 255, 297)];
    fireEvent.touchStart(page, { touches: pinched });
    fireEvent.touchMove(page, { touches: spread });
    const stack = page.closest<HTMLElement>('.page-stack')!;
    await waitFor(() => expect(stack.style.transform).toBe('translate(0px, 17px) scale(1.5)'));
    expect(pdf.draw).toHaveBeenCalledTimes(2);
    expect(stack.style.transformOrigin).toBe('180px 332px');
    fireEvent.touchEnd(page, { touches: [spread[0]], changedTouches: [spread[1]] });
    fireEvent.touchEnd(page, { touches: [], changedTouches: [spread[0]] });
    await waitFor(() => expect(pdf.draw).toHaveBeenCalledTimes(4));
    expect(stack.style.transform).toBe('');
    expect(stack.style.willChange).toBe('');
    const after = page.getBoundingClientRect();
    expect(after.width).toBeCloseTo(before.width * 1.5);
    expect((180 - after.left) / after.width).toBeCloseTo((180 - before.left) / before.width);
    expect((297 - after.top) / after.height).toBeCloseTo((280 - before.top) / before.height);

    tap(page);
    tap(page);
    await waitFor(() => expect(pdf.draw).toHaveBeenCalledTimes(6));
    expect(page.getBoundingClientRect().width).toBeCloseTo(before.width);
    tap(page);
    tap(page);
    await waitFor(() => expect(pdf.draw).toHaveBeenCalledTimes(8));
    expect(page.getBoundingClientRect().width).toBeCloseTo(before.width * 1.65);
    await afterTap();
    expect(shell).not.toHaveAttribute('data-immersive');
  });

  it('localizes mobile navigation, gesture hints and the sheet without drawing the PDF again', async () => {
    const { reader, page, canvas } = await openReader();
    const bar = await screen.findByRole('navigation', { name: enMessages['mobile.navigation'] });
    expect(reader).toHaveAttribute('aria-description', enMessages['mobile.readerGestures']);
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    fireEvent.click(screen.getByRole('button', { name: '中文' }));
    expect(reader).toHaveAccessibleName(zhCNMessages['viewer.pages']);
    expect(reader).toHaveAttribute('aria-description', zhCNMessages['mobile.readerGestures']);
    expect(bar).toHaveAccessibleName(zhCNMessages['mobile.navigation']);
    for (const label of ['目录', '翻译', '笔记', '生词', '进入沉浸阅读，第 1 页，共 2 页']) {
      expect(within(bar).getByRole('button', { name: label })).toBeVisible();
    }
    selectPdfText(page);
    const sheet = await screen.findByRole('region', { name: zhCNMessages['mobile.selectionAria'] });
    fireEvent.click(within(sheet).getByRole('button', { name: zhCNMessages['mobile.closeSelection'] }));
    expect(sheet).not.toBeInTheDocument();
    expect(page.querySelector('canvas')).toBe(canvas);
    expect(pdf.draw).toHaveBeenCalledTimes(2);
  });

  it('shrinks the preload window and evicts the background runtime when switching to a narrow viewport', async () => {
    width = 1100;
    coarse = false;
    const { shell } = await openReader();
    expect(observe).toHaveBeenLastCalledWith('800px 0px');
    expect(screen.queryByRole('navigation', { name: 'Mobile reading controls' })).toBeNull();
    openFile(2);
    await screen.findByRole('tab', { name: 'Mobile 2.pdf', selected: true });
    expect(pdf.load.mock.calls).toEqual([[1], [2]]);
    expect(pdf.destroy).not.toHaveBeenCalled();

    width = 390;
    fireEvent(window, new Event('resize'));
    expect(await screen.findByRole('navigation', { name: 'Mobile reading controls' })).toBeVisible();
    expect(shell).toHaveAttribute('data-mobile-reader', 'true');
    expect(observe).toHaveBeenLastCalledWith('320px 0px');
    expect(pdf.destroy.mock.calls).toEqual([[1]]);
    fireEvent.click(screen.getByRole('button', { name: 'Close Mobile 2.pdf' }));
    await waitFor(() => expect(pdf.load.mock.calls).toEqual([[1], [2], [1]]));
    await screen.findByRole('main', { name: 'PDF pages' });
    expect(pdf.destroy.mock.calls).toEqual([[1], [2]]);
  });

  it('cancels a background reload when the user closes that tab', async () => {
    await openReader();
    openFile(2);
    await screen.findByRole('tab', { name: 'Mobile 2.pdf', selected: true });
    expect(pdf.destroy.mock.calls).toEqual([[1]]);

    let finishRead!: (bytes: Uint8Array<ArrayBuffer>) => void;
    const read = vi.spyOn(readerStorage, 'getDocumentBytes').mockImplementation(() => new Promise((resolve) => {
      finishRead = resolve;
    }));
    fireEvent.click(screen.getByRole('tab', { name: 'Mobile 1.pdf' }));
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Close Mobile 1.pdf' }));
    await act(async () => finishRead(new Uint8Array([1])));
    expect(pdf.load.mock.calls).toEqual([[1], [2]]);
    expect(screen.queryByRole('navigation', { name: 'Open documents' })).toBeNull();
    expect(screen.getByRole('main', { name: 'PDF pages' })).toBeVisible();
  });

  it('toggles open drawers from the bottom bar and dismisses them from the backdrop', async () => {
    const { shell } = await openReader();
    const bar = within(await screen.findByRole('navigation', { name: 'Mobile reading controls' }));
    const outline = bar.getByRole('button', { name: 'Outline' });
    const notes = bar.getByRole('button', { name: 'Notes' });

    fireEvent.click(outline);
    expect(outline).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('complementary', { name: 'Document navigation' })).toBeVisible();
    expect(shell.querySelector('.drawer-backdrop')).toBeInTheDocument();

    fireEvent.click(outline);
    expect(outline).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Document navigation' })).toBeNull();
    expect(shell.querySelector('.drawer-backdrop')).toBeNull();

    fireEvent.click(notes);
    expect(notes).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('complementary', { name: 'Reader inspector' })).toBeVisible();
    fireEvent.click(notes);
    expect(notes).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();

    fireEvent.click(notes);
    fireEvent.click(shell.querySelector('.drawer-backdrop')!);
    expect(notes).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();
  });

  it('keeps the mobile annotation sheet open during keyboard resize and closes the compact tool menu on pointer click', async () => {
    const docId = await sha256(new Uint8Array([1]));
    await annotationStorage.save({
      id: 'sticky-resize', documentId: docId, pageNumber: 1, kind: 'note', color: 'amber',
      rects: [{ x: .25, y: .25, width: 0, height: 0 }], quote: '', comment: 'Initial',
      createdAt: 1, updatedAt: 1,
    });
    const { shell } = await openReader();

    fireEvent.click(await screen.findByRole('button', { name: 'Edit sticky note' }));
    const popover = screen.getByRole('region', { name: 'Annotation actions' });
    const textbox = within(popover).getByRole('textbox', { name: 'Comment on sticky note' });
    expect(textbox).toHaveFocus();
    fireEvent(window, new Event('resize'));
    expect(popover).toBeInTheDocument();
    fireEvent.click(within(popover).getByRole('button', { name: 'Close annotation popover' }));

    fireEvent.click(screen.getByRole('button', { name: 'Annotation tools' }));
    const menu = shell.querySelector<HTMLElement>('.compact-annotation-tools-panel')!;
    const areaBtn = within(menu).getByRole('button', { name: 'Draw area annotation' });
    await waitFor(() => expect(areaBtn).toBeEnabled());
    fireEvent.click(areaBtn, { detail: 1 });
    expect(shell.querySelector('.compact-annotation-tools-panel')).toBeNull();
    expect(screen.getByRole('button', { name: 'Done (Esc)' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done (Esc)' }));
  });

  it('auto-closes narrow drawers after jumping from search results, notes, vocabulary, and bilingual paragraphs', async () => {
    const docId = await sha256(new Uint8Array([1]));
    await annotationStorage.save({
      id: 'note-jump', documentId: docId, pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [{ x: .1, y: .1, width: .2, height: .05 }], quote: 'architecture', comment: 'check',
      createdAt: 1, updatedAt: 1,
    });
    await vocabStorage.save({
      id: 'vocab-jump', word: 'architecture', normalized: 'architecture', lemma: 'architecture', summaryZh: '架构',
      documentId: docId, documentName: 'Mobile 1.pdf', pageNumber: 1,
      rects: [{ x: .1, y: .1, width: .2, height: .05 }], createdAt: 1, updatedAt: 1,
    });
    await openReader();
    const bar = within(await screen.findByRole('navigation', { name: 'Mobile reading controls' }));

    fireEvent.click(bar.getByRole('button', { name: 'Outline' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search this PDF' }), { target: { value: 'architecture' } });
    const matchButtons = await screen.findAllByRole('button', { name: /architecture/i });
    fireEvent.click(matchButtons[0]);
    expect(screen.queryByRole('complementary', { name: 'Document navigation' })).toBeNull();

    fireEvent.click(bar.getByRole('button', { name: 'Notes' }));
    fireEvent.click(await screen.findByRole('button', { name: /Jump to highlight on page 1/i }));
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();

    fireEvent.click(bar.getByRole('button', { name: 'Vocabulary' }));
    const vocabInspector = screen.getByRole('complementary', { name: 'Reader inspector' });
    fireEvent.click(await within(vocabInspector).findByRole('button', { name: /Page 1/i }));
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();

    fireEvent.click(bar.getByRole('button', { name: 'Translate' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Page Bilingual' }));
    const paragraphButton = await screen.findByRole('button', { name: /The architecture is robust\./i });
    fireEvent.click(paragraphButton);
    expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).toBeNull();
  });

  it('defaults new mobile sessions to fit-width, scrolls the toolbar without overlays, and yields area drawing to two-finger gestures', async () => {
    const db = await getDatabase();
    await db.clear('settings');
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });

    const { page, shell } = await openReader();
    fireEvent.click(screen.getByRole('button', { name: 'View options' }));
    const viewMenu = shell.querySelector<HTMLElement>('.compact-view-controls-panel')!;
    expect(within(viewMenu).getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(viewMenu).getByRole('button', { name: 'Close document' })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.getByRole('navigation', { name: 'Mobile reading controls' })).toBeVisible();
    const header = shell.querySelector<HTMLElement>('.top-bar')!;
    const track = header.querySelector<HTMLElement>('.top-bar-scroll-wrap > .top-bar-scroll')!;
    expect(header.querySelector('.top-bar-scroll-btn')).toBeNull();
    expect(header.querySelector('.top-bar-pin-left')).toHaveClass('mobile-reader-redundant');
    expect(header.querySelector('.top-bar-pin-right')).toHaveClass('mobile-reader-redundant');
    expect(track.querySelector('.mobile-reader-redundant')).toBeNull();
    Object.defineProperty(track, 'scrollWidth', { value: 680 });
    expect(fireEvent.wheel(header, { deltaY: 64 })).toBe(false);
    expect(track.scrollLeft).toBe(64);
    track.scrollLeft = track.scrollWidth - track.clientWidth;
    fireEvent.scroll(track);
    expect(track).toHaveAttribute('data-overflow-left', 'true');
    expect(track).toHaveAttribute('data-overflow-right', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Annotation tools' }));
    const toolMenu = shell.querySelector<HTMLElement>('.compact-annotation-tools-panel')!;
    const areaBtn = within(toolMenu).getByRole('button', { name: 'Draw area annotation' });
    await waitFor(() => expect(areaBtn).toBeEnabled());
    fireEvent.click(areaBtn, { detail: 1 });

    const placement = page.querySelector<HTMLElement>('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(new DOMRect(8, 56, 374, 498));
    fireEvent.pointerDown(placement, { pointerId: 1, button: 0, clientX: 50, clientY: 120 });
    fireEvent.pointerMove(placement, { pointerId: 1, button: 0, clientX: 140, clientY: 180 });
    expect(placement.querySelector('.annotation-preview')).toBeInTheDocument();

    // Second finger cancels single-finger area drag so pinch zoom can proceed.
    fireEvent.pointerDown(placement, { pointerId: 2, button: 0, clientX: 220, clientY: 200 });
    expect(placement.querySelector('.annotation-preview')).toBeNull();
    fireEvent.pointerUp(placement, { pointerId: 1, button: 0, clientX: 140, clientY: 180 });
    fireEvent.pointerUp(placement, { pointerId: 2, button: 0, clientX: 220, clientY: 200 });

    fireEvent.click(screen.getByRole('button', { name: 'View options' }));
    fireEvent.click(within(shell.querySelector<HTMLElement>('.compact-view-controls-panel')!).getByRole('button', { name: 'Close document' }));
    expect(screen.queryByRole('main', { name: 'PDF pages' })).toBeNull();
  });
});
