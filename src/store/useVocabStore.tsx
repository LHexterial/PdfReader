import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { subscribeDocumentRemoved, unlinkDocument, vocabStorage } from '../core/storage/db';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import { cleanPdfText } from '../core/text/cleanPdfText';
import { entryContexts, withContexts } from '../core/vocab/contextsRead';
import type { LocalizedMessage } from '../i18n';
import { useOptionalReaderActions } from './useReaderStore';
import { subscribeSavedGlossSeen, type SavedGlossSeen } from './wordMarkSources';
import type { SelectionPayload, VocabEntry, NormalizedRect } from '../types';
import { createExternalState } from './externalState';
import { createId } from '../utils/id';
import { useOptionalHistoryActions } from './useHistoryStore';
import type { HistoryActions } from './useHistoryStore';
import { haptic } from '../utils/haptics';

const glossKey = 'lexipdf-inline-gloss';

interface VocabState {
  entries: VocabEntry[];
  showInlineGloss: boolean;
  ready: boolean;
  error?: LocalizedMessage;
  focusedEntryId?: string;
  focusSequence: number;
}

type ContextLocation = { documentId: string; pageNumber: number; rects?: NormalizedRect[] };
type NewWord = Omit<VocabEntry, 'contexts' | 'id' | 'normalized' | 'createdAt' | 'updatedAt'>;
type VocabChange = Partial<Pick<VocabEntry, 'summaryZh' | 'contextualNote' | 'review'>>;

const rules = () => import('../core/vocab/contexts');
let lookup: typeof notifyLookupContext | undefined;

export function notifyLookupContext(selection: SelectionPayload, documentId?: string): void {
  lookup?.(selection, documentId);
}

