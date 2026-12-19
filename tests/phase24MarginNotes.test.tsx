// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { DEFAULT_AMBIENCE, type OpenDocument } from '../src/store/readerState';
import MarginNotesLayer from '../src/components/viewer/MarginNotesLayer';
import { SelectionAnnotationActions } from '../src/components/translation/SelectionAnnotationActions';
import { publishLit } from '../src/store/lampLit';
import { navigateMarginNotes, runSelectionNote } from '../src/store/marginNotesView';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import { TranslationProvider } from '../src/store/useTranslationStore';
import { VocabProvider } from '../src/store/useVocabStore';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import { copyToClipboard } from '../src/utils/clipboard';
import type { AnnotationRecord } from '../src/types';

vi.mock('../src/utils/clipboard', () => ({ copyToClipboard: vi.fn(async () => true) }));
afterEach(() => {
  cleanup();
  publishLit('pane', null);
  vi.restoreAllMocks();
  localStorage.clear();
});
const rects = [{ x: .3, y: .1, width: .2, height: .01 }];
let sequence = 0;
async function setup(mode: 'notes' | 'ticks' = 'notes', focusMode = false) {
  const documentId = 'margin' + sequence++;
  const panel = vi.fn();
  const store = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }), setRightTab: panel } as unknown as ReaderStoreValue;
  let actions!: ReturnType<typeof useAnnotationActions>;
  let history!: ReturnType<typeof useHistoryActions>;
  let selection!: () => void;
  function Pages() {
    actions = useAnnotationActions();
    history = useHistoryActions();
    const [select, show] = useState(false);
    selection = () => show(true);
    return <div className="app-shell" data-focus-mode={focusMode}>
      <div className="reader-scroll" data-window-id="pane" data-marginalia={mode} tabIndex={-1}>
        {[1, 2, 3].map(pageNumber => <div className="page-row" data-marginalia={mode} key={pageNumber}>
          <div className="pdf-page-slot">
            <div className="pdf-page" data-page-number={pageNumber}><div className="annotation-mark" /></div>
            <MarginNotesLayer {...{ pageNumber, documentId, mode }} paneId="pane" active={pageNumber !== 3}
              rotation={0} side="right" width={mode === 'notes' ? 280 : 24} pageWidth={600} pageHeight={800} />
          </div>
        </div>)}
      </div>
      {select && <SelectionAnnotationActions selection={{ text: 'paper', cleanedText: 'paper', pageNumber: 1,
        isSingleWord: false, normalizedRects: rects, contextSentence: 'paper', anchorRect: new DOMRect() }}
        document={{ id: documentId, name: 'Paper.pdf', size: 1, numPages: 3, lastOpenedAt: 1, lastPage: 1 }}
        pending={false} dismiss={() => {}} canOpenInspector={false} />}
    </div>;
  }
  const { container } = render(<HistoryProvider><ReaderContext.Provider value={store}>
    <TranslationProvider><VocabProvider><AnnotationProvider><Pages /></AnnotationProvider></VocabProvider></TranslationProvider>
  </ReaderContext.Provider></HistoryProvider>);
  await act(async () => { history.setActiveDocument(documentId); await actions.openDocument(documentId); });
  const create = async (comment: string, patch: Partial<AnnotationRecord> = {}) => {
    await act(async () => { await actions.create({ documentId, pageNumber: 1, kind: 'highlight',
      color: 'amber', quote: 'Test', rects, comment, ...patch }); });
  };
  await create('First');
  const undo = async () => {
    await act(async () => { history.getSnapshot().toast!.action!.onAction(); });
    await screen.findByRole('article');
  };
  return { create, container, panel, history, undo, selection, records: () => actions.getSnapshot().annotations };
}

