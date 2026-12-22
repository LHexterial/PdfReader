// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { resetScrollActivity } from '../src/components/viewer/scrollActivity';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { createSamplePdf } from './fixtures/samplePdf';
import { annotationStorage, bookmarkStorage, getDatabase, readerStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import { createAnnotationStore } from '../src/store/useAnnotationStore';
import type { AnnotationRecord } from '../src/types';
import { normalizeSelectionRect } from '../src/utils/selection';
import { sha256 } from '../src/utils/sha256';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { runMenuAction, switchLanguage, openFixtureDocument } from './shellHelpers';

const mocks = vi.hoisted(() => ({
  rasterize: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
  pronounce: vi.fn(async () => undefined),
  crop: vi.fn(async () => 'data:image/png;base64,crop'),
  getTextContent: vi.fn(async () => ({ items: [] })),
}));

vi.mock('../src/utils/speech', () => ({ pronounce: mocks.pronounce }));
vi.mock('../src/core/pdf/cropAreaImage', () => ({ cropPdfAreaToDataUrl: mocks.crop }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => null,
      getPage: async (pageNumber: number) => ({
        rotate: pageNumber === 2 ? 90 : 0,
        getViewport: ({ scale = 1, rotation = pageNumber === 2 ? 90 : 0 }) => ({
          width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1,
        }),
        render: mocks.rasterize,
        getTextContent: mocks.getTextContent,
        streamTextContent: () => new ReadableStream(),
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    container: HTMLElement;

    constructor({ container, viewport }: { container: HTMLElement; viewport: { rotation: number } }) {
      this.container = container;
      container.dataset.mainRotation = String(viewport.rotation);
    }

    async render() {
      const span = document.createElement('span');
      span.textContent = 'An architecture guides the reader.';
      this.container.append(span);
    }

    cancel() {}
  },
}));

class PageObserver {
  static instance: PageObserver;
  constructor(private notify: IntersectionObserverCallback) { PageObserver.instance = this; }
  observe() {}
  disconnect() {}
  show(...pages: Element[]) {
    this.notify(pages.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
      this as unknown as IntersectionObserver);
  }
}

beforeEach(async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', PageObserver);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(760);
  HTMLElement.prototype.scrollTo = vi.fn();
  window.localStorage.clear();
  mocks.rasterize.mockClear();
  mocks.pronounce.mockClear();
  mocks.crop.mockClear();
  mocks.getTextContent.mockReset();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('annotations'), db.clear('bookmarks'), db.clear('vocab'), db.clear('translationCache')]);
  await Promise.all([
    translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false }),
    readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'manual' }),
  ]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  await settleReaderStorage();
  resetScrollActivity();
  pageRenderCache.clearAll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openEdition() {
  const { container } = render(<App />);
  await openFixtureDocument();
  const viewer = await screen.findByRole('main', { name: 'PDF pages' });
  const pages = Array.from(container.querySelectorAll<HTMLElement>('.pdf-page'));
  act(() => PageObserver.instance.show(...pages));
  const bounds = new DOMRect(40, 70, 600, 800);
  for (const page of pages) {
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(bounds);
    await waitFor(() => expect(page.querySelector('.textLayer span')).toBeInTheDocument());
  }
  await waitFor(() => expect(screen.getByRole('button', { name: 'Draw area annotation' })).toBeEnabled());
  const [meta] = await readerStorage.listDocuments();
  const inspector = await screen.findByRole('complementary', { name: 'Reader inspector' });
  return { pages, bounds, viewer, meta, inspector };
}

function wordRange(page: HTMLElement) {
  const span = page.querySelector('.textLayer span')!;
  const range = document.createRange();
  const text = span.firstChild!;
  range.setStart(text, 3);
  range.setEnd(text, 15);
  const box = new DOMRect(148, 570, 84, 24);
  Object.assign(range, { getClientRects: () => [box] });
  return { span, range, box };
}

async function selectWord(page: HTMLElement) {
  const { span, range, box } = wordRange(page);
  fireEvent.pointerDown(span);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent.pointerUp(span);
  const popover = await screen.findByRole('region', { name: 'Selected text translation' });
  await within(popover).findByText('架构；建筑学');
  return { popover, selection, box };
}

