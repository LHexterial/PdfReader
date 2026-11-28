import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { LocalizedMessage } from '../i18n';
import type { IndexedMatch } from '../core/pdf/search';
import type { PageGeometry } from '../core/pdf/document';
import type { FitMode, NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences, Rotation } from '../types';
import { synchronizeDarkPaperPreferences } from '../utils/darkPaperMode';
import { createHistory, pushHistory, stepHistory } from './navigationHistory';
import type { NavigationHistory } from './navigationHistory';

export type LeftTab = 'outline' | 'thumbnails' | 'bookmarks' | 'search';
export type RightTab = 'translate' | 'annotations' | 'vocab';

export interface PageTarget {
  page: number;
  rect?: NormalizedRect;
}

export interface OpenDocument {
  instance: number;
  pdfDoc: PDFDocumentProxy;
  docMeta: PdfDocumentMeta;
  rawBytes: Uint8Array<ArrayBuffer>;
  pages: PageGeometry[];
  outline: OutlineItem[];
}

export const SIDEBAR_WIDTHS = {
  left: { min: 200, max: 420, defaultWidth: 260 },
  right: { min: 280, max: 600, defaultWidth: 320 },
} as const;

export function clampSidebarWidth(side: keyof typeof SIDEBAR_WIDTHS, width?: number) {
  const { min, max, defaultWidth } = SIDEBAR_WIDTHS[side];
  return typeof width === 'number' && Number.isFinite(width)
    ? Math.min(max, Math.max(min, Math.round(width))) : defaultWidth;
}

export const DEFAULT_PREFERENCES: ReaderPreferences = {
  theme: 'light',
  viewMode: 'single',
  doublePageCover: false,
  fitMode: 'fit-page',
  scale: 1,
  rotation: 0,
  darkPdfInvert: true,
  leftSidebarOpen: true,
  rightInspectorOpen: true,
  leftSidebarWidth: SIDEBAR_WIDTHS.left.defaultWidth,
  rightInspectorWidth: SIDEBAR_WIDTHS.right.defaultWidth,
  locale: 'auto',
};

const emptySearch = {
  searchQuery: '',
  searchMatches: [] as IndexedMatch[],
  activeMatchIndex: -1,
  isSearching: false,
  searchError: null as LocalizedMessage | null,
};

export type SearchState = typeof emptySearch;

export interface ReaderTab {
  tabId: string;
  documentId: string;
  docMeta: PdfDocumentMeta;
  currentPage: number;
  effectiveScale: number;
  fitMode: FitMode;
  rotation: Rotation;
  search: SearchState;
  history: NavigationHistory;
  runtime: OpenDocument | null;
  lastActiveAt: number;
}

export interface ReaderState extends SearchState {
  opened: OpenDocument | null;
  tabs: ReaderTab[];
  activeTabId: string | null;
  deskOpen: boolean;
  history: NavigationHistory;
  preferences: ReaderPreferences;
  viewDefaults: Pick<ReaderPreferences, 'fitMode' | 'rotation' | 'scale'>;
  preferencesReady: boolean;
  currentPage: number;
  effectiveScale: number;
  navigation: { sequence: number; matchId: string | null; rect?: NormalizedRect; pulsePage?: number; instant?: boolean };
  leftTab: LeftTab;
  rightTab: RightTab;
  inspectorOverlay?: boolean;
  loading: string | null;
  error: LocalizedMessage | null;
}

export function initialState(preferences = DEFAULT_PREFERENCES): ReaderState {
  return {
    ...emptySearch,
    opened: null,
    tabs: [],
    activeTabId: null,
    deskOpen: false,
    history: createHistory(1),
    preferences,
    viewDefaults: { fitMode: preferences.fitMode, rotation: preferences.rotation, scale: preferences.scale },
    preferencesReady: false,
    currentPage: 1,
    effectiveScale: preferences.scale,
    navigation: { sequence: 0, matchId: null },
    leftTab: 'outline',
    rightTab: 'translate',
    loading: null,
    error: null,
  };
}

