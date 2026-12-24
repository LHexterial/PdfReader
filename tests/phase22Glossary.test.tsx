// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { LeftSidebar } from '../src/components/layout/LeftSidebar';
import GlossaryPanel from '../src/components/layout/GlossaryPanel';
import GlossaryRuntime, { findReferencesPage, GLOSSARY_SCAN_DELAY_MS } from '../src/components/learning/GlossaryRuntime';
import { PageBilingualPanel } from '../src/components/translation/PageBilingualPanel';
import { SelectionAnnotationActions } from '../src/components/translation/SelectionAnnotationActions';
import { TranslationCard } from '../src/components/translation/TranslationCard';
import { termId } from '../src/core/glossary/glossaryPrompt';
import {
  getGlossaryRequest, getOutlineMode, openGlossary, resetGlossaryViewForTests,
} from '../src/store/glossaryView';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument, ReaderState } from '../src/store/readerState';
import { AnnotationProvider } from '../src/store/useAnnotationStore';
import { getWordMarkInputs } from '../src/store/wordMarkSources';
import { addTerm, applyDetection, getGlossary, restoreDefinitionPositions, syncGlossary } from '../src/store/useGlossary';
import { createHistoryStore, HistoryProvider } from '../src/store/useHistoryStore';
import { setMotionPreference } from '../src/utils/motion';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { createTranslationStore, TranslationProvider } from '../src/store/useTranslationStore';
import { VocabProvider } from '../src/store/useVocabStore';
import type { DocumentGlossary, GlossaryTerm, PageParagraph, ParagraphTranslation, PdfDocumentMeta, SelectionPayload } from '../src/types';

vi.mock('../src/core/storage/db', () => ({
  subscribeDocumentRemoved: () => () => {},
  translationStorage: {
    readSettings: vi.fn(async () => undefined),
    writeSettings: vi.fn(async () => {}),
    readCache: vi.fn(async () => undefined),
    writeCache: vi.fn(async () => {}),
    clearCache: vi.fn(async () => {}),
  },
  annotationStorage: { listByDocument: vi.fn(async () => []), list: vi.fn(async () => []) },
  vocabStorage: { list: vi.fn(async () => []) },
  bookmarkStorage: { listByDocument: vi.fn(async () => []) },
}));

vi.mock('../src/core/translation/customDict', () => ({
  customDictionary: { count: vi.fn(async () => 0), lookup: vi.fn(async () => undefined) },
}));

vi.mock('../src/core/pdf/paragraphCache', async (actual) => {
  const real = await actual<typeof import('../src/core/pdf/paragraphCache')>();
  return {
    ...real,
    readerIdle: vi.fn(async () => {}),
    loadHashedPageParagraphs: vi.fn(async () => []),
  };
});

function makeDoc(id: string, name: string, glossary?: DocumentGlossary, outline: OpenDocument['outline'] = []): OpenDocument {
  const docMeta: PdfDocumentMeta = {
    id, name, size: 1024, numPages: 12, lastPage: 1, lastOpenedAt: 1, glossary,
  };
  return {
    instance: Number(id.replace(/\D/g, '')) || 1,
    docMeta,
    rawBytes: new Uint8Array(new ArrayBuffer(0)),
    pdfDoc: { numPages: 12 } as unknown as PDFDocumentProxy,
    pages: Array.from({ length: 12 }, (_, i) => ({ pageNumber: i + 1, width: 612, height: 792, rotation: 0 })),
    outline,
  };
}