it('links articles to the correct mark and quote, retains sticky notes and dims only outside the lit paragraph', async () => {
  const { container, create } = await setup();
  await create('');
  await create('', { kind: 'note', pageNumber: 2 });
  await create('Invisible', { pageNumber: 3 });
  expect(screen.getAllByRole('complementary')).toHaveLength(2);
  expect(screen.getByRole('complementary', { name: 'Notes on page 1' })).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowDown Alt+ArrowUp');
  const [first, second] = screen.getAllByRole('article');
  expect(first).toHaveAccessibleDescription('On “Test”');
  expect(second).toHaveAccessibleDescription('Sticky note');
  fireEvent.pointerEnter(first);
  expect(container.querySelector('.annotation-mark')).toHaveAttribute('data-linked');
  fireEvent.pointerLeave(first);
  expect(container.querySelector('.annotation-mark')).not.toHaveAttribute('data-linked');
  act(() => publishLit('pane', { page: 1, top: .08, bottom: .16 }));
  expect(first.parentElement).not.toHaveAttribute('data-lit');
  expect(second.parentElement).toHaveAttribute('data-lit', 'false');
});

it('moves in reading order across pages in both directions and returns focus on Escape', async () => {
  const { create, container } = await setup();
  await create('Page two', { pageNumber: 2 });
  const [first, second] = screen.getAllByRole('article');
  act(() => { navigateMarginNotes(1); });
  expect(first).toHaveFocus();
  act(() => { navigateMarginNotes(1); });
  expect(second).toHaveFocus();
  act(() => { navigateMarginNotes(-1); });
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, { key: 'Escape' });
  expect(container.querySelector('.reader-scroll')).toHaveFocus();
});

it('defers Chinese IME candidates, commits on Ctrl+Enter, saves on outside press and undoes clearing on Escape', async () => {
  const { records, undo, history } = await setup();
  fireEvent.keyDown(screen.getByRole('article'), { key: 'Enter' });
  const field = screen.getByRole('textbox');
  expect(field).toHaveFocus();
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: '批注' } });
  fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, isComposing: true });
  await new Promise(resolve => setTimeout(resolve, 300));
  expect(records()[0].comment).toBe('First');
  expect(field).toHaveFocus();
  fireEvent.compositionEnd(field);
  fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
  await waitFor(() => expect(records()[0].comment).toBe('批注'));
  fireEvent.doubleClick(screen.getByRole('article'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Edited' } });
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(records()[0].comment).toBe('Edited'));
  fireEvent.doubleClick(screen.getByRole('article'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
  await waitFor(() => expect(history.getSnapshot().toast?.key).toBe('margin.cleared'));
  await undo();
  expect(records()[0].comment).toBe('Edited');
});

it('tabs into the menu, recolors with arrows, copies, opens the inspector, deletes and undoes', async () => {
  const { records, undo, panel } = await setup();
  const menu = () => fireEvent.click(screen.getByRole('button', { name: 'Note actions' }));
  menu();
  const trigger = screen.getByRole('button', { name: 'Note actions' });
  fireEvent.keyDown(trigger, { key: 'Tab' });
  const dots = screen.getByRole('group', { name: 'Change color' }).querySelectorAll('button');
  expect(dots[0]).toHaveFocus();
  fireEvent.keyDown(dots[0], { key: 'ArrowRight' });
  expect(dots[1]).toHaveFocus();
  fireEvent.click(dots[1]);
  await waitFor(() => expect(records()[0].color).toBe('mint'));
  menu();
  fireEvent.click(screen.getByRole('button', { name: 'Copy note' }));
  expect(copyToClipboard).toHaveBeenCalledWith('First');
  menu();
  fireEvent.click(screen.getByRole('button', { name: 'Show in Notes panel' }));
  expect(panel).toHaveBeenCalledWith('annotations', true);
  menu();
  fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
  await waitFor(() => expect(records()).toHaveLength(0));
  await undo();
  expect(records()[0].comment).toBe('First');
});

it('opens an editable tick card and returns focus on Escape or outside click', async () => {
  await setup('ticks');
  const tick = screen.getByRole('button', { name: 'Note: First' });
  fireEvent.click(tick);
  const article = screen.getByRole('article');
  expect(article).toHaveFocus();
  fireEvent.keyDown(article, { key: 'Enter' });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', metaKey: true });
  fireEvent.keyDown(article, { key: 'Escape' });
  expect(tick).toHaveFocus();
  fireEvent.click(tick);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('article')).toBeNull();
  expect(tick).toHaveFocus();
});

