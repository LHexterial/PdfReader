import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { MAX_CACHED_PDF_SIZE, readerStorage } from '../core/storage/db';
import { isPdfFile, readPageGeometry } from '../core/pdf/document';
import type { loadPdf } from '../core/pdf/loadPdf';
import { readOutline } from '../core/pdf/outline';
import pageRenderCache from '../core/pdf/pageRenderCache';
import { SAMPLE_TITLE } from '../core/pdf/sampleTitle';
import { nextMatchIndex, searchDocument } from '../core/pdf/search';
import type { LocalizedMessage } from '../i18n';
import { getRenderBudget, isMobileViewport, isNarrowReaderViewport, subscribeRuntimeViewport } from '../platform/runtime';
import type { NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences } from '../types';
import { synchronizeDarkPaperPreferences } from '../utils/darkPaperMode';
import { canGoBack, canGoForward } from './navigationHistory';
import { clampPage, DEFAULT_PREFERENCES, initialState, readerReducer } from './readerState';
import type { LeftTab, PageTarget, ReaderTab, RightTab } from './readerState';

interface PasswordPrompt {
  name: string;
  incorrect: boolean;
  submit: (password: string) => void;
}

type PdfTask = ReturnType<typeof loadPdf>;

interface ActiveRuntime {
  task: PdfTask;
  instance: number;
}

let nextDocumentInstance = 0;
const tabSessionKey = 'lexipdf:session-tabs';

interface TabSession {
  documentIds: string[];
  activeDocumentId: string | null;
  deskOpen: boolean;
}

function readTabSession(): TabSession | undefined {
  try {
    const saved: TabSession | null = JSON.parse(window.localStorage.getItem(tabSessionKey) ?? 'null');
    if (Array.isArray(saved?.documentIds)) return saved;
  } catch { /* Unavailable or invalid session storage does not prevent reading. */ }
}

function destroyTask(task?: PdfTask) {
  void task?.destroy().catch(() => undefined);
}

function destroyRuntime(runtime?: ActiveRuntime) {
  if (!runtime) return;
  pageRenderCache.clearDocument(runtime.instance);
  destroyTask(runtime.task);
}

function describeError(error: unknown): LocalizedMessage {
  if (error instanceof MissingCachedPdf) return { key: 'error.missingCached' };
  if (error instanceof Error && error.name === 'InvalidPDFException') {
    return { key: 'error.invalidPdf' };
  }
  return { key: 'error.openFailed' };
}

