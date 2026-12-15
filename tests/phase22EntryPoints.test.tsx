// @vitest-environment jsdom
import { useEffect, useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pageText from '../src/core/pdf/pageText';
import CommandPalette from '../src/components/layout/CommandPalette';
import { ShortcutsContent } from '../src/components/layout/ShortcutsModal';
import { ShellCommandsProvider } from '../src/components/layout/shellActions';
import type { ShellCommands } from '../src/components/layout/shellActions';
import { getReviewDeckOptions, getReviewDeckOpen, closeReviewDeck } from '../src/components/vocab/reviewDeckState';
import { getGlossaryRequest, resetGlossaryViewForTests } from '../src/store/glossaryView';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument, ReaderState } from '../src/store/readerState';
import { AnnotationProvider } from '../src/store/useAnnotationStore';
import { BookmarkProvider } from '../src/store/useBookmarkStore';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';
import { VocabProvider } from '../src/store/useVocabStore';
import type { PdfDocumentMeta, ReadingLevel, SelectionPayload, UiLocaleSetting } from '../src/types';

vi.mock('../src/core/storage/db', () => ({
  subscribeDocumentRemoved: () => () => {},
  knownWordsStorage: { get: async () => ({ entropy: { lemma: 'entropy', at: 1, source: 'reader' } }) },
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
  readingStatsStorage: { readGlossExposure: vi.fn(async () => ({})), writeGlossExposure: vi.fn(async () => {}) },
}));

vi.mock('../src/core/translation/customDict', () => ({
  customDictionary: { count: vi.fn(async () => 0), lookup: vi.fn(async () => undefined) },
}));

function makeDoc(id: string, level?: ReadingLevel): OpenDocument {
  const docMeta: PdfDocumentMeta = {
    id, name: 'paper.pdf', size: 1024, numPages: 12, lastPage: 1, lastOpenedAt: 1, level,
  };
  return {
    instance: 1,
    docMeta,
    rawBytes: new Uint8Array(new ArrayBuffer(0)),
    pdfDoc: { numPages: 12 } as unknown as PDFDocumentProxy,
    pages: Array.from({ length: 12 }, (_, i) => ({ pageNumber: i + 1, width: 612, height: 792, rotation: 0 })),
    outline: [],
  };
}

function makeReader(options: {
  opened: OpenDocument | null;
  locale?: UiLocaleSetting;
  vocabulary?: ReaderState['preferences']['vocabulary'];
}) {
  const listeners = new Set<() => void>();
  const base = initialState({ ...DEFAULT_PREFERENCES, locale: options.locale ?? 'en', vocabulary: options.vocabulary });
  let state: ReaderState = {
    ...base,
    deskOpen: !options.opened,
    opened: options.opened,
    tabs: options.opened ? [{
      tabId: 'tab-0',
      documentId: options.opened.docMeta.id,
      docMeta: options.opened.docMeta,
      runtime: options.opened,
      currentPage: 1,
      effectiveScale: 1,
      fitMode: 'fit-width',
      rotation: 0,
      history: { entries: [], index: -1 },
      search: { searchQuery: '', searchMatches: [], activeMatchIndex: -1, isSearching: false, searchError: null },
      lastActiveAt: 1,
    }] : [],
  };
  const setPreferences = vi.fn((patch: Partial<ReaderState['preferences']>) => {
    state = { ...state, preferences: { ...state.preferences, ...patch } };
    listeners.forEach((fn) => fn());
  });
  const store = {
    get state() { return state; },
    recents: [],
    cachedRecentIds: new Set<string>(),
    canGoBack: false,
    canGoForward: false,
    setPreferences,
    patchDocumentMeta: vi.fn(),
    goToPage: vi.fn(),
    switchTab: vi.fn(),
    openRecent: vi.fn(),
    closeDocument: vi.fn(),
    openDesk: vi.fn(),
    closeDesk: vi.fn(),
    goBack: vi.fn(),
    goForward: vi.fn(),
    splitWindow: vi.fn(),
    getReaderState: () => state,
    getOpenedDocument: () => state.opened,
    getSnapshot: () => ({ state, recents: [], cachedRecentIds: new Set<string>() }),
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  } as unknown as ReaderStoreValue;
  return { store, setPreferences, getState: () => state };
}