type Action =
  | { type: 'hydrate'; preferences?: Partial<ReaderPreferences>; preserveTabView?: boolean }
  | { type: 'preferences'; patch: Partial<ReaderPreferences> }
  | { type: 'opening'; name: string }
  | { type: 'opened'; document: OpenDocument; target?: PageTarget }
  | { type: 'restore-session'; documents: PdfDocumentMeta[]; activeDocumentId: string | null; deskOpen: boolean }
  | { type: 'open-desk' }
  | { type: 'close-desk' }
  | { type: 'switch-tab'; tabId: string; runtime?: OpenDocument; target?: PageTarget }
  | { type: 'close-tab'; tabId: string }
  | { type: 'evict-runtime'; tabIds: string[] }
  | { type: 'doc-meta'; id: string; patch: Partial<PdfDocumentMeta> }
  | { type: 'sync-documents'; documents: PdfDocumentMeta[] }
  | { type: 'cancel' }
  | { type: 'closed'; all?: boolean }
  | { type: 'error'; message: LocalizedMessage | null }
  | { type: 'go'; page: number; rect?: NormalizedRect; pulse?: boolean; instant?: boolean }
  | { type: 'history-step'; delta: -1 | 1 }
  | { type: 'visible'; page: number }
  | { type: 'scale'; scale: number }
  | { type: 'left-tab'; tab: LeftTab; exclusive?: boolean }
  | { type: 'right-tab'; tab: RightTab; open?: boolean; overlay?: boolean; exclusive?: boolean }
  | { type: 'query'; query: string }
  | { type: 'results'; query: string; instance: number; matches: IndexedMatch[]; error?: LocalizedMessage }
  | { type: 'match'; index: number };

export function clampPage(page: number, count: number) {
  return Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), Math.max(1, count)) : 1;
}

function createReaderTab(
  docMeta: PdfDocumentMeta, preferences: ReaderPreferences, currentPage: number, runtime: OpenDocument | null,
): ReaderTab {
  return {
    tabId: `tab-${docMeta.id}`,
    documentId: docMeta.id,
    docMeta,
    currentPage,
    effectiveScale: docMeta.scale ?? preferences.scale,
    fitMode: preferences.fitMode,
    rotation: preferences.rotation,
    search: emptySearch,
    history: createHistory(currentPage),
    runtime,
    lastActiveAt: Date.now(),
  };
}

function snapshotSearch(state: ReaderState): SearchState {
  return {
    searchQuery: state.searchQuery,
    searchMatches: state.searchMatches,
    activeMatchIndex: state.activeMatchIndex,
    isSearching: state.isSearching,
    searchError: state.searchError,
  };
}

function syncActiveTab(state: ReaderState, override?: Partial<ReaderTab>): ReaderTab[] {
  if (!state.activeTabId) return state.tabs;
  return state.tabs.map((tab) => {
    if (tab.tabId !== state.activeTabId) return tab;
    return {
      ...tab,
      currentPage: state.currentPage,
      effectiveScale: state.effectiveScale,
      fitMode: state.preferences.fitMode,
      rotation: state.preferences.rotation,
      search: snapshotSearch(state),
      history: state.history,
      runtime: state.opened,
      ...override,
    };
  });
}

