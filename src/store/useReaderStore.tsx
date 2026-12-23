import { readCachedGeometry } from '../core/pdf/geometryCache';
import { timeOpening } from '../core/pdf/readingTrace';
import {
  createContext, use, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import type { OpenBeside } from '../core/phase29Contracts';
import type { TabSessionV2 } from '../core/phase28Contracts';
import { MAX_CACHED_PDF_SIZE, readerStorage } from '../core/storage/db';
import { anchorsClose, isReadingAnchor } from '../core/reading/anchor';
import { isPdfFile, readPageGeometry } from '../core/pdf/document';
import type { loadPdf } from '../core/pdf/loadPdf';
import { clearDocumentParagraphCache } from '../core/pdf/paragraphCache';
import pageRenderCache from '../core/pdf/pageRenderCache';
import { nextMatchIndex } from '../core/pdf/nextMatchIndex';
import type { LocalizedMessage } from '../i18n';
import { getRenderBudget, isMobileViewport, isNarrowReaderViewport, subscribeRuntimeViewport } from '../platform/runtime';
import type { DocumentMetaPatch, RestoredWindows } from './readerState';
import type { InferredOutline, NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences, ReadingAnchor } from '../types';
import { synchronizeDarkPaperPreferences } from '../utils/darkPaperMode';
import { canGoBack, canGoForward } from './navigationHistory';
import { applyMetaPatch, clampPage, DEFAULT_PREFERENCES, initialState, readerReducer, resolveAmbience, resolveNavigationWindow } from './readerState';
import { useInferredOutline } from './inferredOutline';
import { storedInferredOutline } from '../core/pdf/storedOutline';
import type { LeftTab, PageTarget, RightTab, ViewportSnapshot, WindowPreferencesPatch } from './readerState';
import { findLeaf, listLeaves } from './windowTree';
import type { FocusDirection, SplitDirection, ViewportAnchor } from './windowTree';

interface PasswordPrompt {
  name: string;
  incorrect: boolean;
  submit: (password: string) => void;
}

type PdfTask = ReturnType<typeof loadPdf>;

/** Wraps the final activation of a loaded document, after PDF I/O has finished. */
type CommitOpen = (activate: () => void, signal?: AbortSignal) => Promise<void>;
/** The app shell's motion for closing the last document, which leads back to the desk. */
export const lastDocument: { commit?: (documentId: string) => CommitOpen | undefined } = {};

interface PdfRequest {
  controller: AbortController;
  task?: PdfTask;
  tabId?: string;
}

interface ActiveRuntime {
  task: PdfTask;
  instance: number;
}

let nextDocumentInstance = 0;
const tabSessionKey = 'lexipdf:session-tabs';

/** Phase 28 R22 · `placeholders` is optional and owned by `placeholdersView.ts`; older builds ignore it. */
type TabSession = TabSessionV2;

function readStoredTabs(): TabSession | undefined {
  try {
    const saved: TabSession | null = JSON.parse(window.localStorage.getItem(tabSessionKey) ?? 'null');
    if (Array.isArray(saved?.documentIds)) return saved;
  } catch { /* Unavailable or invalid session storage does not prevent reading. */ }
}

// Phase 29 R15 · loaded with the first open window, so the page can write the tree on its way out.
let serializer: typeof import('../core/layouts/serialize') | undefined;
const loadSerializer = async () => (serializer ??= await import('../core/layouts/serialize'));

async function readTabSession() {
  const saved = readStoredTabs();
  if (saved?.windows) {
    saved.windows = await loadSerializer()
      .then(module => module.sanitizeSessionWindows(saved.windows)).catch(() => undefined);
  }
  return saved;
}

function destroyTask(task?: PdfTask) {
  void task?.destroy().catch(() => undefined);
}

function cancelRequest(request?: PdfRequest | null) {
  request?.controller.abort();
  destroyTask(request?.task);
}

const PROGRESS_DELAY_MS = 400;

export interface LiveProgressSnapshot {
  page: number;
  scale: number;
  anchor?: ReadingAnchor;
  /** True when the live DOM scroll position moved since the last frame reported to React state. */
  moved?: boolean;
}

interface PendingProgress {
  docId: string;
  windowId?: string;
  tabId?: string;
  lastPage: number;
  scale: number;
  anchor?: ReadingAnchor | null;
}

function viewportKey(windowId: string, tabId: string) {
  return `${windowId}\0${tabId}`;
}

function destroyRuntime(runtime?: ActiveRuntime) {
  if (!runtime) return;
  clearDocumentParagraphCache(runtime.instance);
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
  const passwordPromptRef = useRef(passwordPrompt);
  useLayoutEffect(() => { passwordPromptRef.current = passwordPrompt; }, [passwordPrompt]);
  const [searchRequest, setSearchRequest] = useState(0);
  const budget = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const mutablePreferences = useRef<Partial<ReaderPreferences>>({});
  const preferenceBaseline = useRef(DEFAULT_PREFERENCES);
  const deferredPreferences = useRef<{ preferences: ReaderPreferences; instance: number } | undefined>(undefined);
  const pending = useRef<PdfRequest | null>(null);
  const backgroundLoads = useRef(new Map<string, PdfRequest & { result: Promise<boolean> }>());
  const liveViewportsRef = useRef(new Map<string, ViewportAnchor>());
  const viewportReaders = useRef(new Map<string, { read: () => ViewportAnchor | undefined }>());
  const liveProgressRef = useRef(new Map<string, LiveProgressSnapshot>());
  const progressReaders = useRef(new Map<string, { read: () => LiveProgressSnapshot | undefined }>());
  const fileBatch = useRef<AbortController | null>(null);
  const activeRuntimes = useRef<Map<string, ActiveRuntime>>(new Map());
  const largeFiles = useRef<Map<string, File>>(new Map());
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const pendingProgress = useRef<PendingProgress | null>(null);
  const lastPersistedProgress = useRef(new Map<string, { lastPage: number; scale: number; anchor?: ReadingAnchor }>());
  const progressTimer = useRef<number | undefined>(undefined);
  const pendingPreferences = useRef<ReaderPreferences | null>(null);
  const preferencesTimer = useRef<number | undefined>(undefined);

  const reportViewport = useCallback((
    windowId: string | undefined, tabId: string | undefined, anchor: ViewportAnchor, readingAnchor?: ReadingAnchor,
  ) => {
    if (!windowId || !tabId) return;
    const key = viewportKey(windowId, tabId);
    liveViewportsRef.current.set(key, anchor);
    const { activeWindowId, activeTabId, opened, deskOpen, effectiveScale } = stateRef.current;
    if (readingAnchor) {
      liveProgressRef.current.set(key, { page: anchor.page, scale: effectiveScale, anchor: readingAnchor });
    }
    if (deskOpen || windowId !== activeWindowId || tabId !== activeTabId || !opened || !readingAnchor) return;
    // Pre-filter sub-epsilon scroll movements before allocating or resetting the flush timer.
    const docId = opened.docMeta.id;
    const previous = pendingProgress.current;
    const samePane = previous?.docId === docId && previous.windowId === windowId && previous.tabId === tabId;
    const baseline = samePane ? previous.anchor ?? undefined : lastPersistedProgress.current.get(docId)?.anchor;
    if (anchorsClose(baseline, readingAnchor)) return;
    pendingProgress.current = {
      docId,
      windowId,
      tabId,
      lastPage: anchor.page,
      scale: effectiveScale,
      anchor: readingAnchor,
    };
    window.clearTimeout(progressTimer.current);
    progressTimer.current = window.setTimeout(() => void flushProgressRef.current(), PROGRESS_DELAY_MS);
  }, []);
  const registerViewportReader = useCallback((windowId: string, tabId: string, reader: () => ViewportAnchor | undefined) => {
    const key = viewportKey(windowId, tabId);
    const entry = { read: reader };
    viewportReaders.current.set(key, entry);
    return () => {
      if (viewportReaders.current.get(key) === entry) viewportReaders.current.delete(key);
    };
  }, []);
  const registerProgressReader = useCallback((windowId: string, tabId: string, reader: () => LiveProgressSnapshot | undefined) => {
    const key = viewportKey(windowId, tabId);
    const entry = { read: reader };
    progressReaders.current.set(key, entry);
    return () => {
      if (progressReaders.current.get(key) === entry) progressReaders.current.delete(key);
    };
  }, []);
  const getWindowProgress = useCallback((windowId?: string, tabId?: string) => {
    if (!windowId || !tabId) return undefined;
    const key = viewportKey(windowId, tabId);
    const current = progressReaders.current.get(key)?.read();
    if (current) liveProgressRef.current.set(key, current);
    return current ?? liveProgressRef.current.get(key);
  }, []);
  const getWindowViewport = useCallback((windowId?: string, tabId?: string) => {
    if (!windowId || !tabId) return undefined;
    const key = viewportKey(windowId, tabId);
    const current = viewportReaders.current.get(key)?.read();
    // A replacement viewer may need this snapshot after the live reader unmounts.
    if (current) liveViewportsRef.current.set(key, current);
    return current ?? liveViewportsRef.current.get(key);
  }, []);

  const dispatchWithViewports = useCallback((action: Parameters<typeof dispatch>[0], windows?: string) => {
    const { activeWindowId, windowTree } = stateRef.current;
    const leaves = listLeaves(windowTree);
    const active = leaves.find(({ id }) => id === activeWindowId);
    // When windows share a buffer, the focused window supplies the buffer's last reading position.
    const selected = leaves.filter(({ id }) => id !== activeWindowId && (windows === 'all' || windows === id));
    if (active) selected.push(active);
    const snapshots: ViewportSnapshot[] = selected.flatMap(({ id, tabId }) => {
      const viewport = getWindowViewport(id, tabId);
      return viewport ? [{ windowId: id, tabId, viewport }] : [];
    });
    dispatch({ ...action, snapshots });
  }, [getWindowViewport]);

  const clearViewport = useCallback((
    windowId = stateRef.current.activeWindowId, tabId = stateRef.current.activeTabId,
  ) => {
    if (windowId && tabId) {
      const key = viewportKey(windowId, tabId);
      liveViewportsRef.current.delete(key);
      liveProgressRef.current.delete(key);
    }
  }, []);

  useEffect(() => {
    const visible = new Set(listLeaves(state.windowTree).map(({ id, tabId }) => viewportKey(id, tabId)));
    for (const key of liveViewportsRef.current.keys()) {
      if (!visible.has(key)) liveViewportsRef.current.delete(key);
    }
    for (const key of liveProgressRef.current.keys()) {
      if (!visible.has(key)) liveProgressRef.current.delete(key);
    }
  }, [state.windowTree]);

  const queueWrite = useCallback((work: () => Promise<unknown>) => {
    writes.current = writes.current.then(work).catch(() => setStorageStatus(true));
    return writes.current;
  }, []);

  const flushPreferences = useCallback(() => {
    window.clearTimeout(preferencesTimer.current);
    preferencesTimer.current = undefined;
    const preferences = pendingPreferences.current;
    if (!preferences) return writes.current;
    pendingPreferences.current = null;
    return queueWrite(() => readerStorage.writePreferences(preferences));
  }, [queueWrite]);

  const flushProgress = useCallback(() => {
    void flushPreferences();
    window.clearTimeout(progressTimer.current);
    progressTimer.current = undefined;
    let progress = pendingProgress.current;
    pendingProgress.current = null;
    const { activeWindowId, activeTabId, opened, deskOpen } = stateRef.current;
    if (!deskOpen && opened && activeWindowId && activeTabId) {
      const liveDocId = opened.docMeta.id;
      const matchesActive = !progress || (progress.docId === liveDocId
        && progress.windowId === activeWindowId && progress.tabId === activeTabId);
      if (matchesActive) {
        // Read page, scale and 38% reading anchor atomically from the same live DOM snapshot.
        const live = getWindowProgress(activeWindowId, activeTabId);
        if (live) {
          if (progress) {
            if (live.moved) {
              progress = {
                ...progress,
                lastPage: live.page,
                scale: live.scale,
                ...(live.anchor ? { anchor: live.anchor } : {}),
              };
            } else if (live.page === progress.lastPage && live.anchor) {
              progress = { ...progress, anchor: live.anchor };
            }
          } else {
            const prev = lastPersistedProgress.current.get(liveDocId);
            const changed = !prev || prev.lastPage !== live.page || prev.scale !== live.scale
              || (live.anchor !== undefined && !anchorsClose(prev.anchor, live.anchor));
            if (changed) {
              progress = {
                docId: liveDocId, windowId: activeWindowId, tabId: activeTabId,
                lastPage: live.page, scale: live.scale,
                ...(live.anchor ? { anchor: live.anchor } : {}),
              };
            }
          }
        }
      }
    }
    if (!progress) return writes.current;
    const { docId, lastPage, scale, anchor } = progress;
    const previousSaved = lastPersistedProgress.current.get(docId);
    const persistedAnchor = anchor ?? (anchor === null || previousSaved?.lastPage !== lastPage ? undefined : previousSaved?.anchor);
    lastPersistedProgress.current.set(docId, { lastPage, scale, anchor: persistedAnchor });
    const viewedAt = Date.now();
    setRecents((entries) => entries.some((entry) => entry.id === docId)
      ? entries.map((entry) => {
        if (entry.id !== docId) return entry;
        if (anchor) return { ...entry, lastPage, scale, lastAnchor: anchor };
        if (anchor === null || entry.lastPage !== lastPage) {
          const { lastAnchor: _stale, ...rest } = entry;
          return { ...rest, lastPage, scale };
        }
        return { ...entry, lastPage, scale };
      })
      : entries);
    return queueWrite(() => anchor !== undefined
      ? readerStorage.updateProgress(docId, lastPage, scale, viewedAt, anchor)
      : readerStorage.updateProgress(docId, lastPage, scale, viewedAt));
  }, [flushPreferences, getWindowProgress, queueWrite]);
  const flushProgressRef = useRef(flushProgress);
  flushProgressRef.current = flushProgress;

  const cancel = useCallback(() => {
    fileBatch.current?.abort();
    fileBatch.current = null;
    const previous = pending.current;
    pending.current = null;
    cancelRequest(previous);
    setPasswordPrompt(null);
    dispatch({ type: 'cancel' });
  }, []);

  const enforceLruBudget = useCallback((keepDocumentId?: string) => {
    const { tabs, windowTree } = stateRef.current;
    const visibleTabIds = new Set(listLeaves(windowTree).map(({ tabId }) => tabId));
    const liveTabs = tabs.filter((tab) => tab.runtime !== null);
    if (liveTabs.length <= budget.maxActivePdfRuntimes) return;
    const candidates = liveTabs
      .filter((tab) => !visibleTabIds.has(tab.tabId)
        && tab.documentId !== keepDocumentId
        && (budget.compactTouchUi || tab.docMeta.size <= MAX_CACHED_PDF_SIZE))
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    const excess = liveTabs.length - budget.maxActivePdfRuntimes;
    const toEvict = candidates.slice(0, excess);
    if (!toEvict.length) return;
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
    void Promise.all([documentsReady, cacheReady, preferencesReady, readTabSession()]).then(([entries, cachedIds, , saved]) => {
      if (!live || !entries || !cachedIds) return;
      if (!startedOpening.current && !stateRef.current.tabs.length) {
        if (saved) {
          const byId = new Map(entries.map((entry) => [entry.id, entry]));
          const documents = Array.from(new Set(saved.documentIds)).flatMap((id) => {
            const entry = byId.get(id);
            return entry && cachedIds.has(id) ? [entry] : [];
          });
          if (documents.length) {
            const deskOpen = saved.deskOpen === true;
            const windows = saved.windows && serializer?.buildWindows(saved.windows, {
              document: (id) => documents.find((entry) => entry.id === id), cached: () => true,
              nextWindowSeq: 1, sequence: 1, defaults: preferenceBaseline.current,
            });
            dispatch({ type: 'restore-session', documents, activeDocumentId: saved.activeDocumentId, deskOpen, windows });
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
      cancelRequest(request);
      for (const hydration of backgroundLoads.current.values()) cancelRequest(hydration);
      backgroundLoads.current.clear();
      liveViewportsRef.current.clear();
      for (const runtime of activeRuntimes.current.values()) destroyRuntime(runtime);
      activeRuntimes.current.clear();
      largeFiles.current.clear();
    };
  }, [queueWrite]);

  const [serializerReady, setSerializerReady] = useState(false);
  const windowsOpen = Boolean(state.windowTree);
  useEffect(() => {
    if (windowsOpen) void loadSerializer().then(() => setSerializerReady(true), () => undefined);
  }, [windowsOpen]);
  /** The open windows with each pane's reading line: the last one it reported, or the one on screen now. */
  const readWindows = useCallback((live: boolean) => serializer?.captureWindows(stateRef.current, (windowId, tabId) => {
    const key = viewportKey(windowId, tabId);
    const anchor = (live ? getWindowProgress(windowId, tabId) : liveProgressRef.current.get(key))?.anchor;
    return anchor && { ...anchor, x: liveViewportsRef.current.get(key)?.x };
  }), [getWindowProgress]);
  useEffect(() => {
    // Scrolling a pane that isn't active changes no state, so its position is read as the page goes away.
    const save = () => {
      const saved = readStoredTabs();
      const windows = saved && readWindows(true);
      try {
        if (windows) window.localStorage.setItem(tabSessionKey, JSON.stringify({ ...saved, windows }));
      } catch { /* Session persistence is optional when localStorage is unavailable. */ }
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', save);
    };
  }, [readWindows]);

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
        // Keep the restored tabs' placeholders; a closed tab's entry goes with it.
        const placeholders = readStoredTabs()?.placeholders;
        if (placeholders) session.placeholders = Object.fromEntries(Object.entries(placeholders)
          .filter(([id]) => session.documentIds.includes(id)));
        const windows = readWindows(false);
        if (windows) session.windows = windows;
        const json = JSON.stringify(session);
        if (window.localStorage.getItem(tabSessionKey) !== json) window.localStorage.setItem(tabSessionKey, json);
      } else window.localStorage.removeItem(tabSessionKey);
    } catch { /* Session persistence is optional when localStorage is unavailable. */ }
    window.dispatchEvent(new CustomEvent('lexipdf:tabs-changed', { detail: tabs.map(({ documentId }) => documentId) }));
  }, [sessionReady, serializerReady, readWindows, state.windowTree, state.tabs, state.activeTabId, state.deskOpen, recents, cachedRecentIds, pendingCacheIds]);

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
    pendingPreferences.current = preferences;
    window.clearTimeout(preferencesTimer.current);
    preferencesTimer.current = window.setTimeout(flushPreferences, 150);
  }, [state.preferences, state.viewDefaults, state.preferencesReady, flushPreferences]);

  useEffect(() => () => { void flushPreferences(); }, [flushPreferences]);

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
  const activeWindowId = state.activeWindowId;
  const activeTabId = state.activeTabId;
  useEffect(() => () => { void flushProgress(); }, [docId, activeWindowId, activeTabId, flushProgress]);

  useEffect(() => {
    if (!docId || state.deskOpen) return;
    const live = activeWindowId && activeTabId ? getWindowProgress(activeWindowId, activeTabId) : undefined;
    const liveAnchor = live && live.page === state.currentPage ? live.anchor : undefined;
    const previous = pendingProgress.current;
    const samePane = previous?.docId === docId && previous.windowId === activeWindowId && previous.tabId === activeTabId;
    const carried = samePane && previous.lastPage === state.currentPage ? previous.anchor ?? undefined : undefined;
    const anchor = liveAnchor ?? carried;
    pendingProgress.current = {
      docId,
      windowId: activeWindowId ?? undefined,
      tabId: activeTabId ?? undefined,
      lastPage: state.currentPage,
      scale: state.effectiveScale,
      ...(anchor ? { anchor } : {}),
    };
    window.clearTimeout(progressTimer.current);
    progressTimer.current = window.setTimeout(flushProgress, PROGRESS_DELAY_MS);
  }, [docId, activeWindowId, activeTabId, state.deskOpen, state.currentPage, state.effectiveScale, getWindowProgress, flushProgress]);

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

  const previousTabs = useRef(state.tabs);
  useEffect(() => {
    const before = previousTabs.current;
    previousTabs.current = state.tabs;
    const current = new Map(state.tabs.map((tab) => [tab.tabId, tab]));
    // Release only runtimes whose eviction was committed by the reducer.
    for (const tab of before) {
      if (!tab.runtime || current.get(tab.tabId)?.runtime) continue;
      const runtime = activeRuntimes.current.get(tab.documentId);
      if (runtime?.instance !== tab.runtime.instance) continue;
      activeRuntimes.current.delete(tab.documentId);
      destroyRuntime(runtime);
    }
  }, [state.tabs]);

  useEffect(() => {
    enforceLruBudget(state.opened?.docMeta.id);
  }, [state.tabs, state.windowTree, state.opened?.docMeta.id, enforceLruBudget]);

  const startOpen = useCallback(async (
    name: string,
    getBytes: () => Promise<Uint8Array<ArrayBuffer>>,
    { target, existingTabId, sourceFile, batchSignal, commitOpen }: {
      target?: PageTarget;
      existingTabId?: string;
      sourceFile?: File;
      batchSignal?: AbortSignal;
      commitOpen?: CommitOpen;
    } = {},
  ) => {
    if (batchSignal?.aborted) return false;
    startedOpening.current = true;
    if (!batchSignal) cancel();
    const request: PdfRequest = { controller: new AbortController(), tabId: existingTabId };
    const { signal } = request.controller;
    pending.current = request;
    dispatch({ type: 'opening', name });
    try {
      const [bytes, { loadPdf: load }, { sha256 }, { readOutline }] = await Promise.all([
        getBytes(), import('../core/pdf/loadPdf'), import('../utils/sha256'), import('../core/pdf/outline'),
      ]);
      signal.throwIfAborted();
      const id = await sha256(bytes);
      signal.throwIfAborted();

      const existing = stateRef.current.tabs.find((tab) => tab.documentId === id);
      if (existing) {
        const hydration = backgroundLoads.current.get(existing.tabId);
        backgroundLoads.current.delete(existing.tabId);
        cancelRequest(hydration);
      }
      // If this document is already open with a live runtime, simply focus its tab.
      if (existing?.runtime) {
        const activate = () => {
          if (signal.aborted) return;
          pending.current = null;
          void flushProgress();
          dispatchWithViewports({ type: 'switch-tab', tabId: existing.tabId, target });
          if (target && existing.tabId === stateRef.current.activeTabId) clearViewport();
        };
        if (commitOpen) await commitOpen(activate, signal);
        else activate();
        if (pending.current === request) cancel();
        return !signal.aborted;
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

      const [pages, bookmarks, previous] = await Promise.all([
        timeOpening('geometry', () => readCachedGeometry(pdfDoc, signal, id)),
        timeOpening('outline', () => readOutline(pdfDoc).catch(() => [])),
        timeOpening('history', () => writes.current.then(() => readerStorage.getDocument(id)).catch(() => undefined)),
      ]);
      signal.throwIfAborted();
      if (sourceFile && bytes.byteLength > MAX_CACHED_PDF_SIZE) largeFiles.current.set(id, sourceFile);
      const openedAt = Date.now();
      const docMeta: PdfDocumentMeta = {
        id, name, size: bytes.byteLength, numPages: pdfDoc.numPages,
        lastOpenedAt: openedAt,
        addedAt: previous?.addedAt ?? openedAt,
        pinned: previous?.pinned,
        pinnedAt: previous?.pinnedAt,
        collections: previous?.collections,
        collectionsUpdatedAt: previous?.collectionsUpdatedAt,
        keepCached: previous?.keepCached,
        finishedAt: previous?.finishedAt,
        lastPage: clampPage(previous?.lastPage ?? 1, pdfDoc.numPages),
        scale: previous?.scale,
        ...(previous?.citation ? { citation: previous.citation } : {}),
        ...(previous?.glossary ? { glossary: previous.glossary } : {}),
        ...(previous?.level ? { level: previous.level } : {}),
        ...(previous?.importedPdfAnnotIds ? { importedPdfAnnotIds: previous.importedPdfAnnotIds } : {}),
        ...(previous?.pdfAnnotationsSuppressed ? { pdfAnnotationsSuppressed: previous.pdfAnnotationsSuppressed } : {}),
        ...(isReadingAnchor(previous?.lastAnchor, pdfDoc.numPages) ? { lastAnchor: previous.lastAnchor } : {}),
        ...(previous?.inferredOutline ? { inferredOutline: previous.inferredOutline } : {}),
      };

      let committed = false;
      const activate = () => {
        if (signal.aborted) return;
        const cacheable = bytes.byteLength <= MAX_CACHED_PDF_SIZE;
        if (cacheable) setPendingCacheIds((ids) => new Set(ids).add(id));
        void flushProgress();
        void queueWrite(async () => {
          try {
            await readerStorage.saveDocument(docMeta, bytes, { preserveNativeAnnotationMetadata: true });
            const cachedIds = new Set(await readerStorage.listCachedDocumentIds());
            setCachedRecentIds((current) => (
              current.size === cachedIds.size && [...cachedIds].every((cachedId) => current.has(cachedId)) ? current : cachedIds
            ));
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
        const infer = resolveAmbience(stateRef.current.preferences).paper.inferOutline;
        const outline = bookmarks.length || !infer ? bookmarks : storedInferredOutline(docMeta.inferredOutline) ?? [];
        const runtime = {
          instance: ++nextDocumentInstance, pdfDoc, docMeta, rawBytes: bytes, pages, outline,
        };
        activeRuntimes.current.set(id, { task, instance: runtime.instance });
        pending.current = null;
        if (existingTabId) {
          dispatchWithViewports({ type: 'switch-tab', tabId: existingTabId, runtime, target });
        } else {
          dispatchWithViewports({ type: 'opened', target, document: runtime });
        }
        if (target && id === stateRef.current.opened?.docMeta.id) clearViewport();
        destroyRuntime(previousRuntime);
        committed = true;
      };
      if (commitOpen) await commitOpen(activate, signal);
      else activate();
      if (!committed && pending.current === request) cancel();
      return committed;
    } catch (error: unknown) {
      if (pending.current !== request) return false;
      pending.current = null;
      destroyTask(request.task);
      setPasswordPrompt(null);
      dispatch({ type: 'error', message: describeError(error) });
      return false;
    }
  }, [cancel, clearViewport, dispatchWithViewports, flushProgress, queueWrite]);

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

  const forgetCachedId = useCallback((id: string) => {
    setCachedRecentIds((ids) => {
      if (!ids.has(id)) return ids;
      const remaining = new Set(ids);
      remaining.delete(id);
      return remaining;
    });
  }, []);

  const openRecent = useCallback((meta: PdfDocumentMeta, target?: PageTarget, commitOpen?: CommitOpen) => {
    void flushProgress();
    const existingLive = stateRef.current.tabs.find((tab) => tab.documentId === meta.id && tab.runtime !== null);
    if (existingLive) {
      if (pending.current || fileBatch.current) cancel();
      const activate = () => {
        dispatchWithViewports({ type: 'switch-tab', tabId: existingLive.tabId, target });
        if (target && existingLive.tabId === stateRef.current.activeTabId) clearViewport();
      };
      if (commitOpen) return commitOpen(activate).then(() => true);
      activate();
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
    }, { target, commitOpen });
  }, [cancel, clearViewport, dispatchWithViewports, flushProgress, forgetCachedId, startOpen]);

  const readTabBytes = useCallback(async (documentId: string) => {
    const sourceFile = largeFiles.current.get(documentId);
    if (sourceFile) return new Uint8Array(await sourceFile.arrayBuffer());
    await writes.current;
    const bytes = await readerStorage.getDocumentBytes(documentId);
    if (bytes) return bytes;
    forgetCachedId(documentId);
    throw new MissingCachedPdf();
  }, [forgetCachedId]);

  const switchTab = useCallback((tabId: string, commitOpen?: CommitOpen) => {
    void flushProgress();
    const tab = stateRef.current.tabs.find((item) => item.tabId === tabId);
    if (!tab) return Promise.resolve(false);
    if (tab.runtime) {
      if (pending.current || fileBatch.current) cancel();
      const activate = () => dispatchWithViewports({ type: 'switch-tab', tabId });
      if (commitOpen) return commitOpen(activate).then(() => true);
      activate();
      return Promise.resolve(true);
    }
    return startOpen(tab.docMeta.name, () => readTabBytes(tab.documentId), { existingTabId: tabId, commitOpen });
  }, [cancel, dispatchWithViewports, flushProgress, readTabBytes, startOpen]);

  const hydrateTab = useCallback((tabId: string): Promise<boolean> => {
    const tab = stateRef.current.tabs.find((item) => item.tabId === tabId);
    if (!tab || tab.runtime) return Promise.resolve(Boolean(tab));
    const existing = backgroundLoads.current.get(tabId);
    if (existing) return existing.result;

    const request: PdfRequest = { controller: new AbortController(), tabId };
    const { signal } = request.controller;
    const result = (async () => {
      try {
        const [bytes, { loadPdf: load }, { readOutline }] = await Promise.all([
          readTabBytes(tab.documentId), import('../core/pdf/loadPdf'), import('../core/pdf/outline'),
        ]);
        signal.throwIfAborted();
        if (activeRuntimes.current.has(tab.documentId)) return true;
        const task = load(bytes);
        request.task = task;
        const pdfDoc = await task.promise;
        signal.throwIfAborted();
        const [pages, bookmarks] = await Promise.all([readPageGeometry(pdfDoc, signal), readOutline(pdfDoc).catch(() => [])]);
        signal.throwIfAborted();
        if (activeRuntimes.current.has(tab.documentId)) {
          destroyTask(task);
          return true;
        }
        const latest = stateRef.current.tabs.find((item) => item.tabId === tabId) ?? tab;
        const infer = resolveAmbience(stateRef.current.preferences).paper.inferOutline;
        const outline = bookmarks.length || !infer ? bookmarks : storedInferredOutline(latest.docMeta.inferredOutline) ?? [];
        const runtime = { instance: ++nextDocumentInstance, pdfDoc, docMeta: latest.docMeta, rawBytes: bytes, pages, outline };
        activeRuntimes.current.set(tab.documentId, { task, instance: runtime.instance });
        dispatch({ type: 'hydrate-tab', tabId, runtime });
        return true;
      } catch {
        if (!signal.aborted) destroyTask(request.task);
        return false;
      } finally {
        if (backgroundLoads.current.get(tabId)?.controller === request.controller) backgroundLoads.current.delete(tabId);
      }
    })();
    // Keep the request itself in the map so cancellation can also destroy the PDF task.
    backgroundLoads.current.set(tabId, Object.assign(request, { result }));
    return result;
  }, [readTabBytes]);

  useEffect(() => {
    if (!sessionReady || !restoreActiveTab.current) return;
    restoreActiveTab.current = false;
    if (!startedOpening.current && !state.deskOpen && state.activeTabId) void switchTab(state.activeTabId);
  }, [sessionReady, state.activeTabId, state.deskOpen, switchTab]);

  const finishClose = useCallback((tabId: string) => {
    if (pending.current?.tabId === tabId) cancel();
    const hydration = backgroundLoads.current.get(tabId);
    backgroundLoads.current.delete(tabId);
    cancelRequest(hydration);
    const { tabs, activeTabId, deskOpen } = stateRef.current;
    const index = tabs.findIndex((item) => item.tabId === tabId);
    if (index >= 0) {
      const tab = tabs[index];
      const runtime = activeRuntimes.current.get(tab.documentId);
      activeRuntimes.current.delete(tab.documentId);
      largeFiles.current.delete(tab.documentId);
      destroyRuntime(runtime);
    }
    dispatchWithViewports({ type: 'close-tab', tabId }, 'all');
    const neighbor = tabs[index + 1] ?? tabs[index - 1];
    if (!deskOpen && tabId === activeTabId && neighbor && !neighbor.runtime) void switchTab(neighbor.tabId);
  }, [cancel, dispatchWithViewports, switchTab]);

  const closeTab = useCallback((tabId: string) => {
    void flushProgress();
    const { tabs: [tab, ...others], deskOpen, opened } = stateRef.current;
    const commit = opened && !deskOpen && !others.length && tab.tabId === tabId ? lastDocument.commit?.(tab.documentId) : undefined;
    let closed = false;
    const close = () => {
      if (!closed) finishClose(tabId);
      closed = true;
    };
    // The document closes even when something newer takes the motion's place.
    if (commit) void commit(close).then(close);
    else close();
  }, [finishClose, flushProgress]);

  const reorderTab = useCallback((tabId: string, targetId: string) => {
    dispatch({ type: 'reorder-tab', tabId, targetId });
  }, []);

  const openDesk = useCallback(() => {
    void flushProgress();
    dispatchWithViewports({ type: 'open-desk' }, 'all');
  }, [dispatchWithViewports, flushProgress]);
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
    for (const hydration of backgroundLoads.current.values()) cancelRequest(hydration);
    backgroundLoads.current.clear();
    liveViewportsRef.current.clear();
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
      void import('../core/pdf/search').then(({ searchDocument }) =>
        searchDocument(pdfDoc, searchQuery, controller.signal)).then((matches) => {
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
  /** Read the pane's live reading line before navigation so history can return to it precisely. */
  const readWindowAnchor = useCallback((windowId: string | null, tabId: string | null) => {
    return getWindowProgress(windowId ?? undefined, tabId ?? undefined)?.anchor;
  }, [getWindowProgress]);
  const goToPage = useCallback((page: number, rect?: NormalizedRect, pulse?: boolean, instant?: boolean, requestedId?: string, skipHistory = false, anchorY?: number) => {
    const { windowId, tabId } = resolveNavigationWindow(stateRef.current, requestedId);
    const fromAnchor = readWindowAnchor(windowId, tabId);
    clearViewport(windowId, tabId);
    dispatch({ type: 'go', page, rect, pulse, instant, skipHistory, anchorY, fromAnchor, windowId: windowId ?? undefined });
  }, [clearViewport, readWindowAnchor]);
  const stepWindowHistory = useCallback((delta: -1 | 1, requestedId?: string) => {
    const { windowId, tabId, leaf } = resolveNavigationWindow(stateRef.current, requestedId);
    const history = leaf?.history ?? stateRef.current.history;
    const currentAnchor = readWindowAnchor(windowId, tabId);
    if ((delta === -1 ? canGoBack : canGoForward)(history)) clearViewport(windowId, tabId);
    dispatch({ type: 'history-step', delta, currentAnchor, windowId: windowId ?? undefined });
  }, [clearViewport, readWindowAnchor]);
  const goBack = useCallback((windowId?: string) => stepWindowHistory(-1, windowId), [stepWindowHistory]);
  const goForward = useCallback((windowId?: string) => stepWindowHistory(1, windowId), [stepWindowHistory]);
  const setVisiblePage = useCallback((page: number) => dispatch({ type: 'visible', page }), []);
  const setEffectiveScale = useCallback((scale: number) => dispatch({ type: 'scale', scale }), []);
  const splitWindow = useCallback((direction: SplitDirection, windowId?: string) => {
    void flushProgress();
    dispatchWithViewports({ type: 'split-window', direction, windowId }, windowId);
  }, [dispatchWithViewports, flushProgress]);
  const closeWindow = useCallback((windowId?: string) => {
    void flushProgress();
    dispatchWithViewports({ type: 'close-window', windowId }, windowId);
  }, [dispatchWithViewports, flushProgress]);
  const onlyWindow = useCallback((windowId?: string) => {
    void flushProgress();
    dispatchWithViewports({ type: 'only-window', windowId }, 'all');
  }, [dispatchWithViewports, flushProgress]);
  const focusWindow = useCallback((windowId: string) => {
    const { activeWindowId, windowTree } = stateRef.current;
    if (windowId === activeWindowId || !findLeaf(windowTree, windowId)) return;
    void flushProgress();
    dispatchWithViewports({ type: 'focus-window', windowId }, windowId);
  }, [dispatchWithViewports, flushProgress]);
  const focusWindowDirection = useCallback((direction: FocusDirection) => {
    void flushProgress();
    dispatchWithViewports({ type: 'focus-window-direction', direction }, 'all');
  }, [dispatchWithViewports, flushProgress]);
  const cycleWindow = useCallback((step?: 1 | -1) => {
    void flushProgress();
    dispatchWithViewports({ type: 'cycle-window', step }, 'all');
  }, [dispatchWithViewports, flushProgress]);
  const resizeSplit = useCallback((splitId: string, ratio: number) => dispatch({ type: 'resize-split', splitId, ratio }), []);
  const equalizeSplits = useCallback(() => dispatch({ type: 'equalize-splits' }), []);
  /** Replaces the whole arrangement at once: a desk layout, or the Undo of one. Tabs stay open. */
  const showWindows = useCallback((windows: RestoredWindows, documents: PdfDocumentMeta[], deskOpen = false) => {
    startedOpening.current = true;
    dispatchWithViewports({ type: 'show-windows', windows, documents, deskOpen }, 'all');
  }, [dispatchWithViewports]);
  const releaseWindows = useCallback(() => dispatch({ type: 'release-windows' }), []);
  const setWindowVisiblePage = useCallback((windowId: string, page: number) =>
    dispatch({ type: 'window-visible', windowId, page }), []);
  const setWindowEffectiveScale = useCallback((windowId: string, scale: number) =>
    dispatch({ type: 'window-scale', windowId, scale }), []);
  const setWindowPreferences = useCallback((windowId: string, patch: WindowPreferencesPatch) =>
    dispatch({ type: 'window-preferences', windowId, patch }), []);
  const saveViewportSnapshot = useCallback(() => dispatchWithViewports({ type: 'save-viewport-snapshot' }, 'all'),
    [dispatchWithViewports]);
  const setLeftTab = useCallback((tab: LeftTab) =>
    dispatch({ type: 'left-tab', tab, exclusive: isMobileViewport() }), []);
  const setRightTab = useCallback((tab: RightTab, open?: boolean, overlay?: boolean) =>
    dispatch({ type: 'right-tab', tab, open, overlay, exclusive: isMobileViewport() }), []);
  const getOpenedDocument = useCallback(() => stateRef.current.opened, []);
  const changeQuery = useCallback((query: string) => {
    setSearchRequest(0);
    dispatch({ type: 'query', query });
  }, []);
  const selectMatch = useCallback((index: number, requestedId?: string) => {
    const { windowId, tabId, tab } = resolveNavigationWindow(stateRef.current, requestedId);
    const fromAnchor = readWindowAnchor(windowId, tabId);
    if ((tab?.search.searchMatches ?? stateRef.current.searchMatches)[index]) clearViewport(windowId, tabId);
    dispatch({ type: 'match', index, fromAnchor, windowId: windowId ?? undefined });
  }, [clearViewport, readWindowAnchor]);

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

  const showOutline = useCallback((instance: number, outline: OutlineItem[]) => {
    dispatch({ type: 'outline', instance, outline });
  }, []);
  const pendingOutlineEdits = useRef(new Map<string, InferredOutline>());
  useLayoutEffect(() => {
    for (const [id, record] of pendingOutlineEdits.current) {
      const tab = state.tabs.find((item) => item.documentId === id);
      if (!tab || tab.docMeta.inferredOutline === record) pendingOutlineEdits.current.delete(id);
    }
  }, [state.tabs]);
  const patchDocumentMeta = useCallback((documentId: string, patch: DocumentMetaPatch) => {
    const fields = Object.fromEntries(Object.entries(patch)
      .filter(([, value]) => value !== undefined).map(([key, value]) => [key, value ?? undefined]));
    dispatch({ type: 'doc-meta', id: documentId, patch: fields });
    setRecents((entries) => entries.map((entry) => entry.id === documentId ? applyMetaPatch(entry, fields) : entry));
    void queueWrite(() => readerStorage.updateDocumentMeta(documentId, fields));
  }, [queueWrite]);
  const saveInferredOutline = useCallback((id: string, inferredOutline: InferredOutline) => {
    pendingOutlineEdits.current.set(id, inferredOutline);
    dispatch({ type: 'doc-meta', id, patch: { inferredOutline } });
    setRecents((entries) => entries.map((entry) => entry.id === id ? { ...entry, inferredOutline } : entry));
    void queueWrite(() => readerStorage.updateDocumentMeta(id, { inferredOutline }));
  }, [queueWrite]);
  const finishOutlineScan = useCallback((id: string, record: InferredOutline, initial: InferredOutline | undefined) => {
    const opened = stateRef.current.opened;
    if (opened?.docMeta.id !== id || !resolveAmbience(stateRef.current.preferences).paper.inferOutline
      || (pendingOutlineEdits.current.get(id) ?? opened.docMeta.inferredOutline) !== initial) return;
    saveInferredOutline(id, record);
  }, [saveInferredOutline]);
  useInferredOutline({
    opened: state.opened, enabled: resolveAmbience(state.preferences).paper.inferOutline,
    showOutline, saveRecord: finishOutlineScan,
  });
  /** Phase 15 · rename or remove an inferred heading, or turn the inferred outline off or on for this document. */
  const editInferredOutline = useCallback((edit: { rename: { id: string; title: string } } | { remove: string } | { hidden: boolean }) => {
    const opened = stateRef.current.opened;
    if (!opened) return;
    const id = opened.docMeta.id;
    const record = pendingOutlineEdits.current.get(id) ?? opened.docMeta.inferredOutline;
    if ('hidden' in edit) {
      if (record || edit.hidden) saveInferredOutline(id, {
        ...(record ?? { algorithm: 0, items: [] }), hidden: edit.hidden, hiddenAt: Date.now(),
      });
      return;
    }
    if (!record) return;
    const edits = { ...record.edits };
    if ('rename' in edit) {
      const { id: headingId, title } = edit.rename;
      const clean = title.trim();
      if (!clean) return;
      edits.renamed = { ...edits.renamed, [headingId]: clean };
      edits.renamedAt = { ...edits.renamedAt, [headingId]: Date.now() };
    } else edits.removed = [...new Set([...(edits.removed ?? []), edit.remove])];
    saveInferredOutline(id, { ...record, edits });
  }, [saveInferredOutline]);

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
    dispatch({ type: 'sync-documents', documents: entries });
    setRecents(entries);
    setCachedRecentIds(new Set(ids));
  }, [flushProgress]);

  const focusOrder = useRef<string[]>([]);
  useLayoutEffect(() => {
    const id = state.activeWindowId;
    focusOrder.current = id
      ? [...focusOrder.current.filter(item => item !== id && findLeaf(stateRef.current.windowTree, item)), id]
      : [];
  }, [state.activeWindowId]);
  const openBeside: OpenBeside = useCallback<OpenBeside>(async (id, options) => {
    const module = await import('./openBeside');
    return module.openBeside(stateRef, focusOrder, { openRecent, switchTab, focusWindow, splitWindow, goToPage }, id, options);
  }, [openRecent, switchTab, focusWindow, splitWindow, goToPage]);

  const actions = useMemo(() => ({
    getFocusOrder: () => focusOrder.current, openBeside, openFiles, openRecent, removeRecent, cancel, setPreferences, goToPage, goBack, goForward,
    switchTab, hydrateTab, closeTab, reorderTab, closeAllDocuments, openDesk, closeDesk,
    splitWindow, closeWindow, onlyWindow, focusWindow, focusWindowDirection, cycleWindow, resizeSplit, equalizeSplits, showWindows, releaseWindows,
    setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences,
    reportViewport, getWindowViewport, getWindowProgress, registerViewportReader, registerProgressReader, saveViewportSnapshot,
    setVisiblePage, setEffectiveScale, setLeftTab, setRightTab,
    changeQuery, selectMatch, updateOpenedDocMeta, reloadFromStorage, getOpenedDocument, flushProgress, editInferredOutline, patchDocumentMeta,
    submitSearch: () => {
      const { isSearching, searchError, searchQuery, activeMatchIndex, searchMatches } = stateRef.current;
      if (isSearching || searchError) {
        dispatch({ type: 'query', query: searchQuery });
        setSearchRequest((request) => request + 1);
      } else {
        selectMatch(nextMatchIndex(activeMatchIndex, 1, searchMatches.length));
      }
    },
    moveMatch: (step: 1 | -1) => {
      const { activeMatchIndex, searchMatches } = stateRef.current;
      selectMatch(nextMatchIndex(activeMatchIndex, step, searchMatches.length));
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
      const prompt = passwordPromptRef.current;
      if (!prompt) return;
      setPasswordPrompt(null);
      prompt.submit(value);
    },
  }), [
    openBeside, openFiles, openRecent, removeRecent, cancel, setPreferences, goToPage, goBack, goForward,
    switchTab, hydrateTab, closeTab, reorderTab, closeAllDocuments, openDesk, closeDesk,
    splitWindow, closeWindow, onlyWindow, focusWindow, focusWindowDirection, cycleWindow, resizeSplit, equalizeSplits, showWindows, releaseWindows,
    setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences,
    reportViewport, getWindowViewport, getWindowProgress, registerViewportReader, registerProgressReader, saveViewportSnapshot,
    setVisiblePage, setEffectiveScale, setLeftTab, setRightTab,
    changeQuery, selectMatch, updateOpenedDocMeta, reloadFromStorage, getOpenedDocument, flushProgress, editInferredOutline, patchDocumentMeta,
  ]);
  const store = useMemo(() => ({
    ...actions, state, recents, cachedRecentIds, storageStatus, passwordPrompt,
    canGoBack: canGoBack(state.history), canGoForward: canGoForward(state.history),
  }), [actions, state, recents, cachedRecentIds, storageStatus, passwordPrompt]);
  return { actions, store };
}

class MissingCachedPdf extends Error {}

export type ReaderStoreValue = ReturnType<typeof useReaderController>['store'];
type ReaderActions = ReturnType<typeof useReaderController>['actions'] & {
  getReaderState: () => ReaderStoreValue['state'];
  getSnapshot: () => ReaderStoreValue;
};

interface ReaderStoreApi {
  actions: ReaderActions;
  getSnapshot: () => ReaderStoreValue;
  subscribe: (listener: () => void) => () => void;
}

export const ReaderContext = createContext<ReaderStoreValue | null>(null);
export const ReaderStoreApiContext = createContext<ReaderStoreApi | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  const { actions, store } = useReaderController();
  const snapshot = useRef(store);
  const listeners = useRef(new Set<() => void>());
  const api = useMemo<ReaderStoreApi>(() => {
    const getSnapshot = () => snapshot.current;
    return {
      actions: { ...actions, getSnapshot, getReaderState: () => getSnapshot().state },
      getSnapshot,
      subscribe(listener) {
        listeners.current.add(listener);
        return () => { listeners.current.delete(listener); };
      },
    };
  }, [actions]);

  useLayoutEffect(() => {
    if (snapshot.current === store) return;
    snapshot.current = store;
    for (const listener of listeners.current) listener();
  }, [store]);

  return <ReaderStoreApiContext.Provider value={api}>
    <ReaderContext.Provider value={store}>{children}</ReaderContext.Provider>
  </ReaderStoreApiContext.Provider>;
}

export function useOptionalReaderStore() {
  return useContext(ReaderContext);
}

export function useReaderStore() {
  const store = useContext(ReaderContext);
  if (!store) throw new Error('ReaderProvider is required.');
  return store;
}

export function useOptionalReaderActions(): ReaderActions | null {
  const api = useContext(ReaderStoreApiContext);
  const legacy = api ? null : use(ReaderContext);
  return useMemo(() => api?.actions ?? (legacy && {
    ...legacy, getSnapshot: () => legacy, getReaderState: () => legacy.state,
  }), [api, legacy]);
}

export function useReaderActions(): ReaderActions {
  const actions = useOptionalReaderActions();
  if (!actions) throw new Error('ReaderProvider is required.');
  return actions;
}

const subscribeToLegacyContext = () => () => {};

export function useOptionalReaderSelector<T>(
  selector: (store: ReaderStoreValue | null) => T, isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const api = useContext(ReaderStoreApiContext);
  const legacy = api ? null : use(ReaderContext);
  const committed = useRef<{ value: T }>(undefined);
  const getSelection = useMemo(() => {
    let previous: { snapshot: ReaderStoreValue | null; value: T } | undefined;
    return () => {
      const snapshot = api?.getSnapshot() ?? legacy;
      if (previous?.snapshot === snapshot) return previous.value;
      const next = selector(snapshot);
      const last = previous ?? committed.current;
      const value = last && isEqual(last.value, next) ? last.value : next;
      previous = { snapshot, value };
      return value;
    };
  }, [api, legacy, selector, isEqual]);
  const selected = useSyncExternalStore(api?.subscribe ?? subscribeToLegacyContext, getSelection, getSelection);
  useEffect(() => { committed.current = { value: selected }; }, [selected]);
  return selected;
}

export function useReaderSelector<T>(
  selector: (store: ReaderStoreValue) => T, isEqual?: (a: T, b: T) => boolean,
): T {
  const selectRequired = useCallback((store: ReaderStoreValue | null) => {
    if (!store) throw new Error('ReaderProvider is required.');
    return selector(store);
  }, [selector]);
  return useOptionalReaderSelector(selectRequired, isEqual);
}

export function shallowEqual<T extends object>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length
    && keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
}
