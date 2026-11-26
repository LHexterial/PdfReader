import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { translationStorage } from '../core/storage/db';
import { customDictionary } from '../core/translation/customDict';
import { TranslationRouter } from '../core/translation/router';
import { defaultTranslationSettings } from '../core/translation/settings';
import { cleanPdfText } from '../core/text/cleanPdfText';
import type { SelectionPayload, TranslationResult, TranslationSettings } from '../types';

interface HistoryEntry {
  id: number;
  result: TranslationResult;
  targetLang: string;
}

interface TranslationState {
  activeSelection?: SelectionPayload;
  popoverOpen: boolean;
  settingsOpen: boolean;
  settingsReady: boolean;
  pending: boolean;
  query: string;
  result?: TranslationResult;
  error?: string;
  history: HistoryEntry[];
  settings: TranslationSettings;
  customCount?: number;
}

type Lookup = { text: string; contextSentence?: string };

export function createTranslationStore() {
  let state: TranslationState = {
    popoverOpen: false, settingsOpen: false, settingsReady: false, pending: false, query: '',
    history: [], settings: defaultTranslationSettings,
  };
  let requestId = 0;
  let dictionaryRevision = 0;
  let settingsRevision = 0;
  let lookup: Lookup | undefined;
  let initialization: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const router = new TranslationRouter();

  const patch = (change: Partial<TranslationState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };

  const cancel = () => {
    requestId++;
    router.cancel();
  };

  const load = () => {
    if (initialization) return initialization;
    const settingsAtStart = settingsRevision;
    const dictionaryAtStart = dictionaryRevision;
    initialization = Promise.allSettled([
      translationStorage.readSettings(),
      customDictionary.count(),
    ]).then(([saved, dictionary]) => {
      const settings = saved.status === 'fulfilled' && saved.value && settingsAtStart === settingsRevision
        ? { ...defaultTranslationSettings, ...saved.value, ai: { ...defaultTranslationSettings.ai, ...saved.value.ai } }
        : state.settings;
      const count = dictionary.status === 'fulfilled' && dictionaryAtStart === dictionaryRevision
        ? dictionary.value : state.customCount;
      if (count !== undefined) router.setCustomCount(count);
      patch({ settings, customCount: count, settingsReady: true });
    });
    return initialization;
  };

  const run = (request: Lookup, selection?: SelectionPayload, open?: boolean, useAi = false, refresh = false) => {
    if (!cleanPdfText(request.text)) return;
    lookup = request;
    const id = ++requestId;
    router.cancel();
    const sameLookup = state.result?.query === request.text && state.result?.contextSentence === request.contextSentence;
    const shouldOpen = () => open ?? Boolean(selection && state.settings.autoPopupOnSelect && !state.settingsOpen);
    patch({
      activeSelection: selection, popoverOpen: state.settingsReady && shouldOpen(), pending: true, query: request.text,
      result: (useAi || refresh) && sameLookup ? state.result : undefined, error: undefined,
    });
    const start = () => {
      if (id !== requestId) return;
      const settings = state.settings;
      if (state.popoverOpen !== shouldOpen()) patch({ popoverOpen: shouldOpen() });
      const report = (error: string) => {
        if (id === requestId) patch({ error });
      };
      void router.translate({ ...request, settings, useAi, refresh }, {
        onResult(result) {
          if (id !== requestId) return;
          const history = state.history.filter((entry) => entry.id !== id && (
            entry.targetLang !== settings.targetLang || entry.result.cleanedText !== result.cleanedText
            || entry.result.contextSentence !== result.contextSentence
          ));
          patch({ result, history: [{ id, result, targetLang: settings.targetLang }, ...history].slice(0, 50) });
        },
        onIssue: report,
      }).then((result) => {
        if (id !== requestId) return;
        const shown = result ?? state.result;
        if (!shown?.summaryZh && !state.error) {
          report(shown?.meanings.length ? 'A translation is unavailable. English definitions are shown below.'
            : settings.enableOnlineFallback ? 'No translation is available. Try again or check your connection.'
              : 'No offline translation found. You can enable online fallback in settings.');
        }
        patch({ pending: false });
      }).catch(() => {
        if (id === requestId) patch({ pending: false, error: 'Translation is temporarily unavailable.' });
      });
    };
    if (state.settingsReady) start();
    else void load().then(start);
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    initialize() {
      void load();
      return cancel;
    },
    select(selection: SelectionPayload) {
      run({ text: selection.text, contextSentence: selection.contextSentence || undefined }, selection);
    },
    lookup(text: string) {
      run({ text });
    },
    retry(useAi = false) {
      if (lookup) run(lookup, state.activeSelection, state.popoverOpen, useAi, true);
    },
    showHistory(entry: HistoryEntry) {
      cancel();
      lookup = { text: entry.result.query, contextSentence: entry.result.contextSentence };
      patch({
        activeSelection: undefined, popoverOpen: false, query: entry.result.query,
        result: entry.result, pending: false, error: undefined,
      });
    },
    dismissPopover() {
      if (state.popoverOpen) patch({ popoverOpen: false });
    },
    resetPdfSelection() {
      if (!state.activeSelection) return;
      cancel();
      lookup = undefined;
      patch({ activeSelection: undefined, popoverOpen: false, pending: false, query: '', result: undefined, error: undefined });
    },
    openSettings() {
      patch({ settingsOpen: true, popoverOpen: false });
    },
    closeSettings() {
      patch({ settingsOpen: false });
    },
    async saveSettings(settings: TranslationSettings) {
      settingsRevision++;
      const previous = state.settings;
      patch({ settings });
      const affectsResult = settings.targetLang !== previous.targetLang
        || settings.enableOnlineFallback !== previous.enableOnlineFallback
        || JSON.stringify(settings.ai) !== JSON.stringify(previous.ai);
      if (lookup && affectsResult) run(lookup, state.activeSelection, false);
      await translationStorage.writeSettings(settings);
    },
    async importDictionary(text: string, format: 'json' | 'csv') {
      dictionaryRevision++;
      router.invalidate();
      cancel();
      patch({ pending: false });
      const { count, imported } = await customDictionary.import(text, format);
      router.invalidate();
      router.setCustomCount(count);
      patch({ customCount: count });
      return imported;
    },
    async clearDictionary() {
      dictionaryRevision++;
      cancel();
      router.invalidate();
      patch({ pending: false });
      await customDictionary.clear();
      router.invalidate();
      router.setCustomCount(0);
      patch({ customCount: 0 });
    },
    async clearCache() {
      cancel();
      router.invalidate();
      patch({ pending: false });
      await translationStorage.clearCache();
    },
  };
}

type TranslationStore = ReturnType<typeof createTranslationStore>;
const StoreContext = createContext<TranslationStore | null>(null);

export function TranslationProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createTranslationStore);
  useEffect(() => store.initialize(), [store]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useTranslationActions() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('TranslationProvider is missing.');
  return store;
}

export function useTranslationState() {
  const { subscribe, getSnapshot } = useTranslationActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