describe('Phase 3 reading workflow', () => {
  it('renders Chinese storage and search failures in the reading workspace', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'zh-CN' });
    vi.spyOn(annotationStorage, 'list').mockRejectedValueOnce(new Error('Notes store unavailable'));
    vi.spyOn(bookmarkStorage, 'save').mockRejectedValueOnce(new Error('Bookmark write failed'));
    vi.spyOn(vocabStorage, 'list').mockRejectedValueOnce(new Error('Vocabulary store unavailable'));
    mocks.getTextContent.mockRejectedValue(new Error('Text extraction failed'));
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: '初次使用' });
    await openFixtureDocument();
    const viewer = await screen.findByRole('main', { name: 'PDF 页面' });
    expect(within(viewer).getByLabelText('第 1 页')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('tab', { name: '笔记' }));
    const notes = screen.getByRole('tabpanel', { name: '笔记' });
    expect(await within(notes).findByText('无法加载批注')).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: '生词' }));
    expect(await screen.findByText('无法加载生词本')).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: '书签' }));
    fireEvent.click(screen.getByRole('button', { name: '收藏第 1 页' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('无法保存书签');

    runMenuAction('文档内搜索');
    const search = screen.getByRole('searchbox', { name: '搜索当前 PDF' });
    fireEvent.change(search, { target: { value: 'architecture' } });
    fireEvent.submit(search.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('读取文档文本失败，请重试');
  });

  it('renders the Chinese annotation and vocabulary save failures', async () => {
    const { pages, viewer, meta } = await openEdition();
    vi.spyOn(annotationStorage, 'save').mockRejectedValueOnce(new Error('Annotation write failed'));
    vi.spyOn(vocabStorage, 'save').mockRejectedValueOnce(new Error('Vocabulary write failed'));
    await switchLanguage('中文');
    fireEvent.pointerDown(viewer);

    const { span, range } = wordRange(pages[0]);
    fireEvent.pointerDown(span);
    window.getSelection()!.addRange(range);
    fireEvent.pointerUp(span);
    const popover = await screen.findByRole('region', { name: '划词翻译浮窗' });
    await within(popover).findByText('架构；建筑学');
    fireEvent.click(within(popover).getByRole('button', { name: '收藏生词' }));
    expect(await within(popover).findByText('无法保存生词本更改')).toBeVisible();

    expect(fireEvent.keyDown(viewer, { key: '1' })).toBe(false);
    expect(await screen.findByText('无法保存批注更改')).toBeVisible();
    expect(await annotationStorage.list(meta.id)).toEqual([]);
  });

  it('creates annotations and a bookmarked word from native selection, jumps to both, and keeps the canvases stable', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'manual',
      ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, marginNotes: 'off' } } });
    const { pages, bounds, viewer, meta, inspector } = await openEdition();
    const page = pages[1];
    const canvas = page.querySelector('canvas');
    const initialRenders = mocks.rasterize.mock.calls.length;
    const { popover, selection, box } = await selectWord(page);
    const tools = within(popover);
    const rect = normalizeSelectionRect(box, bounds, 90);

    for (const color of ['Amber', 'Mint', 'Sky', 'Rose', 'Violet']) {
      expect(tools.getByRole('button', { name: `Highlight ${color}` })).toBeEnabled();
    }
    expect(tools.getByRole('button', { name: 'Pin translation to inspector' })).toBeEnabled();
    fireEvent.click(tools.getByRole('button', { name: 'Save word' }));
    expect(await tools.findByRole('button', { name: 'Remove saved word' })).toHaveAttribute('aria-pressed', 'true');
    expect(selection.toString()).toBe('architecture');
    expect(await vocabStorage.list()).toEqual([expect.objectContaining({
      normalized: 'architecture', documentId: meta.id, pageNumber: 2, rects: [rect],
      summaryZh: '架构；建筑学', contextSentence: 'An architecture guides the reader.',
    })]);
    const highlight = tools.getByRole('button', { name: 'Highlight Mint' });
    await waitFor(() => expect(highlight).toBeEnabled());
    fireEvent.click(highlight);
    await waitFor(() => expect(popover).not.toBeInTheDocument());
    expect(await annotationStorage.list(meta.id)).toEqual([expect.objectContaining({
      kind: 'highlight', color: 'mint', quote: 'architecture', pageNumber: 2, rects: [rect],
    })]);
    const mark = page.querySelector<HTMLElement>('.mark-highlight')!;
    for (const [key, expected] of [['left', 18], ['top', 62.5], ['width', 14], ['height', 3]] as const) {
      expect(parseFloat(mark.style[key])).toBeCloseTo(expected, 10);
    }
    expect(page.querySelector('.annotation-placement')).not.toBeInTheDocument();

    const next = await selectWord(page);
    fireEvent.click(within(next.popover).getByRole('button', { name: 'Add note to selection' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true'));
    const editor = within(inspector).getAllByRole('textbox', { name: 'Comment on highlight' })
      .find((element) => element === document.activeElement);
    expect(editor).toBeDefined();
    fireEvent.change(editor!, { target: { value: 'A key idea' } });
    await waitFor(() => expect(page.querySelector('.annotation-marker')).toBeInTheDocument());
    const filter = within(inspector).getByRole('searchbox', { name: 'Search notes' });
    fireEvent.change(filter, { target: { value: 'key idea' } });
    expect(within(inspector).getAllByRole('textbox', { name: 'Comment on highlight' })).toHaveLength(1);
    fireEvent.click(within(inspector).getByRole('button', { name: 'Jump to highlight on page 2' }));
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
    expect(page.querySelector('.annotation-layer .overlay-pulse')).toBeInTheDocument();
    expect(viewer.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth', top: 292 }));
    fireEvent.click(within(inspector).getByRole('button', { name: 'Delete highlight' }));
    await waitFor(() => expect(page.querySelector('.annotation-marker')).not.toBeInTheDocument());
    expect(await annotationStorage.list(meta.id)).toHaveLength(1);
    fireEvent.change(filter, { target: { value: '' } });
    fireEvent.click(within(inspector).getByRole('button', { name: 'Filter notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rose' }));
    expect(within(inspector).getByText('No notes match these filters.')).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Vocabulary' }));
    const gloss = within(inspector).getByRole('checkbox', { name: 'Inline word gloss' });
    fireEvent.click(gloss);
    expect(page.querySelector('.gloss-chip')).toHaveTextContent('架构；建筑学');
    expect(pages[0].querySelector('.gloss-chip')).not.toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'Pronounce architecture' }));
    expect(mocks.pronounce).toHaveBeenCalledWith('architecture', undefined);
    fireEvent.click(gloss);
    expect(page.querySelector('.gloss-chip')).not.toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'Page 2' }));
    expect(page.querySelector('.gloss-layer .overlay-pulse')).toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'Delete architecture' }));
    await waitFor(async () => expect(await vocabStorage.list()).toEqual([]));

    fireEvent.click(screen.getByRole('button', { name: 'Hide inspector' }));
    const pinned = await selectWord(page);
    fireEvent.click(within(pinned.popover).getByRole('button', { name: 'Pin translation to inspector' }));
    const lookup = await screen.findByRole('textbox', { name: 'Look up or translate' });
    await waitFor(() => expect(lookup).toHaveFocus());

    expect(mocks.rasterize).toHaveBeenCalledTimes(initialRenders);
    expect(page.querySelector('canvas')).toBe(canvas);
  });

  it('captures rotated area drags and point notes, previews the area, and exits placement with Escape', async () => {
    const { pages, bounds, meta, inspector } = await openEdition();
    const page = pages[1];
    const initialRenders = mocks.rasterize.mock.calls.length;
    const boxTool = screen.getByRole('button', { name: 'Draw area annotation' });
    const noteTool = screen.getByRole('button', { name: 'Place sticky note' });
    const selectTool = screen.getByRole('button', { name: 'Select text' });
    fireEvent.click(boxTool);
    let placement = page.querySelector('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(bounds);
    fireEvent.pointerDown(placement, { button: 0, clientX: 330, clientY: 405, pointerId: 1 });
    fireEvent.pointerMove(placement, { clientX: 170, clientY: 290, pointerId: 1 });
    expect(placement.querySelector('.annotation-preview')).toHaveStyle({ width: '160px', height: '115px' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(selectTool).toHaveAttribute('aria-pressed', 'true');
    expect(placement).not.toBeInTheDocument();
    expect(await annotationStorage.list(meta.id)).toEqual([]);

    fireEvent.click(boxTool);
    placement = page.querySelector('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(bounds);
    fireEvent.pointerDown(placement, { button: 0, clientX: 330, clientY: 405, pointerId: 1 });
    fireEvent.pointerUp(placement, { button: 0, clientX: 170, clientY: 290, pointerId: 1 });
    expect(await within(inspector).findByRole('textbox', { name: 'Comment on area' })).toHaveFocus();
    expect(selectTool).toHaveAttribute('aria-pressed', 'true');
    const area = new DOMRect(170, 290, 160, 115);
    const [storedArea] = await annotationStorage.list(meta.id);
    expect(storedArea).toMatchObject({ rects: [normalizeSelectionRect(area, bounds, 90)], kind: 'area', pageNumber: 2 });

    fireEvent.click(noteTool);
    placement = page.querySelector('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(bounds);
    fireEvent.pointerDown(placement, { button: 0, clientX: 360, clientY: 500, pointerId: 2 });
    fireEvent.pointerUp(placement, { button: 0, clientX: 360, clientY: 500, pointerId: 2 });
    expect(await within(inspector).findByRole('textbox', { name: 'Comment on sticky note' })).toHaveFocus();
    const stored = await annotationStorage.list(meta.id);
    expect(stored.find(({ kind }) => kind === 'note')).toMatchObject({
      rects: [normalizeSelectionRect(new DOMRect(360, 500, 0, 0), bounds, 90)], pageNumber: 2,
    });
    expect(page.querySelector('.annotation-placement')).not.toBeInTheDocument();
    fireEvent.click(page.querySelector('.annotation-marker')!);
    const popover = screen.getByRole('region', { name: 'Annotation actions' });
    expect(within(popover).getByRole('textbox', { name: 'Comment on sticky note' })).toHaveFocus();
    fireEvent.click(within(popover).getByRole('button', { name: 'Open in notes panel' }));
    expect(within(inspector).getByRole('textbox', { name: 'Comment on sticky note' })).toHaveFocus();
    expect(popover).not.toBeInTheDocument();
    expect(mocks.rasterize).toHaveBeenCalledTimes(initialRenders);
  });

  it('exports freshly edited notes and limits vocabulary downloads to the active scope and search', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'manual',
      ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, marginNotes: 'off' } } });
    const payloads: Blob[] = [];
    const downloadNames: string[] = [];
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(blob: Blob) {
        payloads.push(blob);
        return `blob:saved-${payloads.length}`;
      }
      static revokeObjectURL() {}
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadNames.push(this.download);
    });
    await vocabStorage.save({
      id: 'outside', word: 'sequence', normalized: 'sequence', summaryZh: '序列',
      documentName: 'Another PDF.pdf', documentId: 'other', pageNumber: 5, createdAt: 1, updatedAt: 1,
    });
    const { pages, inspector } = await openEdition();
    const text = (blob: Blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });

    const { popover } = await selectWord(pages[0]);
    fireEvent.click(within(popover).getByRole('button', { name: 'Save word' }));
    await within(popover).findByRole('button', { name: 'Remove saved word' });
    fireEvent.click(within(popover).getByRole('button', { name: 'Add note to selection' }));
    const editor = await within(inspector).findByRole('textbox', { name: 'Comment on highlight' });
    fireEvent.change(editor, { target: { value: 'Latest note from the reader.' } });
    fireEvent.click(within(inspector).getByRole('button', { name: 'Export notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    await waitFor(() => expect(downloadNames[0]).toMatch(/-notes\.md$/));
    expect(await text(payloads[0])).toContain('Latest note from the reader.');

    fireEvent.click(within(inspector).getByRole('tab', { name: 'Vocabulary' }));
    expect(within(inspector).queryByRole('heading', { name: 'sequence' })).not.toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'All words' }));
    expect(within(inspector).getByText('Another PDF.pdf · p. 5')).toBeVisible();
    const search = within(inspector).getByRole('searchbox', { name: 'Search vocabulary' });
    fireEvent.change(search, { target: { value: '序列' } });
    expect(within(inspector).queryByRole('heading', { name: 'architecture' })).not.toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'Export vocabulary' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Export vocabulary' })).getByRole('button', { name: 'Anki TSV' }));
    expect(downloadNames[1]).toBe('lexipdf-vocabulary.tsv');
    expect(await text(payloads[1])).toContain('sequence\t序列<br>Another PDF.pdf · p. 5\tLexiPDF');
    expect(await text(payloads[1])).not.toContain('architecture');
  });
});

