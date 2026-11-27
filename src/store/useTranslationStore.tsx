import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { PDFPageProxy } from 'pdfjs-dist';
import { cropPdfAreaToDataUrl } from '../core/pdf/cropAreaImage';
import { translationStorage } from '../core/storage/db';
import { analyzePdfAreaWithVision, extractLatexBlock, isAiConfigured, streamStudyFollowUp } from '../core/translation/aiProvider';
import { customDictionary } from '../core/translation/customDict';
import { TranslationRouter } from '../core/translation/router';
import { defaultTranslationSettings } from '../core/translation/settings';
import { cleanPdfText } from '../core/text/cleanPdfText';
import type {
  AreaVisionResult, NormalizedRect, SelectionPayload, StudyPromptPreset, StudyTurn,
  TranslationResult, TranslationSettings, VisionTaskMode,
} from '../types';
import { createBilingualActions, initialBilingualState } from './bilingualTranslation';
import type { BilingualState } from './bilingualTranslation';
import { createId } from '../utils/id';

interface HistoryEntry {
  id: number;
  result: TranslationResult;
  targetLang: string;
}

interface TranslationState extends BilingualState {
  activeSelection?: SelectionPayload;
  popoverOpen: boolean;
  settingsOpen: boolean;
  settingsReady: boolean;
  pending: boolean;
  streamPreview?: string;
  streamStopped?: boolean;
  query: string;
  result?: TranslationResult;
  error?: string;
  history: HistoryEntry[];
  settings: TranslationSettings;
  customCount?: number;
  studyTurns: StudyTurn[];
  studyPending: boolean;
  visionResult?: AreaVisionResult;
}

type Lookup = { text: string; contextSentence?: string };
type AreaRequest = {
  page: PDFPageProxy | (() => Promise<PDFPageProxy>);
  documentId: string;
  pageNumber: number;
  rect: NormalizedRect;
  mode: VisionTaskMode;
  annotationId?: string;
};

