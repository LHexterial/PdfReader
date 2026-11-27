import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { vocabStorage } from '../core/storage/db';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import type { VocabEntry } from '../types';
import { createExternalState } from './externalState';
import { createId } from '../utils/id';

const glossKey = 'lexipdf-inline-gloss';

interface VocabState {
  entries: VocabEntry[];
  showInlineGloss: boolean;
  ready: boolean;
  error?: string;
  focusedEntryId?: string;
  focusSequence: number;
}

type NewWord = Omit<VocabEntry, 'id' | 'normalized' | 'createdAt' | 'updatedAt'>;

export function createVocabStore() {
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
        patch({ error: 'Could not load vocabulary.' });
        loading = undefined;
      }
    });
    return loading;
  }

  async function write(job: () => Promise<void>) {
    await load();
    try {
      await enqueue(job);
    } catch {
      patch({ error: 'Could not save changes to vocabulary.' });
    }
  }

  async function save(draft: NewWord) {
    const normalized = normalizeVocabWord(draft.word);
    if (!normalized) return;
    const now = Date.now();
    const entry = await vocabStorage.save({ ...draft, id: createId(), normalized, createdAt: now, updatedAt: now });
    setEntries([entry, ...getSnapshot().entries.filter((item) =>
      item.id !== entry.id && item.normalized !== normalized)]);
  }

  async function remove(entry: VocabEntry) {
    await vocabStorage.remove(entry.id, entry.normalized);
    setEntries(getSnapshot().entries.filter(({ normalized }) => normalized !== entry.normalized));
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
    save: (entry: NewWord) => write(() => save(entry)),
    remove: (entry: VocabEntry) => write(() => remove(entry)),
    toggle(entry: NewWord) {
      return write(async () => {
        const previous = normalizedWords.get(normalizeVocabWord(entry.word));
        if (previous) await remove(previous);
        else await save(entry);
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
  const [store] = useState(createVocabStore);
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