describe('Configurable zoom step', () => {
  it.each([5, 10, 3])('persists a %s percent step and uses it for buttons, shortcuts, and Ctrl+Wheel', async (step) => {
    const { viewer } = await openEdition();
    const zoom = screen.getByRole('button', { name: 'Zoom menu' });
    const expectZoom = (percent: number) => expect(zoom).toHaveTextContent(`${percent}%`);
    expectZoom(100);
    fireEvent.click(zoom);
    const setting = within(screen.getByRole('group', { name: 'Zoom step' }));
    const custom = setting.getByRole('spinbutton', { name: 'Custom zoom step' });
    expect(setting.getByRole('button', { name: '2%' })).toHaveAttribute('aria-pressed', 'true');
    expect(custom).toHaveValue(2);

    if (step === 3) {
      fireEvent.change(custom, { target: { value: '3' } });
      fireEvent.click(setting.getByRole('button', { name: 'Apply zoom step' }));
      expect(setting.queryByRole('button', { pressed: true })).not.toBeInTheDocument();
    } else {
      const preset = setting.getByRole('button', { name: `${step}%` });
      fireEvent.click(preset);
      expect(preset).toHaveAttribute('aria-pressed', 'true');
    }
    expect(custom).toHaveValue(step);
    expect(zoom).toHaveAttribute('aria-expanded', 'true');
    expectZoom(100);
    fireEvent.click(zoom);

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expectZoom(100 + step);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expectZoom(100);

    fireEvent.keyDown(viewer, { key: '-', ctrlKey: true });
    expectZoom(100 - step);
    fireEvent.keyDown(viewer, { key: '=', ctrlKey: true });
    expectZoom(100);

    expect(fireEvent.wheel(viewer, { ctrlKey: true, deltaY: -40 })).toBe(false);
    fireEvent.keyUp(window, { key: 'Control' });
    expectZoom(100 + step);
    expect(fireEvent.wheel(viewer, { ctrlKey: true, deltaY: 120 })).toBe(false);
    fireEvent.keyUp(window, { key: 'Control' });
    expectZoom(100);

    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ zoomStepPercent: step }));
  });
});