function makeReader(opened: OpenDocument, extraTabs: OpenDocument[] = [], deskGlossary?: GlossaryTerm[]) {
  const listeners = new Set<() => void>();
  const base = initialState({ ...DEFAULT_PREFERENCES, locale: 'en', leftSidebarOpen: true, glossary: deskGlossary });
  let state: ReaderState = {
    ...base,
    deskOpen: false,
    leftTab: 'outline',
    opened,
    tabs: [opened, ...extraTabs].map((doc, idx) => ({
      tabId: `tab-${idx}`,
      documentId: doc.docMeta.id,
      docMeta: doc.docMeta,
      runtime: doc,
      currentPage: 1,
      effectiveScale: 1,
      fitMode: 'fit-width' as const,
      rotation: 0 as const,
      history: { entries: [], index: -1 },
      search: { searchQuery: '', searchMatches: [], activeMatchIndex: -1, isSearching: false, searchError: null },
      lastActiveAt: 1,
    })),
  };
  const goToPage = vi.fn();
  const setLeftTab = vi.fn((tab: ReaderState['leftTab']) => {
    state = { ...state, leftTab: tab };
    listeners.forEach((fn) => fn());
  });
  const setPreferences = vi.fn((patch: Partial<ReaderState['preferences']>) => {
    state = { ...state, preferences: { ...state.preferences, ...patch } };
    listeners.forEach((fn) => fn());
  });
  const patchDocumentMeta = vi.fn((documentId: string, patch: Partial<PdfDocumentMeta>) => {
    state = {
      ...state,
      opened: state.opened?.docMeta.id === documentId
        ? { ...state.opened, docMeta: { ...state.opened.docMeta, ...patch } }
        : state.opened,
      tabs: state.tabs.map((tab) => tab.documentId === documentId
        ? {
            ...tab,
            docMeta: { ...tab.docMeta, ...patch },
            runtime: tab.runtime ? { ...tab.runtime, docMeta: { ...tab.runtime.docMeta, ...patch } } : null,
          }
        : tab),
    };
    listeners.forEach((fn) => fn());
  });
  const store = {
    get state() { return state; },
    recents: [],
    cachedRecentIds: new Set<string>(),
    goToPage,
    setLeftTab,
    setPreferences,
    patchDocumentMeta,
    editInferredOutline: vi.fn(),
    getReaderState: () => state,
    getOpenedDocument: () => state.opened,
    getSnapshot: () => ({ state, recents: [], cachedRecentIds: new Set<string>() }),
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  } as unknown as ReaderStoreValue;
  return { store, goToPage, setLeftTab, setPreferences, patchDocumentMeta, getState: () => state };
}

function makeSelection(text: string): SelectionPayload {
  return {
    text,
    cleanedText: text,
    isSingleWord: !/\s/.test(text.trim()),
    pageNumber: 1,
    contextSentence: `Context with ${text}.`,
    anchorRect: { top: 10, left: 10, right: 80, bottom: 24, width: 70, height: 14 },
    normalizedRects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.02 }],
  };
}

