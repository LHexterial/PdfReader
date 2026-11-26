// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { annotationStorage, getDatabase, readerStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { normalizeSelectionRect } from '../src/utils/selection';

const mocks = vi.hoisted(() => ({
  rasterize: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
  pronounce: vi.fn(async () => undefined),
}));

vi.mock('../src/utils/speech', () => ({ pronounce: mocks.pronounce }));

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
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  HTMLElement.prototype.scrollTo = vi.fn();
  window.localStorage.clear();
  mocks.rasterize.mockClear();
  mocks.pronounce.mockClear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('annotations'), db.clear('vocab'), db.clear('translationCache')]);
  await Promise.all([
    translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false }),
    readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'manual' }),
  ]);
});

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openEdition() {
  const { container } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Open sample' }));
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
  return { pages, bounds, viewer, meta, inspector: screen.getByRole('complementary', { name: 'Reader inspector' }) };
}

async function selectWord(page: HTMLElement) {
  const span = page.querySelector('.textLayer span')!;
  const range = document.createRange();
  const text = span.firstChild!;
  range.setStart(text, 3);
  range.setEnd(text, 15);
  const box = new DOMRect(148, 570, 84, 24);
  Object.assign(range, { getClientRects: () => [box] });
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
  it('creates annotations and a bookmarked word from native selection, jumps to both, and keeps the canvases stable', async () => {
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
    fireEvent.click(tools.getByRole('button', { name: 'Highlight Mint' }));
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
    expect(viewer.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth', top: 348 }));
    fireEvent.click(within(inspector).getByRole('button', { name: 'Delete highlight' }));
    await waitFor(() => expect(page.querySelector('.annotation-marker')).not.toBeInTheDocument());
    expect(await annotationStorage.list(meta.id)).toHaveLength(1);
    fireEvent.change(filter, { target: { value: '' } });
    fireEvent.click(within(inspector).getByRole('button', { name: 'Rose' }));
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
    expect(within(inspector).getByRole('textbox', { name: 'Comment on sticky note' })).toHaveFocus();
    expect(mocks.rasterize).toHaveBeenCalledTimes(initialRenders);
  });

  it('exports freshly edited notes and limits vocabulary downloads to the active scope and search', async () => {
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
    fireEvent.click(within(inspector).getByRole('button', { name: 'Markdown' }));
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
    fireEvent.click(within(inspector).getByRole('button', { name: 'Anki TSV' }));
    expect(downloadNames[1]).toBe('lexipdf-vocabulary.tsv');
    expect(await text(payloads[1])).toContain('sequence\t序列<br>Another PDF.pdf · p. 5\tLexiPDF');
    expect(await text(payloads[1])).not.toContain('architecture');
  });
});