describe('Phase 4 keyboard and vocabulary workflow', () => {
  it('navigates and zooms with the reader keys, toggles gloss, and keeps shortcuts out of search fields', async () => {
    const { viewer } = await openEdition();
    const page = screen.getByRole('textbox', { name: 'Page number' });
    const gloss = screen.getByRole('button', { name: 'Inline word gloss' });
    const zoom = screen.getByRole('button', { name: 'Zoom menu' });
    const press = (key: string, modifiers?: KeyboardEventInit) => fireEvent.keyDown(viewer, { key, ...modifiers });
    press('[');
    expect(page).toHaveValue('1');
    press(']');
    press(']');
    expect(page).toHaveValue('2');
    press('[');
    expect(page).toHaveValue('1');
    press('+', { shiftKey: true });
    expect(zoom).toHaveTextContent('102%');
    press('=');
    expect(zoom).toHaveTextContent('104%');
    press('-');
    expect(zoom).toHaveTextContent('102%');
    press('0');
    expect(zoom).toHaveTextContent('100%');
    press('g');
    expect(gloss).toHaveAttribute('aria-pressed', 'true');
    press('F', { metaKey: true });
    const search = await screen.findByRole('searchbox', { name: 'Search this PDF' });
    await waitFor(() => expect(search).toHaveFocus());
    fireEvent.keyDown(search, { key: 'g' });
    fireEvent.keyDown(search, { key: ']' });
    expect(gloss).toHaveAttribute('aria-pressed', 'true');
    expect(page).toHaveValue('1');
    search.blur();
    press('g');
    expect(gloss).toHaveAttribute('aria-pressed', 'false');

    const picker = screen.getByLabelText('Select a PDF');
    const open = vi.spyOn(picker, 'click').mockImplementation(() => {});
    press('o', { ctrlKey: true });
    expect(open).toHaveBeenCalledOnce();
  });

  it('quick-highlights with all five keys only when the open popover matches the live selection', async () => {
    vi.spyOn(readerStorage, 'readPreferences').mockResolvedValue({
      ...DEFAULT_PREFERENCES, fitMode: 'manual', viewMode: 'double',
    });
    const { pages, meta, viewer } = await openEdition();
    expect(fireEvent.keyDown(viewer, { key: '1' })).toBe(true);
    const { popover, selection } = await selectWord(pages[0]);
    selection.removeAllRanges();
    expect(fireEvent.keyDown(viewer, { key: '1' })).toBe(true);
    selection.addRange(wordRange(pages[1]).range);
    expect(fireEvent.keyDown(viewer, { key: '1' })).toBe(true);
    expect(popover).toBeVisible();
    expect(await annotationStorage.list(meta.id)).toEqual([]);
    fireEvent.keyDown(viewer, { key: 'Escape' });
    expect(popover).not.toBeInTheDocument();

    for (const key of ['1', '2', '3', '4', '5']) {
      const { popover } = await selectWord(pages[0]);
      expect(fireEvent.keyDown(viewer, { key })).toBe(false);
      await waitFor(() => expect(popover).not.toBeInTheDocument());
    }
    expect((await annotationStorage.list(meta.id)).map(({ color }) => color).sort())
      .toEqual(['amber', 'mint', 'rose', 'sky', 'violet']);
  });

  it('quick-highlights all five colors from live PDF text with auto-popup disabled', async () => {
    await translationStorage.writeSettings({
      ...defaultTranslationSettings, enableOnlineFallback: false, autoPopupOnSelect: false,
    });
    const { pages, meta, viewer } = await openEdition();
    for (const [index, color] of ['amber', 'mint', 'sky', 'rose', 'violet'].entries()) {
      const { span, range } = wordRange(pages[0]);
      fireEvent.pointerDown(span);
      const selection = window.getSelection()!;
      selection.addRange(range);
      fireEvent.pointerUp(span);
      expect(await screen.findByText('架构；建筑学', { selector: '.translation-summary' })).toBeVisible();
      expect(screen.queryByRole('region', { name: 'Selected text translation' })).toBeNull();

      expect(fireEvent.keyDown(viewer, { key: String(index + 1) })).toBe(false);
      await waitFor(() => expect(selection.isCollapsed).toBe(true));
      expect(pages[0].querySelector(`.mark-highlight[data-color="${color}"]`)).toBeInTheDocument();
    }
    const saved = await annotationStorage.list(meta.id);
    expect(saved).toHaveLength(5);
    expect(saved.map(({ color }) => color).sort()).toEqual(['amber', 'mint', 'rose', 'sky', 'violet']);
    expect(saved.every(({ quote, kind }) => quote === 'architecture' && kind === 'highlight')).toBe(true);
  });

  async function addSource(name: string, bytes: Uint8Array<ArrayBuffer>, cached: boolean) {
    const id = await sha256(bytes);
    const meta = { id, name, size: bytes.byteLength, numPages: 2, lastPage: 1, lastOpenedAt: 1 };
    if (cached) await readerStorage.saveDocument(meta, bytes);
    else await (await getDatabase()).put('documents', meta);
    await vocabStorage.save({
      id, word: name.split('.')[0], normalized: '', summaryZh: '信号',
      documentName: name, documentId: id, pageNumber: 2,
      rects: [{ x: .2, y: .55, width: .1, height: .02 }], createdAt: 1, updatedAt: 1,
    });
    return id;
  }

  it('opens a cached source directly to its saved page and pulses the word with gloss turned off', async () => {
    await addSource('Signal.pdf', Uint8Array.of(1), true);
    await addSource('Archive.pdf', Uint8Array.of(2), false);
    const { inspector } = await openEdition();
    fireEvent.click(within(inspector).getByRole('tab', { name: 'Vocabulary' }));
    expect(within(inspector).queryByText('Signal.pdf · p. 2')).not.toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole('button', { name: 'All words' }));
    expect(await within(inspector).findByText('Archive.pdf · p. 2')).toBeVisible();
    expect(within(inspector).queryByRole('button', { name: /Archive.pdf/ })).not.toBeInTheDocument();
    fireEvent.click(await within(inspector).findByRole('button', { name: 'Signal.pdf · p. 2' }));
    await screen.findByRole('button', { name: 'Page 2' });
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
    const card = screen.getByRole('heading', { name: 'Signal' }).closest('li');
    expect(card).toHaveAttribute('data-focused', 'true');
    const page = document.querySelector('.pdf-page[data-page-number="2"]')!;
    expect(page.querySelector('.gloss-layer .overlay-pulse')).toBeInTheDocument();
    expect(page.querySelector('.gloss-layer .gloss-chip')).not.toBeInTheDocument();
  });

  it('stays in the current PDF when a previously cached source can no longer be opened', async () => {
    const id = await addSource('Signal.pdf', Uint8Array.of(1), true);
    const { inspector } = await openEdition();
    fireEvent.click(within(inspector).getByRole('tab', { name: 'Vocabulary' }));
    fireEvent.click(within(inspector).getByRole('button', { name: 'All words' }));
    const jump = await within(inspector).findByRole('button', { name: 'Signal.pdf · p. 2' });
    await (await getDatabase()).delete('documentBlobs', id);
    fireEvent.click(jump);
    expect(await screen.findByRole('alert')).toHaveTextContent('This PDF needs its original file');
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
    expect(inspector.querySelector('[data-focused="true"]')).not.toBeInTheDocument();
    expect(within(inspector).getByText('Signal.pdf · p. 2').tagName).toBe('P');
  });
});

