import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { IndexedMatch } from '../core/pdf/search';
import type { PageGeometry } from '../core/pdf/document';
import type { NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences } from '../types';

export type LeftTab = 'outline' | 'thumbnails' | 'search';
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

export const DEFAULT_PREFERENCES: ReaderPreferences = {
  theme: 'light',
  viewMode: 'single',
  fitMode: 'fit-page',
  scale: 1,
  rotation: 0,
  darkPdfInvert: true,
  leftSidebarOpen: true,
  rightInspectorOpen: true,
};

const emptySearch = {
  searchQuery: '',
  searchMatches: [] as IndexedMatch[],
  activeMatchIndex: -1,
  isSearching: false,
  searchError: null as string | null,
};

type SearchState = typeof emptySearch;

export interface ReaderState extends SearchState {
  opened: OpenDocument | null;
  preferences: ReaderPreferences;
  preferencesReady: boolean;
  currentPage: number;
  effectiveScale: number;
  navigation: { sequence: number; matchId: string | null; rect?: NormalizedRect };
  leftTab: LeftTab;
  rightTab: RightTab;
  loading: string | null;
  error: string | null;
}

export function initialState(preferences = DEFAULT_PREFERENCES): ReaderState {
  return {
    ...emptySearch,
    opened: null,
    preferences,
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
  | { type: 'hydrate'; preferences?: Partial<ReaderPreferences> }
  | { type: 'preferences'; patch: Partial<ReaderPreferences> }
  | { type: 'opening'; name: string }
  | { type: 'opened'; document: OpenDocument; target?: PageTarget }
  | { type: 'cancel' }
  | { type: 'closed' }
  | { type: 'error'; message: string | null }
  | { type: 'go'; page: number; rect?: NormalizedRect }
  | { type: 'visible'; page: number }
  | { type: 'scale'; scale: number }
  | { type: 'left-tab'; tab: LeftTab }
  | { type: 'right-tab'; tab: RightTab; open?: boolean }
  | { type: 'query'; query: string }
  | { type: 'results'; query: string; instance: number; matches: IndexedMatch[]; error?: string }
  | { type: 'match'; index: number };

export function clampPage(page: number, count: number) {
  return Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), Math.max(1, count)) : 1;
}

export function readerReducer(state: ReaderState, action: Action): ReaderState {
  switch (action.type) {
    case 'hydrate':
      return {
        ...state,
        preferences: { ...state.preferences, ...action.preferences },
        preferencesReady: true,
      };
    case 'preferences':
      return { ...state, preferences: { ...state.preferences, ...action.patch } };
    case 'opening':
      return { ...state, loading: action.name, error: null };
    case 'opened': {
      const { docMeta } = action.document;
      return {
        ...state,
        ...emptySearch,
        opened: action.document,
        preferences: { ...state.preferences, scale: docMeta.scale ?? state.preferences.scale },
        effectiveScale: docMeta.scale ?? state.preferences.scale,
        currentPage: clampPage(action.target?.page ?? docMeta.lastPage, docMeta.numPages),
        navigation: { sequence: state.navigation.sequence + 1, matchId: null,
          ...(action.target?.rect && { rect: action.target.rect }) },
        loading: null,
        error: null,
      };
    }
    case 'cancel':
      return { ...state, loading: null };
    case 'closed':
      return { ...state, ...emptySearch, opened: null, currentPage: 1, loading: null, error: null };
    case 'error':
      return { ...state, error: action.message, loading: null };
    case 'go':
      return {
        ...state,
        currentPage: clampPage(action.page, state.opened?.docMeta.numPages ?? 1),
        navigation: { sequence: state.navigation.sequence + 1, matchId: null,
          ...(action.rect && { rect: action.rect }) },
      };
    case 'visible':
      return action.page === state.currentPage ? state : { ...state, currentPage: action.page };
    case 'scale':
      return action.scale === state.effectiveScale ? state : { ...state, effectiveScale: action.scale };
    case 'left-tab':
      return {
        ...state,
        leftTab: action.tab,
        preferences: state.preferences.leftSidebarOpen
          ? state.preferences
          : { ...state.preferences, leftSidebarOpen: true },
      };
    case 'right-tab':
      if (state.rightTab === action.tab && (!action.open || state.preferences.rightInspectorOpen)) return state;
      return {
        ...state,
        rightTab: action.tab,
        preferences: action.open && !state.preferences.rightInspectorOpen
          ? { ...state.preferences, rightInspectorOpen: true }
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
      return {
        ...state,
        activeMatchIndex: action.index,
        currentPage: match.pageNumber,
        navigation: { sequence: state.navigation.sequence + 1, matchId: match.id },
      };
    }
  }
}
