import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { vocabStorage } from '../core/storage/db';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import type { LocalizedMessage } from '../i18n';
import type { VocabEntry } from '../types';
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

type NewWord = Omit<VocabEntry, 'id' | 'normalized' | 'createdAt' | 'updatedAt'>;
type VocabChange = Partial<Pick<VocabEntry, 'summaryZh' | 'contextualNote' | 'review'>>;

export function createVocabStore(history?: HistoryActions) {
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

  async function save(draft: NewWord) {
    const normalized = normalizeVocabWord(draft.word);
    if (!normalized) return;
    const now = Date.now();
    return restoreRecord({ ...draft, id: createId(), normalized, createdAt: now, updatedAt: now });
  }

  async function restoreRecord(record: VocabEntry) {
    const entry = await vocabStorage.save(record);
    setEntries([entry, ...getSnapshot().entries.filter((item) =>
      item.id !== entry.id && item.normalized !== entry.normalized)]);
    return entry;
  }

  function editRecord(entry: VocabEntry, change: VocabChange) {
    return restoreRecord({ ...entry, ...change, updatedAt: Math.max(Date.now(), entry.updatedAt + 1) });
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

  return {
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
        const saved = normalizedWords.get(entry.normalized);
        if (saved?.id !== entry.id) throw new Error('Saved word is missing.');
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
          const current = normalizedWords.get(entry.normalized);
          if (current?.id !== entry.id) throw new Error('Saved word is missing.');
          await editRecord(current, patch);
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
        const saved = normalizedWords.get(entry.normalized);
        if (saved?.id !== entry.id) throw new Error('Saved word is missing.');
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
      clearTimeout(focusTimer);
    },
  };
}

const VocabContext = createContext(createVocabStore());

export function VocabProvider({ children }: { children: ReactNode }) {
  const history = useOptionalHistoryActions();
  const [store] = useState(() => createVocabStore(history));
  useEffect(() => {
    void store.load();
    return store.dispose;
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
