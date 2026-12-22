// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { ToastHost } from '../src/components/layout/ToastHost';
import VocabularySettings from '../src/components/layout/VocabularySettings';
import LookupHistory, { loadGlosses, lookupDay } from '../src/components/translation/LookupHistory';
import { LookupTimesLine } from '../src/components/translation/LookupTimesLine';
import { TranslatePanel } from '../src/components/translation/TranslatePanel';
import { get, runCommand } from '../src/core/commands/catalogue';
import type { LookupRecord } from '../src/core/phase28Contracts';
import { getDatabase, translationStorage } from '../src/core/storage/db';
import {
  lookupHistory, lookupKeeping, lookupTerm, recordSelection, shouldRecordLookup,
} from '../src/core/storage/lookupHistory';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { clearAll, markKnown } from '../src/store/useKnownWords';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { createTranslationStore, LOOKUP_SETTLE_MS, TranslationProvider } from '../src/store/useTranslationStore';
import { useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import type { SelectionPayload, TranslationResult } from '../src/types';

const RECT = { x: .1, y: .2, width: .1, height: .02 };
const selected = (text: string, patch: Partial<SelectionPayload> = {}): SelectionPayload => ({
  text, cleanedText: text, isSingleWord: /^\w+$/.test(text), pageNumber: 3, contextSentence: `A line with ${text} in it.`,
  anchorRect: new DOMRect(0, 0, 20, 10), normalizedRects: [RECT], ...patch,
});
const record = (term: string, patch: Partial<LookupRecord> = {}): LookupRecord => ({
  id: `l_${term.replace(/[^a-z]/g, '').padEnd(10, '0').slice(0, 10)}`, term, surface: term, documentId: 'doc', documentName: 'Paper.pdf',
  page: 3, rect: RECT, source: 'dictionary', count: 1, firstAt: Date.now() - 1000, lastAt: Date.now() - 1000, ...patch,
});
const settle = () => new Promise((resolve) => setTimeout(resolve, LOOKUP_SETTLE_MS + 60));
const terms = async () => (await lookupHistory.list()).map(({ term, count }) => `${term}×${count}`);
const seed = (...records: LookupRecord[]) => act(() => lookupHistory.restore(records, 'replace'));

const reader = {
  goToPage: vi.fn(), openRecent: vi.fn(async () => true), setPreferences: vi.fn(),
};
function Shell({ documentId = 'doc', cached = [], children }: { documentId?: string; cached?: string[]; children: ReactNode }) {
  const docMeta = { id: documentId, name: 'Paper.pdf', size: 1, numPages: 9, lastPage: 1, lastOpenedAt: 1 };
  const state = { ...initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }), opened: { docMeta, instance: 1 }, currentPage: 3 };
  const store = {
    ...reader, state, recents: cached.map((id) => ({ ...docMeta, id, name: `${id}.pdf` })), cachedRecentIds: new Set(cached),
    getReaderState: () => state, getOpenedDocument: () => state.opened,
    getSnapshot: () => store, subscribe: () => () => {},
  };
  return <ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
    <HistoryProvider><VocabProvider>{children}<ToastHost /></VocabProvider></HistoryProvider>
  </ReaderContext.Provider>;
}

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('settings'), db.clear('vocab')]);
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
  await lookupHistory.restore([], 'replace');
  await clearAll();
  await loadGlosses();
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('recording (R19)', () => {
  const create = (id: string | undefined = 'doc') => createTranslationStore(() => id, () => 'Paper.pdf');

  it('records a selected term once it has stayed, however often its result changes', async () => {
    const store = create();
    store.select(selected('robust'));
    await waitFor(() => expect(store.getSnapshot().result).toBeDefined());
    expect(await terms()).toEqual([]);
    store.retry();
    await settle();
    store.retry();
    await settle();
    expect(await lookupHistory.list()).toEqual([expect.objectContaining({
      term: 'robust', surface: 'robust', documentId: 'doc', documentName: 'Paper.pdf', page: 3, rect: RECT,
      sentence: 'A line with robust in it.', source: 'dictionary', count: 1,
    })]);
  });

  it('skips a selection that only passes by, as a double-click does before a triple-click', async () => {
    const store = create();
    store.select(selected('robust'));
    await waitFor(() => expect(store.getSnapshot().result).toBeDefined());
    store.select(selected('abstract'));
    await settle();
    expect(await terms()).toEqual(['abstract×1']);
  });

  it('records neither typed lookups, nor anything outside a document, nor with *Keep* off', async () => {
    const store = create();
    store.lookup('robust');
    await settle();
    createTranslationStore(() => undefined).select(selected('robust'));
    await settle();
    lookupKeeping.set(false);
    store.select(selected('robust'));
    await settle();
    expect(await terms()).toEqual([]);
    lookupKeeping.set(true);
  });

  it('takes mixed-script terms and leaves passages, numbers and symbols out', () => {
    for (const term of ['GPU 加速', 'Transformer 模型', 'multi-head attention', 'α-helix']) expect(shouldRecordLookup(term), term).toBe(true);
    for (const text of ['3.14', '±', '(12)', 'one two three four five', 'It ends. It starts']) expect(shouldRecordLookup(text), text).toBe(false);
  });

  it('keeps one record for one term, whatever its case, marks or line breaks', async () => {
    expect(new Set(['Robust', 'robust,', '“robust”', 'ROBUST.'].map(lookupTerm))).toEqual(new Set(['robust']));
    expect(lookupTerm('GPU\n 加速。')).toBe('gpu 加速');
    const result = (cleanedText: string, source: TranslationResult['source'], cachedSource?: TranslationResult['source']) =>
      ({ cleanedText, source, cachedSource }) as TranslationResult;
    const doc = { id: 'doc', name: 'Paper.pdf' };
    await recordSelection(selected('GPU 加速'), result('GPU 加速', 'online-mt'), doc);
    await recordSelection(selected('GPU\n加速'), result('GPU\n加速', 'cache', 'ai'), doc);
    expect(await lookupHistory.list()).toEqual([expect.objectContaining({ surface: 'GPU 加速', source: 'ai', count: 2 })]);
  });

  it('writes a removal and a clear at once, so closing the tab brings nothing back', async () => {
    const stored = async () => (await (await getDatabase()).get('settings', 'lookupHistory') as LookupRecord[]).map(({ term }) => term);
    await lookupHistory.restore([record('robust'), record('novel')], 'replace');
    await lookupHistory.remove(record('robust').id);
    expect(await stored()).toEqual(['novel']);
    await lookupHistory.clear();
    expect(await stored()).toEqual([]);
  });

  it('lets another tab’s clear stand when this tab next writes', async () => {
    await lookupHistory.restore([record('robust')], 'replace');
    await (await getDatabase()).put('settings', [], 'lookupHistory');
    await lookupHistory.record({ term: 'novel', surface: 'novel', documentId: 'doc', documentName: 'Paper.pdf', page: 1, source: 'dictionary' });
    await lookupHistory.flush();
    expect(await terms()).toEqual(['novel×1']);
  });
});

