// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { Profiler, StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { SelectionAnnotationActions } from '../src/components/translation/SelectionAnnotationActions';
import { AnnotationLayer } from '../src/components/viewer/AnnotationLayer';
import { BookmarkRibbon } from '../src/components/viewer/BookmarkRibbon';
import { CHAPTER_CARD_SETTLE_MS, CHAPTER_CARD_VISIBLE_MS, ChapterCard } from '../src/components/viewer/ChapterCard';
import { READING_LINE_RATIO } from '../src/components/viewer/geometry';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { annotationStorage, bookmarkStorage, getDatabase, readerStorage, vocabStorage } from '../src/core/storage/db';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import { AnnotationProvider, createAnnotationStore, FRESH_ANNOTATION_MS, useAnnotationActions } from '../src/store/useAnnotationStore';
import { BookmarkProvider, useBookmarkActions } from '../src/store/useBookmarkStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext, ReaderProvider } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { TranslationProvider } from '../src/store/useTranslationStore';
import { VocabProvider } from '../src/store/useVocabStore';
import type { OutlineItem } from '../src/types';
import {
  clearPendingVocabBump, consumePendingVocabBump, flyToVocab, hasPendingVocabBump, resetVocabFlyStateForTests,
} from '../src/utils/flyTo';
import { setMotionPreference } from '../src/utils/motion';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { openSettings, runMenuAction, runPaletteAction } from './shellHelpers';

const pageRender = vi.hoisted(() => vi.fn(() => ({ promise: Promise.resolve(), cancel() {} })));
const mockOutline = vi.hoisted(() => ({ current: null as null | Array<{ title: string; dest: number[]; items: [] }> }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 5,
      getOutline: async () => mockOutline.current,
      getPageIndex: async (ref: number) => ref,
      getPage: async (pageNumber: number) => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 }) => ({
          width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1,
        }),
        render: pageRender,
        streamTextContent: () => new ReadableStream(),
        getTextContent: async () => ({
          items: pageNumber === 4 ? [{ str: 'quantum needle', hasEOL: false }] : [],
        }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => {},
  }),
}));

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    textDivs: HTMLElement[] = [];
    textContentItemsStr: string[] = [];
    async render() {}
    cancel() {}
  },
}));

const outline: OutlineItem[] = [
  { id: 'front', title: 'Preface', pageNumber: 1, items: [] },
  { id: 'intro', title: 'Introduction', pageNumber: 3, items: [] },
  { id: 'methods', title: 'Methods', pageNumber: 10, items: [] },
  { id: 'results', title: 'Results', pageNumber: 15, items: [] },
];

beforeEach(async () => {
  localStorage.clear();
  mockOutline.current = null;
  resetVocabFlyStateForTests();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks', 'vocab'].map((store) =>
    db.clear(store as 'documents')));
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  setMotionPreference('system');
  Reflect.deleteProperty(document, 'startViewTransition');
  vi.restoreAllMocks();
  vi.useRealTimers();
  await settleReaderStorage();
  vi.unstubAllGlobals();
});