function activateTab(state: ReaderState, tabs: ReaderTab[], targetTab: ReaderTab, target?: PageTarget): ReaderState {
  const numPages = targetTab.docMeta.numPages;
  const nextPage = target ? clampPage(target.page, numPages) : clampPage(targetTab.currentPage, numPages);
  const nextHistory = target
    ? pushHistory(targetTab.history, targetTab.currentPage, nextPage, target.rect)
    : targetTab.history;
  const now = Date.now();
  const updatedTabs = tabs.map((tab) =>
    tab.tabId === targetTab.tabId
      ? { ...targetTab, currentPage: nextPage, history: nextHistory, lastActiveAt: now }
      : tab,
  );
  return {
    ...state,
    ...targetTab.search,
    tabs: updatedTabs,
    activeTabId: targetTab.tabId,
    opened: targetTab.runtime,
    history: nextHistory,
    preferences: {
      ...state.preferences, scale: targetTab.effectiveScale, fitMode: targetTab.fitMode, rotation: targetTab.rotation,
    },
    effectiveScale: targetTab.effectiveScale,
    currentPage: nextPage,
    navigation: {
      sequence: state.navigation.sequence + 1,
      matchId: null,
      ...(target?.rect ? { rect: target.rect } : {}),
    },
    loading: null,
    error: null,
  };
}