describe('Inline annotation popover', () => {
  const anchor = new DOMRect(148, 570, 84, 24);

  async function seedAnnotations(...notes: (Partial<AnnotationRecord> & { id: string })[]) {
    const documentId = await sha256(await createSamplePdf());
    await annotationStorage.saveMany(notes.map((note) => ({
      documentId, pageNumber: 1, kind: 'highlight', color: 'amber', quote: 'architecture', comment: '',
      rects: [{ x: .18, y: .625, width: .14, height: .03 }], createdAt: 1, updatedAt: 1, ...note,
    })));
    return documentId;
  }

  function hit(page: HTMLElement, x = 160, y = 580) {
    const text = page.querySelector('.textLayer span')!;
    const pointer = { button: 0, clientX: x, clientY: y, pointerId: 1 };
    fireEvent.pointerDown(text, pointer);
    fireEvent.pointerUp(text, pointer);
    fireEvent.click(text, { detail: 1 });
  }

  const popover = () => screen.getByRole('region', { name: 'Annotation actions' });
  const queryPopover = () => screen.queryByRole('region', { name: 'Annotation actions' });

  it('opens on a clean page click and preserves drag, word, and keyboard text selections', async () => {
    await seedAnnotations({ id: 'highlight', comment: 'Existing comment' });
    const { pages } = await openEdition();
    const [page] = pages;
    const { span, range } = wordRange(page);
    const pointer = { button: 0, clientX: 160, clientY: 580, pointerId: 1 };
    const selection = window.getSelection()!;

    hit(page);
    expect(popover()).toHaveTextContent('architecture');
    expect(popover()).toHaveAttribute('data-placement');

    selection.addRange(range);
    fireEvent.keyDown(span, { key: 'ArrowRight', shiftKey: true });
    await screen.findByRole('region', { name: 'Selected text translation' });
    expect(queryPopover()).not.toBeInTheDocument();

    fireEvent.click(within(page).getByRole('button', { name: 'Edit annotation comment' }));
    expect(within(popover()).getByRole('textbox', { name: 'Comment on highlight' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Selected text translation' })).not.toBeInTheDocument();

    selection.removeAllRanges();
    fireEvent.pointerDown(span, pointer);
    fireEvent.pointerUp(span, { ...pointer, clientX: 200 });
    expect(queryPopover()).not.toBeInTheDocument();

    // Native dragging extends the DOM range. A native double-click can also leave a range at the same coordinates.
    for (const clientX of [200, pointer.clientX]) {
      selection.removeAllRanges();
      fireEvent.pointerDown(span, pointer);
      selection.addRange(range);
      fireEvent.pointerUp(span, { ...pointer, clientX });
      expect(queryPopover()).not.toBeInTheDocument();
      expect(selection.toString()).toBe('architecture');
      await screen.findByRole('region', { name: 'Selected text translation' });
    }
  });

  it('uses padded, rotated bounds, preferring the smallest total area and latest creation time', async () => {
    const bounds = new DOMRect(40, 70, 600, 800);
    const rects = [new DOMRect(160, 580, 30, 2), new DOMRect(210, 590, 20, 2)]
      .map((rect) => normalizeSelectionRect(rect, bounds, 90));
    await seedAnnotations(
      { id: 'large', pageNumber: 2, quote: 'Large highlight', createdAt: 4, rects: [normalizeSelectionRect(anchor, bounds, 90)] },
      { id: 'older', pageNumber: 2, quote: 'Older underline', kind: 'underline', rects },
      { id: 'newer', pageNumber: 2, quote: 'Newer strikethrough', kind: 'strikethrough', rects, createdAt: 2 },
    );
    const { pages } = await openEdition();
    hit(pages[1], 170, 577);
    expect(popover()).toHaveTextContent('Newer strikethrough');
    // The horizontal position follows the union, even when only the first rect was clicked.
    expect(parseFloat(popover().style.left)).toBeCloseTo(195);
  });

  it('recolors from the toolbar and replays the change with Ctrl+Z and Ctrl+Shift+Z', async () => {
    await seedAnnotations({ id: 'highlight' });
    const { pages } = await openEdition();
    hit(pages[0]);
    const tools = within(popover());
    const color = tools.getByRole('button', { name: 'Mint' });
    const mark = () => pages[0].querySelector('.mark-highlight[data-annotation-id]');
    fireEvent.click(color);
    await waitFor(() => expect(mark()).toHaveAttribute('data-color', 'mint'));
    expect(color).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(color, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(mark()).toHaveAttribute('data-color', 'amber'));
    expect(tools.getByRole('button', { name: 'Amber' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(color, { key: 'Z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(color).toHaveAttribute('aria-pressed', 'true'));
    expect(await annotationStorage.get('highlight')).toMatchObject({ color: 'mint' });
  });

  it('saves one debounced comment edit, supports undo and redo from the editor, and hands off to Notes', async () => {
    await seedAnnotations({ id: 'highlight', comment: 'Original' });
    const { pages, inspector } = await openEdition();
    fireEvent.click(within(pages[0]).getByRole('button', { name: 'Edit annotation comment' }));
    const tools = within(popover());
    const editor = tools.getByRole('textbox', { name: 'Comment on highlight' });
    const update = vi.spyOn(annotationStorage, 'update');
    fireEvent.change(editor, { target: { value: 'Revised' } });
    fireEvent.change(editor, { target: { value: 'Revised comment' } });
    expect(update).not.toHaveBeenCalled();
    await waitFor(async () => expect(await annotationStorage.get('highlight')).toMatchObject({ comment: 'Revised comment' }));
    expect(update).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(editor).toHaveValue('Original'));
    fireEvent.keyDown(editor, { key: 'Z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(editor).toHaveValue('Revised comment'));

    fireEvent.change(editor, { target: { value: 'Undo before debounce' } });
    fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(editor).toHaveValue('Revised comment'));

    fireEvent.change(editor, { target: { value: 'Final comment' } });
    fireEvent.keyDown(editor, { key: 'Enter', metaKey: true });
    fireEvent.click(tools.getByRole('button', { name: 'Open in notes panel' }));
    expect(queryPopover()).not.toBeInTheDocument();
    const panelEditor = within(inspector).getByRole('textbox', { name: 'Comment on highlight' });
    expect(panelEditor).toHaveFocus();
    await waitFor(() => expect(panelEditor).toHaveValue('Final comment'));
  });

  it('copies the quote and restores a deleted annotation with its latest comment from the Undo toast', async () => {
    const clipboard = { writeText: vi.fn(async () => undefined) };
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    try {
      await seedAnnotations({ id: 'highlight' });
      const { pages } = await openEdition();
      hit(pages[0]);
      const tools = within(popover());
      fireEvent.click(tools.getByRole('button', { name: 'Copy quote' }));
      expect(await tools.findByText('Copied')).toBeVisible();
      expect(clipboard.writeText).toHaveBeenCalledWith('architecture');
      fireEvent.change(tools.getByRole('textbox', { name: 'Comment on highlight' }), { target: { value: 'Keep this' } });
      fireEvent.click(tools.getByRole('button', { name: 'Delete highlight' }));
      expect(queryPopover()).not.toBeInTheDocument();
      const message = await screen.findByText('Annotation deleted.');
      expect(pages[0].querySelector('.mark-highlight[data-annotation-id]')).not.toBeInTheDocument();
      expect(await annotationStorage.get('highlight')).toBeUndefined();
      fireEvent.click(within(message.closest<HTMLElement>('.history-toast-host')!).getByRole('button', { name: 'Undo' }));
      await waitFor(() => expect(pages[0].querySelector('.mark-highlight[data-annotation-id]')).toBeInTheDocument());
      expect(await annotationStorage.get('highlight')).toMatchObject({ comment: 'Keep this' });
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('recognizes an area and keeps inspector actions hidden in focus mode, with Escape flushing the comment', async () => {
    await seedAnnotations({ id: 'area', kind: 'area', quote: '' });
    const { pages, viewer, inspector } = await openEdition();
    hit(pages[0]);
    expect(within(popover()).queryByRole('button', { name: 'Copy quote' })).not.toBeInTheDocument();
    fireEvent.click(within(popover()).getByRole('button', { name: 'Recognize area with AI' }));
    expect(queryPopover()).not.toBeInTheDocument();
    expect(await within(inspector).findByRole('heading', { name: 'Area recognition · Page 1' })).toBeVisible();
    await waitFor(() => expect(mocks.crop).toHaveBeenCalledOnce());

    fireEvent.keyDown(viewer, { key: 'F', shiftKey: true });
    const shell = viewer.closest('.app-shell');
    expect(shell).toHaveAttribute('data-focus-mode', 'true');
    hit(pages[0]);
    const tools = within(popover());
    expect(tools.queryByRole('button', { name: 'Open in notes panel' })).not.toBeInTheDocument();
    expect(tools.queryByRole('button', { name: 'Recognize area with AI' })).not.toBeInTheDocument();
    const editor = tools.getByRole('textbox', { name: 'Comment on area' });
    act(() => editor.focus());
    fireEvent.change(editor, { target: { value: 'Saved in focus mode' } });
    expect(fireEvent.keyDown(editor, { key: 'Escape' })).toBe(false);
    expect(queryPopover()).not.toBeInTheDocument();
    expect(shell).toHaveAttribute('data-focus-mode', 'true');
    await waitFor(async () => expect(await annotationStorage.get('area')).toMatchObject({ comment: 'Saved in focus mode' }));
  });

  it('dismisses on outside interactions, layout changes, resize, and scrolling past the opening threshold', async () => {
    await seedAnnotations({ id: 'highlight' });
    const { pages, viewer } = await openEdition();
    const [page] = pages;
    hit(page);
    viewer.scrollTop = 32;
    fireEvent.scroll(viewer);
    expect(popover()).toBeVisible();
    viewer.scrollLeft = 1;
    fireEvent.scroll(viewer);
    expect(queryPopover()).not.toBeInTheDocument();

    hit(page);
    fireEvent.pointerDown(viewer, { button: 0 });
    expect(queryPopover()).not.toBeInTheDocument();
    hit(page);
    fireEvent.resize(window);
    expect(queryPopover()).not.toBeInTheDocument();
    hit(page);
    fireEvent.keyDown(viewer, { key: '+' });
    expect(queryPopover()).not.toBeInTheDocument();

    await waitFor(() => expect(page.querySelector('.textLayer span')).toBeInTheDocument());
    hit(page);
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(queryPopover()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(queryPopover()).not.toBeInTheDocument();
  });

  it('clears the store popover when its note disappears, the tool changes, or a different document opens', async () => {
    const documentId = await seedAnnotations({ id: 'first' }, { id: 'second' });
    const actions = createAnnotationStore();
    try {
      await actions.openDocument(documentId);
      actions.openPopover('first', 1, anchor);
      expect(actions.getSnapshot().activePopover?.id).toBe('first');
      actions.setTool('area');
      expect(actions.getSnapshot().activePopover).toBeUndefined();
      actions.setTool('select');

      actions.openPopover('first', 1, anchor);
      await annotationStorage.removeMany(['first']);
      await actions.reload();
      expect(actions.getSnapshot().activePopover).toBeUndefined();

      actions.openPopover('second', 1, anchor);
      await actions.openDocument('another-document');
      expect(actions.getSnapshot().activePopover).toBeUndefined();
      await actions.openDocument(documentId);
      actions.openPopover('second', 1, anchor);
      await actions.remove(actions.getSnapshot().annotations[0]);
      expect(actions.getSnapshot().activePopover).toBeUndefined();
    } finally {
      actions.dispose();
    }
  });
});