function useReaderController() {
  const [state, dispatch] = useReducer(readerReducer, undefined, () => initialState());
  const stateRef = useRef(state);
  stateRef.current = state;
  const [recents, setRecents] = useState<PdfDocumentMeta[]>([]);
  const [cachedRecentIds, setCachedRecentIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingCacheIds, setPendingCacheIds] = useState<ReadonlySet<string>>(() => new Set());
  const [sessionReady, setSessionReady] = useState(false);
  const startedOpening = useRef(false);
  const restoreActiveTab = useRef(false);
  const [storageStatus, setStorageStatus] = useState(false);
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPrompt | null>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  const budget = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const mutablePreferences = useRef<Partial<ReaderPreferences>>({});
  const preferenceBaseline = useRef(DEFAULT_PREFERENCES);
  const deferredPreferences = useRef<{ preferences: ReaderPreferences; instance: number } | undefined>(undefined);
  const pending = useRef<{ controller: AbortController; task?: PdfTask; tabId?: string } | null>(null);
  const fileBatch = useRef<AbortController | null>(null);
  const activeRuntimes = useRef<Map<string, ActiveRuntime>>(new Map());
  const largeFiles = useRef<Map<string, File>>(new Map());
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const pendingProgress = useRef<{ docId: string; lastPage: number; scale: number } | null>(null);
  const progressTimer = useRef<number | undefined>(undefined);

  const queueWrite = useCallback((work: () => Promise<unknown>) => {
    writes.current = writes.current.then(work).catch(() => setStorageStatus(true));
    return writes.current;
  }, []);

  const flushProgress = useCallback(() => {
    window.clearTimeout(progressTimer.current);
    progressTimer.current = undefined;
    const progress = pendingProgress.current;
    if (!progress) return writes.current;
    pendingProgress.current = null;
    const { docId, lastPage, scale } = progress;
    const viewedAt = Date.now();
    setRecents((entries) => entries.map((entry) => entry.id === docId ? { ...entry, lastPage, scale } : entry));
    return queueWrite(() => readerStorage.updateProgress(docId, lastPage, scale, viewedAt));
  }, [queueWrite]);

  const cancel = useCallback(() => {
    fileBatch.current?.abort();
    fileBatch.current = null;
    const previous = pending.current;
    pending.current = null;
    previous?.controller.abort();
    destroyTask(previous?.task);
    setPasswordPrompt(null);
    dispatch({ type: 'cancel' });
  }, []);

  const enforceLruBudget = useCallback((keepDocumentId?: string) => {
    const { tabs, activeTabId } = stateRef.current;
    const liveTabs = tabs.filter((tab) => tab.runtime !== null);
    if (liveTabs.length <= budget.maxActivePdfRuntimes) return;
    const candidates = liveTabs
      .filter((tab) => tab.tabId !== activeTabId
        && tab.documentId !== keepDocumentId
        && (budget.compactTouchUi || tab.docMeta.size <= MAX_CACHED_PDF_SIZE))
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    const excess = liveTabs.length - budget.maxActivePdfRuntimes;
    const toEvict = candidates.slice(0, excess);
    if (!toEvict.length) return;
    for (const tab of toEvict) {
      const runtime = activeRuntimes.current.get(tab.documentId);
      activeRuntimes.current.delete(tab.documentId);
      destroyRuntime(runtime);
    }
    dispatch({ type: 'evict-runtime', tabIds: toEvict.map((tab) => tab.tabId) });
  }, [budget]);

  useEffect(() => {
    let live = true;
    const narrow = isNarrowReaderViewport();
    const preferencesReady = readerStorage.readPreferences().then((saved) => {
      if (!live) return;
      const fallback = {
        ...DEFAULT_PREFERENCES,
        ...(isMobileViewport() ? { fitMode: 'fit-width' as const } : {}),
      };
      const preferences = {
        ...DEFAULT_PREFERENCES, ...synchronizeDarkPaperPreferences(saved ?? fallback),
        ...(narrow ? { leftSidebarOpen: false, rightInspectorOpen: false } : {}),
        ...mutablePreferences.current,
      };
      preferenceBaseline.current = preferences;
      dispatch({ type: 'hydrate', preferences });
      if (Object.keys(mutablePreferences.current).length) {
        void queueWrite(() => readerStorage.writePreferences(preferences));
      }
    }).catch(() => {
      if (live) {
        setStorageStatus(true);
        dispatch({ type: 'hydrate', preferences: {
          ...(narrow ? { leftSidebarOpen: false, rightInspectorOpen: false } : {}),
          ...mutablePreferences.current,
        } });
      }
    });
    const documentsReady = readerStorage.listDocuments().then((entries) => {
      if (live) setRecents((current) => {
        if (!current.length) return entries;
        const knownIds = new Set(current.map(({ id }) => id));
        return [...current, ...entries.filter(({ id }) => !knownIds.has(id))];
      });
      return entries;
    }).catch(() => {
      if (live) setStorageStatus(true);
    });
    const cacheReady = readerStorage.listCachedDocumentIds().then((ids) => {
      const cachedIds = new Set(ids);
      if (live) setCachedRecentIds((current) => current.size ? new Set([...cachedIds, ...current]) : cachedIds);
      return cachedIds;
    }).catch(() => {
      if (live) setStorageStatus(true);
    });
    void Promise.all([documentsReady, cacheReady, preferencesReady]).then(([entries, cachedIds]) => {
      if (!live || !entries || !cachedIds) return;
      if (!startedOpening.current && !stateRef.current.tabs.length) {
        const saved = readTabSession();
        if (saved) {
          const byId = new Map(entries.map((entry) => [entry.id, entry]));
          const documents = Array.from(new Set(saved.documentIds)).flatMap((id) => {
            const entry = byId.get(id);
            return entry && cachedIds.has(id) ? [entry] : [];
          });
          if (documents.length) {
            const deskOpen = saved.deskOpen === true;
            dispatch({ type: 'restore-session', documents, activeDocumentId: saved.activeDocumentId, deskOpen });
            restoreActiveTab.current = !deskOpen;
          }
        }
      }
      setSessionReady(true);
    });
    return () => {
      live = false;
      fileBatch.current?.abort();
      fileBatch.current = null;
      const request = pending.current;
      pending.current = null;
      request?.controller.abort();
      destroyTask(request?.task);
      for (const runtime of activeRuntimes.current.values()) destroyRuntime(runtime);
      activeRuntimes.current.clear();
      largeFiles.current.clear();
    };
  }, [queueWrite]);

  useEffect(() => {
    if (!sessionReady && !startedOpening.current) return;
    const { tabs, activeTabId, deskOpen } = state;
    const recentIds = new Set(recents.map(({ id }) => id));
    const restorable = tabs.filter(({ documentId, docMeta }) => recentIds.has(documentId) && (
      cachedRecentIds.has(documentId) || (docMeta.size <= MAX_CACHED_PDF_SIZE && pendingCacheIds.has(documentId))
    ));
    try {
      if (restorable.length) {
        const session: TabSession = {
          documentIds: restorable.map(({ documentId }) => documentId),
          activeDocumentId: restorable.find(({ tabId }) => tabId === activeTabId)?.documentId ?? null,
          deskOpen,
        };
        const json = JSON.stringify(session);
        if (window.localStorage.getItem(tabSessionKey) !== json) window.localStorage.setItem(tabSessionKey, json);
      } else window.localStorage.removeItem(tabSessionKey);
    } catch { /* Session persistence is optional when localStorage is unavailable. */ }
  }, [sessionReady, state.tabs, state.activeTabId, state.deskOpen, recents, cachedRecentIds, pendingCacheIds]);

  useEffect(() => {
    if (!state.preferencesReady) return;
    // Activating a tab restores its view without changing the saved defaults.
    const current = { ...state.preferences, ...state.viewDefaults };
    const previous = preferenceBaseline.current;
    preferenceBaseline.current = current;
    const keys = Object.keys(current) as (keyof ReaderPreferences)[];
    const changed = keys.filter((key) => previous[key] !== current[key]);
    if (!changed.length) return;
    const deferred = deferredPreferences.current;
    const preferences = deferred
      ? { ...deferred.preferences, ...Object.fromEntries(changed.map((key) => [key, current[key]])) }
      : current;
    if (deferred) deferred.preferences = preferences;
    void queueWrite(() => readerStorage.writePreferences(preferences));
  }, [state.preferences, state.viewDefaults, state.preferencesReady, queueWrite]);

  useEffect(() => {
    const deferred = deferredPreferences.current;
    if (!deferred || deferred.instance === state.opened?.instance) return;
    deferredPreferences.current = undefined;
    const preferences = {
      ...deferred.preferences,
      ...(mobile && deferred.preferences.leftSidebarOpen ? { rightInspectorOpen: false } : {}),
    };
    preferenceBaseline.current = preferences;
    dispatch({ type: 'hydrate', preferences, preserveTabView: true });
  }, [state.opened?.instance, mobile]);

  const docId = state.opened?.docMeta.id;
  useEffect(() => () => { void flushProgress(); }, [docId, flushProgress]);

  useEffect(() => {
    if (!docId) return;
    pendingProgress.current = { docId, lastPage: state.currentPage, scale: state.effectiveScale };
    window.clearTimeout(progressTimer.current);
    progressTimer.current = window.setTimeout(flushProgress, 400);
  }, [docId, state.currentPage, state.effectiveScale, flushProgress]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') void flushProgress();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushProgress);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushProgress);
    };
  }, [flushProgress]);

  useEffect(() => {
    enforceLruBudget(state.opened?.docMeta.id);
  }, [state.tabs.length, state.activeTabId, state.opened?.docMeta.id, enforceLruBudget]);

  const startOpen = useCallback(async (
    name: string,
    getBytes: () => Promise<Uint8Array<ArrayBuffer>>,
    { readFallback, target, existingTabId, sourceFile, batchSignal }: {
      readFallback?: () => Promise<OutlineItem[]>;
      target?: PageTarget;
      existingTabId?: string;
      sourceFile?: File;
      batchSignal?: AbortSignal;
    } = {},
  ) => {
    if (batchSignal?.aborted) return false;
    startedOpening.current = true;
    if (!batchSignal) cancel();
    const request: NonNullable<typeof pending.current> = { controller: new AbortController(), tabId: existingTabId };
    const { signal } = request.controller;
    pending.current = request;
    dispatch({ type: 'opening', name });
    try {
      const [bytes, { loadPdf: load }, { sha256 }] = await Promise.all([
        getBytes(), import('../core/pdf/loadPdf'), import('../utils/sha256'),
      ]);
      signal.throwIfAborted();
      const id = await sha256(bytes);
      signal.throwIfAborted();

      // If this document is already open with a live runtime, simply focus its tab.
      const existingLive = stateRef.current.tabs.find((tab) => tab.documentId === id && tab.runtime !== null);
      if (existingLive && !existingTabId) {
        pending.current = null;
        void flushProgress();
        dispatch({ type: 'switch-tab', tabId: existingLive.tabId, target });
        return true;
      }

      const task = load(bytes);
      request.task = task;
      task.onPassword = (submit: (password: string) => void, reason: number) => {
        if (!signal.aborted) {
          setPasswordPrompt({ name, incorrect: reason === 2, submit });
        }
      };
      const pdfDoc = await task.promise;
      signal.throwIfAborted();
      setPasswordPrompt(null);

      const [pages, embedded, previous] = await Promise.all([
        readPageGeometry(pdfDoc, signal),
        readOutline(pdfDoc).catch(() => []),
        writes.current.then(() => readerStorage.getDocument(id)).catch(() => undefined),
      ]);
      const outline = embedded.length ? embedded : ((await readFallback?.()) ?? []);
      signal.throwIfAborted();
      if (sourceFile && bytes.byteLength > MAX_CACHED_PDF_SIZE) largeFiles.current.set(id, sourceFile);
      const docMeta: PdfDocumentMeta = {
        id, name, size: bytes.byteLength, numPages: pdfDoc.numPages,
        lastOpenedAt: Date.now(),
        lastPage: clampPage(previous?.lastPage ?? 1, pdfDoc.numPages),
        scale: previous?.scale,
        ...(previous?.importedPdfAnnotIds ? { importedPdfAnnotIds: previous.importedPdfAnnotIds } : {}),
        ...(previous?.pdfAnnotationsSuppressed ? { pdfAnnotationsSuppressed: previous.pdfAnnotationsSuppressed } : {}),
      };

      const cacheable = bytes.byteLength <= MAX_CACHED_PDF_SIZE;
      if (cacheable) setPendingCacheIds((ids) => new Set(ids).add(id));
      void flushProgress();
      void queueWrite(async () => {
        try {
          await readerStorage.saveDocument(docMeta, bytes, { preserveNativeAnnotationMetadata: true });
          if (cacheable) setCachedRecentIds((ids) => ids.has(id) ? ids : new Set(ids).add(id));
        } finally {
          if (cacheable) setPendingCacheIds((ids) => {
            const remaining = new Set(ids);
            remaining.delete(id);
            return remaining;
          });
        }
      });
      setRecents((entries) => [docMeta, ...entries.filter((entry) => entry.id !== id)]);
      const previousRuntime = activeRuntimes.current.get(id);
      const runtime = {
        instance: ++nextDocumentInstance, pdfDoc, docMeta, rawBytes: bytes, pages, outline,
      };
      activeRuntimes.current.set(id, { task, instance: runtime.instance });
      pending.current = null;
      if (existingTabId) {
        dispatch({ type: 'switch-tab', tabId: existingTabId, runtime, target });
      } else {
        dispatch({ type: 'opened', target, document: runtime });
      }
      destroyRuntime(previousRuntime);
      return true;
    } catch (error: unknown) {
      if (pending.current !== request) return false;
      pending.current = null;
      destroyTask(request.task);
      setPasswordPrompt(null);
      dispatch({ type: 'error', message: describeError(error) });
      return false;
    }
  }, [cancel, flushProgress, queueWrite]);

  const openFiles = useCallback(async (files: readonly File[]) => {
    if (!files.length) return;
    cancel();
    const pdfs = files.filter(isPdfFile);
    if (!pdfs.length) {
      dispatch({ type: 'error', message: { key: 'error.choosePdf' } });
      return;
    }
    const batch = new AbortController();
    fileBatch.current = batch;
    for (const file of pdfs) {
      if (batch.signal.aborted) break;
      await startOpen(file.name, async () => new Uint8Array(await file.arrayBuffer()), {
        sourceFile: file, batchSignal: batch.signal,
      });
    }
    if (fileBatch.current === batch) fileBatch.current = null;
  }, [cancel, startOpen]);

  const openSample = useCallback(() => {
    const sample = import('../core/pdf/samplePdf');
    return startOpen(
      SAMPLE_TITLE,
      async () => (await sample).createSamplePdf(),
      { readFallback: async () => (await sample).SAMPLE_OUTLINE },
    );
  }, [startOpen]);

  const forgetCachedId = useCallback((id: string) => {
    setCachedRecentIds((ids) => {
      if (!ids.has(id)) return ids;
      const remaining = new Set(ids);
      remaining.delete(id);
      return remaining;
    });
  }, []);

  const openRecent = useCallback((meta: PdfDocumentMeta, target?: PageTarget) => {
    void flushProgress();
    const existingLive = stateRef.current.tabs.find((tab) => tab.documentId === meta.id && tab.runtime !== null);
    if (existingLive) {
      if (pending.current || fileBatch.current) cancel();
      dispatch({ type: 'switch-tab', tabId: existingLive.tabId, target });
      return Promise.resolve(true);
    }
    return startOpen(meta.name, async () => {
      await writes.current;
      const bytes = await readerStorage.getDocumentBytes(meta.id);
      if (!bytes) {
        forgetCachedId(meta.id);
        throw new MissingCachedPdf();
      }
      return bytes;
    }, { target });
  }, [cancel, flushProgress, forgetCachedId, startOpen]);

  const switchTab = useCallback((tabId: string) => {
    void flushProgress();
    const tab: ReaderTab | undefined = stateRef.current.tabs.find((item) => item.tabId === tabId);
    if (!tab) return Promise.resolve(false);
    if (tab.runtime) {
      if (pending.current || fileBatch.current) cancel();
      dispatch({ type: 'switch-tab', tabId });
      return Promise.resolve(true);
    }
    // Reload from the original file if it exceeded the IndexedDB cache limit.
    return startOpen(tab.docMeta.name, async () => {
      const sourceFile = largeFiles.current.get(tab.documentId);
      if (sourceFile) return new Uint8Array(await sourceFile.arrayBuffer());
      await writes.current;
      const bytes = await readerStorage.getDocumentBytes(tab.documentId);
      if (!bytes) {
        forgetCachedId(tab.documentId);
        throw new MissingCachedPdf();
      }
      return bytes;
    }, { existingTabId: tab.tabId, target: { page: tab.currentPage } });
  }, [cancel, flushProgress, forgetCachedId, startOpen]);

  useEffect(() => {
    if (!sessionReady || !restoreActiveTab.current) return;
    restoreActiveTab.current = false;
    if (!startedOpening.current && !state.deskOpen && state.activeTabId) void switchTab(state.activeTabId);
  }, [sessionReady, state.activeTabId, state.deskOpen, switchTab]);

  const closeTab = useCallback((tabId: string) => {
    void flushProgress();
    if (pending.current?.tabId === tabId) cancel();
    const { tabs, activeTabId, deskOpen } = stateRef.current;
    const index = tabs.findIndex((item) => item.tabId === tabId);
    if (index >= 0) {
      const tab = tabs[index];
      const runtime = activeRuntimes.current.get(tab.documentId);
      activeRuntimes.current.delete(tab.documentId);
      largeFiles.current.delete(tab.documentId);
      destroyRuntime(runtime);
    }
    dispatch({ type: 'close-tab', tabId });
    const neighbor = tabs[index + 1] ?? tabs[index - 1];
    if (!deskOpen && tabId === activeTabId && neighbor && !neighbor.runtime) void switchTab(neighbor.tabId);
  }, [cancel, flushProgress, switchTab]);

  const openDesk = useCallback(() => {
    void flushProgress();
    dispatch({ type: 'open-desk' });
  }, [flushProgress]);
  const closeDesk = useCallback(() => {
    const { activeTabId, opened } = stateRef.current;
    if (activeTabId && !opened) void switchTab(activeTabId);
    else dispatch({ type: 'close-desk' });
  }, [switchTab]);

  const closeAllDocuments = useCallback(() => {
    void flushProgress();
    cancel();
    for (const runtime of activeRuntimes.current.values()) destroyRuntime(runtime);
    activeRuntimes.current.clear();
    largeFiles.current.clear();
    dispatch({ type: 'closed', all: true });
  }, [cancel, flushProgress]);

  const removeRecent = useCallback((id: string) => {
    setRecents((entries) => entries.filter((entry) => entry.id !== id));
    void queueWrite(async () => {
      await readerStorage.removeDocument(id);
      forgetCachedId(id);
    });
  }, [forgetCachedId, queueWrite]);

  const { pdfDoc, instance: openedInstance } = state.opened ?? {};
  const { searchQuery } = state;
  useEffect(() => {
    if (!pdfDoc || openedInstance === undefined || !searchQuery.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchDocument(pdfDoc, searchQuery, controller.signal).then((matches) => {
        dispatch({ type: 'results', query: searchQuery, instance: openedInstance, matches });
      }).catch(() => {
        if (!controller.signal.aborted) {
          dispatch({
            type: 'results', query: searchQuery, instance: openedInstance, matches: [],
            error: { key: 'error.searchFailed' },
          });
        }
      });
    }, searchRequest ? 0 : 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pdfDoc, openedInstance, searchQuery, searchRequest]);

  const setPreferences = useCallback((patch: Partial<ReaderPreferences>) => {
    patch = synchronizeDarkPaperPreferences(patch);
    if (isMobileViewport()) {
      if (patch.leftSidebarOpen) patch = { ...patch, rightInspectorOpen: false };
      else if (patch.rightInspectorOpen) patch = { ...patch, leftSidebarOpen: false };
    }
    Object.assign(mutablePreferences.current, patch);
    dispatch({ type: 'preferences', patch });
  }, []);
  useEffect(() => {
    if (mobile && state.preferences.leftSidebarOpen && state.preferences.rightInspectorOpen) {
      setPreferences({ rightInspectorOpen: false });
    }
  }, [mobile, state.preferences.leftSidebarOpen, state.preferences.rightInspectorOpen, setPreferences]);
  const goToPage = useCallback((page: number, rect?: NormalizedRect, pulse?: boolean, instant?: boolean) =>
    dispatch({ type: 'go', page, rect, pulse, instant }), []);
  const goBack = useCallback(() => dispatch({ type: 'history-step', delta: -1 }), []);
  const goForward = useCallback(() => dispatch({ type: 'history-step', delta: 1 }), []);
  const setVisiblePage = useCallback((page: number) => dispatch({ type: 'visible', page }), []);
  const setEffectiveScale = useCallback((scale: number) => dispatch({ type: 'scale', scale }), []);
  const setLeftTab = useCallback((tab: LeftTab) =>
    dispatch({ type: 'left-tab', tab, exclusive: isMobileViewport() }), []);
  const setRightTab = useCallback((tab: RightTab, open?: boolean, overlay?: boolean) =>
    dispatch({ type: 'right-tab', tab, open, overlay, exclusive: isMobileViewport() }), []);
  const getOpenedDocument = useCallback(() => stateRef.current.opened, []);
  const changeQuery = useCallback((query: string) => {
    setSearchRequest(0);
    dispatch({ type: 'query', query });
  }, []);
  const selectMatch = useCallback((index: number) => dispatch({ type: 'match', index }), []);

  const updateOpenedDocMeta = useCallback((
    id: string,
    patch: Partial<Pick<PdfDocumentMeta, 'importedPdfAnnotIds' | 'pdfAnnotationsSuppressed'>>,
    options?: { persisted: true },
  ) => {
    function apply(meta: typeof patch) {
      dispatch({ type: 'doc-meta', id, patch: meta });
      setRecents((entries) => entries.map((entry) => entry.id === id ? { ...entry, ...meta } : entry));
    }
    if (options?.persisted) {
      // Native annotation import and replay persist this patch with their record changes.
      apply(patch);
    } else {
      void queueWrite(async () => {
        const saved = await readerStorage.updateDocumentMeta(id, patch);
        if (saved) apply({
          importedPdfAnnotIds: saved.importedPdfAnnotIds,
          pdfAnnotationsSuppressed: saved.pdfAnnotationsSuppressed,
        });
      });
    }
  }, [queueWrite]);

  const reloadFromStorage = useCallback(async (source: 'backup' | 'sync' = 'backup') => {
    await flushProgress();
    const [savedPrefs, entries, ids] = await Promise.all([
      readerStorage.readPreferences().catch(() => undefined),
      readerStorage.listDocuments().catch(() => [] as PdfDocumentMeta[]),
      readerStorage.listCachedDocumentIds().catch(() => [] as string[]),
    ]);
    if (savedPrefs) {
      mutablePreferences.current = {};
      const stored = { ...DEFAULT_PREFERENCES, ...synchronizeDarkPaperPreferences(savedPrefs) };
      const { opened, preferences: active } = stateRef.current;
      let preferences = stored;
      if (source === 'sync' && opened) {
        // Keep the reading session's physical layout stable while its overlays refresh.
        deferredPreferences.current = { preferences: stored, instance: opened.instance };
        preferences = {
          ...stored,
          viewMode: active.viewMode,
          doublePageCover: active.doublePageCover,
          leftSidebarOpen: active.leftSidebarOpen,
          rightInspectorOpen: active.rightInspectorOpen,
          leftSidebarWidth: active.leftSidebarWidth,
          rightInspectorWidth: active.rightInspectorWidth,
        };
      } else {
        deferredPreferences.current = undefined;
        if (source === 'sync' && isMobileViewport() && preferences.leftSidebarOpen) {
          preferences = { ...preferences, rightInspectorOpen: false };
        }
      }
      preferenceBaseline.current = preferences;
      dispatch({ type: 'hydrate', preferences, preserveTabView: source === 'sync' });
    }
    if (source === 'sync') dispatch({ type: 'sync-documents', documents: entries });
    setRecents(entries);
    setCachedRecentIds(new Set(ids));
  }, [flushProgress]);

  return {
    state, recents, cachedRecentIds, storageStatus, passwordPrompt, openFiles, openSample, openRecent, removeRecent,
    cancel, setPreferences, goToPage, goBack, goForward,
    canGoBack: canGoBack(state.history),
    canGoForward: canGoForward(state.history),
    switchTab, closeTab, closeAllDocuments, openDesk, closeDesk,
    setVisiblePage, setEffectiveScale, setLeftTab, setRightTab,
    changeQuery, selectMatch, updateOpenedDocMeta, reloadFromStorage, getOpenedDocument, flushProgress,
    submitSearch: () => {
      if (state.isSearching || state.searchError) {
        dispatch({ type: 'query', query: state.searchQuery });
        setSearchRequest((request) => request + 1);
      } else {
        selectMatch(nextMatchIndex(state.activeMatchIndex, 1, state.searchMatches.length));
      }
    },
    moveMatch: (step: 1 | -1) => {
      selectMatch(nextMatchIndex(state.activeMatchIndex, step, state.searchMatches.length));
    },
    dismissError: () => dispatch({ type: 'error', message: null }),
    closeDocument: () => {
      void flushProgress();
      cancel();
      const activeId = stateRef.current.activeTabId;
      if (activeId) closeTab(activeId);
      else dispatch({ type: 'closed', all: true });
    },
    submitPassword: (value: string) => {
      if (!passwordPrompt) return;
      const submit = passwordPrompt.submit;
      setPasswordPrompt(null);
      submit(value);
    },
  };
}

class MissingCachedPdf extends Error {}

const ReaderContext = createContext<ReturnType<typeof useReaderController> | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  return <ReaderContext.Provider value={useReaderController()}>{children}</ReaderContext.Provider>;
}

export function useOptionalReaderStore() {
  return useContext(ReaderContext);
}

export function useReaderStore() {
  const store = useContext(ReaderContext);
  if (!store) throw new Error('ReaderProvider is required.');
  return store;
}