describe('chapter card', () => {
  const card = () => document.querySelector('.chapter-card');
  const view = (currentPage: number, navigationSequence = 0, depth: 0 | 1 | 2 = 1, instance = 1, items: OutlineItem[] = outline) =>
    <ChapterCard outline={items} numPages={20} currentPage={currentPage} navigationSequence={navigationSequence}
      instance={instance} depth={depth} />;

  it('announces a chapter reached by scrolling with status role, settles rapid crossings on the final chapter, and dismisses on deliberate jump', () => {
    vi.useFakeTimers();
    const { rerender } = render(view(1));
    rerender(view(4));
    act(() => vi.advanceTimersByTime(CHAPTER_CARD_SETTLE_MS - 1));
    expect(card()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(card()).toHaveTextContent('Introduction');
    expect(screen.getByRole('status')).toHaveTextContent('Entering chapter: Introduction');

    // A deliberate jump dismisses an active card immediately.
    rerender(view(16, 1));
    expect(card()).toBeNull();

    // Rapid scrolling across multiple chapters announces only the final unannounced chapter.
    rerender(view(11, 1));
    act(() => vi.advanceTimersByTime(100));
    rerender(view(4, 1));
    act(() => vi.advanceTimersByTime(CHAPTER_CARD_SETTLE_MS));
    expect(card()).toHaveTextContent('Introduction');

    act(() => vi.advanceTimersByTime(CHAPTER_CARD_VISIBLE_MS));
    expect(card()).toHaveAttribute('data-leaving');
    act(() => vi.advanceTimersByTime(300));
    expect(card()).toBeNull();
  });

  it('stays quiet on first open, deliberate jumps, and when turned off, and re-announces after settling outside outline sections', () => {
    vi.useFakeTimers();
    const lateOutline: OutlineItem[] = [{ id: 'ch1', title: 'Chapter One', pageNumber: 3, items: [] }];
    const { rerender } = render(view(4, 0, 1, 1, lateOutline));
    act(() => vi.advanceTimersByTime(1000));
    expect(card()).toBeNull();

    // Scroll into unindexed front matter and settle -> clears announcedId so re-entering ch1 announces it.
    rerender(view(1, 0, 1, 1, lateOutline));
    act(() => vi.advanceTimersByTime(CHAPTER_CARD_SETTLE_MS));
    expect(card()).toBeNull();
    rerender(view(3, 0, 1, 1, lateOutline));
    act(() => vi.advanceTimersByTime(CHAPTER_CARD_SETTLE_MS));
    expect(card()).toHaveTextContent('Chapter One');

    rerender(view(4, 0, 0, 1, lateOutline));
    expect(card()).toBeNull();
  });
});

describe('bookmark ribbon', () => {
  it('updates a changed bookmark without rendering the ribbon on another page', async () => {
    await bookmarkStorage.save({ id: 'other', documentId: 'doc', pageNumber: 2, title: 'Page 2', createdAt: 1, updatedAt: 1 });
    let actions!: ReturnType<typeof useBookmarkActions>;
    function Probe() {
      actions = useBookmarkActions();
      return null;
    }
    const renderSecond = vi.fn();
    render(<StrictMode><BookmarkProvider>
      <Probe />
      <BookmarkRibbon documentId="doc" pageNumber={1} />
      <Profiler id="page-2" onRender={renderSecond}>
        <BookmarkRibbon documentId="doc" pageNumber={2} />
      </Profiler>
    </BookmarkProvider></StrictMode>);
    await act(async () => actions.openDocument('doc'));
    const second = screen.getByRole('button', { name: 'Page 2 bookmark' });
    expect(renderSecond).toHaveBeenCalled();
    renderSecond.mockClear();

    const first = await act(async () => actions.togglePage('doc', 1, 'Page 1'));
    const ribbon = screen.getByRole('button', { name: 'Page 1 bookmark' });
    expect(ribbon).toHaveAttribute('data-state', 'dropping');
    await act(async () => { await actions.rename(first!, 'New title'); });
    expect(ribbon).toHaveAttribute('data-tip', 'New title');
    await act(async () => { await actions.remove(first!); });
    expect(document.querySelector('.bookmark-ribbon[data-state="leaving"]')).toBeInTheDocument();
    expect(second).toHaveAttribute('data-state', 'resting');
    expect(renderSecond).not.toHaveBeenCalled();
  });

  it('animates only on explicit toggles, supports interactive rename/delete, stays at rest on reload/undo, and renders for inactive split docs', async () => {
    await bookmarkStorage.save({ id: 'b-other', documentId: 'doc-b', pageNumber: 3, title: 'Other Doc', createdAt: 1, updatedAt: 1 });
    let actions!: ReturnType<typeof useBookmarkActions>;
    let history!: ReturnType<typeof useHistoryActions>;
    function Probe() {
      actions = useBookmarkActions();
      history = useHistoryActions();
      return null;
    }
    render(
      <HistoryProvider>
        <BookmarkProvider>
          <Probe />
          <BookmarkRibbon documentId="doc" pageNumber={2} />
          <BookmarkRibbon documentId="doc-b" pageNumber={3} />
        </BookmarkProvider>
      </HistoryProvider>,
    );
    await act(async () => actions.openDocument('doc'));
    const ribbon = () => document.querySelector<HTMLButtonElement>('.bookmark-ribbon[aria-label="Page 2 bookmark"]');
    expect(ribbon()).toBeNull();
    // Inactive split-pane document lazily renders its static ribbon at rest.
    await waitFor(() => {
      const other = document.querySelector<HTMLButtonElement>('.bookmark-ribbon[aria-label="Page 3 bookmark"]');
      expect(other).toHaveAttribute('data-state', 'resting');
    });

    await act(async () => { await actions.togglePage('doc', 2, 'Page 2'); });
    expect(ribbon()).toHaveAttribute('data-state', 'dropping');
    await waitFor(() => expect(ribbon()).toHaveAttribute('data-state', 'resting'));

    // Clicking the corner ribbon opens the rename/delete popover.
    fireEvent.click(ribbon()!);
    const input = screen.getByLabelText('Rename bookmark');
    fireEvent.change(input, { target: { value: 'Key theorem' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(ribbon()).toHaveAttribute('data-tip', 'Key theorem'));

    // Reloading (sync refresh) keeps ribbon at rest with no animation.
    await act(async () => { await actions.reload(); });
    expect(ribbon()).toHaveAttribute('data-state', 'resting');

    // Deleting via ribbon popover triggers leaving animation; undoing restores at rest (not dropping).
    fireEvent.click(ribbon()!);
    fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark' }));
    await waitFor(() => expect(document.querySelector('.bookmark-ribbon[data-state="leaving"]')).toBeInTheDocument());
    await waitFor(() => expect(ribbon()).toBeNull());

    await act(async () => { await history.undo('doc'); });
    await waitFor(() => expect(ribbon()).toHaveAttribute('data-state', 'resting'));

    // Clicking a second ribbon closes the first ribbon's popover so only one popover stays open.
    fireEvent.click(ribbon()!);
    expect(document.querySelectorAll('.bookmark-ribbon-popover')).toHaveLength(1);
    const otherRibbon = document.querySelector<HTMLButtonElement>('.bookmark-ribbon[aria-label="Page 3 bookmark"]')!;
    fireEvent.click(otherRibbon);
    expect(document.querySelectorAll('.bookmark-ribbon-popover')).toHaveLength(1);

    // Narrow visualViewport (160px) clamps popover width & position without overflowing horizontally.
    const previousViewport = window.visualViewport;
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        width: 160, height: 400, offsetLeft: 0, offsetTop: 0, scale: 1,
        addEventListener() {}, removeEventListener() {},
      },
    });
    try {
      fireEvent.click(otherRibbon);
      fireEvent.click(otherRibbon);
      const panel = document.querySelector<HTMLElement>('.bookmark-ribbon-popover')!;
      const left = parseFloat(panel.style.left);
      const width = parseFloat(panel.style.width);
      const maxHeight = parseFloat(panel.style.maxHeight);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(160);
      expect(maxHeight).toBeLessThanOrEqual(400);
      // Verify ribbon pseudo-element uses absolute inset (never collapses to 0px height inside <button>) and popover wraps safely.
      const css = readFileSync('src/styles/ambience.css', 'utf8');
      expect(css).toMatch(/\.bookmark-ribbon::before\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/s);
      expect(css).toMatch(/\.bookmark-ribbon-popover\s*\{[^}]*box-sizing:\s*border-box;[^}]*overflow-y:\s*auto;/s);
      expect(css).toMatch(/\.bookmark-ribbon-form\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
      expect(css).toMatch(/\.bookmark-ribbon-actions\s*\{[^}]*flex-wrap:\s*wrap;/);
      expect(css).toMatch(/\.bookmark-ribbon-actions \.button\s*\{[^}]*max-width:\s*100%;[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;/s);
      const saveBtn = screen.getByRole('button', { name: 'Save' });
      const deleteBtn = screen.getByRole('button', { name: 'Delete bookmark' });
      expect(saveBtn).toBeVisible();
      expect(deleteBtn).toBeVisible();
      fireEvent.change(screen.getByLabelText('Rename bookmark'), { target: { value: 'Narrow rename' } });
      fireEvent.click(saveBtn);
      await waitFor(() => expect(otherRibbon).toHaveAttribute('data-tip', 'Narrow rename'));
      fireEvent.click(otherRibbon);
      fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark' }));
      await waitFor(() => expect(document.querySelector('.bookmark-ribbon[aria-label="Page 3 bookmark"]')).toBeNull());
    } finally {
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: previousViewport });
    }
  });
});

