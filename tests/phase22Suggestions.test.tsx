// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VocabularyRuntime, { resetVocabularyRuntimeForTests, SUGGEST_NEEDS_G_KEY } from '../src/components/learning/VocabularyRuntime';
import { TranslationCard } from '../src/components/translation/TranslationCard';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import * as wordTiers from '../src/core/vocab/wordTiers';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { loadKnownWords, markKnown } from '../src/store/useKnownWords';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { useReaderShortcuts } from '../src/store/useReaderShortcuts';
import { ReaderProvider, useReaderActions } from '../src/store/useReaderStore';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';
import { createVocabStore, useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import { getWordMarkInputs, setKnownSource, setTierSource, subscribeKnownAnnouncements } from '../src/store/wordMarkSources';
import type { KnownAnnouncement } from '../src/store/wordMarkSources';
import type { SelectionPayload, TranslationResult } from '../src/types';
import { getReaderShortcut } from '../src/utils/shortcuts';

beforeEach(async () => {
  localStorage.clear();
  resetVocabularyRuntimeForTests();
  setKnownSource(new Set());
  setTierSource(undefined);
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('vocab'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await loadKnownWords(true);
});

afterEach(() => {
  cleanup();
  resetVocabularyRuntimeForTests();
  setKnownSource(new Set());
  setTierSource(undefined);
  vi.restoreAllMocks();
});

const sampleSelection: SelectionPayload = {
  text: 'ubiquitous',
  cleanedText: 'ubiquitous',
  isSingleWord: true,
  pageNumber: 3,
  contextSentence: 'This heuristic is ubiquitous in practice.',
  anchorRect: { top: 10, left: 10, right: 60, bottom: 26, width: 50, height: 16 },
  normalizedRects: [{ x: 0.2, y: 0.3, width: 0.1, height: 0.02 }],
};

const sampleResult: TranslationResult = {
  query: 'ubiquitous',
  cleanedText: 'ubiquitous',
  lemma: 'ubiquitous',
  summaryZh: '无处不在的',
  meanings: [],
  source: 'offline',
  isWord: true,
  timestamp: 1,
};

describe('WP8 suggested glosses, lookup footer and K/S shortcuts', () => {
  it('loads tier data only after suggestions are enabled and shows the G-off hint once', async () => {
    const tiersSpy = vi.spyOn(wordTiers, 'loadWordTiers');
    const meaningsSpy = vi.spyOn(wordTiers, 'loadTierMeanings');
    let reader!: ReturnType<typeof useReaderActions>;
    let history!: ReturnType<typeof useHistoryActions>;
    function Probe() {
      reader = useReaderActions();
      history = useHistoryActions();
      return <VocabularyRuntime />;
    }

    render(
      <ReaderProvider><HistoryProvider><TranslationProvider><VocabProvider>
        <Probe />
      </VocabProvider></TranslationProvider></HistoryProvider></ReaderProvider>,
    );
    await waitFor(() => expect(reader.getReaderState().preferencesReady).toBe(true));
    expect(tiersSpy).not.toHaveBeenCalled();
    expect(meaningsSpy).not.toHaveBeenCalled();
    expect(getWordMarkInputs('doc-1').tier).toBeUndefined();

    const toastSpy = vi.spyOn(history, 'showToast');
    act(() => reader.setPreferences({
      vocabulary: {
        clozeTyping: false, suggestGlosses: true, glossTier: 'ielts', matureAsKnown: true,
        showReadingLevel: true, comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
      },
    }));

    await waitFor(() => expect(getWordMarkInputs('doc-1').tier?.level).toBe('ielts'));
    expect(tiersSpy).toHaveBeenCalled();
    expect(meaningsSpy).toHaveBeenCalled();
    expect(localStorage.getItem(SUGGEST_NEEDS_G_KEY)).toBe('done');
    expect(toastSpy).toHaveBeenCalledWith({ key: 'gloss.suggestNeedsG' });

    toastSpy.mockClear();
    act(() => reader.setPreferences({
      vocabulary: {
        clozeTyping: false, suggestGlosses: false, glossTier: 'ielts', matureAsKnown: true,
        showReadingLevel: true, comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
      },
    }));
    await waitFor(() => expect(getWordMarkInputs('doc-1').tier).toBeUndefined());

    act(() => reader.setPreferences({
      vocabulary: {
        clozeTyping: false, suggestGlosses: true, glossTier: 'ielts', matureAsKnown: true,
        showReadingLevel: true, comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
      },
    }));
    await waitFor(() => expect(getWordMarkInputs('doc-1').tier?.level).toBe('ielts'));
    expect(toastSpy).not.toHaveBeenCalledWith({ key: 'gloss.suggestNeedsG' });
  });

  it('renders R15 lookup footer states, announces known payload and shows short-meaning fallback', async () => {
    const announcements: KnownAnnouncement[] = [];
    const unsubscribe = subscribeKnownAnnouncements((event) => announcements.push(event));
    let vocab!: ReturnType<typeof useVocabActions>;
    let translations!: ReturnType<typeof useTranslationActions>;
    let reader!: ReturnType<typeof useReaderActions>;

    function Harness({ result }: { result?: TranslationResult }) {
      vocab = useVocabActions();
      translations = useTranslationActions();
      reader = useReaderActions();
      return <TranslationCard query="ubiquitous" result={result} pending={false} compact />;
    }

    const { rerender } = render(
      <ReaderProvider><HistoryProvider><TranslationProvider><VocabProvider>
        <Harness result={sampleResult} />
      </VocabProvider></TranslationProvider></HistoryProvider></ReaderProvider>,
    );
    await waitFor(() => {
      expect(vocab.getSnapshot().ready).toBe(true);
      expect(reader.getReaderState().preferencesReady).toBe(true);
    });

    // Unsaved & unknown: both Save word S and I know this K appear.
    expect(screen.getByRole('button', { name: /Save word/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /I know this/ })).toBeVisible();

    // Save word -> Save button disappears, I know this remains.
    fireEvent.click(screen.getByRole('button', { name: /Save word/ }));
    await waitFor(() => {
      expect(vocab.isSaved('ubiquitous')).toBe(true);
      expect(screen.getByRole('button', { name: /I know this/ })).not.toBeDisabled();
    });
    expect(screen.queryByRole('button', { name: /Save word/ })).toBeNull();
    expect(screen.getByRole('button', { name: /I know this/ })).toBeVisible();

    // Mark as known -> announces payload & switches to Mark as unknown K.
    act(() => translations.select(sampleSelection));
    fireEvent.click(screen.getByRole('button', { name: /I know this/ }));
    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Mark as unknown/ });
      expect(btn).toBeVisible();
      expect(btn).not.toBeDisabled();
    });
    expect(announcements).toHaveLength(1);
    expect(announcements[0]).toMatchObject({
      lemma: 'ubiquitous',
      pageNumber: 3,
      rects: sampleSelection.normalizedRects,
    });

    // Mark as unknown brings back I know this.
    fireEvent.click(screen.getByRole('button', { name: /Mark as unknown/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /I know this/ })).toBeVisible());

    // The lookup fallback is independent of inline suggestions.
    act(() => reader.setPreferences({
      vocabulary: {
        clozeTyping: false, suggestGlosses: false, glossTier: 'cet6', matureAsKnown: true,
        showReadingLevel: true, comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
      },
    }));
    rerender(
      <ReaderProvider><HistoryProvider><TranslationProvider><VocabProvider>
        <Harness result={undefined} />
      </VocabProvider></TranslationProvider></HistoryProvider></ReaderProvider>,
    );
    expect(await screen.findByText('Short meaning from the word list')).toBeVisible();
    expect(document.querySelector('.translation-entry + .vocab-short-meaning')).toHaveTextContent('无所不在的');
    expect(document.querySelector('.vocab-short-meaning ~ footer.vocab-lookup-footer:last-child')).toBeVisible();
    unsubscribe();
  });

  it('removes the known base form when an inflected lookup lacks a dictionary lemma', async () => {
    await markKnown('run', 'reader');
    const result = { ...sampleResult, query: 'running', cleanedText: 'running', lemma: undefined };
    render(<ReaderProvider><TranslationProvider><VocabProvider>
      <TranslationCard query="running" result={result} pending={false} compact />
    </VocabProvider></TranslationProvider></ReaderProvider>);
    fireEvent.click(await screen.findByRole('button', { name: /Mark as unknown/ }));
    await waitFor(() => expect(getWordMarkInputs('doc-1').known.has('run')).toBe(false));
    expect(await screen.findByRole('button', { name: /I know this/ })).toBeVisible();
  });

  it('uses the matched known lemma for K and guards S until the lookup can be saved', async () => {
    const vocab = createVocabStore();
    const save = vi.spyOn(vocab, 'save');
    const lookup = { activeSelection: sampleSelection, popoverOpen: true, pending: false };
    const options = {
      readerActions: { getReaderState: () => ({ currentPage: 3 }) },
      opened: { docMeta: { id: 'doc-1', name: 'Paper' } },
      translations: { getSnapshot: () => lookup }, vocab,
    } as unknown as Parameters<typeof useReaderShortcuts>[0];
    renderHook(() => useReaderShortcuts(options));
    const press = (key: string) => fireEvent.keyDown(document, { key });
    press('s');
    await vocab.load();
    lookup.pending = true;
    press('s');
    lookup.pending = false;
    await markKnown('run', 'reader');
    lookup.activeSelection = { ...sampleSelection, text: 'running', cleanedText: 'running' };
    press('s');
    press('k');
    await waitFor(() => expect(getWordMarkInputs('doc-1').known.has('run')).toBe(false));
    expect(save).not.toHaveBeenCalled();
    lookup.activeSelection = sampleSelection;
    press('s');
    await waitFor(() => expect(vocab.isSaved('ubiquitous')).toBe(true));
    expect(vocab.getSnapshot().entries[0].summaryZh).toBe('无所不在的');
    press('s');
    expect(save).toHaveBeenCalledTimes(1);
    vocab.dispose();
  });

  it('guards K and S shortcuts to single-Latin lookup popovers outside editable fields', async () => {
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'k' }))).toBeUndefined();
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 's' }))).toBeUndefined();
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'k' }), false, true)).toEqual({ command: 'know-word' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 's' }), false, true)).toEqual({ command: 'save-word' });

    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const insideInput = new KeyboardEvent('keydown', { key: 'k', bubbles: true });
    Object.defineProperty(insideInput, 'target', { value: input });
    expect(getReaderShortcut(insideInput, false, true)).toBeUndefined();
    input.remove();

    await markKnown('ablation', 'reader');
    expect(getWordMarkInputs('doc-1').known.has('ablation')).toBe(true);
  });
});
