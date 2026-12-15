// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadingLevelRow, resetReadingLevelAnimationForTests } from '../src/components/layout/ReadingLevel';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import VocabularyRuntime, { ensureReadingLevel, READING_LEVEL_DELAY_MS, resetVocabularyRuntimeForTests } from '../src/components/learning/VocabularyRuntime';
import { closeReviewDeck, getReviewDeckOpen, getReviewDeckOptions } from '../src/components/vocab/reviewDeckState';
import * as pageText from '../src/core/pdf/pageText';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { loadKnownWords } from '../src/store/useKnownWords';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderContext, ReaderProvider, useReaderActions, type ReaderStoreValue } from '../src/store/useReaderStore';
import { VocabProvider } from '../src/store/useVocabStore';
import type { PageTextModel, PdfDocumentMeta, ReadingLevel } from '../src/types';
import { setMotionPreference } from '../src/utils/motion';

function makeOpened(level?: ReadingLevel): OpenDocument {
  return {
    instance: 1,
    pdfDoc: { numPages: 1 } as unknown as OpenDocument['pdfDoc'],
    docMeta: { id: 'doc-lvl', name: 'Paper.pdf', size: 1024, numPages: 1, lastPage: 1, lastOpenedAt: 100, level },
    outline: [],
    rawBytes: new Uint8Array(),
    pages: [],
  };
}

const sampleLevel: ReadingLevel = {
  coverage: 0.97,
  band: 'comfortable',
  computedAt: 1000,
  knownVersion: 0,
  tier: 'cet4',
  sampled: false,
  hardWords: ['ablation', 'stochastic'],
  recognised: 640,
};