function makeCommands(): ShellCommands {
  return {
    openPicker: vi.fn(),
    openSearch: vi.fn(),
    openSettings: vi.fn(),
    openCommandPalette: vi.fn(),
    openBufferList: vi.fn(),
    openToolbarEditor: vi.fn(),
    focused: false,
    toggleFocusMode: vi.fn(),
    toggleLamp: vi.fn(),
    toggleRuler: vi.fn(),
    setTheme: vi.fn(),
  };
}

function SelectionSeeder({ selection }: { selection?: SelectionPayload }) {
  const actions = useTranslationActions();
  if (selection && actions.getSnapshot().activeSelection !== selection) {
    // Seed activeSelection synchronously for palette tests.
    actions.select(selection);
  }
  return null;
}

function renderPalette(opts: {
  opened: OpenDocument | null;
  locale?: UiLocaleSetting;
  vocabulary?: ReaderState['preferences']['vocabulary'];
  selection?: SelectionPayload;
  commands?: ShellCommands;
}) {
  const reader = makeReader(opts);
  const commands = opts.commands ?? makeCommands();
  const onClose = vi.fn();
  function Host() {
    const [, bump] = useState(0);
    useEffect(() => (reader.store as unknown as { subscribe: (fn: () => void) => () => void }).subscribe(() => bump((n) => n + 1)), []);
    const value = Object.assign(Object.create(Object.getPrototypeOf(reader.store)), reader.store, { state: reader.getState() }) as ReaderStoreValue;
    return (
      <HistoryProvider>
        <ReaderContext.Provider value={value}>
          <BookmarkProvider>
            <AnnotationProvider>
              <VocabProvider>
                <TranslationProvider>
                  {opts.selection && <SelectionSeeder selection={opts.selection} />}
                  <ShellCommandsProvider value={commands}>
                    <CommandPalette onClose={onClose} />
                  </ShellCommandsProvider>
                </TranslationProvider>
              </VocabProvider>
            </AnnotationProvider>
          </BookmarkProvider>
        </ReaderContext.Provider>
      </HistoryProvider>
    );
  }
  const view = render(<Host />);
  return { ...view, ...reader, commands, onClose };
}