describe('Recent lookups', () => {
  const list = (records: LookupRecord[], onShow = vi.fn(), cached?: string[]) => {
    render(<Shell cached={cached}><LookupHistory records={records} onShow={onShow} /></Shell>);
    return onShow;
  };
  const row = (term: string) => screen.getByRole('button', { name: term }).closest('li')!;

  it('groups by calendar day, across midnight and a clock change', () => {
    const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime();
    const now = at(2026, 11, 22, 0, 5);
    expect(lookupDay(at(2026, 11, 22, 0, 0), now)).toBe('lookups.today');
    expect(lookupDay(at(2026, 11, 21, 23, 59), now)).toBe('lookups.yesterday');
    expect(lookupDay(at(2026, 11, 21, 0, 0), now)).toBe('lookups.yesterday');
    expect(lookupDay(at(2026, 11, 20, 23, 59), now)).toBe('lookups.earlier');
    expect(lookupDay(at(2026, 2, 8, 0, 0), at(2026, 2, 9, 0, 0))).toBe('lookups.yesterday');
  });

  it('shows the term, an offline gloss, the place and the count, and fetches nothing', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const onShow = list([record('robust', { count: 3 }), record('gpu 加速', { surface: 'GPU 加速', documentId: 'lost' })]);
    const robust = within(row('robust'));
    expect(robust.getByText('×3')).toHaveAttribute('aria-hidden', 'true');
    expect(robust.getByText('Looked up 3 times')).toHaveClass('visually-hidden');
    expect(row('robust').querySelector('.lookup-gloss')).toHaveTextContent(/\p{Script=Han}/u);
    expect(row('robust').querySelector('.lookup-source')).toHaveTextContent('Paper.pdf · p. 3');
    const gone = row('GPU 加速');
    expect(gone.querySelector('.lookup-source')).toHaveTextContent('Paper.pdf (not in your Library)');
    expect(gone.querySelector('.lookup-gloss')).toBeNull();
    expect(within(gone).getByRole('button', { name: 'Go to passage' })).toBeDisabled();
    expect(within(gone).queryByRole('button', { name: 'Save word' })).toBeNull();
    fireEvent.click(robust.getByRole('button', { name: 'robust' }));
    expect(onShow).toHaveBeenCalledWith(expect.objectContaining({ term: 'robust' }));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('saves a word with its meaning, sentence and place, then reads Saved', async () => {
    let vocab!: ReturnType<typeof useVocabActions>;
    function Probe() { vocab = useVocabActions(); return null; }
    render(<Shell><Probe /><LookupHistory records={[record('robust', { sentence: 'A robust method.' })]} onShow={() => {}} /></Shell>);
    fireEvent.click(within(row('robust')).getByRole('button', { name: 'Save word' }));
    expect(await within(row('robust')).findByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(vocab.getSnapshot().entries).toEqual([expect.objectContaining({
      normalized: 'robust', summaryZh: expect.stringMatching(/\p{Script=Han}/u), documentId: 'doc', pageNumber: 3,
    })]);
  });

  it('goes to the passage here, and opens a stored document first', async () => {
    list([record('robust'), record('novel', { documentId: 'other', page: 5 })], vi.fn(), ['other']);
    fireEvent.click(within(row('robust')).getByRole('button', { name: 'Go to passage' }));
    await waitFor(() => expect(reader.goToPage).toHaveBeenCalledWith(3, RECT, true));
    expect(reader.openRecent).not.toHaveBeenCalled();
    fireEvent.click(within(row('novel')).getByRole('button', { name: 'Go to passage' }));
    await waitFor(() => expect(reader.goToPage).toHaveBeenLastCalledWith(5, RECT, true));
    expect(reader.openRecent).toHaveBeenCalledWith(expect.objectContaining({ id: 'other' }), { page: 5, rect: RECT });
  });

  it('finds the passage on the page when the record has no place', async () => {
    const found = { x: .3, y: .4, width: .2, height: .02 };
    const run = vi.fn(async (args: unknown) => {
      if ((args as { quote: string }).quote.startsWith('Old')) throw Object.assign(new Error(), { code: 'not-found' });
      return [found];
    });
    vi.spyOn(get('span_for_quote')!, 'load').mockResolvedValue({ run });
    list([record('robust', { rect: undefined, sentence: 'Old text.' })]);
    fireEvent.click(within(row('robust')).getByRole('button', { name: 'Go to passage' }));
    expect(reader.goToPage).toHaveBeenCalledWith(3, undefined, true);
    await waitFor(() => expect(reader.goToPage).toHaveBeenLastCalledWith(3, found, true));
    expect(run.mock.calls.map(([args]) => args)).toEqual([{ page: 3, quote: 'Old text.' }, { page: 3, quote: 'robust' }]);
  });
});

describe('in the Translate panel', () => {
  const panel = () => render(<Shell><TranslationProvider><TranslatePanel /></TranslationProvider></Shell>);

  it('removes one and clears all, each with Undo, and moves focus along', async () => {
    // One clock reading: a tick between two would tie them, and ties sort by name.
    const now = Date.now();
    await seed(record('robust', { lastAt: now - 1 }), record('novel', { lastAt: now - 2 }));
    panel();
    await screen.findByRole('region', { name: 'Recent lookups' });
    const remove = () => screen.getAllByRole('button', { name: 'Remove from history' });
    remove()[0].focus();
    const next = remove()[1];
    fireEvent.click(remove()[0]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'robust' })).toBeNull());
    expect(next).toHaveFocus();
    await act(() => lookupHistory.flush());
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await screen.findByRole('button', { name: 'robust' });

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear lookup history' }));
    await waitFor(() => expect(document.querySelector('[data-ornament="spot-lookup-history"]')).not.toBeNull());
    await act(() => lookupHistory.flush());
    expect(await (await getDatabase()).get('settings', 'lookupHistory')).toEqual([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await screen.findByRole('button', { name: 'novel' });
    expect(await terms()).toEqual(['robust×1', 'novel×1']);
  });

  it('lists a typed passage for the session and keeps it out of storage', async () => {
    await seed(record('robust'));
    panel();
    const text = 'a passage of more than four words';
    const input = screen.getByRole('textbox', { name: 'Look up or translate' });
    fireEvent.change(input, { target: { value: 'abstract' } });
    fireEvent.submit(input.closest('form')!);
    const session = within(await screen.findByRole('region', { name: 'Passages this session' }));
    expect(session.getByRole('button', { name: /^abstract/ })).toBeVisible();
    expect(shouldRecordLookup(text)).toBe(false);
    await settle();
    expect(await terms()).toEqual(['robust×1']);
  });
});

describe('the popover line', () => {
  const line = (term: string, count: number) => ({ selection: selected(term), query: term, count });
  async function show(term: string, before: number) {
    if (before) await seed(record(term, { count: before }));
    const { selection, query } = line(term, before);
    return render(<Shell><LookupTimesLine query={query} selection={selection}
      result={{ cleanedText: term, source: 'offline' } as TranslationResult} /></Shell>);
  }
  const quiet = async () => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(document.querySelector('.popover-times')).toBeNull();
  };

  it('comes on the third lookup, once per session', async () => {
    await show('robust', 1);
    await quiet();
    cleanup();
    await show('robust', 2);
    expect(await screen.findByText('Looked up 3 times')).toHaveClass('popover-times');
    await act(settle);
    cleanup();
    await show('robust', 3);
    await quiet();
  });

  it('does not count a lookup twice once it is recorded', async () => {
    await seed(record('salient', { count: 1 }));
    const selection = selected('salient');
    const result = { cleanedText: 'salient', source: 'offline' } as TranslationResult;
    await recordSelection(selection, result, { id: 'doc', name: 'Paper.pdf' });
    render(<Shell><LookupTimesLine query="salient" selection={selection} result={result} /></Shell>);
    await quiet();
  });

  it('stays away from known and saved words', async () => {
    await markKnown('novel');
    await show('novel', 5);
    await quiet();
    cleanup();
    await seed(record('ablation', { count: 5 }));
    function Saved() {
      const vocab = useVocabActions();
      return <button onClick={() => void vocab.save({ word: 'ablation', summaryZh: '消融' })}>save</button>;
    }
    render(<Shell><Saved /><LookupTimesLine query="ablation" selection={selected('ablation')}
      result={{ cleanedText: 'ablation', source: 'offline' } as TranslationResult} /></Shell>);
    await screen.findByText('Looked up 6 times');
    fireEvent.click(screen.getByText('save'));
    await waitFor(() => expect(document.querySelector('.popover-times')).toBeNull());
  });
});

