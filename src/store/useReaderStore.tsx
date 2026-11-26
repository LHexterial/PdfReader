import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MAX_CACHED_PDF_SIZE, readerStorage } from '../core/storage/db';
import { readPageGeometry } from '../core/pdf/document';
import type { loadPdf } from '../core/pdf/loadPdf';
import { readOutline } from '../core/pdf/outline';
import { SAMPLE_TITLE } from '../core/pdf/sampleTitle';
import { nextMatchIndex, searchDocument } from '../core/pdf/search';
import type { NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences } from '../types';
import { sha256 } from '../utils/sha256';
import { clampPage, DEFAULT_PREFERENCES, initialState, readerReducer } from './readerState';
import type { LeftTab, PageTarget, RightTab } from './readerState';

interface PasswordPrompt {
  name: string;
  incorrect: boolean;
  submit: (password: string) => void;
}

type PdfTask = ReturnType<typeof loadPdf>;

function destroyTask(task?: PdfTask) {
  void task?.destroy().catch(() => undefined);
}

function describeError(error: unknown) {
  if (error instanceof Error && error.name === 'InvalidPDFException') {
    return 'This file could not be read as a PDF. Try a different copy.';
  }
  return 'LexiPDF could not open this document. Try opening the original file again.';
}

function useReaderController() {
  const [state, dispatch] = useReducer(readerReducer, undefined, () => initialState());
  const [recents, setRecents] = useState<PdfDocumentMeta[]>([]);
  const [cachedRecentIds, setCachedRecentIds] = useState<ReadonlySet<string>>(() => new Set());
  const [storageStatus, setStorageStatus] = useState(false);
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPrompt | null>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  const mutablePreferences = useRef<Partial<ReaderPreferences>>({});
  const pending = useRef<{ controller: AbortController; task?: PdfTask } | null>(null);
  const activeTask = useRef<PdfTask | undefined>(undefined);
  const instance = useRef(0);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  const queueWrite = useCallback((work: () => Promise<unknown>) => {
    writes.current = writes.current.then(work).catch(() => setStorageStatus(true));
    return writes.current;
  }, []);

  const cancel = useCallback(() => {
    const previous = pending.current;
    pending.current = null;
    previous?.controller.abort();
    destroyTask(previous?.task);
    setPasswordPrompt(null);
    dispatch({ type: 'cancel' });
  }, []);

  useEffect(() => {
    let live = true;
    const narrow = window.matchMedia('(max-width: 950px)').matches;
    void readerStorage.readPreferences().then((saved) => {
      if (!live) return;
      dispatch({
        type: 'hydrate',
        preferences: {
          ...DEFAULT_PREFERENCES, ...saved,
          ...(narrow ? { leftSidebarOpen: false, rightInspectorOpen: false } : {}),
          ...mutablePreferences.current,
        },
      });
    }).catch(() => {
      if (live) {
        setStorageStatus(true);
        dispatch({ type: 'hydrate', preferences: {
          ...(narrow ? { leftSidebarOpen: false, rightInspectorOpen: false } : {}),
          ...mutablePreferences.current,
        } });
      }
    });
    void readerStorage.listDocuments().then((entries) => {
      if (live) setRecents(entries);
    }).catch(() => {
      if (live) setStorageStatus(true);
    });
    void readerStorage.listCachedDocumentIds().then((ids) => {
      if (live) setCachedRecentIds(new Set(ids));
    }).catch(() => {
      if (live) setStorageStatus(true);
    });
    return () => {
      live = false;
      const request = pending.current;
      pending.current = null;
      request?.controller.abort();
      destroyTask(request?.task);
      destroyTask(activeTask.current);
      activeTask.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (state.preferencesReady) {
      void queueWrite(() => readerStorage.writePreferences(state.preferences));
    }
  }, [state.preferences, state.preferencesReady, queueWrite]);

  const docId = state.opened?.docMeta.id;
  useEffect(() => {
    if (!docId) return;
    const lastPage = state.currentPage;
    const scale = state.effectiveScale;
    setRecents((entries) => entries.map((entry) => entry.id === docId ? { ...entry, lastPage, scale } : entry));
    void queueWrite(() => readerStorage.updateProgress(docId, lastPage, scale));
  }, [docId, state.currentPage, state.effectiveScale, queueWrite]);

  const startOpen = useCallback(async (
    name: string,
    getBytes: () => Promise<Uint8Array<ArrayBuffer>>,
    { readFallback, target }: { readFallback?: () => Promise<OutlineItem[]>; target?: PageTarget } = {},
  ) => {
    cancel();
    const request: NonNullable<typeof pending.current> = { controller: new AbortController() };
    const { signal } = request.controller;
    pending.current = request;
    dispatch({ type: 'opening', name });
    try {
      const [bytes, { loadPdf: load }] = await Promise.all([getBytes(), import('../core/pdf/loadPdf')]);
      signal.throwIfAborted();
      const id = await sha256(bytes);
      signal.throwIfAborted();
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
      const docMeta: PdfDocumentMeta = {
        id, name, size: bytes.byteLength, numPages: pdfDoc.numPages,
        lastOpenedAt: Date.now(),
        lastPage: clampPage(previous?.lastPage ?? 1, pdfDoc.numPages),
        scale: previous?.scale,
      };

      void queueWrite(async () => {
        await readerStorage.saveDocument(docMeta, bytes);
        if (bytes.byteLength <= MAX_CACHED_PDF_SIZE) {
          setCachedRecentIds((ids) => ids.has(id) ? ids : new Set(ids).add(id));
        }
      });
      setRecents((entries) => [docMeta, ...entries.filter((entry) => entry.id !== id)]);
      const previousTask = activeTask.current;
      activeTask.current = task;
      pending.current = null;
      dispatch({
        type: 'opened',
        target,
        document: {
          instance: ++instance.current, pdfDoc, docMeta, rawBytes: bytes, pages,
          outline,
        },
      });
      destroyTask(previousTask);
      return true;
    } catch (error: unknown) {
      if (pending.current !== request) return false;
      pending.current = null;
      destroyTask(request.task);
      setPasswordPrompt(null);
      dispatch({ type: 'error', message: error instanceof MissingCachedPdf ? error.message : describeError(error) });
      return false;
    }
  }, [cancel, queueWrite]);

  const openFile = useCallback((file: File) => {
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      cancel();
      dispatch({ type: 'error', message: 'Choose a PDF file to open it in LexiPDF.' });
      return;
    }
    void startOpen(file.name, async () => new Uint8Array(await file.arrayBuffer()));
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

  const openRecent = useCallback((meta: PdfDocumentMeta, target?: PageTarget) => startOpen(meta.name, async () => {
    await writes.current;
    const bytes = await readerStorage.getDocumentBytes(meta.id);
    if (!bytes) {
      forgetCachedId(meta.id);
      throw new MissingCachedPdf('This PDF needs its original file. Open it again to resume reading.');
    }
    return bytes;
  }, { target }), [forgetCachedId, startOpen]);

  const removeRecent = useCallback((id: string) => {
    setRecents((entries) => entries.filter((entry) => entry.id !== id));
    void queueWrite(async () => {
      await readerStorage.removeDocument(id);
      forgetCachedId(id);
    });
  }, [forgetCachedId, queueWrite]);

  const { opened, searchQuery } = state;
  useEffect(() => {
    if (!opened || !searchQuery.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchDocument(opened.pdfDoc, searchQuery, controller.signal).then((matches) => {
        dispatch({ type: 'results', query: searchQuery, instance: opened.instance, matches });
      }).catch(() => {
        if (!controller.signal.aborted) {
          dispatch({
            type: 'results', query: searchQuery, instance: opened.instance, matches: [],
            error: 'Search could not read the text in this document. Try again.',
          });
        }
      });
    }, searchRequest ? 0 : 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [opened, searchQuery, searchRequest]);

  const setPreferences = useCallback((patch: Partial<ReaderPreferences>) => {
    Object.assign(mutablePreferences.current, patch);
    dispatch({ type: 'preferences', patch });
  }, []);
  const goToPage = useCallback((page: number, rect?: NormalizedRect) => dispatch({ type: 'go', page, rect }), []);
  const setVisiblePage = useCallback((page: number) => dispatch({ type: 'visible', page }), []);
  const setEffectiveScale = useCallback((scale: number) => dispatch({ type: 'scale', scale }), []);
  const setLeftTab = useCallback((tab: LeftTab) => dispatch({ type: 'left-tab', tab }), []);
  const setRightTab = useCallback((tab: RightTab, open?: boolean) => dispatch({ type: 'right-tab', tab, open }), []);
  const changeQuery = useCallback((query: string) => {
    setSearchRequest(0);
    dispatch({ type: 'query', query });
  }, []);
  const selectMatch = useCallback((index: number) => dispatch({ type: 'match', index }), []);

  return {
    state, recents, cachedRecentIds, storageStatus, passwordPrompt, openFile, openSample, openRecent, removeRecent,
    cancel, setPreferences, goToPage, setVisiblePage, setEffectiveScale, setLeftTab, setRightTab,
    changeQuery, selectMatch,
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
      cancel();
      destroyTask(activeTask.current);
      activeTask.current = undefined;
      dispatch({ type: 'closed' });
    },
    submitPassword: (value: string) => {
      if (!passwordPrompt) return;
      setPasswordPrompt(null);
      passwordPrompt.submit(value);
    },
  };
}

class MissingCachedPdf extends Error {}

const ReaderContext = createContext<ReturnType<typeof useReaderController> | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  return <ReaderContext.Provider value={useReaderController()}>{children}</ReaderContext.Provider>;
}

export function useReaderStore() {
  const store = useContext(ReaderContext);
  if (!store) throw new Error('ReaderProvider is required.');
  return store;
}