describe('ink strokes', () => {
  it('marks newly created marks, area SVG frames, and sticky note pins as fresh, and clears on delete/reload/dispose', async () => {
    await annotationStorage.save({
      id: 'existing', documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [{ x: 0.1, y: 0.1, width: 0.3, height: 0.02 }], comment: '', quote: 'old', createdAt: 1, updatedAt: 1,
    });
    const store = createAnnotationStore();
    await store.openDocument('doc');
    expect(store.getSnapshot().freshAnnotationIds).toEqual([]);
    const note = await store.create({
      documentId: 'doc', pageNumber: 1, kind: 'underline', color: 'sky',
      rects: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.02 }], comment: '', quote: 'new',
    });
    expect(store.getSnapshot().freshAnnotationIds).toEqual([note!.id]);
    // Deleting immediately clears fresh state so quick undo/redo cannot replay the ink stroke.
    await store.remove(note!);
    expect(store.getSnapshot().freshAnnotationIds).toEqual([]);

    const second = await store.create({
      documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'mint',
      rects: [{ x: 0.1, y: 0.3, width: 0.3, height: 0.02 }], comment: '', quote: 'second',
    });
    expect(store.getSnapshot().freshAnnotationIds).toEqual([second!.id]);
    await new Promise((resolve) => setTimeout(resolve, FRESH_ANNOTATION_MS + 25));
    expect(store.getSnapshot().freshAnnotationIds).toEqual([]);

    // Disposing while a save is still in flight must not create a fresh timer or state after dispose.
    let resolveSave!: (value: Awaited<ReturnType<typeof annotationStorage.save>>) => void;
    const saveSpy = vi.spyOn(annotationStorage, 'save').mockImplementationOnce(() => new Promise((resolve) => {
      resolveSave = resolve;
    }));
    const pendingCreate = store.create({
      documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [{ x: 0.1, y: 0.5, width: 0.3, height: 0.02 }], comment: '', quote: 'late',
    });
    await waitFor(() => expect(resolveSave).toBeTypeOf('function'));
    store.dispose();
    resolveSave({
      id: 'late-id', documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [{ x: 0.1, y: 0.5, width: 0.3, height: 0.02 }], comment: '', quote: 'late', createdAt: 1, updatedAt: 1,
    });
    await pendingCreate;
    expect(store.getSnapshot().freshAnnotationIds).toEqual([]);
    saveSpy.mockRestore();

    // Verify DOM attributes on AnnotationLayer under React StrictMode (matches src/main.tsx).
    let actions!: ReturnType<typeof useAnnotationActions>;
    function Probe() {
      actions = useAnnotationActions();
      return null;
    }
    render(
      <StrictMode>
        <ReaderProvider>
          <AnnotationProvider>
            <Probe />
            <AnnotationLayer documentId="doc" pageNumber={1} rotation={0} />
          </AnnotationProvider>
        </ReaderProvider>
      </StrictMode>,
    );
    await act(async () => { await actions.openDocument('doc'); });
    await act(async () => {
      await actions.create({
        documentId: 'doc', pageNumber: 1, kind: 'area', color: 'violet',
        rects: [{ x: 0.1, y: 0.4, width: 0.4, height: 0.2 }], comment: '', quote: '',
      });
      await actions.create({
        documentId: 'doc', pageNumber: 1, kind: 'note', color: 'rose',
        rects: [{ x: 0.5, y: 0.5, width: 0.02, height: 0.02 }], comment: 'Sticky', quote: '',
      });
    });
    expect(document.querySelector('.mark-area[data-fresh] .ink-area-frame rect')).toBeInTheDocument();
    expect(document.querySelector('.annotation-marker[data-fresh]')).toBeInTheDocument();
  });
});