describe('WP9 · Glossary panel, switcher, selection action and AI notes', () => {
  beforeEach(() => {
    resetGlossaryViewForTests();
  });

  afterEach(() => {
    cleanup();
    resetGlossaryViewForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hides the Contents · Glossary switcher without terms and remembers mode per document', async () => {
    const docA = makeDoc('doc-1', 'Paper A', undefined, [{ id: 's1', title: 'Intro', pageNumber: 1, items: [] }]);
    const { store: storeA } = makeReader(docA);
    const { unmount } = render(
      <ReaderContext.Provider value={storeA}>
        <LeftSidebar opened={docA} />
      </ReaderContext.Provider>,
    );
    expect(screen.queryByRole('radiogroup', { name: 'Outline view' })).toBeNull();
    expect(screen.getByText('Intro')).toBeInTheDocument();
    unmount();

    const glossary: DocumentGlossary = {
      algorithm: 1,
      items: [{ id: termId('LLM'), term: 'LLM', expansion: 'Large Language Model', translation: '', source: 'detected', firstPage: 2 }],
    };
    const docB = makeDoc('doc-2', 'Paper B', glossary, [{ id: 's1', title: 'Intro', pageNumber: 1, items: [] }]);
    const history = createHistoryStore();
    const { store: storeB } = makeReader(docB);
    syncGlossary(storeB, history, [{ id: docB.docMeta.id, glossary }]);

    render(
      <HistoryProvider>
        <ReaderContext.Provider value={storeB}>
          <LeftSidebar opened={docB} />
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    const switcher = screen.getByRole('radiogroup', { name: 'Outline view' });
    expect(within(switcher).getByRole('radio', { name: 'Contents' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(switcher).getByRole('radio', { name: 'Glossary' }));
    expect(getOutlineMode('doc-2')).toBe('glossary');
    expect(getOutlineMode('doc-1')).toBe('contents');
    expect(await screen.findByText('Large Language Model')).toBeInTheDocument();
    expect(screen.getByText('from p. 2')).toBeInTheDocument();
    expect(screen.getByText('Detected · may be incomplete')).toBeInTheDocument();
  });

  it('supports filter, inline edit keys, add term, undoable remove, use everywhere, empty and no-match states', async () => {
    const docA = makeDoc('doc-1', 'Paper A');
    const docB = makeDoc('doc-2', 'Paper B');
    const history = createHistoryStore();
    history.setActiveDocument('doc-1');
    const { store, goToPage, getState } = makeReader(docA, [docB]);
    syncGlossary(store, history, [{ id: 'doc-1' }, { id: 'doc-2' }]);

    const Wrapper = () => (
      <ReaderContext.Provider value={store}>
        <GlossaryPanel opened={getState().opened!} goToPage={goToPage} />
      </ReaderContext.Provider>
    );

    const { rerender } = render(<Wrapper />);
    // Empty state
    expect(screen.getByText('No terms yet')).toBeInTheDocument();
    expect(screen.getByText('Terms you add or that the document defines appear here')).toBeInTheDocument();

    // Add a term from empty state
    fireEvent.click(screen.getByRole('button', { name: 'Add term' }));
    fireEvent.change(screen.getByLabelText('Term'), { target: { value: 'RLHF' } });
    fireEvent.change(screen.getByLabelText('Full form'), { target: { value: 'Reinforcement Learning from Human Feedback' } });
    fireEvent.change(screen.getByLabelText('Translation'), { target: { value: '基于人类反馈的强化学习' } });
    fireEvent.submit(screen.getByLabelText('Term').closest('form')!);
    rerender(<Wrapper />);

    expect(screen.getByText('RLHF')).toBeInTheDocument();
    expect(screen.getByText('R')).toBeInTheDocument();
    expect(screen.getByText('基于人类反馈的强化学习')).toBeInTheDocument();

    // Apply detected LLM term
    act(() => {
      applyDetection('doc-1', [{
        id: termId('LLM'), term: 'LLM', expansion: 'Large Language Model', translation: '',
        source: 'detected', firstPage: 3, firstTop: 0.25, definedAt: { page: 3, paragraph: 0, sentence: 0 },
      }]);
    });
    rerender(<Wrapper />);
    expect(screen.getByText('LLM')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('from p. 3')).toBeInTheDocument();

    const lists = document.querySelectorAll('ul.glossary-list');
    expect(lists).toHaveLength(1);
    expect([...lists[0].querySelectorAll('.glossary-letter')].map(node => node.textContent)).toEqual(['L', 'R']);
    expect(lists[0].querySelectorAll(':scope > .glossary-row')).toHaveLength(2);

    // Page ref jumps
    fireEvent.click(screen.getByRole('button', { name: 'p. 3' }));
    expect(goToPage).toHaveBeenCalledWith(3, 0.25);

    // Filter + no-match state
    const filter = screen.getByRole('searchbox', { name: 'Filter terms' });
    fireEvent.change(filter, { target: { value: 'zzz' } });
    expect(screen.getByText('No terms match')).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: '' } });

    // Inline edit via double-click, Esc cancels
    fireEvent.doubleClick(screen.getByText('LLM'));
    expect(screen.getByLabelText('Term')).toHaveValue('LLM');
    fireEvent.keyDown(screen.getByLabelText('Term'), { key: 'Escape' });
    expect(screen.queryByLabelText('Term')).toBeNull();

    // Inline edit via Edit button, Enter saves translation
    fireEvent.click(screen.getByRole('button', { name: 'Edit “LLM”' }));
    const transInput = screen.getByLabelText('Translation');
    fireEvent.change(transInput, { target: { value: '大语言模型' } });
    fireEvent.submit(transInput.closest('form')!);
    rerender(<Wrapper />);
    expect(screen.getByText('大语言模型')).toBeInTheDocument();
    expect(screen.queryByText('Detected · may be incomplete')).toBeNull();

    // Use in all documents propagates to doc-2
    fireEvent.click(screen.getByRole('button', { name: 'More for “LLM”' }));
    const menu = screen.getByRole('menu', { name: 'More for “LLM”' });
    expect(within(menu).getByRole('menuitem', { name: 'Remove' })).toBeVisible();
    fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Use in all documents' }));
    expect(getGlossary('doc-2').some((t) => t.term === 'LLM')).toBe(true);

    // Remove and undo
    fireEvent.click(screen.getByRole('button', { name: 'More for “RLHF”' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    rerender(<Wrapper />);
    expect(screen.queryByText('RLHF')).toBeNull();
    await act(async () => { await history.undo(); });
    rerender(<Wrapper />);
    expect(screen.getByText('RLHF')).toBeInTheDocument();
  });

  it('removes a term at once, so leaving the panel straight away cannot bring it back', () => {
    // A browser reports animations, which made the removal wait for the row to fade.
    Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [] });
    setMotionPreference('full');
    try {
      const history = createHistoryStore();
      history.setActiveDocument('doc-1');
      const { store, goToPage, getState } = makeReader(makeDoc('doc-1', 'Paper A'));
      syncGlossary(store, history, [{ id: 'doc-1' }]);
      for (const term of ['Alpha', 'Beta', 'Bravo']) addTerm('doc-1', { term, expansion: '', translation: '' });
      const view = render(<ReaderContext.Provider value={store}>
        <GlossaryPanel opened={getState().opened!} goToPage={goToPage} />
      </ReaderContext.Provider>);
      const rows = () => [...document.querySelectorAll<HTMLElement>('.glossary-list > li')].map((row) => row.dataset.row);
      expect(rows()).toEqual(['letter:A', 'term:alpha', 'letter:B', 'term:beta', 'term:bravo'].map((id) => id.startsWith('term:')
        ? `term:${termId(id.slice(5))}` : id));

      fireEvent.click(screen.getByRole('button', { name: 'More for “Alpha”' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
      view.unmount();
      expect(getGlossary('doc-1').map(({ term }) => term)).toEqual(['Beta', 'Bravo']);
    } finally {
      Reflect.deleteProperty(Element.prototype, 'getAnimations');
      setMotionPreference('system');
    }
  });

  it('adds selection (1-6 words, <= 80 chars) to glossary and pre-fills the panel', async () => {
    const doc = makeDoc('doc-1', 'Paper');
    const dismiss = vi.fn();
    const { store } = makeReader(doc);

    const renderActions = (text: string) => render(
      <HistoryProvider>
        <ReaderContext.Provider value={store}>
          <TranslationProvider>
            <AnnotationProvider>
              <VocabProvider>
                <SelectionAnnotationActions
                  selection={makeSelection(text)} document={doc.docMeta} pending={false} dismiss={dismiss} canOpenInspector />
              </VocabProvider>
            </AnnotationProvider>
          </TranslationProvider>
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    // 7 words -> hidden
    const { unmount } = renderActions('one two three four five six seven');
    expect(screen.queryByRole('button', { name: 'Add to glossary' })).toBeNull();
    unmount();

    // > 80 chars -> hidden
    const { unmount: unmount2 } = renderActions('a'.repeat(81));
    expect(screen.queryByRole('button', { name: 'Add to glossary' })).toBeNull();
    unmount2();

    // 2 words <= 80 chars -> shown, opens glossary with draft and dismisses popover
    renderActions('attention head');
    fireEvent.click(screen.getByRole('button', { name: 'Add to glossary' }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(getGlossaryRequest()).toMatchObject({ documentId: 'doc-1', addDraft: 'attention head' });

    // Panel consumes request and pre-fills Term input
    const history = createHistoryStore();
    syncGlossary(store, history, [{ id: 'doc-1' }]);
    render(
      <ReaderContext.Provider value={store}>
        <GlossaryPanel opened={doc} goToPage={vi.fn()} />
      </ReaderContext.Provider>,
    );
    expect(await screen.findByLabelText('Term')).toHaveValue('attention head');
  });

  it('renders "Using your glossary" in TranslationCard and filters GlossaryPanel on click', async () => {
    const llmId = termId('LLM');
    const rlhfId = termId('RLHF');
    const glossary: DocumentGlossary = {
      algorithm: 1,
      items: [
        { id: llmId, term: 'LLM', expansion: 'Large Language Model', translation: '大语言模型', source: 'reader' },
        { id: rlhfId, term: 'RLHF', expansion: 'RL from Human Feedback', translation: '', source: 'reader' },
      ],
    };
    const doc = makeDoc('doc-1', 'Paper', glossary);
    const history = createHistoryStore();
    const { store } = makeReader(doc);
    syncGlossary(store, history, [{ id: 'doc-1', glossary }]);

    render(
      <HistoryProvider>
        <ReaderContext.Provider value={store}>
          <TranslationProvider>
            <TranslationCard query="LLM" pending={false} result={{
              query: 'LLM', cleanedText: 'LLM', summaryZh: '大语言模型', meanings: [],
              source: 'ai', isWord: true, timestamp: 1, glossaryTerms: [llmId],
            }} />
            <GlossaryPanel opened={doc} goToPage={vi.fn()} />
          </TranslationProvider>
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    const usedBtn = screen.getByRole('button', { name: 'Show the 1 glossary terms used' });
    expect(usedBtn).toHaveTextContent('Using your glossary');
    fireEvent.click(usedBtn);

    await waitFor(() => {
      expect(screen.queryByText('RLHF')).toBeNull();
    });
    expect(screen.getByText('Large Language Model')).toBeInTheDocument();
  });

  it('shows outdated note in PageBilingualPanel and keeps old text while retranslating on click', async () => {
    const paragraph: PageParagraph = {
      id: 'p1', pageNumber: 1, index: 0, text: 'An LLM generates tokens.', rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.1 },
    };
    const paragraph2: PageParagraph = {
      id: 'p2', pageNumber: 1, index: 1, text: 'Another unrelated sentence.', rect: { x: 0.1, y: 0.3, width: 0.8, height: 0.1 },
    };
    const doc = makeDoc('doc-1', 'Paper');
    const { store } = makeReader(doc);

    let resolveStream!: (text: string) => void;
    const listeners = new Set<() => void>();
    const translationsMap: Record<string, ParagraphTranslation> = {
      p1: { paragraphId: 'p1', source: 'cache', translatedText: '旧译文', outdated: true, glossaryTerms: [termId('LLM')] },
      p2: { paragraphId: 'p2', source: 'cache', translatedText: '另一段译文' },
    };
    const bilingualState = {
      ...createTranslationStore().getSnapshot(),
      bilingualPageKey: JSON.stringify(['doc-1', 1]),
      paragraphs: [paragraph, paragraph2],
      paragraphTranslations: translationsMap,
      bilingualLoading: false,
      bilingualRunning: false,
    };
    const translateParagraph = vi.fn((p: PageParagraph, refresh?: boolean) => {
      if (refresh) {
        bilingualState.paragraphTranslations[p.id] = {
          ...bilingualState.paragraphTranslations[p.id], pending: true,
        };
        listeners.forEach((fn) => fn());
        return new Promise<void>((resolve) => {
          resolveStream = (newText: string) => {
            bilingualState.paragraphTranslations[p.id] = {
              paragraphId: p.id, source: 'ai', translatedText: newText, glossaryTerms: [termId('LLM')],
            };
            listeners.forEach((fn) => fn());
            resolve();
          };
        });
      }
      return Promise.resolve();
    });

    const translationMock = {
      ...createTranslationStore(),
      subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
      getSnapshot: () => bilingualState,
      loadPageParagraphs: vi.fn(async () => {}),
      stopBilingual: vi.fn(),
      translateParagraph,
      translateAllParagraphs: vi.fn(async () => {}),
      patchParagraphTranslation: vi.fn(),
    };

    const mod = await import('../src/store/useTranslationStore');
    vi.spyOn(mod, 'useTranslationActions').mockReturnValue(translationMock as never);
    vi.spyOn(mod, 'useTranslationState').mockImplementation(() => {
      const [, bump] = React.useState(0);
      React.useEffect(() => translationMock.subscribe(() => bump((n) => n + 1)), []);
      return translationMock.getSnapshot();
    });

    render(
      <HistoryProvider>
        <ReaderContext.Provider value={store}>
          <AnnotationProvider>
            <PageBilingualPanel opened={doc} pageNumber={1} />
          </AnnotationProvider>
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    // Only p1 shows outdated note and "Using your glossary"
    expect(screen.getAllByText('Glossary changed')).toHaveLength(1);
    expect(screen.getAllByText('Using your glossary')).toHaveLength(1);

    // Click "Translate again": old text stays visible while pending, then replaced by new stream
    fireEvent.click(screen.getByRole('button', { name: 'Translate again' }));
    expect(translateParagraph).toHaveBeenCalledWith(paragraph, true);
    expect(screen.getByText('旧译文')).toBeInTheDocument();
    expect(screen.getByText('Translating…')).toBeInTheDocument();

    act(() => resolveStream('大语言模型生成词元。'));
    expect(await screen.findByText('大语言模型生成词元。')).toBeInTheDocument();
    expect(screen.queryByText('Glossary changed')).toBeNull();
  });

  it('finds References page from outline and opens sidebar when openGlossary is triggered via GlossaryRuntime', () => {
    expect(findReferencesPage([
      { id: '1', title: 'Introduction', pageNumber: 1, items: [] },
      { id: '2', title: 'References', pageNumber: 10, items: [] },
    ])).toEqual({ page: 10 });
    expect(findReferencesPage([
      { id: '1', title: '参考文献', pageNumber: 8, items: [] },
    ])).toEqual({ page: 8 });
    expect(GLOSSARY_SCAN_DELAY_MS).toBe(5000);

    const doc = makeDoc('doc-1', 'Paper');
    const { store, setLeftTab, setPreferences } = makeReader(doc);
    render(
      <HistoryProvider>
        <ReaderContext.Provider value={store}>
          <GlossaryRuntime />
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    act(() => {
      openGlossary({ documentId: 'doc-1', addDraft: 'RLHF' });
    });
    expect(setLeftTab).toHaveBeenCalledWith('outline');
    expect(setPreferences).toHaveBeenCalledWith({ leftSidebarOpen: true });
    expect(getOutlineMode('doc-1')).toBe('glossary');
  });

  it.each(['failed', 'stopped'])('retains the outdated flag after a %s retranslation', async error => {
    const paragraph: PageParagraph = {
      id: 'p1', pageNumber: 1, index: 0, text: 'An LLM generates tokens.', rect: { x: 0, y: 0, width: 1, height: 1 },
    };
    const cache = await import('../src/core/pdf/paragraphCache');
    vi.mocked(cache.loadHashedPageParagraphs).mockResolvedValueOnce([paragraph]);
    const translation = await import('../src/core/translation/paragraphTranslation');
    vi.spyOn(translation, 'readCachedParagraphTranslation').mockResolvedValueOnce({
      paragraphId: paragraph.id, source: 'cache', translatedText: '旧译文', outdated: true,
    });
    const store = createTranslationStore();
    await store.loadPageParagraphs(makeDoc('retry', 'Paper'), 1);
    vi.spyOn(translation, 'translatePageParagraph').mockImplementationOnce(async (_, _id, _settings, delta) => {
      delta('新');
      if (error === 'stopped') store.stopBilingual();
      throw new Error(error);
    });
    await store.translateParagraph(paragraph, true);
    expect(store.getSnapshot().paragraphTranslations.p1).toMatchObject({ pending: false, error, outdated: true });
  });

  it('restores definition positions by id when a reader adds a term during page loading', async () => {
    const id = 'restore';
    const doc = makeDoc(id, 'Paper', { algorithm: 1, items: [{
      id: termId('LLM'), term: 'LLM', expansion: 'Large Language Model', translation: '', source: 'detected', firstPage: 1,
    }] });
    syncGlossary(makeReader(doc).store, createHistoryStore(), [doc.docMeta]);
    const text = 'A Large Language Model (LLM) processes sequences of tokens.';
    await restoreDefinitionPositions(id, {
      numPages: 1,
      load: async pageNumber => {
        addTerm(id, { term: 'RLHF', expansion: '', translation: '' });
        return { pageNumber, paragraphs: [{ index: 0, text, sentences: [{ start: 0, end: text.length }],
          tokens: [], rect: { x: 0, y: 0, width: 1, height: 1 } }] };
      },
    }, new AbortController().signal);
    expect(getWordMarkInputs(id).terms).toMatchObject([
      { term: 'LLM', definedAt: { page: 1, paragraph: 0, sentence: 0 } }, { term: 'RLHF' },
    ]);
  });

  it('scans after 5 s despite a level update, detects LLM/RLHF and skips References', async () => {
    vi.useFakeTimers();
    const pageTextMod = await import('../src/core/pdf/pageText');
    const pages = new Map<number, string>([
      [1, 'A Large Language Model (LLM) processes sequences of tokens.'],
      [2, 'We align models with Reinforcement Learning from Human Feedback (RLHF).'],
      [12, 'References: Generative Pretrained Transformer (GPT) in Proceedings.'],
    ]);
    vi.spyOn(pageTextMod, 'createPageTextSource').mockReturnValue({
      numPages: 12,
      load: async (pageNumber) => {
        const text = pages.get(pageNumber) ?? `Body paragraph on page ${pageNumber}.`;
        return {
          pageNumber,
          paragraphs: [{
            index: 0,
            text,
            sentences: [{ start: 0, end: text.length }],
            tokens: [],
            rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.1 },
          }],
        };
      },
    });
    const doc = makeDoc('paper-12', 'longPaper.pdf', undefined, [
      { id: '1', title: 'Introduction', pageNumber: 1, items: [] },
      { id: '2', title: 'References', pageNumber: 12, items: [] },
    ]);
    const { store, patchDocumentMeta } = makeReader(doc);
    render(
      <HistoryProvider>
        <ReaderContext.Provider value={store}>
          <GlossaryRuntime />
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    act(() => vi.advanceTimersByTime(3000));
    act(() => patchDocumentMeta(doc.docMeta.id, { level: {
      band: 'comfortable', computedAt: 1, coverage: 0.9, knownVersion: 1, tier: 'ielts',
      sampled: false, hardWords: [], recognised: 500,
    } }));
    expect(pageTextMod.createPageTextSource).not.toHaveBeenCalled();
    patchDocumentMeta.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(GLOSSARY_SCAN_DELAY_MS - 3000);
    });
    vi.useRealTimers();

    await waitFor(() => {
      expect(patchDocumentMeta).toHaveBeenCalled();
    });
    const terms = getGlossary('paper-12');
    expect(terms.map((item) => item.term)).toEqual(expect.arrayContaining(['LLM', 'RLHF']));
    expect(terms.some((item) => item.term === 'GPT')).toBe(false);
  });
});