export function readerReducer(state: ReaderState, action: Action): ReaderState {
  switch (action.type) {
    case 'hydrate':
    case 'preferences': {
      const patch = (action.type === 'hydrate' ? action.preferences : action.patch) ?? {};
      const preferences = { ...state.preferences, ...synchronizeDarkPaperPreferences(patch) };
      preferences.leftSidebarWidth = clampSidebarWidth('left', preferences.leftSidebarWidth);
      preferences.rightInspectorWidth = clampSidebarWidth('right', preferences.rightInspectorWidth);
      if (action.type === 'hydrate' && action.preserveTabView && state.activeTabId) {
        const { fitMode, rotation, scale } = state.preferences;
        Object.assign(preferences, { fitMode, rotation, scale });
      }
      const nextState = {
        ...state,
        preferences,
        viewDefaults: {
          fitMode: patch.fitMode ?? state.viewDefaults.fitMode,
          rotation: patch.rotation ?? state.viewDefaults.rotation,
          scale: patch.scale ?? state.viewDefaults.scale,
        },
        preferencesReady: action.type === 'hydrate' || state.preferencesReady,
        effectiveScale: preferences.fitMode === 'manual'
          && (preferences.fitMode !== state.preferences.fitMode || preferences.scale !== state.preferences.scale)
          ? preferences.scale : state.effectiveScale,
        ...(action.type === 'preferences' && patch.rightInspectorOpen === false ? { inspectorOverlay: false } : {}),
      };
      return preferences.fitMode !== state.preferences.fitMode || preferences.rotation !== state.preferences.rotation
        || nextState.effectiveScale !== state.effectiveScale
        ? { ...nextState, tabs: syncActiveTab(nextState) }
        : nextState;
    }
    case 'opening':
      return { ...state, loading: action.name, error: null };
    case 'open-desk':
      return { ...state, deskOpen: true };
    case 'close-desk':
      return { ...state, deskOpen: false };
    case 'restore-session': {
      if (state.tabs.length || state.loading) return state;
      const tabs = action.documents.map((docMeta) => createReaderTab(
        docMeta, state.preferences, clampPage(docMeta.lastPage, docMeta.numPages), null,
      ));
      const active = tabs.find((tab) => tab.documentId === action.activeDocumentId) ?? tabs[0];
      return active ? activateTab({ ...state, deskOpen: action.deskOpen }, tabs, active) : state;
    }
    case 'opened': {
      const { docMeta } = action.document;
      const savedTabs = syncActiveTab(state);
      const existing = savedTabs.find((tab) => tab.documentId === docMeta.id);
      if (existing) {
        const nextPage = action.target
          ? clampPage(action.target.page, docMeta.numPages)
          : clampPage(existing.currentPage, docMeta.numPages);
        const refreshed: ReaderTab = {
          ...existing,
          docMeta,
          runtime: action.document,
          currentPage: nextPage,
          search: emptySearch,
          lastActiveAt: Date.now(),
        };
        return activateTab({ ...state, deskOpen: false }, savedTabs, refreshed, action.target);
      }
      const initialPage = clampPage(action.target?.page ?? docMeta.lastPage, docMeta.numPages);
      const newTab = createReaderTab(docMeta, state.preferences, initialPage, action.document);
      const scale = newTab.effectiveScale;
      return {
        ...state,
        ...emptySearch,
        tabs: [...savedTabs, newTab],
        activeTabId: newTab.tabId,
        deskOpen: false,
        opened: action.document,
        history: newTab.history,
        preferences: { ...state.preferences, scale },
        effectiveScale: scale,
        currentPage: initialPage,
        navigation: {
          sequence: state.navigation.sequence + 1,
          matchId: null,
          ...(action.target?.rect && { rect: action.target.rect }),
        },
        loading: null,
        error: null,
      };
    }
    case 'switch-tab': {
      if (state.deskOpen && state.opened && state.activeTabId === action.tabId && !action.runtime && !action.target) {
        return { ...state, deskOpen: false, loading: null, error: null };
      }
      const savedTabs = syncActiveTab(state);
      const targetTab = savedTabs.find((tab) => tab.tabId === action.tabId);
      if (!targetTab) return state;
      const hydrated: ReaderTab = action.runtime
        ? { ...targetTab, runtime: action.runtime, docMeta: action.runtime.docMeta }
        : targetTab;
      return activateTab({ ...state, deskOpen: false }, savedTabs, hydrated, action.target);
    }
    case 'close-tab': {
      const savedTabs = syncActiveTab(state);
      const index = savedTabs.findIndex((tab) => tab.tabId === action.tabId);
      if (index < 0) return state;
      const remaining = savedTabs.filter((tab) => tab.tabId !== action.tabId);
      if (!remaining.length) {
        return {
          ...state,
          ...emptySearch,
          tabs: [],
          activeTabId: null,
          deskOpen: false,
          opened: null,
          history: createHistory(1),
          currentPage: 1,
          loading: null,
          error: null,
        };
      }
      if (state.activeTabId !== action.tabId) return { ...state, tabs: remaining };
      const nextTab = remaining[Math.min(index, remaining.length - 1)];
      return activateTab(state, remaining, nextTab);
    }
    case 'evict-runtime': {
      if (!action.tabIds.length) return state;
      const evicted = new Set(action.tabIds);
      return {
        ...state,
        tabs: state.tabs.map((tab) => (evicted.has(tab.tabId) && tab.tabId !== state.activeTabId
          ? { ...tab, runtime: null }
          : tab)),
      };
    }
    case 'doc-meta': {
      const tabs = state.tabs.map((tab) => {
        if (tab.documentId !== action.id) return tab;
        const nextMeta = { ...tab.docMeta, ...action.patch };
        return {
          ...tab,
          docMeta: nextMeta,
          runtime: tab.runtime ? { ...tab.runtime, docMeta: nextMeta } : null,
        };
      });
      const opened = state.opened && state.opened.docMeta.id === action.id
        ? { ...state.opened, docMeta: { ...state.opened.docMeta, ...action.patch } }
        : state.opened;
      return { ...state, tabs, opened };
    }
    case 'sync-documents': {
      const documents = new Map(action.documents.map((doc) => [doc.id, doc]));
      const tabs = state.tabs.map((tab) => {
        const docMeta = documents.get(tab.documentId);
        if (!docMeta) return tab;
        const active = tab.tabId === state.activeTabId;
        const runtime = active ? state.opened : tab.runtime;
        return {
          ...tab,
          docMeta,
          currentPage: active ? state.currentPage : docMeta.lastPage,
          runtime: runtime ? {
            ...runtime,
            docMeta: active ? { ...docMeta, pdfAnnotationsSuppressed: runtime.docMeta.pdfAnnotationsSuppressed } : docMeta,
          } : null,
        };
      });
      const opened = tabs.find((tab) => tab.tabId === state.activeTabId)?.runtime ?? state.opened;
      return { ...state, tabs, opened };
    }
    case 'cancel':
      return { ...state, loading: null };
    case 'closed': {
      if (action.all || !state.activeTabId) {
        return {
          ...state,
          ...emptySearch,
          tabs: [],
          activeTabId: null,
          deskOpen: false,
          opened: null,
          history: createHistory(1),
          currentPage: 1,
          loading: null,
          error: null,
        };
      }
      return readerReducer(state, { type: 'close-tab', tabId: state.activeTabId });
    }
    case 'error':
      return { ...state, error: action.message, loading: null };
    case 'go': {
      const nextPage = clampPage(action.page, state.opened?.docMeta.numPages ?? 1);
      const nextHistory = pushHistory(state.history, state.currentPage, nextPage, action.rect);
      return {
        ...state,
        currentPage: nextPage,
        history: nextHistory,
        tabs: syncActiveTab(state, { currentPage: nextPage, history: nextHistory }),
        navigation: {
          sequence: state.navigation.sequence + 1,
          matchId: null,
          ...(action.rect && { rect: action.rect }),
          ...(action.rect && action.pulse && { pulsePage: nextPage }),
          ...(action.instant && { instant: action.instant }),
        },
      };
    }
    case 'history-step': {
      const stepped = stepHistory(state.history, action.delta);
      if (!stepped) return state;
      const nextPage = clampPage(stepped.entry.page, state.opened?.docMeta.numPages ?? 1);
      return {
        ...state,
        currentPage: nextPage,
        history: stepped.history,
        tabs: syncActiveTab(state, { currentPage: nextPage, history: stepped.history }),
        navigation: {
          sequence: state.navigation.sequence + 1,
          matchId: null,
          ...(stepped.entry.rect ? { rect: stepped.entry.rect } : {}),
        },
      };
    }
    case 'visible': {
      if (action.page === state.currentPage) return state;
      return {
        ...state,
        currentPage: action.page,
        tabs: syncActiveTab(state, { currentPage: action.page }),
      };
    }
    case 'scale': {
      if (action.scale === state.effectiveScale) return state;
      return {
        ...state,
        effectiveScale: action.scale,
        tabs: syncActiveTab(state, { effectiveScale: action.scale }),
      };
    }
    case 'left-tab':
      return {
        ...state,
        leftTab: action.tab,
        ...(action.exclusive ? { inspectorOverlay: false } : {}),
        preferences: state.preferences.leftSidebarOpen
          && !(action.exclusive && state.preferences.rightInspectorOpen)
          ? state.preferences
          : { ...state.preferences, leftSidebarOpen: true, ...(action.exclusive ? { rightInspectorOpen: false } : {}) },
      };
    case 'right-tab':
      if (state.rightTab === action.tab && (!action.open || (state.preferences.rightInspectorOpen
        && !(action.exclusive && state.preferences.leftSidebarOpen)))) return state;
      return {
        ...state,
        rightTab: action.tab,
        ...(action.open && !state.preferences.rightInspectorOpen ? { inspectorOverlay: action.overlay } : {}),
        preferences: action.open && (!state.preferences.rightInspectorOpen
          || (action.exclusive && state.preferences.leftSidebarOpen))
          ? { ...state.preferences, rightInspectorOpen: true, ...(action.exclusive ? { leftSidebarOpen: false } : {}) }
          : state.preferences,
      };
    case 'query':
      return {
        ...state, ...emptySearch, searchQuery: action.query,
        isSearching: Boolean(action.query.trim()),
      };
    case 'results':
      if (action.query !== state.searchQuery || action.instance !== state.opened?.instance) return state;
      return { ...state, isSearching: false, searchMatches: action.matches, searchError: action.error ?? null };
    case 'match': {
      const match = state.searchMatches[action.index];
      if (!match) return state;
      const nextHistory = pushHistory(state.history, state.currentPage, match.pageNumber);
      return {
        ...state,
        activeMatchIndex: action.index,
        currentPage: match.pageNumber,
        history: nextHistory,
        tabs: syncActiveTab(state, { currentPage: match.pageNumber, history: nextHistory }),
        navigation: { sequence: state.navigation.sequence + 1, matchId: match.id },
      };
    }
  }
}