export function createTranslationStore() {
  let state: TranslationState = {
    popoverOpen: false, settingsOpen: false, settingsReady: false, pending: false, query: '',
    history: [], settings: defaultTranslationSettings, studyTurns: [], studyPending: false,
    ...initialBilingualState,
  };
  let requestId = 0;
  let dictionaryRevision = 0;
  let settingsRevision = 0;
  let lookup: Lookup | undefined;
  let initialization: Promise<void> | undefined;
  let studyRequest: AbortController | undefined;
  let visionRequest: AbortController | undefined;
  let visionArea: AreaRequest | undefined;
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

  const bilingual = createBilingualActions(() => state, patch, load);

  function clearStudyThread() {
    studyRequest?.abort();
    studyRequest = undefined;
    if (state.studyTurns.length) patch({ studyTurns: [], studyPending: false });
  }

  function clearVision() {
    visionRequest?.abort();
    visionRequest = undefined;
    visionArea = undefined;
    if (state.visionResult) patch({ visionResult: undefined });
  }

  async function askFollowUp(prompt: string, preset?: StudyPromptPreset) {
    const text = prompt.trim();
    const context = lookup;
    if (!text || !context || studyRequest) return;
    const controller = new AbortController();
    studyRequest = controller;
    const { signal } = controller;
    const history = state.studyTurns;
    const completed = history.filter((turn, index, turns) => turn.role === 'assistant'
      ? !turn.error : !turns[index + 1]?.error);
    const id = createId();
    const assistant: StudyTurn = { id: `${id}:reply`, role: 'assistant', content: '', pending: true };
    const turns: StudyTurn[] = [...history, { id, role: 'user', content: text, preset }, assistant];
    const publish = (change: Partial<StudyTurn>, studyPending: boolean) => {
      if (!signal.aborted) patch({ studyTurns: [...turns.slice(0, -1), { ...assistant, ...change }], studyPending });
    };
    patch({ studyTurns: turns, studyPending: true });
    try {
      await load();
      signal.throwIfAborted();
      const { ai, targetLang } = state.settings;
      if (!isAiConfigured(ai)) {
        publish({ pending: false, error: 'configuration' }, false);
        return;
      }
      const content = await streamStudyFollowUp(ai, {
        selectedText: cleanPdfText(context.text), contextSentence: context.contextSentence, targetLang, history: completed,
      }, text, (_, accumulated) => publish({ content: accumulated }, true), signal);
      publish({ content, pending: false }, false);
    } catch {
      publish({ content: state.studyTurns.at(-1)?.content ?? '', pending: false, error: 'failed' }, false);
    } finally {
      if (studyRequest === controller) studyRequest = undefined;
    }
  }

  async function runVision(area: AreaRequest, imageDataUrl = '') {
    visionRequest?.abort();
    const controller = new AbortController();
    visionRequest = controller;
    visionArea = area;
    const { signal } = controller;
    const { documentId, pageNumber, rect, mode, annotationId } = area;
    const result: AreaVisionResult = {
      id: createId(), documentId, pageNumber, rect, mode, annotationId, imageDataUrl, content: '', pending: true,
    };
    const publish = (change: Partial<AreaVisionResult>) => {
      if (!signal.aborted) patch({ visionResult: { ...state.visionResult!, ...change } });
    };
    bilingual.setInspectorMode('lookup');
    patch({ visionResult: result, popoverOpen: false });
    let stage = 'crop';
    try {
      await load();
      signal.throwIfAborted();
      const { ai, targetLang } = state.settings;
      if (!imageDataUrl) {
        const page = typeof area.page === 'function' ? await area.page() : area.page;
        imageDataUrl = await cropPdfAreaToDataUrl(page, rect, { signal });
        publish({ imageDataUrl });
      }
      if (!isAiConfigured({ ...ai, model: ai.visionModel?.trim() || ai.model })) {
        publish({ pending: false, error: 'configuration' });
        return;
      }
      stage = 'request';
      const content = await analyzePdfAreaWithVision(ai, imageDataUrl, mode, targetLang, (_, accumulated) => {
        publish({ content: accumulated });
      }, signal);
      publish({ content, latex: extractLatexBlock(content), pending: false });
    } catch {
      publish({ pending: false, error: stage });
    } finally {
      if (visionRequest === controller) visionRequest = undefined;
    }
  }

  function stop() {
    cancel();
    studyRequest?.abort();
    studyRequest = undefined;
    visionRequest?.abort();
    visionRequest = undefined;
    const studyTurns = state.studyTurns.map((turn) => turn.pending
      ? { ...turn, pending: false, error: 'stopped' } : turn);
    const visionResult = state.visionResult?.pending
      ? { ...state.visionResult, pending: false, latex: extractLatexBlock(state.visionResult.content), error: 'stopped' }
      : state.visionResult;
    patch({ pending: false, streamStopped: state.pending || state.streamStopped,
      studyPending: false, studyTurns, visionResult });
  }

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
      streamPreview: undefined, streamStopped: false,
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
          patch({ result, history: [{ id, result, targetLang: settings.targetLang }, ...history].slice(0, 50),
            ...(result.source === 'ai' || result.cachedSource === 'ai' ? { streamPreview: undefined } : {}),
          });
        },
        onIssue: report,
        onStreamPreview(preview) {
          if (id === requestId) patch({ streamPreview: preview });
        },
      }).then((result) => {
        if (id !== requestId) return;
        const shown = result ?? state.result;
        if (!shown?.summaryZh && !state.error) {
          report(shown?.meanings.length ? 'A translation is unavailable. English definitions are shown below.'
            : settings.enableOnlineFallback ? 'No translation is available. Try again or check your connection.'
              : 'No offline translation found. You can enable online fallback in settings.');
        }
        patch({ pending: false, streamPreview: undefined });
      }).catch(() => {
        if (id === requestId) patch({ pending: false, streamPreview: undefined, error: 'Translation is temporarily unavailable.' });
      });
    };
    if (state.settingsReady) start();
    else void load().then(start);
  };

  return {
    ...bilingual,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    initialize() {
      void load();
      return () => {
        stop();
        bilingual.stopBilingual();
      };
    },
    reload() {
      stop();
      clearStudyThread();
      clearVision();
      bilingual.resetTranslations();
      initialization = undefined;
      return load();
    },
    select(selection: SelectionPayload) {
      clearStudyThread();
      clearVision();
      run({ text: selection.text, contextSentence: selection.contextSentence || undefined }, selection);
    },
    lookup(text: string) {
      if (!cleanPdfText(text)) return;
      clearStudyThread();
      clearVision();
      run({ text });
    },
    retry(useAi = false) {
      if (lookup) run(lookup, state.activeSelection, state.popoverOpen, useAi, true);
    },
    showHistory(entry: HistoryEntry) {
      cancel();
      clearStudyThread();
      clearVision();
      lookup = { text: entry.result.query, contextSentence: entry.result.contextSentence };
      patch({
        activeSelection: undefined, popoverOpen: false, query: entry.result.query,
        result: entry.result, pending: false, error: undefined, streamPreview: undefined, streamStopped: false,
      });
    },
    dismissPopover() {
      if (state.popoverOpen) patch({ popoverOpen: false });
    },
    resetPdfSelection() {
      if (!state.activeSelection) return;
      cancel();
      clearStudyThread();
      lookup = undefined;
      patch({ activeSelection: undefined, popoverOpen: false, pending: false, query: '', result: undefined,
        error: undefined, streamPreview: undefined, streamStopped: false });
    },
    changeDocument() {
      clearStudyThread();
      clearVision();
      bilingual.resetPage();
    },
    stop,
    askFollowUp,
    clearStudyThread,
    analyzeArea(area: AreaRequest) {
      return runVision(area);
    },
    clearVision,
    setVisionMode(mode: VisionTaskMode) {
      if (visionArea) return runVision({ ...visionArea, mode }, state.visionResult?.imageDataUrl);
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
      if (affectsResult) {
        clearStudyThread();
        bilingual.resetTranslations();
        if (visionRequest || state.visionResult?.error === 'configuration') {
          if (visionArea) void runVision(visionArea, state.visionResult?.imageDataUrl);
        }
        if (lookup) run(lookup, state.activeSelection, false);
      }
      await translationStorage.writeSettings(settings);
    },
    async importDictionary(text: string, format: 'json' | 'csv') {
      dictionaryRevision++;
      router.invalidate();
      cancel();
      patch({ pending: false, streamPreview: undefined, streamStopped: false });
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
      patch({ pending: false, streamPreview: undefined, streamStopped: false });
      await customDictionary.clear();
      router.invalidate();
      router.setCustomCount(0);
      patch({ customCount: 0 });
    },
    async clearCache() {
      cancel();
      router.invalidate();
      patch({ pending: false, streamPreview: undefined, streamStopped: false });
      bilingual.resetTranslations();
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
  const store = useOptionalTranslationActions();
  if (!store) throw new Error('TranslationProvider is missing.');
  return store;
}

export function useOptionalTranslationActions() {
  return useContext(StoreContext);
}

export function useTranslationState() {
  const { subscribe, getSnapshot } = useTranslationActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