describe('settings and commands', () => {
  it('stops keeping without clearing, stays off the synced preferences, and clears with Undo', async () => {
    await seed(record('robust'));
    render(<Shell><VocabularySettings titleId="title" onOpenAmbience={() => {}} /></Shell>);
    const keep = screen.getByRole('button', { name: 'Keep lookup history' });
    fireEvent.click(keep);
    expect(keep).toHaveAttribute('aria-pressed', 'false');
    expect(lookupKeeping.get()).toBe(false);
    expect(reader.setPreferences).not.toHaveBeenCalled();
    expect(await terms()).toEqual(['robust×1']);
    const clear = screen.getByRole('button', { name: 'Clear lookup history' });
    await waitFor(() => expect(clear).toBeEnabled());
    fireEvent.click(clear);
    await waitFor(() => expect(clear).toBeDisabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(clear).toBeEnabled());
  });

  it('reads at most 50 lookups, and asks the app to show the list', async () => {
    const now = Date.now(); // Read once: a tick between two records would swap them.
    await lookupHistory.restore(Array.from({ length: 60 }, (_, i) =>
      record(`t${i}`, { id: `l_${String(i).padStart(10, '0')}`, lastAt: now - i - 1, firstAt: 1 })), 'replace');
    const ctx = { locale: 'en' };
    expect(await runCommand('recent_lookups', undefined, ctx)).toHaveLength(50);
    expect(await runCommand('recent_lookups', { limit: 2 }, ctx)).toEqual([
      expect.objectContaining({ term: 't0' }), expect.objectContaining({ term: 't1' })]);
    expect(await runCommand('recent_lookups', { limit: 500 }, ctx)).toHaveLength(50);
    const open = vi.fn();
    window.addEventListener('lexipdf:open-lookups', open);
    await runCommand('open_lookup_history', undefined, ctx);
    expect(open).toHaveBeenCalledOnce();
    window.removeEventListener('lexipdf:open-lookups', open);
  });
});