export function createVocabStore(history?: HistoryActions, reader?: ReturnType<typeof useOptionalReaderActions>) {
  let showInlineGloss = false;
  try {
    showInlineGloss = typeof window !== 'undefined' && window.localStorage.getItem(glossKey) === 'true';
  } catch { /* The reader can still use the session preference. */ }
  const external = createExternalState<VocabState>({
    entries: [], showInlineGloss, ready: false, focusSequence: 0,
  });
  const { getSnapshot, patch, enqueue } = external;
  let normalizedWords = new Map<string, VocabEntry>();
  let loading: Promise<void> | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;

  function setEntries(entries: VocabEntry[]) {
    normalizedWords = new Map(entries.map((entry) => [entry.normalized, entry]));
    patch({ entries, ready: true, error: undefined });
  }

  function load() {
    loading ??= enqueue(async () => {
      try {
        setEntries(await vocabStorage.list());
      } catch {
        patch({ error: { key: 'vocab.loadError' } });
        loading = undefined;
      }
    });
    return loading;
  }

  async function write(job: () => Promise<void>) {
    await load();
    try {
      await enqueue(job);
      return true;
    } catch {
      patch({ error: { key: 'vocab.saveError' } });
      return false;
    }
  }

  function documentName(id: string) {
    const snapshot = reader?.getSnapshot();
    const opened = snapshot?.state.opened?.docMeta;
    if (opened?.id === id) return opened.name;
    return snapshot?.state.tabs.find(tab => tab.documentId === id)?.docMeta.name
      ?? snapshot?.recents.find(doc => doc.id === id)?.name ?? '';
  }

  async function save(draft: NewWord) {
    const normalized = normalizeVocabWord(draft.word);
    if (!normalized) return;
    const now = Date.now();
    const entry = { ...draft, id: createId(), normalized, createdAt: now, updatedAt: now };
    const existing = normalizedWords.get(normalized);
    if (existing) return restoreRecord({ ...existing, ...draft, contexts: entryContexts(existing), updatedAt: now });
    if (entry.documentId) entry.documentName ??= documentName(entry.documentId);
    const contexts = entryContexts({ ...entry, contexts: undefined });
    if (contexts.length) {
      const { locateWord, trimSentence } = await rules();
      const sentence = cleanPdfText(contexts[0].sentence);
      const { wordStart, wordLength } = locateWord(sentence, entry);
      contexts[0] = { ...contexts[0], ...trimSentence(sentence, wordStart, wordLength) };
    }
    return restoreRecord({ ...entry, contexts });
  }

  async function restoreRecord(record: VocabEntry) {
    const entry = await vocabStorage.save(withContexts(record, entryContexts(record)));
    setEntries([entry, ...getSnapshot().entries.filter((item) =>
      item.id !== entry.id && item.normalized !== entry.normalized)]);
    return entry;
  }

  async function editRecord(entry: VocabEntry, change: VocabChange & Pick<VocabEntry, 'contexts'>) {
    // Document deletion unlinks stored contexts independently of the vocabulary queue.
    const stored = entry.contexts?.some(item => item.documentId) ? await vocabStorage.get(entry.id) : undefined;
    const contexts = (change.contexts ?? entryContexts(entry)).map(item => {
      const previous = stored?.contexts?.find(context => context.id === item.id);
      if (!item.documentId || !previous || previous.documentId) return item;
      const { documentId: _, rects: _rects, ...unlinked } = item;
      return unlinked;
    });
    return restoreRecord({ ...entry, ...change, contexts, updatedAt: Math.max(Date.now(), entry.updatedAt + 1) });
  }

  async function remove(entry: VocabEntry) {
    await vocabStorage.remove(entry.id, entry.normalized);
    setEntries(getSnapshot().entries.filter(({ normalized }) => normalized !== entry.normalized));
  }

  async function replaySave(entry: VocabEntry) {
    if (normalizedWords.has(entry.normalized)) throw new Error('Word is already saved.');
    await restoreRecord(entry);
  }

  async function replayRemove(entry: VocabEntry) {
    if (normalizedWords.get(entry.normalized)?.id !== entry.id) throw new Error('Saved word is missing.');
    await remove(entry);
  }

  type Recorder = ReturnType<HistoryActions['captureRecord']>;
  async function deleteWord(entry: VocabEntry, recordHistory?: Recorder) {
    await remove(entry);
    recordHistory?.({
      labelKey: 'history.actionDeleteWord',
      undo: () => enqueue(() => replaySave(entry)),
      redo: () => enqueue(() => replayRemove(entry)),
    }, { toast: { key: 'history.deletedWord', undoable: true } });
  }

  function current(entry: VocabEntry) {
    const saved = normalizedWords.get(entry.normalized);
    if (saved?.id !== entry.id) throw new Error('Saved word is missing.');
    return saved;
  }

  function capture(target: string | VocabEntry, source: 'seen' | 'lookup' | 'manual', sentence: string,
    location: ContextLocation | SavedGlossSeen) {
    const { documentId, pageNumber, rects } = location;
    const name = documentName(documentId);
    const now = Date.now();
    return write(async () => {
      const entry = typeof target === 'string' ? normalizedWords.get(target) : current(target);
      if (!entry || !sentence.trim()) return;
      const { captureContext, locateWord } = await rules();
      // Seen offsets refer to the exact, already cleaned page-model string.
      const text = source === 'seen' ? sentence : cleanPdfText(sentence);
      const { wordStart, wordLength } = 'wordStart' in location ? location : locateWord(text, entry);
      if (source === 'manual' && wordStart < 0) return;
      const before = entryContexts(entry);
      const { contexts, result } = captureContext(before, {
        id: createId(), source, sentence: text, wordStart, wordLength, documentId, documentName: name, pageNumber, rects,
      }, now);
      if (contexts !== before) await editRecord(entry, { contexts });
      if (source === 'manual' && result !== 'duplicate') history?.showToast({
        key: result === 'full' ? 'vocab.contextFull' : 'vocab.contextAdded', params: { word: entry.word },
      });
    });
  }

  let unsubscribe: (() => void) | undefined;
  function onLookup(selection: SelectionPayload, documentId = reader?.getSnapshot().state.opened?.docMeta.id) {
    if (selection.isSingleWord && documentId) {
      void capture(normalizeVocabWord(selection.text), 'lookup', selection.contextSentence,
        { documentId, pageNumber: selection.pageNumber, rects: selection.normalizedRects });
    }
  }

  return {
    unlink(id: string) {
      const { entries } = getSnapshot();
      const next = entries.map(entry => unlinkDocument(entry, id));
      if (next.some((entry, i) => entry !== entries[i])) setEntries(next);
    },
    connect() {
      lookup = onLookup;
      unsubscribe ??= subscribeSavedGlossSeen(event => void capture(event.normalized, 'seen', event.sentence, event));
    },
    makeMainContext(entry: VocabEntry, contextId: string) {
      return write(async () => {
        const saved = current(entry);
        const contexts = (await rules()).setPrimary(entryContexts(saved), contextId);
        await editRecord(saved, { contexts });
      });
    },
    removeContext(entry: VocabEntry, contextId: string) {
      const recordHistory = history?.captureRecord(history.getSnapshot().activeDocumentId ?? entry.documentId);
      return write(async () => {
        const saved = current(entry);
        const before = entryContexts(saved);
        const { removeContext, restoreContext } = await rules();
        const after = removeContext(before, contextId);
        if (before === after) return;
        await editRecord(saved, { contexts: after });
        const replay = (undo: boolean) => enqueue(async () => {
          const latest = current(entry);
          const kept = entryContexts(latest);
          const contexts = undo ? restoreContext(kept, before, contextId) : removeContext(kept, contextId);
          await editRecord(latest, { contexts });
        });
        recordHistory?.({
          labelKey: 'history.actionRemoveContext', undo: () => replay(true), redo: () => replay(false),
        }, { toast: { key: 'vocab.contextRemoved', undoable: true } });
      });
    },
    addManualContext(entry: VocabEntry, sentence: string, source: ContextLocation) {
      return capture(entry, 'manual', sentence, source);
    },
    subscribe: external.subscribe,
    getSnapshot,
    load,
    reload() {
      loading = undefined;
      return load();
    },
    isSaved(word: string) {
      return normalizedWords.has(normalizeVocabWord(word));
    },
    save: (entry: NewWord) => write(async () => {
      if (await save(entry)) haptic('light');
    }),
    update(entry: VocabEntry, change: VocabChange) {
      const recordHistory = history?.captureRecord(history.getSnapshot().activeDocumentId ?? entry.documentId);
      return write(async () => {
        const saved = current(entry);
        const previous: VocabChange = {};
        const next: VocabChange = {};
        for (const key of ['summaryZh', 'contextualNote'] as const) {
          if (!(key in change) || change[key] === saved[key] || (key === 'summaryZh' && change.summaryZh === undefined)) continue;
          previous[key] = saved[key];
          next[key] = change[key];
        }
        if (!Object.keys(next).length) return;
        await editRecord(saved, next);
        const replay = (patch: VocabChange) => enqueue(async () => {
          await editRecord(current(entry), patch);
        });
        recordHistory?.({ labelKey: 'history.actionEditWord', undo: () => replay(previous), redo: () => replay(next) });
      });
    },
    remove(entry: VocabEntry) {
      const recordHistory = history?.captureRecord(entry.documentId ?? undefined);
      return write(async () => {
        const saved = normalizedWords.get(entry.normalized);
        if (saved?.id === entry.id) await deleteWord(saved, recordHistory);
      });
    },
    toggle(entry: NewWord) {
      const normalized = normalizeVocabWord(entry.word);
      const savedDocumentId = normalizedWords.get(normalized)?.documentId ?? undefined;
      const captureAdd = history?.captureRecord(entry.documentId ?? undefined);
      const captureDelete = history?.captureRecord(savedDocumentId);
      return write(async () => {
        const previous = normalizedWords.get(normalized);
        if (previous) {
          const documentId = previous.documentId ?? undefined;
          await deleteWord(previous, documentId === savedDocumentId ? captureDelete
            : documentId === entry.documentId ? captureAdd : history?.captureRecord(documentId));
          return;
        }
        const saved = await save(entry);
        if (saved) captureAdd?.({
          labelKey: 'history.actionSaveWord',
          undo: () => enqueue(() => replayRemove(saved)),
          redo: () => enqueue(() => replaySave(saved)),
        });
      });
    },
    /**
     * Phase 20 · O1: stores a word's review state after a grade (or puts the previous one back, for the deck's
     * Undo). It writes through like any edit, so backup and sync carry it, but it stays out of the reader's
     * undo history: the deck has its own.
     */
    setReview(entry: VocabEntry, review: VocabEntry['review']) {
      return write(async () => {
        const saved = current(entry);
        await editRecord(saved, { review });
      });
    },
    setInlineGloss(showInlineGloss: boolean) {
      patch({ showInlineGloss });
      try {
        window.localStorage.setItem(glossKey, String(showInlineGloss));
      } catch { /* The session preference remains active. */ }
    },
    focus(id: string) {
      clearTimeout(focusTimer);
      patch({ focusedEntryId: id, focusSequence: getSnapshot().focusSequence + 1 });
      focusTimer = setTimeout(() => patch({ focusedEntryId: undefined }), 1800);
    },
    dispose() {
      if (lookup === onLookup) lookup = undefined;
      unsubscribe?.();
      unsubscribe = undefined;
      clearTimeout(focusTimer);
    },
  };
}

const VocabContext = createContext(createVocabStore());

export function VocabProvider({ children }: { children: ReactNode }) {
  const history = useOptionalHistoryActions();
  const reader = useOptionalReaderActions();
  const [store] = useState(() => createVocabStore(history, reader));
  useEffect(() => {
    store.connect();
    void store.load();
    const unsubscribe = subscribeDocumentRemoved(store.unlink);
    return () => {
      unsubscribe();
      store.dispose();
    };
  }, [store]);
  return <VocabContext.Provider value={store}>{children}</VocabContext.Provider>;
}

export function useVocabActions() {
  return useContext(VocabContext);
}

export function useVocabStore() {
  const { subscribe, getSnapshot } = useVocabActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