describe('vocabulary fly-to', () => {
  let shell: HTMLElement;
  let target: HTMLElement;
  let badge: HTMLElement;
  const animate = vi.fn();

  beforeEach(() => {
    shell = document.createElement('div');
    shell.className = 'app-shell';
    target = document.createElement('button');
    target.id = 'inspector-tab-vocab';
    badge = document.createElement('span');
    badge.className = 'vocab-count-badge';
    badge.textContent = '3';
    target.append(badge);
    shell.append(target);
    document.body.append(shell);
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(900, 40, 60, 28));
    animate.mockReset().mockImplementation(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
  });

  afterEach(() => {
    shell.remove();
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  it('mounts the flying chip inside .app-shell, flies along a multi-step quadratic Bezier arc, and bumps the count badge', async () => {
    const flight = flyToVocab(new DOMRect(100, 300, 50, 18), 'lexicon');
    const chip = shell.querySelector('.vocab-fly-chip');
    expect(chip).toHaveTextContent('lexicon');
    await flight;
    expect(document.querySelector('.vocab-fly-chip')).toBeNull();
    expect(animate).toHaveBeenCalledTimes(2);
    // Multi-point quadratic Bezier keyframes (> 3 frames).
    expect((animate.mock.calls[0][0] as Keyframe[]).length).toBeGreaterThan(5);
    expect(animate.mock.contexts[1]).toBe(badge);
  });

  it('queues a deferred badge bump when target is hidden, cancels it when delights turn off, and skips after unmount during async save', async () => {
    setMotionPreference('reduced');
    await flyToVocab(new DOMRect(100, 300, 50, 18), 'lexicon');
    expect(document.querySelector('.vocab-fly-chip')).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(hasPendingVocabBump()).toBe(false);

    setMotionPreference('full');
    document.documentElement.dataset.delights = 'on';
    target.hidden = true;
    await flyToVocab(new DOMRect(100, 300, 50, 18), 'lexicon');
    expect(animate).not.toHaveBeenCalled();
    expect(hasPendingVocabBump()).toBe(true);

    // Turning delights off clears / blocks a queued bump even once the entry becomes visible again.
    document.documentElement.dataset.delights = 'off';
    target.hidden = false;
    expect(consumePendingVocabBump(target)).toBe(false);
    expect(hasPendingVocabBump()).toBe(false);
    expect(animate).not.toHaveBeenCalled();

    // When delights stay on, hidden save queues a bump that fires once visible.
    document.documentElement.dataset.delights = 'on';
    target.hidden = true;
    await flyToVocab(new DOMRect(100, 300, 50, 18), 'lexicon');
    target.hidden = false;
    expect(consumePendingVocabBump(target)).toBe(true);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toBe(badge);

    // Real SelectionAnnotationActions flow: saving a word triggers flyToVocab when active, and skips when document closed/unmounted.
    animate.mockClear();
    clearPendingVocabBump();
    const docMeta = { id: 'doc-v', name: 'Vocab.pdf', size: 10, numPages: 2, lastPage: 1, lastOpenedAt: 1 };
    const selection = {
      text: 'ephemeral', cleanedText: 'ephemeral', isSingleWord: true,
      pageNumber: 1, normalizedRects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.02 }],
      anchorRect: { left: 100, top: 300, right: 160, bottom: 318, width: 60, height: 18 },
      contextSentence: 'An ephemeral note.',
    };
    const result = {
      query: 'ephemeral', cleanedText: 'ephemeral', summaryZh: '短暂的', meanings: [],
      source: 'offline' as const, isWord: true, timestamp: 1,
    };
    let currentOpened: { docMeta: typeof docMeta } | null = { docMeta };
    const readerStub = {
      state: { preferences: DEFAULT_PREFERENCES },
      setRightTab: vi.fn(),
      getOpenedDocument: () => currentOpened,
    } as unknown as ReaderStoreValue;
    const { unmount } = render(
      <StrictMode>
        <ReaderContext.Provider value={readerStub}>
          <TranslationProvider><AnnotationProvider><VocabProvider>
            <SelectionAnnotationActions
              selection={selection}
              document={docMeta}
              result={result}
              pending={false}
              dismiss={() => {}}
              canOpenInspector={true}
            />
          </VocabProvider></AnnotationProvider></TranslationProvider>
        </ReaderContext.Provider>
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save word' }));
    await waitFor(() => expect(animate).toHaveBeenCalledTimes(2));
    expect(animate.mock.contexts[1]).toBe(badge);
    unmount();

    // Switching/closing the document while vocabStorage.save is still in flight must not launch a stale flight.
    animate.mockClear();
    currentOpened = { docMeta };
    let resolveVocabSave!: (entry: Awaited<ReturnType<typeof vocabStorage.save>>) => void;
    const vocabSaveSpy = vi.spyOn(vocabStorage, 'save').mockImplementationOnce(
      () => new Promise((resolve) => { resolveVocabSave = resolve; }),
    );
    const { unmount: unmountMidSave } = render(
      <StrictMode>
        <ReaderContext.Provider value={readerStub}>
          <TranslationProvider><AnnotationProvider><VocabProvider>
            <SelectionAnnotationActions
              selection={{ ...selection, text: 'transient', cleanedText: 'transient' }}
              document={docMeta}
              result={{ ...result, query: 'transient', cleanedText: 'transient' }}
              pending={false}
              dismiss={() => {}}
              canOpenInspector={true}
            />
          </VocabProvider></AnnotationProvider></TranslationProvider>
        </ReaderContext.Provider>
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save word' }));
    await waitFor(() => expect(resolveVocabSave).toBeTypeOf('function'));
    currentOpened = null;
    resolveVocabSave({
      id: 'v-transient', word: 'transient', normalized: 'transient', summaryZh: '短暂的',
      createdAt: 1, updatedAt: 1, documentId: docMeta.id, documentName: docMeta.name, pageNumber: 1,
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove saved word' })).toBeInTheDocument());
    expect(animate).not.toHaveBeenCalled();
    vocabSaveSpy.mockRestore();
    unmountMidSave();
    delete document.documentElement.dataset.delights;
  });
});

describe('reading desk integration', () => {
  let viewportHeight = 600;
  const activeReader = () => document.querySelector<HTMLElement>('.reader-scroll[data-active-window="true"]')!;

  beforeEach(async () => {
    viewportHeight = 600;
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual', leftSidebarOpen: false, rightInspectorOpen: false,
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => viewportHeight);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const root = this.closest<HTMLElement>('.reader-scroll');
      if (!root || !this.dataset.pageNumber) {
        if (this.getAttribute('aria-label') === 'Reading theme') return new DOMRect(420, 12, 80, 32);
        if (this.id === 'inspector-tab-vocab') return new DOMRect(420, 64, 72, 28);
        if (this.classList.contains('annotation-placement')) return new DOMRect(50, 50, 600, 800);
        return new DOMRect();
      }
      const width = parseFloat(this.style.width);
      const height = parseFloat(this.style.height);
      const left = Math.max(STAGE_INSET, (root.clientWidth - width) / 2) - root.scrollLeft;
      const top = STAGE_INSET + (Number(this.dataset.pageNumber) - 1) * (height + PAGE_GAP) - root.scrollTop;
      return new DOMRect(left, top, width, height);
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value(this: HTMLElement, { left, top }: ScrollToOptions) {
        if (left !== undefined) this.scrollLeft = Math.max(0, left);
        if (top !== undefined) this.scrollTop = Math.max(0, top);
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  async function openPdf(name: string, seed: number) {
    const bytes = new Uint8Array([seed]);
    const file = new File([bytes], name, { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
    await waitFor(() => {
      expect(document.title).toContain(name);
      expect(activeReader()?.querySelector('[data-page-number="1"]')).toBeInTheDocument();
    });
  }

  it('holds the resumed line when the page is laid out again, until the reader scrolls (Phase 29 R16)', async () => {
    viewportHeight = 900;
    const { unmount } = render(<App />);
    await openPdf('Alpha.pdf', 111);
    // The line is a tenth down page 3, so the top of the viewport is still on page 2.
    const top = (height: number) => STAGE_INSET + 2 * (height + PAGE_GAP) + .1 * height - viewportHeight * READING_LINE_RATIO;
    activeReader().scrollTop = top(800);
    fireEvent.scroll(activeReader());
    await waitFor(async () => expect((await readerStorage.listDocuments())[0].lastAnchor).toMatchObject({ page: 3, y: .1 }), { timeout: 2000 });
    unmount();
    localStorage.clear();

    render(<App />);
    await openPdf('Alpha.pdf', 111);
    await waitFor(() => expect(Math.abs(activeReader().scrollTop - top(800))).toBeLessThan(2));
    fireEvent.keyDown(document, { key: 'r' });
    await waitFor(() => expect(activeReader().querySelector<HTMLElement>('[data-page-number="3"]')!.style.height).toBe('600px'));
    expect(Math.abs(activeReader().scrollTop - top(600))).toBeLessThan(2);
  });

  it('saves the 38% reading line, restores it accurately on a different viewport height, announces once, and does not repeat on tab switch', async () => {
    const { unmount } = render(<App />);
    await openPdf('Alpha.pdf', 111);
    expect(document.querySelector('.resume-marker')).toBeNull();
    const scrollTop = 2 * (800 + PAGE_GAP) + 320;
    const expectedLineY = (scrollTop + viewportHeight * READING_LINE_RATIO - (STAGE_INSET + 2 * (800 + PAGE_GAP))) / 800;
    fireEvent(activeReader(), new Event('scrollend'));
    activeReader().scrollTop = scrollTop;
    fireEvent.scroll(activeReader());
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastAnchor?.page).toBe(3);
      expect(saved.lastAnchor?.y).toBeCloseTo(expectedLineY, 2);
    }, { timeout: 2000 });

    // Scrolling within the same page (no page change) must still persist the updated reading-line anchor.
    const samePageScrollTop = scrollTop + 120;
    const expectedUpdatedY = (samePageScrollTop + viewportHeight * READING_LINE_RATIO - (STAGE_INSET + 2 * (800 + PAGE_GAP))) / 800;
    activeReader().scrollTop = samePageScrollTop;
    fireEvent.scroll(activeReader());
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastAnchor?.page).toBe(3);
      expect(saved.lastAnchor?.y).toBeCloseTo(expectedUpdatedY, 2);
    }, { timeout: 2000 });
    unmount();
    localStorage.clear();

    // Reopen on a taller 900px viewport: the exact saved line lands at 38% of 900px.
    viewportHeight = 900;
    render(<App />);
    await openPdf('Alpha.pdf', 111);
    const expectedNewScrollTop = STAGE_INSET + 2 * (800 + PAGE_GAP) + expectedUpdatedY * 800 - viewportHeight * READING_LINE_RATIO;
    await waitFor(() => expect(Math.abs(activeReader().scrollTop - expectedNewScrollTop)).toBeLessThan(2));
    const marker = activeReader().querySelector<HTMLElement>('[data-page-number="3"] .resume-marker');
    expect(marker).toBeInTheDocument();
    expect(parseFloat(marker!.style.top)).toBeCloseTo(expectedUpdatedY * 100, 1);
    expect(within(activeReader()).getByRole('status')).toHaveTextContent('Resumed reading on page 3');

    // Open a second tab and switch back: same session must not re-show the resume marker.
    await openPdf('Gamma.pdf', 113);
    fireEvent.click(screen.getByRole('tab', { name: /Alpha\.pdf/ }));
    await waitFor(() => expect(document.title).toContain('Alpha.pdf'));
    expect(activeReader().querySelector('.resume-marker')).toBeNull();
  });

  it('exercises chapter card, B-key ribbon, fresh note ink, vocab fly-to, theme transition, and all ambience controls with zero extra Canvas redraws', async () => {
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual', leftSidebarOpen: false, rightInspectorOpen: false, bufferBar: 'never',
    });
    mockOutline.current = [
      { title: 'Preface', dest: [0], items: [] },
      { title: 'Methods', dest: [1], items: [] },
    ];
    const startViewTransition = vi.fn((cb: () => void) => {
      cb();
      return { finished: Promise.resolve(), ready: Promise.resolve(), skipTransition: vi.fn() };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: startViewTransition });
    const animateSpy = vi.fn(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animateSpy });

    try {
      render(<App />);
      await openPdf('Beta.pdf', 112);
      // Open inspector so #inspector-tab-vocab is visible and flyToVocab actually executes its flight + bump animations.
      fireEvent.click(screen.getByRole('button', { name: 'Show inspector' }));
      await waitFor(() => expect(document.getElementById('inspector-tab-vocab')).toBeInTheDocument());
      const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 450)));
      await waitFor(() => expect(pageRender).toHaveBeenCalled());
      // Pre-visit page 2 so both page 1 and page 2 canvases are already rendered before measuring delights.
      fireEvent(activeReader(), new Event('scrollend'));
      activeReader().scrollTop = 800 + PAGE_GAP + 100;
      fireEvent.scroll(activeReader());
      await waitFor(() => expect(document.querySelector('.chapter-card')).toHaveTextContent('Methods'), { timeout: 2000 });
      await settle();
      const drawn = pageRender.mock.calls.length;

      // Section progress hit area is focusable with valid group role and exposes the chapter hint.
      const progressHit = document.querySelector<HTMLElement>('.chrome-progress-hit');
      expect(progressHit).toBeInTheDocument();
      expect(progressHit).toHaveAttribute('role', 'group');
      expect(progressHit).toHaveAttribute('tabindex', '0');
      expect(progressHit?.getAttribute('aria-label')).toContain('Methods');

      // Scrolling back to already-rendered page 1 displays ChapterCard ("Preface") with zero extra Canvas redraws.
      activeReader().scrollTop = 100;
      fireEvent.scroll(activeReader());
      await waitFor(() => expect(document.querySelector('.chapter-card')).toHaveTextContent('Preface'), { timeout: 2000 });
      expect(pageRender).toHaveBeenCalledTimes(drawn);

      // B key drops a corner bookmark ribbon without redrawing any page canvas.
      fireEvent.keyDown(activeReader(), { key: 'b' });
      await waitFor(() => expect(activeReader().querySelector('.bookmark-ribbon[data-state="dropping"]')).toBeInTheDocument());
      expect(pageRender).toHaveBeenCalledTimes(drawn);

      // Placing a sticky note triggers fresh annotation ink without redrawing any page canvas.
      fireEvent.click(screen.getByRole('button', { name: 'Place sticky note' }));
      const placement = activeReader().querySelector<HTMLElement>('[data-page-number="1"] .annotation-placement');
      expect(placement).toBeInTheDocument();
      fireEvent.pointerDown(placement!, { pointerId: 1, clientX: 200, clientY: 200 });
      fireEvent.pointerUp(placement!, { pointerId: 1, clientX: 200, clientY: 200 });
      await waitFor(() => expect(activeReader().querySelector('.annotation-marker[data-fresh]')).toBeInTheDocument());
      expect(pageRender).toHaveBeenCalledTimes(drawn);

      // Flying a saved word chip actually runs both flight and target bump animations with zero canvas redraws.
      animateSpy.mockClear();
      await act(async () => { await flyToVocab(new DOMRect(120, 240, 50, 18), 'method'); });
      expect(animateSpy).toHaveBeenCalledTimes(2);
      expect(pageRender).toHaveBeenCalledTimes(drawn);

      // Switching theme grows from the Reading theme trigger button center (420 + 40 = 460px) with zero canvas redraws.
      fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sepia' }));
      expect(startViewTransition).toHaveBeenCalledTimes(1);
      expect(document.documentElement.style.getPropertyValue('--vt-x')).toBe('460px');
      expect(pageRender).toHaveBeenCalledTimes(drawn);

      // Toggling all ambience settings (now in Settings › General) also causes zero canvas redraws.
      await openSettings();
      fireEvent.click(await screen.findByRole('button', { name: 'With sections' }));
      fireEvent.click(screen.getByRole('button', { name: 'Chapter progress and time left' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reduced' }));
      expect(document.documentElement.dataset.motion).toBe('reduced');
      const keepAwake = screen.getByRole('button', { name: 'Keep screen on while reading' });
      expect(keepAwake).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(keepAwake);
      expect(screen.getByRole('button', { name: 'Keep screen on while reading' })).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(screen.getByRole('button', { name: 'Delightful touches' }));
      expect(document.documentElement.dataset.delights).toBe('off');
      expect(screen.getByRole('button', { name: 'With sections' })).toBeDisabled();
      await waitFor(async () => expect((await readerStorage.readPreferences())?.ambience).toMatchObject({
        motion: 'reduced', keepAwake: false, delights: false, sectionProgress: false, chapterCardDepth: 2,
      }));
      await settle();
      expect(pageRender).toHaveBeenCalledTimes(drawn);
    } finally {
      Reflect.deleteProperty(Element.prototype, 'animate');
    }
  });

  it('keeps page and reading anchor consistent across same-document split-pane focus switches', async () => {
    render(<App />);
    await openPdf('Split.pdf', 114);
    const pane1 = activeReader();
    const scrollA = 2 * (800 + PAGE_GAP) + 320;
    fireEvent(pane1, new Event('scrollend'));
    pane1.scrollTop = scrollA;
    fireEvent.scroll(pane1);
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastAnchor?.page).toBe(3);
    }, { timeout: 2000 });

    // Split vertically: pane 2 starts on page 3, then scrolls to page 1 mid-page.
    runMenuAction('Split vertically');
    await waitFor(() => expect(document.querySelectorAll('.reader-scroll')).toHaveLength(2));
    const panes = Array.from(document.querySelectorAll<HTMLElement>('.reader-scroll'));
    const pane2 = panes.find((el) => el.dataset.activeWindow === 'true')!;
    const paneA = panes.find((el) => el !== pane2)!;
    const scrollB = 420;
    fireEvent(pane2, new Event('scrollend'));
    pane2.scrollTop = scrollB;
    fireEvent.scroll(pane2);
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastPage).toBe(1);
      expect(saved.lastAnchor?.page).toBe(1);
    }, { timeout: 2000 });

    // Switch focus back to stationary pane A (still at page 3): persisted page and anchor both move atomically to page 3.
    fireEvent.pointerDown(paneA);
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastPage).toBe(3);
      expect(saved.lastAnchor?.page).toBe(3);
    }, { timeout: 2000 });

    // Scrolling DOM directly from page 3 to page 1 and immediately closing before rAF still saves [1, page 1] atomically.
    paneA.scrollTop = 300;
    await runPaletteAction('Close document');
    await waitFor(async () => {
      const [saved] = await readerStorage.listDocuments();
      expect(saved.lastPage).toBe(1);
      expect(saved.lastAnchor?.page).toBe(1);
    }, { timeout: 2000 });
  });

  it('persists exact page, anchor, and live zoom scale on jump-then-close, search-jump-then-close, and zoom-then-close, and degrades pending theme transitions cleanly', async () => {
    const scrollCalls: ScrollToOptions[] = [];
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value(this: HTMLElement, options: ScrollToOptions) {
        scrollCalls.push(options);
        if (options.behavior !== 'smooth') {
          if (options.left !== undefined) this.scrollLeft = Math.max(0, options.left);
          if (options.top !== undefined) this.scrollTop = Math.max(0, options.top);
        }
      },
    });

    // 1) Reduced motion enabled via persisted ambience (real instant jump): page 1 -> page 4 -> immediate close -> reopens on page 4.
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual', leftSidebarOpen: false, rightInspectorOpen: false,
      ambience: { ...DEFAULT_AMBIENCE, motion: 'reduced' },
    });
    const first = render(<App />);
    await openPdf('JumpInstant.pdf', 115);
    scrollCalls.length = 0;
    const input = screen.getByLabelText('Page number');
    fireEvent.change(input, { target: { value: '4' } });
    fireEvent.submit(input.closest('form')!);
    expect(scrollCalls.at(-1)?.behavior).toBe('instant');
    await runPaletteAction('Close document');
    await waitFor(async () => {
      const saved = (await readerStorage.listDocuments()).find((d) => d.name === 'JumpInstant.pdf');
      expect(saved?.lastPage).toBe(4);
      expect(saved?.lastAnchor?.page).toBe(4);
    }, { timeout: 2000 });
    first.unmount();

    const reopened = render(<App />);
    await openPdf('JumpInstant.pdf', 115);
    await waitFor(() => expect(screen.getByLabelText('Page number')).toHaveValue('4'));
    reopened.unmount();

    // 2) Full motion (real smooth jump where scrollTop has NOT moved yet): page 1 -> page 4 -> immediate close saves [4, page 4].
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual', leftSidebarOpen: false, rightInspectorOpen: false,
      ambience: { ...DEFAULT_AMBIENCE, motion: 'full' },
    });
    const smooth = render(<App />);
    await openPdf('JumpSmooth.pdf', 116);
    scrollCalls.length = 0;
    const smoothInput = screen.getByLabelText('Page number');
    fireEvent.change(smoothInput, { target: { value: '4' } });
    fireEvent.submit(smoothInput.closest('form')!);
    expect(scrollCalls.at(-1)?.behavior).toBe('smooth');
    expect(activeReader().scrollTop).toBe(0);
    await runPaletteAction('Close document');
    await waitFor(async () => {
      const saved = (await readerStorage.listDocuments()).find((d) => d.name === 'JumpSmooth.pdf');
      expect(saved?.lastPage).toBe(4);
      expect(saved?.lastAnchor?.page).toBe(4);
    }, { timeout: 2000 });

    // 3) Live Ctrl+wheel zoom on page 4 -> immediate close persists BOTH updated scale AND reading-line y computed in the zoomed layout.
    await openPdf('LiveZoom.pdf', 117);
    const reader = activeReader();
    const page4ScrollTop = 3 * (800 + PAGE_GAP) + 120;
    fireEvent(reader, new Event('scrollend'));
    reader.scrollTop = page4ScrollTop;
    fireEvent.scroll(reader);
    await waitFor(() => expect(screen.getByLabelText('Page number')).toHaveValue('4'));
    fireEvent.wheel(reader, { deltaY: -120, ctrlKey: true, clientX: 250, clientY: 250 });
    const zoomedScrollTop = reader.scrollTop;
    await runPaletteAction('Close document');
    await waitFor(async () => {
      const saved = (await readerStorage.listDocuments()).find((d) => d.name === 'LiveZoom.pdf');
      expect(saved?.scale).toBeGreaterThan(1);
      const s = saved!.scale!;
      const page4TopScaled = STAGE_INSET + 3 * (800 * s + PAGE_GAP);
      const expectedZoomedY = (zoomedScrollTop + viewportHeight * READING_LINE_RATIO - page4TopScaled) / (800 * s);
      expect(saved?.lastAnchor?.page).toBe(4);
      expect(saved?.lastAnchor?.y).toBeCloseTo(expectedZoomedY, 2);
    }, { timeout: 2000 });

    // 4) Search match jump (onMatchReady path) from page 1 to an active match on page 4 -> immediate close saves [4, page 4].
    await openPdf('SearchJump.pdf', 118);
    const page4Slot = activeReader().querySelector<HTMLElement>('[data-page-number="4"]')!;
    const matchMark = document.createElement('mark');
    matchMark.className = 'pdf-match active';
    page4Slot.append(matchMark);
    runMenuAction('Find in document');
    const searchInput = await screen.findByRole('searchbox');
    fireEvent.change(searchInput, { target: { value: 'quantum' } });
    const matchButton = await screen.findByRole('button', { name: /quantum/i });
    scrollCalls.length = 0;
    fireEvent.click(matchButton);
    expect(scrollCalls.at(-1)?.behavior).toBe('smooth');
    await runPaletteAction('Close document');
    await waitFor(async () => {
      const saved = (await readerStorage.listDocuments()).find((d) => d.name === 'SearchJump.pdf');
      expect(saved?.lastPage).toBe(4);
      expect(saved?.lastAnchor?.page).toBe(4);
    }, { timeout: 2000 });

    // 5) TopBar delayed View Transition: clicking Sepia then Reduced commits Sepia with zero React flushSync warnings.
    let delayedThemeCb: (() => void) | undefined;
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: vi.fn((cb: () => void) => {
        delayedThemeCb = cb;
        return { finished: Promise.resolve(), ready: Promise.resolve(), skipTransition: vi.fn() };
      }),
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Settings opens first: the mocked transition's promises would otherwise settle while it loads.
    await openSettings();
    const reduced = await screen.findByRole('button', { name: 'Reduced' });
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    fireEvent.click(within(document.querySelector<HTMLElement>('.theme-menu-panel')!).getByRole('button', { name: 'Sepia' }));
    fireEvent.click(reduced);
    await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'sepia'));
    delayedThemeCb?.();
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'sepia');
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    smooth.unmount();
  });
});