beforeEach(async () => {
  localStorage.clear();
  closeReviewDeck();
  resetReadingLevelAnimationForTests();
  resetVocabularyRuntimeForTests();
  setMotionPreference('full');
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('vocab'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await loadKnownWords(true);
});

afterEach(() => {
  cleanup();
  closeReviewDeck();
  resetVocabularyRuntimeForTests();
  setMotionPreference('system');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('WP8 Reading level row, desk band and scheduler', () => {
  it('selects a hard word in the active pane when two windows show the same page', async () => {
    const model: PageTextModel = {
      pageNumber: 1,
      paragraphs: [{
        index: 0, text: 'The ablation study succeeded.', rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.05 },
        sentences: [{ start: 0, end: 29 }],
        tokens: [{ surface: 'ablation', normalized: 'ablation', lemmas: ['ablation'], start: 4, end: 12, sentence: 0 }],
      }],
    };
    vi.spyOn(pageText, 'peekPageText').mockReturnValue(model);

    const opened = makeOpened(sampleLevel);
    const reader = {
      state: { opened, preferences: DEFAULT_PREFERENCES, activeWindowId: 'right' },
      goToPage: vi.fn(),
    } as unknown as ReaderStoreValue;
    const { container } = render(<ReaderContext.Provider value={reader}>
      {['left', 'right'].map(id => <section key={id} className="window-pane" data-window-id={id}>
        <div className="pdf-page" data-page-number="1"><div className="textLayer">The ablation study</div></div>
      </section>)}
      <ReadingLevelRow opened={opened} open />
    </ReaderContext.Provider>);
    fireEvent.click(screen.getByText('ablation'));
    await waitFor(() => expect(window.getSelection()?.toString()).toBe('ablation'));
    expect(window.getSelection()?.anchorNode?.parentElement).toBe(container.querySelector('[data-window-id="right"] .textLayer'));
  });

  it('renders computing, too-few, full meter, animation-once and preview actions', async () => {
    // Computing state when no level yet.
    const { rerender, container } = render(
      <ReaderProvider>
        <ReadingLevelRow opened={makeOpened(undefined)} open />
      </ReaderProvider>,
    );
    expect(screen.getByText('Estimating…')).toBeVisible();
    expect(screen.getByRole('meter')).toHaveAttribute('data-empty', '');

    // Too-few words (< 300 recognised).
    rerender(
      <ReaderProvider>
        <ReadingLevelRow opened={makeOpened({ ...sampleLevel, recognised: 120, hardWords: [] })} open />
      </ReaderProvider>,
    );
    expect(screen.getByText('Too few words to estimate')).toBeVisible();
    expect(screen.getByRole('meter')).toHaveAttribute('data-empty', '');

    // Full estimate with meter, animation-once, words-to-know-first and Preview them.
    rerender(
      <ReaderProvider>
        <ReadingLevelRow opened={makeOpened(sampleLevel)} open />
      </ReaderProvider>,
    );
    expect(screen.getByText('Comfortable')).toBeVisible();
    expect(screen.getByText('about 97% of words known')).toBeVisible();
    const meter = screen.getByRole('meter');
    expect(meter).toHaveAttribute('aria-valuenow', '97');
    expect(meter).toHaveAttribute('aria-valuetext', 'Comfortable, about 97% of words known');
    expect(container.querySelector('.level-marker')).toHaveAttribute('data-animate', '');

    // Closing and reopening does not replay animation in the same session.
    rerender(<ReaderProvider><ReadingLevelRow opened={makeOpened(sampleLevel)} open={false} /></ReaderProvider>);
    rerender(<ReaderProvider><ReadingLevelRow opened={makeOpened(sampleLevel)} open /></ReaderProvider>);
    expect(container.querySelector('.level-marker')).not.toHaveAttribute('data-animate');

    // Preview them opens review deck in preview mode with lemmas.
    fireEvent.click(screen.getByRole('button', { name: 'Preview them' }));
    expect(getReviewDeckOpen()).toBe(true);
    expect(getReviewDeckOptions()).toEqual({ mode: 'preview', documentId: 'doc-lvl', lemmas: ['ablation', 'stochastic'] });

    // Reduced motion never sets data-animate.
    resetReadingLevelAnimationForTests();
    setMotionPreference('reduced');
    rerender(<ReaderProvider><ReadingLevelRow opened={makeOpened(sampleLevel)} open /></ReaderProvider>);
    expect(container.querySelector('.level-marker')).not.toHaveAttribute('data-animate');
  });

  it('shows the band word without numbers on desk cards and respects showReadingLevel', async () => {
    const db = await getDatabase();
    const meta: PdfDocumentMeta = {
      id: 'desk-1', name: 'Attention.pdf', size: 2048, numPages: 12, lastPage: 3, lastOpenedAt: Date.now(),
      level: sampleLevel,
    };
    await db.put('documents', meta);

    let reader!: ReturnType<typeof useReaderActions>;
    function Harness() {
      reader = useReaderActions();
      return <WelcomeScreen openPicker={() => {}} dragging={false} />;
    }
    render(<ReaderProvider><Harness /></ReaderProvider>);
    expect(await screen.findByText(/Comfortable/)).toBeVisible();
    expect(screen.queryByText(/97%/)).toBeNull();

    const prefs = reader.getReaderState().preferences.vocabulary!;
    act(() => reader.setPreferences({ vocabulary: { ...prefs, comfortableFrom: 95, easyFrom: 97 } }));
    expect(screen.getByText(/Easy/)).toBeVisible();
    act(() => reader.setPreferences({ vocabulary: { ...prefs, comfortableFrom: 98, easyFrom: 99 } }));
    expect(screen.getByText(/Demanding/)).toBeVisible();

    act(() => reader.setPreferences({
      vocabulary: {
        clozeTyping: false, suggestGlosses: false, matureAsKnown: true, showReadingLevel: false,
        comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
      },
    }));
    await waitFor(() => expect(screen.queryByText(/Comfortable|Demanding|Easy/)).toBeNull());
  });

  it('waits 10 seconds before scheduling a scan and exposes ensureReadingLevel', async () => {
    const createSource = vi.spyOn(pageText, 'createPageTextSource');
    render(
      <ReaderProvider><HistoryProvider><VocabProvider>
        <VocabularyRuntime />
      </VocabProvider></HistoryProvider></ReaderProvider>,
    );
    expect(READING_LEVEL_DELAY_MS).toBe(10_000);
    expect(await ensureReadingLevel('missing')).toBeUndefined();
    expect(createSource).not.toHaveBeenCalled();
  });
});