it.each(['notes', 'ticks'] as const)('routes N to a new %s editor, spends the hint and keeps an empty new highlight', async mode => {
  const { selection, records, history } = await setup(mode);
  act(selection);
  expect(history.getSnapshot().toast?.key).toBe('margin.hint');
  act(() => { expect(runSelectionNote()).toBe(true); });
  const editor = await screen.findByRole('textbox');
  expect(editor).toHaveFocus();
  fireEvent.blur(editor);
  expect(records()).toHaveLength(2);
  expect(records().some(n => !n.comment && n.kind === 'highlight')).toBe(true);
  expect(localStorage.getItem('lexipdf:hint:marginalia')).toBe('done');
});

it('keeps reading available in focus mode but does not create a note', async () => {
  const { selection } = await setup('notes', true);
  act(selection);
  expect(runSelectionNote()).toBe(false);
  expect(screen.getByRole('article')).toBeVisible();
});

it('expands stacks, collapses them and navigates into hidden notes', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  const { create } = await setup();
  for (const name of ['Second', 'Third', 'Fourth']) await create(name);
  const show = screen.getByRole('button', { name: 'Show 1 more notes' });
  expect(screen.getAllByRole('article')).toHaveLength(3);
  fireEvent.click(show);
  expect(screen.getAllByRole('article')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
  expect(screen.getAllByRole('article')).toHaveLength(3);
  act(() => { screen.getAllByRole('article')[2].focus(); navigateMarginNotes(1); });
  expect(document.activeElement?.textContent).toContain('Fourth');
});

it('opens a clipped area note with More and hides its fade after expansion', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(144);
  const { create } = await setup();
  await create('Long area', { kind: 'area', pageNumber: 2 });
  const article = screen.getAllByRole('article')[1];
  expect(article).toHaveAccessibleDescription('On an area of page 2');
  fireEvent.click(screen.getAllByRole('button', { name: 'More' })[1]);
  expect(article).toHaveAttribute('data-full');
  expect(screen.getAllByRole('button', { name: 'More' })).toHaveLength(1);
});

vi.mock('pdfjs-dist', () => ({
  TextLayer: class { async render() {} update() {} cancel() {} },
}));

it('keeps a real PdfPage at one draw and unchanged width across modes and editing', async () => {
  class Observer { observe() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1372);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  HTMLElement.prototype.scrollTo = vi.fn();
  const draw = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const opened = {
    instance: 12, docMeta: { id: 'draw', numPages: 1 }, outline: [],
    pages: [{ width: 612, height: 792, rotation: 0 }],
    pdfDoc: { getPage: async () => ({
      rotate: 0, render: draw, streamTextContent: () => new ReadableStream(),
      getViewport: ({ scale }: { scale: number }) => ({
        width: 612 * scale, height: 792 * scale, scale, rotation: 0, userUnit: 1,
      }),
    }) },
  } as unknown as OpenDocument;
  let actions!: ReturnType<typeof useAnnotationActions>;
  function Viewer() {
    actions = useAnnotationActions();
    return <PdfViewer opened={opened} />;
  }
  function tree(marginNotes: 'off' | 'auto' | 'ticks') {
    const store = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en', ambience: {
      ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, marginNotes },
    } }), setVisiblePage: vi.fn(), setEffectiveScale: vi.fn(), setPreferences: vi.fn() };
    return <ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
      <AnnotationProvider><Viewer /></AnnotationProvider>
    </ReaderContext.Provider>;
  }
  try {
    const { container, rerender } = render(tree('off'));
    await act(async () => {
      await actions.openDocument('draw');
      await actions.create({ documentId: 'draw', pageNumber: 1, kind: 'highlight', color: 'amber', quote: 'Quote', rects, comment: 'Here' });
    });
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    const page = container.querySelector<HTMLElement>('.pdf-page')!;
    const width = page.style.width;
    rerender(tree('auto'));
    fireEvent.doubleClick(await screen.findByRole('article'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Here\nand there' } });
    fireEvent.blur(screen.getByRole('textbox'));
    rerender(tree('ticks'));
    await screen.findByRole('button', { name: 'Note: Here' });
    rerender(tree('off'));
    expect(page.style.width).toBe(width);
    expect(draw).toHaveBeenCalledTimes(1);
  } finally {
    cleanup();
    pageRenderCache.clearAll();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
    vi.unstubAllGlobals();
  }
});