describe('WP10 · Entry points (Command palette & Shortcuts reference)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetGlossaryViewForTests();
    closeReviewDeck();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open'); });
  });

  afterEach(() => {
    cleanup();
    resetGlossaryViewForTests();
    closeReviewDeck();
    window.getSelection()?.removeAllRanges();
    vi.restoreAllMocks();
  });

  it('disables document- and selection-dependent commands appropriately when no doc or selection exists', () => {
    const { unmount } = renderPalette({ opened: null });
    const input = screen.getByRole('combobox');

    fireEvent.change(input, { target: { value: 'preview words' } });
    const previewOption = screen.getByRole('option', { name: /Preview words in this document/ });
    expect(previewOption).toHaveAttribute('aria-disabled', 'true');
    expect(previewOption).toHaveTextContent('open a document first');

    fireEvent.change(input, { target: { value: 'open glossary' } });
    expect(screen.getByRole('option', { name: /Open glossary/ })).toHaveAttribute('aria-disabled', 'true');

    fireEvent.change(input, { target: { value: 'add selection to glossary' } });
    expect(screen.getByRole('option', { name: /Add selection to glossary/ })).toHaveAttribute('aria-disabled', 'true');
    unmount();

    // Open document without selection: preview + open glossary enabled, add selection disabled
    renderPalette({ opened: makeDoc('doc-1') });
    const input2 = screen.getByRole('combobox');
    fireEvent.change(input2, { target: { value: 'open glossary' } });
    expect(screen.getByRole('option', { name: /Open glossary/ })).not.toHaveAttribute('aria-disabled', 'true');

    fireEvent.change(input2, { target: { value: 'add selection to glossary' } });
    expect(screen.getByRole('option', { name: /Add selection to glossary/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it.each(['', 'textLayer', 'pdf-page'])('scopes browser selections to PDF content (class "%s")', async className => {
    const paragraph = document.createElement('p');
    paragraph.className = className;
    paragraph.textContent = 'selected text';
    document.body.append(paragraph);
    try {
      window.getSelection()!.selectAllChildren(paragraph);
      renderPalette({ opened: makeDoc('doc-1') });
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'add selection' } });
      const option = screen.getByRole('option', { name: /Add selection to glossary/ });
      if (!className) expect(option).toHaveAttribute('aria-disabled', 'true');
      else {
        fireEvent.click(option);
        await waitFor(() => expect(getGlossaryRequest()?.addDraft).toBe('selected text'));
      }
    } finally { paragraph.remove(); }
  });

  it('refreshes stale and missing previews before runtime mount and opens glossary and settings', async () => {
    const level: ReadingLevel = {
      coverage: 0.94, band: 'demanding', computedAt: 1, knownVersion: 0,
      tier: 'cet4', sampled: false, hardWords: ['entropy', 'stochastic'], recognised: 500,
    };
    const commands = makeCommands();
    const selection: SelectionPayload = {
      text: 'attention head', cleanedText: 'attention head', isSingleWord: false,
      pageNumber: 1, contextSentence: 'An attention head projects queries.',
      anchorRect: { top: 0, left: 0, right: 50, bottom: 16, width: 50, height: 16 },
      normalizedRects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.02 }],
    };

    // The palette is mounted without VocabularyRuntime. A stale list must be replaced by the scan.
    const tokens = Array.from({ length: 300 }, (_, i) => {
      const normalized = i % 2 ? 'ubiquitous' : 'entropy';
      return { normalized, surface: normalized, lemmas: [normalized], sentence: 0, start: 0, end: normalized.length };
    });
    const createSource = vi.spyOn(pageText, 'createPageTextSource').mockReturnValue({
      numPages: 1,
      load: async () => ({ pageNumber: 1, paragraphs: [{
        tokens, index: 0, text: '', sentences: [], rect: { x: 0, y: 0, width: 1, height: 1 },
      }] }),
    });
    const { unmount, store } = renderPalette({ opened: makeDoc('doc-1', level), commands, selection });
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'preview words' } });
    fireEvent.click(screen.getByRole('option', { name: /Preview words in this document/ }));
    await waitFor(() => expect(getReviewDeckOpen()).toBe(true));
    expect(getReviewDeckOptions()).toEqual({ mode: 'preview', documentId: 'doc-1', lemmas: ['ubiquitous'] });
    expect(store.patchDocumentMeta).toHaveBeenCalledWith('doc-1', {
      level: expect.objectContaining({ knownVersion: 1, coverage: 0.5, hardWords: ['ubiquitous'] }),
    });
    closeReviewDeck();

    // 2. Open glossary
    fireEvent.change(input, { target: { value: 'open glossary' } });
    fireEvent.click(screen.getByRole('option', { name: /Open glossary/ }));
    await waitFor(() => expect(getGlossaryRequest()).toMatchObject({ documentId: 'doc-1' }));

    // 3. Add selection to glossary
    resetGlossaryViewForTests();
    fireEvent.change(input, { target: { value: 'add selection' } });
    const addOpt = screen.getByRole('option', { name: /Add selection to glossary/ });
    expect(addOpt).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(addOpt);
    await waitFor(() => expect(getGlossaryRequest()).toMatchObject({ documentId: 'doc-1', addDraft: 'attention head' }));

    // 4. Vocabulary settings
    fireEvent.change(input, { target: { value: 'vocabulary settings' } });
    fireEvent.click(screen.getByRole('option', { name: /Vocabulary settings/ }));
    await waitFor(() => expect(commands.openSettings).toHaveBeenCalledWith('vocabulary'));
    unmount();

    // 5. Preview words without level -> awaits lazy ensureReadingLevel
    renderPalette({ opened: makeDoc('doc-2') });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'preview words' } });
    fireEvent.click(screen.getByRole('option', { name: /Preview words in this document/ }));
    await waitFor(() => expect(createSource).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(getReviewDeckOptions()).toEqual({ mode: 'preview', documentId: 'doc-2', lemmas: ['ubiquitous'] }));
  });

  it('toggles Suggested glosses with state display and defaults glossTier to cet6 when unset', async () => {
    const { setPreferences, getState } = renderPalette({ opened: makeDoc('doc-1') });
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'suggested glosses' } });
    const opt = screen.getByRole('option', { name: /Suggested glosses/ });
    expect(opt).toHaveTextContent('Off');

    // Turning on when glossTier is undefined sets cet6
    fireEvent.click(opt);
    await waitFor(() => expect(setPreferences).toHaveBeenCalledWith({
      vocabulary: expect.objectContaining({ suggestGlosses: true, glossTier: 'cet6' }),
    }));
    expect(getState().preferences.vocabulary?.suggestGlosses).toBe(true);
    expect(getState().preferences.vocabulary?.glossTier).toBe('cet6');

    // Re-query reflects On state; turning off preserves glossTier
    await waitFor(() => expect(screen.getByRole('option', { name: /Suggested glosses/ })).toHaveTextContent('On'));
    fireEvent.click(screen.getByRole('option', { name: /Suggested glosses/ }));
    await waitFor(() => expect(getState().preferences.vocabulary?.suggestGlosses).toBe(false));
    expect(getState().preferences.vocabulary?.glossTier).toBe('cet6');
  });

  it('finds all five Chinese palette commands by pinyin initials', () => {
    renderPalette({ opened: makeDoc('doc-1'), locale: 'zh-CN' });
    const input = screen.getByRole('combobox');

    const cases: [string, string][] = [
      ['yxbwd', '预习本文档的生词'],
      ['dksyb', '打开术语表'],
      ['jrsyb', '将选中内容加入术语表'],
      ['jyzy', '建议注音'],
      ['scsz', '生词设置'],
    ];
    for (const [initials, expectedLabel] of cases) {
      fireEvent.change(input, { target: { value: initials } });
      expect(screen.getByRole('option', { name: new RegExp(expectedLabel) })).toBeInTheDocument();
    }
  });

  it('lists K, S, C, J and E shortcuts under Translation & vocabulary in both en and zh-CN', () => {
    const enReader = makeReader({ opened: null, locale: 'en' });
    const { unmount } = render(
      <ReaderContext.Provider value={enReader.store}>
        <ShortcutsContent />
      </ReaderContext.Provider>,
    );
    const enSection = screen.getByRole('heading', { name: 'Translation & vocabulary' }).closest('section')!;
    for (const [key, label] of [
      ['K', 'Mark the looked-up word as known (lookup open)'],
      ['S', 'Save the looked-up word (lookup open)'],
      ['C', 'Show another sentence (cloze card)'],
      ['J', 'Go to the card’s sentence (review)'],
      ['E', 'Edit the term (term peek)'],
    ]) {
      const term = within(enSection).getByText(label);
      expect(term.parentElement).toHaveTextContent(key);
    }
    unmount();

    const zhReader = makeReader({ opened: null, locale: 'zh-CN' });
    render(
      <ReaderContext.Provider value={zhReader.store}>
        <ShortcutsContent />
      </ReaderContext.Provider>,
    );
    const zhSection = screen.getByRole('heading', { name: '翻译与生词' }).closest('section')!;
    for (const [key, label] of [
      ['K', '将查询的词标为认识（查词弹窗打开时）'],
      ['S', '收藏查询的词（查词弹窗打开时）'],
      ['C', '换一个句子（挖空卡）'],
      ['J', '跳到卡片的原句（复习时）'],
      ['E', '编辑术语（术语预览中）'],
    ]) {
      const term = within(zhSection).getByText(label);
      expect(term.parentElement).toHaveTextContent(key);
    }
  });
});
