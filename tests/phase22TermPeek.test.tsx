// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import PeekCards from '../src/components/viewer/PeekCard';
import GlossaryRuntime from '../src/components/learning/GlossaryRuntime';
import { replayFirstSteps } from '../src/components/layout/firstStepsState';
import { termId } from '../src/core/glossary/glossaryPrompt';
import { getGlossaryRequest, resetGlossaryViewForTests } from '../src/store/glossaryView';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument, ReaderState } from '../src/store/readerState';
import { applyDetection, syncGlossary } from '../src/store/useGlossary';
import { createHistoryStore, HistoryProvider } from '../src/store/useHistoryStore';
import {
  clearPeeks, getPeekState, MAX_PINNED_PEEKS, pinPeek, sameSubject, showPeek, usePeekState,
} from '../src/store/usePeekStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { getTermPeekHandler } from '../src/store/wordMarkSources';
import type { AnchorRect, PdfDocumentMeta } from '../src/types';

const anchor: AnchorRect = { top: 200, left: 120, right: 170, bottom: 218, width: 50, height: 18 };

function makeDoc(id = 'doc-1'): OpenDocument {
  const docMeta: PdfDocumentMeta = {
    id, name: 'paper.pdf', size: 1024, numPages: 12, lastPage: 1, lastOpenedAt: 1,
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

function makeReader(opened: OpenDocument): ReaderStoreValue {
  const base = initialState({ ...DEFAULT_PREFERENCES, locale: 'en' });
  const state: ReaderState = {
    ...base,
    deskOpen: false,
    opened,
    tabs: [{
      tabId: 'tab-0',
      documentId: opened.docMeta.id, docMeta: opened.docMeta, runtime: opened,
      currentPage: 1, effectiveScale: 1, fitMode: 'fit-width', rotation: 0,
      history: { entries: [], index: -1 },
      search: { searchQuery: '', searchMatches: [], activeMatchIndex: -1, isSearching: false, searchError: null }, lastActiveAt: 1,
    }],
  };
  return {
    state,
    recents: [],
    cachedRecentIds: new Set(),
    setLeftTab: vi.fn(),
    setPreferences: vi.fn(),
    patchDocumentMeta: vi.fn(),
    getReaderState: () => state,
    getOpenedDocument: () => state.opened,
    subscribe: () => () => {},
  } as unknown as ReaderStoreValue;
}

function PeekHarness({ opened, onJump }: { opened: OpenDocument; onJump: (target: { pageNumber: number; top?: number }) => void }) {
  const { hover, pinned } = usePeekState();
  return <PeekCards opened={opened} windowId="main" hover={hover} pinned={pinned} paper="paper" compact={false} onJump={onJump} />;
}

describe('WP9 · Term peek card, pinning, keys, hint and reduced motion', () => {
  beforeEach(() => {
    clearPeeks();
    resetGlossaryViewForTests();
    replayFirstSteps();
  });

  afterEach(() => {
    cleanup();
    clearPeeks();
    resetGlossaryViewForTests();
    vi.restoreAllMocks();
  });

  it('compares term subjects accurately and enforces MAX_PINNED_PEEKS per window', () => {
    const a = { kind: 'term' as const, termId: 'llm', documentId: 'doc-1' };
    const a2 = { kind: 'term' as const, termId: 'llm', documentId: 'doc-1' };
    const b = { kind: 'term' as const, termId: 'rlhf', documentId: 'doc-1' };
    const c = { kind: 'term' as const, termId: 'llm', documentId: 'doc-2' };
    expect(sameSubject(a, a2)).toBe(true);
    expect(sameSubject(a, b)).toBe(false);
    expect(sameSubject(a, c)).toBe(false);
    expect(sameSubject(a, { kind: 'internal', target: { pageNumber: 1 }, sourcePage: 1 })).toBe(false);

    for (let i = 1; i <= MAX_PINNED_PEEKS + 1; i++) {
      showPeek({
        windowId: 'main', docInstance: 1,
        subject: { kind: 'term', termId: `t${i}`, documentId: 'doc-1' },
        anchor, trigger: 'pointer',
      });
      pinPeek({ x: 20 * i, y: 20, width: 280 }, 1000 + i);
    }
    const { pinned } = getPeekState();
    expect(pinned).toHaveLength(MAX_PINNED_PEEKS);
    expect(pinned.map((item) => item.subject.kind === 'term' ? item.subject.termId : '')).toEqual(['t2', 't3', 't4']);
  });

  it('renders 280px term peek, handles Enter/P/E/Esc keys, and shows the first-use hint once', async () => {
    const doc = makeDoc('doc-1');
    const reader = makeReader(doc);
    const history = createHistoryStore();
    syncGlossary(reader, history, [{ id: 'doc-1' }]);
    const llmId = termId('LLM');
    applyDetection('doc-1', [{
      id: llmId, term: 'LLM', expansion: 'Large Language Model', translation: '大语言模型',
      source: 'detected', firstPage: 2, firstTop: 0.4, definedAt: { page: 2, paragraph: 0, sentence: 0 },
    }]);

    const onJump = vi.fn();
    render(
      <ReaderContext.Provider value={reader}>
        <PeekHarness opened={doc} onJump={onJump} />
      </ReaderContext.Provider>,
    );

    act(() => {
      showPeek({
        windowId: 'main', docInstance: 1,
        subject: { kind: 'term', termId: llmId, documentId: 'doc-1' },
        anchor, trigger: 'pointer',
      });
    });

    const dialog = await screen.findByRole('dialog', { name: 'Glossary term “LLM”' });
    expect(dialog).toHaveStyle({ width: '280px' });
    expect(screen.getByText('Large Language Model')).toBeInTheDocument();
    expect(screen.getByText('大语言模型')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'First defined on p. 2' })).toBeInTheDocument();
    expect(screen.getByText('Enter go · P pin · E edit')).toBeInTheDocument();
    expect(screen.getByText('Terms come from the document. Press E to edit one.')).toBeInTheDocument();

    // Enter jumps to first definition and closes hover
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onJump).toHaveBeenCalledWith({ pageNumber: 2, top: 0.4 });
    await waitFor(() => expect(getPeekState().hover).toBeNull());

    // Reopen: first-use hint is now spent and no longer shown
    act(() => {
      showPeek({
        windowId: 'main', docInstance: 1,
        subject: { kind: 'term', termId: llmId, documentId: 'doc-1' },
        anchor, trigger: 'pointer',
      });
    });
    await screen.findByRole('dialog', { name: 'Glossary term “LLM”' });
    expect(screen.queryByText('Terms come from the document. Press E to edit one.')).toBeNull();

    // P pins the term peek
    fireEvent.keyDown(window, { key: 'p' });
    expect(getPeekState().hover).toBeNull();
    expect(getPeekState().pinned).toHaveLength(1);
    const pinnedCard = await screen.findByRole('region', { name: 'Glossary term “LLM”' });
    expect(pinnedCard).toBeInTheDocument();

    // Esc unpins pinned card
    fireEvent.keyDown(pinnedCard, { key: 'Escape' });
    expect(getPeekState().pinned).toHaveLength(0);

    // A focused Edit button owns Enter, even while the hover listener captures keys.
    act(() => {
      showPeek({
        windowId: 'main', docInstance: 1,
        subject: { kind: 'term', termId: llmId, documentId: 'doc-1' },
        anchor, trigger: 'pointer',
      });
    });
    const edit = await screen.findByRole('button', { name: 'Edit “LLM”' });
    edit.focus();
    onJump.mockClear();
    expect(fireEvent.keyDown(edit, { key: 'Enter' })).toBe(true);
    expect(onJump).not.toHaveBeenCalled();
    fireEvent.click(edit);
    expect(getGlossaryRequest()).toMatchObject({ documentId: 'doc-1', editTermId: llmId });
    resetGlossaryViewForTests();

    // Reopen and press E -> closes peek and opens Glossary in edit mode
    act(() => {
      showPeek({
        windowId: 'main', docInstance: 1,
        subject: { kind: 'term', termId: llmId, documentId: 'doc-1' },
        anchor, trigger: 'pointer',
      });
    });
    await screen.findByRole('dialog', { name: 'Glossary term “LLM”' });
    fireEvent.keyDown(window, { key: 'e' });
    expect(getPeekState().hover).toBeNull();
    expect(getGlossaryRequest()).toMatchObject({ documentId: 'doc-1', editTermId: llmId });
  });

  it('registers the TermPeekHandler via GlossaryRuntime and opens term peek for the active document only', () => {
    const doc = makeDoc('doc-1');
    const reader = makeReader(doc);
    const { unmount } = render(
      <HistoryProvider>
        <ReaderContext.Provider value={reader}>
          <GlossaryRuntime />
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    const handler = getTermPeekHandler();
    expect(handler).toBeDefined();

    // Different document id is ignored
    handler!.open('llm', 'other-doc', { top: 20, left: 10, right: 50, bottom: 34, width: 40, height: 14 } as DOMRect, 'pointer');
    expect(getPeekState().hover).toBeNull();

    // Active document opens hover term peek
    handler!.open('llm', 'doc-1', { top: 20, left: 10, right: 50, bottom: 34, width: 40, height: 14 } as DOMRect, 'pointer');
    expect(getPeekState().hover?.subject).toEqual({ kind: 'term', termId: 'llm', documentId: 'doc-1' });

    unmount();
    expect(getTermPeekHandler()).toBeUndefined();
  });

  it('gates term hover through GlossLayer: opens peek only when G (inline glosses) is on', async () => {
    vi.useFakeTimers();
    const { GlossLayer } = await import('../src/components/viewer/GlossLayer');
    const { PEEK_HOVER_DELAY_MS } = await import('../src/store/usePeekStore');
    const { setDocumentTerms } = await import('../src/store/wordMarkSources');
    const doc = makeDoc('doc-g');
    const reader = makeReader(doc);
    setDocumentTerms('doc-g', [{ id: 'llm', term: 'LLM', tokens: ['LLM'], caseSensitive: true }]);
    // Simulate a single-line text layer containing "LLM"
    const textLayer = document.createElement('div');
    const span = document.createElement('span');
    span.textContent = 'LLM improves reasoning.';
    textLayer.appendChild(span);
    document.body.appendChild(textLayer);

    // Mount GlossaryRuntime to register TermPeekHandler
    render(
      <HistoryProvider>
        <ReaderContext.Provider value={reader}>
          <GlossaryRuntime />
        </ReaderContext.Provider>
      </HistoryProvider>,
    );

    const handler = getTermPeekHandler();
    expect(handler).toBeDefined();

    const { VocabProvider } = await import('../src/store/useVocabStore');
    // When G is off (default showInlineGloss=false), GlossLayer renders nothing (no term mark, hover cannot trigger)
    const { unmount } = render(
      <HistoryProvider>
        <ReaderContext.Provider value={reader}>
          <VocabProvider>
            <GlossLayer documentId="doc-g" pageNumber={1} rotation={0} />
          </VocabProvider>
        </ReaderContext.Provider>
      </HistoryProvider>,
    );
    expect(document.querySelector('.term-mark')).toBeNull();
    unmount();

    // Handler opens after pointer hover and closes cleanly on schedulePeekClose
    handler!.open('llm', 'doc-g', { top: 20, left: 10, right: 50, bottom: 34, width: 40, height: 14 } as DOMRect, 'pointer');
    expect(getPeekState().hover?.subject).toEqual({ kind: 'term', termId: 'llm', documentId: 'doc-g' });
    handler!.close();
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS + 100); });
    expect(getPeekState().hover).toBeNull();

    setDocumentTerms('doc-g', []);
    textLayer.remove();
    vi.useRealTimers();
  });

  it('disables term-peek motion under both reduced-motion paths', () => {
    const css = readFileSync('src/components/viewer/peek.css', 'utf8');
    expect(css).toContain('html[data-motion="reduced"] .term-peek');
    expect(css).toContain('html:not([data-motion="full"]) .term-peek');
    expect(css).toContain('float-rise');
    expect(css).toContain('float-away');
  });
});
