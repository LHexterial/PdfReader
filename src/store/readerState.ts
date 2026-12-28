import { DEFAULT_VOCABULARY } from '../core/vocab/vocabularyPreferences';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { LocalizedMessage } from '../i18n';
import type { IndexedMatch } from '../core/pdf/search';
import type { PageGeometry } from '../core/pdf/document';
import { sanitizeToolbarPreferences } from '../components/annotations/toolbarRegistry';
import { clampZoomStepPercent, DEFAULT_ZOOM_STEP_PERCENT } from '../core/pdf/zoom';
import { storedInferredOutline } from '../core/pdf/storedOutline';
import { isReadingAnchor } from '../core/reading/anchor';
import type {
  BufferBarMode, FitMode, NormalizedRect, OutlineItem, PdfDocumentMeta, ReaderPreferences, ResolvedAmbience, Rotation, ViewMode,
} from '../types';
import { synchronizeDarkPaperPreferences } from '../utils/darkPaperMode';
import { createHistory, pushHistory, stepHistory } from './navigationHistory';
import type { NavigationHistory } from './navigationHistory';
import {
  closeWindow, createLeaf, cycleWindow, equalizeSplits, findDirectionalNeighbor, findLeaf, listLeaves,
  onlyWindow, replaceClosedTabInTree, resizeSplit, splitWindow, updateLeaf,
} from './windowTree';
import type { FocusDirection, SplitDirection, ViewportAnchor, WindowLeaf, WindowNode } from './windowTree';

export type LeftTab = 'outline' | 'thumbnails' | 'bookmarks' | 'search';
export type RightTab = 'ask' | 'translate' | 'annotations' | 'vocab';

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
  left: { min: 240, max: 420, defaultWidth: 260 },
  right: { min: 280, max: 600, defaultWidth: 320 },
} as const;

export function clampSidebarWidth(side: keyof typeof SIDEBAR_WIDTHS, width?: number) {
  const { min, max, defaultWidth } = SIDEBAR_WIDTHS[side];
  return typeof width === 'number' && Number.isFinite(width)
    ? Math.min(max, Math.max(min, Math.round(width))) : defaultWidth;
}

export const DEFAULT_PREFERENCES: ReaderPreferences = {
  vocabulary: DEFAULT_VOCABULARY,
  theme: 'light',
  viewMode: 'single',
  doublePageCover: false,
  fitMode: 'fit-page',
  scale: 1,
  zoomStepPercent: DEFAULT_ZOOM_STEP_PERCENT,
  rotation: 0,
  darkPdfInvert: true,
  leftSidebarOpen: true,
  rightInspectorOpen: true,
  leftSidebarWidth: SIDEBAR_WIDTHS.left.defaultWidth,
  rightInspectorWidth: SIDEBAR_WIDTHS.right.defaultWidth,
  bufferBar: 'always',
  toolbar: undefined,
  locale: 'auto',
};

export function isBufferBarMode(value: unknown): value is BufferBarMode {
  return value === 'always' || value === 'auto' || value === 'never';
}

export function resolveBufferBarMode(preferences: Pick<ReaderPreferences, 'bufferBar'>): BufferBarMode {
  return preferences.bufferBar ?? 'always';
}

export function shouldShowBufferBar({ tabCount, deskOpen, focusMode, otherWindowCount, compactTouchUi, mode }: {
  tabCount: number;
  deskOpen: boolean;
  focusMode: boolean;
  otherWindowCount: number;
  compactTouchUi: boolean;
  mode: BufferBarMode;
}): boolean {
  if (tabCount === 0) return false;
  if (focusMode || deskOpen) return true;
  if (compactTouchUi) return tabCount >= 2;
  if (mode === 'never') return false;
  if (mode === 'auto') return tabCount >= 2 || otherWindowCount > 0;
  return true;
}

export const LAMP_DIM_RANGE = { min: 0.25, max: 0.7 } as const;

export const DEFAULT_AMBIENCE: ResolvedAmbience = {
  motion: 'system',
  delights: true,
  keepAwake: true,
  chapterCardDepth: 1,
  sectionProgress: true,
  lamp: { mode: 'off', dim: 0.45 },
  ruler: { enabled: false, lines: 1, tint: 'neutral' },
  warmth: { schedule: 'off', strength: 0.5, startMinutes: 19 * 60, endMinutes: 7 * 60 },
  paperTexture: false,
  fadingGloss: false,
  focusPreset: { lamp: true },
  marginMap: true,
  peek: { enabled: true, textReferences: true },
  rhythm: { endCard: true, eyeRest: 0 },
  tapZones: 'off',
  edgeDimmer: true,
  haptics: true,
  volumeKeys: 'off',
  paper: { marginNotes: 'auto', inferOutline: true, cleanCopy: true, quoteFormat: 'plain', meaningsInPdf: true, columnPaging: true },
};

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

function oneOf<T>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? value as T : fallback;
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

const MINUTES_PER_DAY = 24 * 60;

function sanitizeMinutes(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MINUTES_PER_DAY ? value : fallback;
}

/** Validates stored or imported ambience fields one by one, falling back to the defaults. */
export function sanitizeAmbience(raw: unknown): ResolvedAmbience | undefined {
  if (!isRecord(raw)) return undefined;
  const value = raw;
  const defaults = DEFAULT_AMBIENCE;
  const motion = oneOf(value.motion, ['system', 'reduced', 'full'] as const, defaults.motion);
  const depth = oneOf(value.chapterCardDepth, [0, 1, 2] as const, defaults.chapterCardDepth);
  const flag = (key: 'delights' | 'keepAwake' | 'sectionProgress' | 'paperTexture' | 'fadingGloss' | 'edgeDimmer' | 'haptics') =>
    booleanOr(value[key], defaults[key]);
  const lamp = isRecord(value.lamp) ? value.lamp : {};
  const ruler = isRecord(value.ruler) ? value.ruler : {};
  const warmth = isRecord(value.warmth) ? value.warmth : {};
  const preset = isRecord(value.focusPreset) ? value.focusPreset : {};
  const peek = isRecord(value.peek) ? value.peek : {};
  const rhythm = isRecord(value.rhythm) ? value.rhythm : {};
  const paper = isRecord(value.paper) ? value.paper : {};
  const tapModes = ['off', 'screen', 'page'] as const;
  return {
    motion,
    delights: flag('delights'),
    keepAwake: flag('keepAwake'),
    chapterCardDepth: depth,
    sectionProgress: flag('sectionProgress'),
    lamp: {
      mode: oneOf(lamp.mode, ['off', 'follow-scroll', 'follow-pointer'] as const, defaults.lamp.mode),
      dim: boundedNumber(lamp.dim, LAMP_DIM_RANGE.min, LAMP_DIM_RANGE.max, defaults.lamp.dim),
    },
    ruler: {
      enabled: booleanOr(ruler.enabled, defaults.ruler.enabled),
      lines: oneOf(ruler.lines, [1, 2, 3] as const, defaults.ruler.lines),
      tint: oneOf(ruler.tint, ['neutral', 'accent', 'amber'] as const, defaults.ruler.tint),
    },
    warmth: {
      schedule: oneOf(warmth.schedule, ['off', 'evening', 'always'] as const, defaults.warmth.schedule),
      strength: boundedNumber(warmth.strength, 0, 1, defaults.warmth.strength),
      startMinutes: sanitizeMinutes(warmth.startMinutes, defaults.warmth.startMinutes),
      endMinutes: sanitizeMinutes(warmth.endMinutes, defaults.warmth.endMinutes),
    },
    paperTexture: flag('paperTexture'),
    fadingGloss: flag('fadingGloss'),
    focusPreset: {
      lamp: booleanOr(preset.lamp, defaults.focusPreset.lamp),
    },
    marginMap: booleanOr(value.marginMap, defaults.marginMap),
    peek: {
      enabled: booleanOr(peek.enabled, defaults.peek.enabled),
      textReferences: booleanOr(peek.textReferences, defaults.peek.textReferences),
    },
    rhythm: {
      endCard: booleanOr(rhythm.endCard, defaults.rhythm.endCard),
      eyeRest: oneOf(rhythm.eyeRest, [0, 20, 30, 45] as const, defaults.rhythm.eyeRest),
    },
    tapZones: oneOf(value.tapZones, tapModes, defaults.tapZones),
    edgeDimmer: flag('edgeDimmer'),
    haptics: flag('haptics'),
    volumeKeys: oneOf(value.volumeKeys, tapModes, defaults.volumeKeys),
    paper: {
      marginNotes: oneOf(paper.marginNotes, ['auto', 'ticks', 'off'] as const, 'auto'),
      inferOutline: booleanOr(paper.inferOutline, defaults.paper.inferOutline),
      cleanCopy: booleanOr(paper.cleanCopy, defaults.paper.cleanCopy),
      quoteFormat: oneOf(paper.quoteFormat, ['plain', 'markdown'] as const, defaults.paper.quoteFormat),
      meaningsInPdf: booleanOr(paper.meaningsInPdf, true),
      columnPaging: booleanOr(paper.columnPaging, defaults.paper.columnPaging),
    },
  };
}

export function resolveAmbience(preferences: Pick<ReaderPreferences, 'ambience'>): ResolvedAmbience {
  return sanitizeAmbience(preferences.ambience) ?? DEFAULT_AMBIENCE;
}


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
  viewMode?: ViewMode;
  doublePageCover?: boolean;
  viewport?: ViewportAnchor;
  search: SearchState;
  history: NavigationHistory;
  runtime: OpenDocument | null;
  lastActiveAt: number;
}

export interface NavigationState {
  sequence: number;
  matchId: string | null;
  rect?: NormalizedRect;
  pulsePage?: number;
  instant?: boolean;
  restoreViewport?: boolean;
  /** Reading-line position to restore on the target page (a history step back to a recorded anchor). */
  anchorY?: number;
  /** The jump came from stepping through history, so it leaves no new "return" marker behind. */
  fromHistory?: boolean;
}

/** The departure reading position for history, kept only when it lies on the page being left. */
function departureAnchor(anchor: { page: number; y: number } | undefined, fromPage: number) {
  return anchor && anchor.page === fromPage && Number.isFinite(anchor.y) ? { y: anchor.y } : undefined;
}

export type WindowPreferencesPatch = Partial<Pick<
  ReaderPreferences, 'scale' | 'fitMode' | 'rotation' | 'viewMode' | 'doublePageCover'
>>;

export interface ViewportSnapshot {
  windowId: string;
  tabId: string;
  viewport: ViewportAnchor;
}

type WindowPreferences = Required<WindowPreferencesPatch>;

/** Phase 29 · a window tree rebuilt from a layout, a session or an Undo (`core/layouts/serialize.ts`). */
export interface RestoredWindows {
  tree: WindowNode;
  activeWindowId: string;
  nextWindowSeq: number;
}

export interface ReaderState extends SearchState {
  opened: OpenDocument | null;
  tabs: ReaderTab[];
  activeTabId: string | null;
  windowTree: WindowNode | null;
  activeWindowId: string | null;
  nextWindowSeq: number;
  deskOpen: boolean;
  history: NavigationHistory;
  preferences: ReaderPreferences;
  viewDefaults: WindowPreferences;
  preferencesReady: boolean;
  currentPage: number;
  effectiveScale: number;
  navigation: NavigationState;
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
    windowTree: null,
    activeWindowId: null,
    nextWindowSeq: 1,
    deskOpen: false,
    history: createHistory(1),
    preferences,
    viewDefaults: windowPreferences(preferences),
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
  | { type: 'restore-session'; documents: PdfDocumentMeta[]; activeDocumentId: string | null; deskOpen: boolean; windows?: RestoredWindows }
  | { type: 'show-windows'; documents: PdfDocumentMeta[]; windows: RestoredWindows; deskOpen: boolean }
  | { type: 'release-windows' }
  | { type: 'open-desk' }
  | { type: 'close-desk' }
  | { type: 'switch-tab'; tabId: string; runtime?: OpenDocument; target?: PageTarget }
  | { type: 'close-tab'; tabId: string }
  | { type: 'reorder-tab'; tabId: string; targetId: string }
  | { type: 'hydrate-tab'; tabId: string; runtime: OpenDocument }
  | { type: 'split-window'; direction: SplitDirection; windowId?: string }
  | { type: 'close-window'; windowId?: string }
  | { type: 'only-window'; windowId?: string }
  | { type: 'focus-window'; windowId: string }
  | { type: 'focus-window-direction'; direction: FocusDirection }
  | { type: 'cycle-window'; step?: 1 | -1 }
  | { type: 'resize-split'; splitId: string; ratio: number }
  | { type: 'equalize-splits' }
  | { type: 'window-visible'; windowId: string; page: number }
  | { type: 'window-scale'; windowId: string; scale: number }
  | { type: 'window-preferences'; windowId: string; patch: WindowPreferencesPatch }
  | { type: 'save-viewport-snapshot' }
  | { type: 'evict-runtime'; tabIds: string[] }
  | { type: 'doc-meta'; id: string; patch: Partial<PdfDocumentMeta> }
  | { type: 'outline'; instance: number; outline: OutlineItem[] }
  | { type: 'sync-documents'; documents: PdfDocumentMeta[] }
  | { type: 'cancel' }
  | { type: 'closed'; all?: boolean }
  | { type: 'error'; message: LocalizedMessage | null }
  | { type: 'go'; page: number; rect?: NormalizedRect; pulse?: boolean; instant?: boolean; skipHistory?: boolean; anchorY?: number; fromAnchor?: { page: number; y: number }; windowId?: string }
  | { type: 'history-step'; delta: -1 | 1; currentAnchor?: { page: number; y: number }; windowId?: string }
  | { type: 'visible'; page: number }
  | { type: 'scale'; scale: number }
  | { type: 'left-tab'; tab: LeftTab; exclusive?: boolean }
  | { type: 'right-tab'; tab: RightTab; open?: boolean; overlay?: boolean; exclusive?: boolean }
  | { type: 'query'; query: string }
  | { type: 'results'; query: string; instance: number; matches: IndexedMatch[]; error?: LocalizedMessage }
  | { type: 'match'; index: number; fromAnchor?: { page: number; y: number }; windowId?: string };

export function resolveNavigationWindow(state: ReaderState, requestedId?: string) {
  const requested = requestedId ? findLeaf(state.windowTree, requestedId) : undefined;
  const windowId = requested?.id ?? state.activeWindowId;
  const leaf = requested ?? (windowId ? findLeaf(state.windowTree, windowId) : undefined);
  const tabId = leaf?.tabId ?? state.activeTabId;
  return { windowId, tabId, leaf, tab: state.tabs.find((tab) => tab.tabId === tabId) };
}

export function clampPage(page: number, count: number) {
  return Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), Math.max(1, count)) : 1;
}

function resumeViewport(docMeta: PdfDocumentMeta): ViewportAnchor | undefined {
  const anchor = docMeta.lastAnchor;
  // On mixed-height PDFs the 38% reading line can sit more than one page away from the tallest visible page;
  // stale anchors are already cleared on page-only updates and sync merges, so any valid saved anchor is trusted.
  return isReadingAnchor(anchor, docMeta.numPages)
    ? { page: anchor.page, y: anchor.y, x: 0.5, resume: true } : undefined;
}

function createReaderTab(
  docMeta: PdfDocumentMeta, preferences: ReaderPreferences, currentPage: number, runtime: OpenDocument | null,
  resume = false,
): ReaderTab {
  const viewport = resume ? resumeViewport(docMeta) : undefined;
  return {
    ...(viewport ? { viewport } : {}),
    tabId: `tab-${docMeta.id}`,
    documentId: docMeta.id,
    docMeta,
    currentPage,
    effectiveScale: docMeta.scale ?? preferences.scale,
    fitMode: preferences.fitMode,
    rotation: preferences.rotation,
    viewMode: preferences.viewMode,
    doublePageCover: preferences.doublePageCover,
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

function windowPreferences(preferences: ReaderPreferences): WindowPreferences {
  const { fitMode, rotation, scale, viewMode, doublePageCover = false } = preferences;
  return { fitMode, rotation, scale, viewMode, doublePageCover };
}

function leafPreferences(leaf: WindowLeaf): WindowPreferences {
  const { effectiveScale: scale, fitMode, rotation, viewMode, doublePageCover } = leaf;
  return { scale, fitMode, rotation, viewMode, doublePageCover };
}

function saveWindowView(tab: ReaderTab, leaf: WindowLeaf): ReaderTab {
  const { currentPage, effectiveScale, fitMode, rotation, viewMode, doublePageCover, viewport, history } = leaf;
  return { ...tab, currentPage, effectiveScale, fitMode, rotation, viewMode, doublePageCover, viewport, history };
}

function replaceTab(tabs: ReaderTab[], tabId: string, update: (tab: ReaderTab) => ReaderTab): ReaderTab[] {
  return tabs.map((tab) => tab.tabId === tabId ? update(tab) : tab);
}

function mirrorActiveWindow(state: ReaderState): ReaderState {
  const leaf = findLeaf(state.windowTree, state.activeWindowId ?? '');
  const tab = leaf && state.tabs.find(({ tabId }) => tabId === leaf.tabId);
  if (!leaf || !tab) return state;
  const view = leafPreferences(leaf);
  const preferences = Object.keys(view).some((key) => {
    const field = key as keyof WindowPreferences;
    return view[field] !== state.preferences[field];
  }) ? { ...state.preferences, ...view } : state.preferences;
  return {
    ...state, ...tab.search, preferences, activeTabId: tab.tabId, opened: tab.runtime,
    currentPage: leaf.currentPage, effectiveScale: leaf.effectiveScale, history: leaf.history, navigation: leaf.navigation,
  };
}

function updateWindow(state: ReaderState, windowId: string | null, update: (leaf: WindowLeaf) => WindowLeaf): ReaderState {
  if (!state.windowTree || !windowId) return state;
  const leaf = findLeaf(state.windowTree, windowId);
  if (!leaf) return state;
  const next = update(leaf);
  if (next === leaf) return state;
  const windowTree = updateLeaf(state.windowTree, windowId, () => next);
  if (windowId !== state.activeWindowId) return { ...state, windowTree };
  const tabs = replaceTab(state.tabs, leaf.tabId, (tab) => saveWindowView(tab, next));
  return mirrorActiveWindow({ ...state, tabs, windowTree });
}

function focusLeaf(state: ReaderState, restored: WindowLeaf, hold = false): ReaderState {
  // The reader chose this pane, so it no longer waits for another one.
  const leaf = restored.waiting && !hold ? { ...restored, waiting: undefined } : restored;
  // A newly mounted viewer needs the reading position. An already mounted pane keeps its scroll.
  const next = leaf.viewport && !leaf.navigation.restoreViewport ? {
    ...leaf,
    navigation: { sequence: leaf.navigation.sequence, matchId: null, instant: true, restoreViewport: true },
  } : leaf;
  const windowTree = next !== restored && state.windowTree
    ? updateLeaf(state.windowTree, leaf.id, () => next) : state.windowTree;
  const tabs = replaceTab(state.tabs, leaf.tabId, (tab) => ({
    ...saveWindowView(tab, next), lastActiveAt: Date.now(),
  }));
  return mirrorActiveWindow({ ...state, windowTree, tabs, activeWindowId: leaf.id });
}

function activateTab(
  state: ReaderState, tabs: ReaderTab[], tab: ReaderTab, target?: PageTarget, refresh = false,
): ReaderState {
  const active = findLeaf(state.windowTree, state.activeWindowId ?? '');
  const next = { ...state, tabs, loading: null, error: null };
  if (active?.tabId === tab.tabId && !target && !refresh) return mirrorActiveWindow(next);

  const currentPage = clampPage(target?.page ?? tab.viewport?.page ?? tab.currentPage, tab.docMeta.numPages);
  const id = active?.id ?? `window-${state.nextWindowSeq}`;
  const sequence = state.navigation.sequence + 1;
  const leaf = createLeaf(id, {
    ...tab, currentPage,
    viewport: target ? undefined : tab.viewport,
    history: target ? pushHistory(tab.history, tab.currentPage, currentPage, target.rect) : tab.history,
  }, state.preferences, sequence);
  if (target) {
    leaf.navigation = { sequence, matchId: null, ...(target.rect && { rect: target.rect }), restoreViewport: false };
  }
  const windowTree = state.windowTree ? updateLeaf(state.windowTree, id, () => leaf) : leaf;
  return focusLeaf({ ...next, windowTree, nextWindowSeq: active ? state.nextWindowSeq : state.nextWindowSeq + 1 }, leaf);
}

function showWindows(state: ReaderState, tabs: ReaderTab[], { tree, activeWindowId, nextWindowSeq }: RestoredWindows) {
  return focusLeaf({ ...state, tabs, windowTree: tree, nextWindowSeq, loading: null, error: null },
    findLeaf(tree, activeWindowId)!, true);
}

function resetDocuments(state: ReaderState): ReaderState {
  return {
    ...state, ...emptySearch, tabs: [], activeTabId: null, activeWindowId: null, windowTree: null,
    deskOpen: false, opened: null, history: createHistory(1), currentPage: 1, loading: null, error: null,
  };
}

function resumeDesk(state: ReaderState): ReaderState {
  if (!state.deskOpen) return state;
  return updateWindow({ ...state, deskOpen: false }, state.activeWindowId, (leaf) => leaf.viewport ? {
    ...leaf,
    navigation: { sequence: leaf.navigation.sequence + 1, matchId: null, instant: true, restoreViewport: true },
  } : leaf);
}

function applyWindowPreferences(leaf: WindowLeaf, patch: WindowPreferencesPatch): WindowLeaf {
  const {
    scale: effectiveScale = leaf.effectiveScale, fitMode = leaf.fitMode, rotation = leaf.rotation,
    viewMode = leaf.viewMode, doublePageCover = leaf.doublePageCover,
  } = patch;
  return effectiveScale === leaf.effectiveScale && fitMode === leaf.fitMode && rotation === leaf.rotation
    && viewMode === leaf.viewMode && doublePageCover === leaf.doublePageCover
    ? leaf : { ...leaf, effectiveScale, fitMode, rotation, viewMode, doublePageCover };
}

function navigate(state: ReaderState, windowId: string | null, page: number, history: NavigationHistory, navigation: NavigationState): ReaderState {
  if (!windowId) return { ...state, currentPage: page, history, navigation };
  return updateWindow(state, windowId, (leaf) => ({
    ...leaf, currentPage: page, history, navigation, viewport: undefined,
  }));
}

function updateSearch(state: ReaderState, patch: Partial<SearchState>): ReaderState {
  const updated = { ...state, ...patch };
  const search = snapshotSearch(updated);
  const tabs = state.activeTabId
    ? replaceTab(state.tabs, state.activeTabId, (tab) => ({ ...tab, search })) : state.tabs;
  return { ...updated, tabs };
}

function refreshInferredOutline(runtime: OpenDocument, enabled: boolean): OpenDocument {
  if (runtime.outline.some(({ source }) => source !== 'inferred')) return runtime;
  const outline = enabled ? storedInferredOutline(runtime.docMeta.inferredOutline) ?? [] : [];
  return !outline.length && !runtime.outline.length ? runtime : { ...runtime, outline };
}

export function readerReducer(state: ReaderState, action: Action & { snapshots?: ViewportSnapshot[] }): ReaderState {
  const beforeSnapshots = state;
  for (const { windowId, tabId, viewport } of action.snapshots ?? []) {
    const tree = state.windowTree;
    const leaf = findLeaf(tree, windowId);
    if (!tree || !leaf || leaf.tabId !== tabId) continue;
    const next = leaf.viewport === viewport && leaf.currentPage === viewport.page
      ? leaf : { ...leaf, currentPage: viewport.page, viewport };
    if (next === leaf && state.tabs.find((tab) => tab.tabId === tabId)?.viewport === viewport) continue;
    state = {
      ...state,
      tabs: replaceTab(state.tabs, tabId, (tab) => saveWindowView(tab, next)),
      windowTree: updateLeaf(tree, windowId, () => next),
    };
  }
  if (state !== beforeSnapshots) state = mirrorActiveWindow(state);
  switch (action.type) {
    case 'hydrate':
    case 'preferences': {
      const patch = (action.type === 'hydrate' ? action.preferences : action.patch) ?? {};
      const preferences = { ...state.preferences, ...synchronizeDarkPaperPreferences(patch) };
      if ('toolbar' in patch) {
        const toolbar = sanitizeToolbarPreferences(patch.toolbar);
        // Valid layouts retain identity across hydration, so merely reading one doesn't schedule a write.
        if (!toolbar || toolbar.items.length !== patch.toolbar?.items.length) preferences.toolbar = toolbar;
      }
      preferences.leftSidebarWidth = clampSidebarWidth('left', preferences.leftSidebarWidth);
      preferences.rightInspectorWidth = clampSidebarWidth('right', preferences.rightInspectorWidth);
      preferences.zoomStepPercent = clampZoomStepPercent(preferences.zoomStepPercent);
      const infer = resolveAmbience(preferences).paper.inferOutline;
      const outlinePreferenceChanged = infer !== resolveAmbience(state.preferences).paper.inferOutline;
      const tabs = outlinePreferenceChanged ? state.tabs.map((tab) => {
        if (!tab.runtime) return tab;
        const runtime = refreshInferredOutline(tab.runtime, infer);
        return runtime === tab.runtime ? tab : { ...tab, runtime };
      }) : state.tabs;
      const nextState = {
        ...state,
        preferences, tabs,
        viewDefaults: windowPreferences({ ...state.preferences, ...state.viewDefaults, ...patch }),
        preferencesReady: action.type === 'hydrate' || state.preferencesReady,
        ...(action.type === 'preferences' && patch.rightInspectorOpen === false ? { inspectorOverlay: false } : {}),
      };
      if (action.type === 'hydrate' && action.preserveTabView) return mirrorActiveWindow(nextState);
      return updateWindow(outlinePreferenceChanged ? mirrorActiveWindow(nextState) : nextState,
        state.activeWindowId, (leaf) => applyWindowPreferences(leaf, windowPreferences(preferences)));
    }
    case 'opening':
      return { ...state, loading: action.name, error: null };
    case 'open-desk':
      return { ...state, deskOpen: true };
    case 'close-desk':
      return resumeDesk(state);
    case 'save-viewport-snapshot':
      return state;
    case 'restore-session': {
      if (state.tabs.length || state.loading) return state;
      const tabs = action.documents.map((docMeta) => createReaderTab(
        docMeta, state.preferences, clampPage(docMeta.lastPage, docMeta.numPages), null, true,
      ));
      if (action.windows) return showWindows({ ...state, deskOpen: action.deskOpen }, tabs, action.windows);
      const active = tabs.find((tab) => tab.documentId === action.activeDocumentId) ?? tabs[0];
      return active ? activateTab({ ...state, deskOpen: action.deskOpen }, tabs, active) : state;
    }
    case 'show-windows': {
      const open = new Set(state.tabs.map(({ documentId }) => documentId));
      const added = action.documents.filter(({ id }) => !open.has(id)).map((docMeta) => createReaderTab(
        docMeta, state.preferences, clampPage(docMeta.lastPage, docMeta.numPages), null, true,
      ));
      return showWindows({ ...state, deskOpen: action.deskOpen }, [...state.tabs, ...added], action.windows);
    }
    case 'release-windows': {
      if (!state.windowTree) return state;
      const held = listLeaves(state.windowTree).filter(({ waiting }) => waiting);
      return held.length ? { ...state, windowTree: held.reduce(
        (tree, { id }) => updateLeaf(tree, id, (leaf) => ({ ...leaf, waiting: undefined })), state.windowTree) } : state;
    }
    case 'opened': {
      const { docMeta } = action.document;
      const existing = state.tabs.find((tab) => tab.documentId === docMeta.id);
      const tab = existing
        ? { ...existing, docMeta, runtime: action.document, search: emptySearch }
        : createReaderTab(docMeta, state.preferences, clampPage(action.target?.page ?? docMeta.lastPage, docMeta.numPages),
          action.document, !action.target);
      const tabs = existing
        ? replaceTab(state.tabs, existing.tabId, () => tab)
        : [...state.tabs, tab];
      return activateTab({ ...state, deskOpen: false }, tabs, tab, action.target, Boolean(existing));
    }
    case 'switch-tab': {
      const tab = state.tabs.find((item) => item.tabId === action.tabId);
      if (!tab) return state;
      const hydrated = action.runtime ? { ...tab, runtime: action.runtime, docMeta: action.runtime.docMeta } : tab;
      const tabs = action.runtime ? replaceTab(state.tabs, tab.tabId, () => hydrated) : state.tabs;
      const next = activateTab({ ...state, deskOpen: false }, tabs, hydrated, action.target);
      return state.deskOpen && state.activeTabId === tab.tabId && !action.target
        ? resumeDesk({ ...next, deskOpen: true }) : next;
    }
    case 'hydrate-tab': {
      const tab = state.tabs.find((item) => item.tabId === action.tabId);
      if (!tab || tab.runtime) return state;
      const tabs = replaceTab(state.tabs, tab.tabId, (item) => ({ ...item, runtime: { ...action.runtime, docMeta: item.docMeta } }));
      return mirrorActiveWindow({ ...state, tabs });
    }
    case 'reorder-tab': {
      const from = state.tabs.findIndex(({ tabId }) => tabId === action.tabId);
      const to = state.tabs.findIndex(({ tabId }) => tabId === action.targetId);
      if (from < 0 || to < 0 || from === to) return state;
      const tabs = state.tabs.slice();
      const [moved] = tabs.splice(from, 1);
      tabs.splice(to, 0, moved);
      return { ...state, tabs };
    }
    case 'close-tab': {
      const index = state.tabs.findIndex((tab) => tab.tabId === action.tabId);
      if (index < 0) return state;
      const tabs = state.tabs.filter((tab) => tab.tabId !== action.tabId);
      if (!tabs.length) return resetDocuments(state);
      if (!state.windowTree) return { ...state, tabs };
      const fallback = tabs[Math.min(index, tabs.length - 1)];
      const sequence = Math.max(...listLeaves(state.windowTree).map((leaf) => leaf.navigation.sequence)) + 1;
      const windowTree = replaceClosedTabInTree(state.windowTree, action.tabId, fallback, sequence);
      const active = findLeaf(windowTree, state.activeWindowId ?? '');
      const next = { ...state, tabs, windowTree };
      return active && state.activeTabId === action.tabId
        ? focusLeaf({ ...next, loading: null, error: null }, active) : next;
    }
    case 'split-window': {
      if (!state.windowTree || !state.activeWindowId) return state;
      const seq = state.nextWindowSeq;
      const { tree, createdId } = splitWindow(
        state.windowTree, action.windowId ?? state.activeWindowId, action.direction,
        `window-${seq}`, `split-${seq}`, state.navigation.sequence + 1,
      );
      if (!createdId) return state;
      return focusLeaf({ ...state, windowTree: tree, nextWindowSeq: seq + 1 }, findLeaf(tree, createdId)!);
    }
    case 'close-window': {
      if (!state.windowTree || !state.activeWindowId) return state;
      const target = action.windowId ?? state.activeWindowId;
      const { tree, nextActiveId, closed } = closeWindow(state.windowTree, target);
      if (!closed) return state;
      const next = { ...state, windowTree: tree };
      return target === state.activeWindowId ? focusLeaf(next, findLeaf(tree, nextActiveId)!) : next;
    }
    case 'only-window': {
      if (!state.windowTree || !state.activeWindowId) return state;
      const tree = onlyWindow(state.windowTree, action.windowId ?? state.activeWindowId);
      if (tree === state.windowTree || tree.kind !== 'leaf') return state;
      const next = { ...state, windowTree: tree };
      return tree.id === state.activeWindowId ? next : focusLeaf(next, tree);
    }
    case 'focus-window': {
      if (action.windowId === state.activeWindowId) return state;
      const leaf = findLeaf(state.windowTree, action.windowId);
      return leaf ? focusLeaf(state, leaf) : state;
    }
    case 'focus-window-direction':
    case 'cycle-window': {
      if (!state.windowTree || !state.activeWindowId) return state;
      const windowId = action.type === 'focus-window-direction'
        ? findDirectionalNeighbor(state.windowTree, state.activeWindowId, action.direction)
        : cycleWindow(state.windowTree, state.activeWindowId, action.step ?? 1);
      return windowId ? readerReducer(state, { type: 'focus-window', windowId }) : state;
    }
    case 'resize-split':
    case 'equalize-splits': {
      if (!state.windowTree) return state;
      const windowTree = action.type === 'resize-split'
        ? resizeSplit(state.windowTree, action.splitId, action.ratio) : equalizeSplits(state.windowTree);
      return windowTree === state.windowTree ? state : { ...state, windowTree };
    }
    case 'window-visible':
    case 'visible': {
      const windowId = action.type === 'window-visible' ? action.windowId : state.activeWindowId;
      if (!windowId) return action.type === 'visible' ? { ...state, currentPage: action.page } : state;
      return updateWindow(state, windowId, (leaf) =>
        leaf.currentPage === action.page ? leaf : { ...leaf, currentPage: action.page });
    }
    case 'window-scale':
    case 'scale': {
      const windowId = action.type === 'window-scale' ? action.windowId : state.activeWindowId;
      if (!windowId) return action.type === 'scale' ? { ...state, effectiveScale: action.scale } : state;
      return updateWindow(state, windowId, (leaf) =>
        leaf.effectiveScale === action.scale ? leaf : { ...leaf, effectiveScale: action.scale });
    }
    case 'window-preferences':
      return updateWindow(state, action.windowId, (leaf) => applyWindowPreferences(leaf, action.patch));
    case 'evict-runtime': {
      if (!action.tabIds.length) return state;
      const evicted = new Set(action.tabIds);
      const visible = new Set(listLeaves(state.windowTree).map((leaf) => leaf.tabId));
      return {
        ...state,
        tabs: state.tabs.map((tab) => (evicted.has(tab.tabId) && !visible.has(tab.tabId)
          ? { ...tab, runtime: null } : tab)),
      };
    }
    case 'outline': {
      if (action.outline.length && !resolveAmbience(state.preferences).paper.inferOutline) return state;
      const tabs = state.tabs.map((tab) => tab.runtime?.instance === action.instance && (!action.outline.length || !tab.runtime.docMeta.inferredOutline?.hidden)
        ? { ...tab, runtime: { ...tab.runtime, outline: action.outline } } : tab);
      return mirrorActiveWindow({ ...state, tabs });
    }
    case 'doc-meta': {
      const tabs = state.tabs.map((tab) => {
        if (tab.documentId !== action.id) return tab;
        const docMeta = applyMetaPatch(tab.docMeta, action.patch);
        // Patch the displayed copy rather than replacing it: it may hold back synced fields while the page is shown.
        const runtime = tab.runtime && { ...tab.runtime, docMeta: applyMetaPatch(tab.runtime.docMeta, action.patch) };
        return {
          ...tab, docMeta,
          runtime: runtime && Object.hasOwn(action.patch, 'inferredOutline')
            ? refreshInferredOutline(runtime, resolveAmbience(state.preferences).paper.inferOutline) : runtime,
        };
      });
      return mirrorActiveWindow({ ...state, tabs });
    }
    case 'sync-documents': {
      const documents = new Map(action.documents.map((doc) => [doc.id, doc]));
      const visible = new Set(listLeaves(state.windowTree).map((leaf) => leaf.tabId));
      const tabs = state.tabs.map((tab) => {
        const docMeta = documents.get(tab.documentId);
        if (!docMeta) return tab;
        const displayed = visible.has(tab.tabId);
        const runtime = tab.runtime;
        return {
          ...tab,
          docMeta,
          currentPage: displayed || tab.viewport ? tab.currentPage : docMeta.lastPage,
          runtime: runtime ? refreshInferredOutline({
            ...runtime,
            docMeta: displayed ? { ...docMeta, pdfAnnotationsSuppressed: runtime.docMeta.pdfAnnotationsSuppressed } : docMeta,
          }, resolveAmbience(state.preferences).paper.inferOutline) : null,
        };
      });
      return mirrorActiveWindow({ ...state, tabs });
    }
    case 'cancel':
      return { ...state, loading: null };
    case 'closed':
      return action.all || !state.activeTabId
        ? resetDocuments(state) : readerReducer(state, { type: 'close-tab', tabId: state.activeTabId });
    case 'error':
      return { ...state, error: action.message, loading: null };
    case 'go': {
      const { windowId, leaf, tab } = resolveNavigationWindow(state, action.windowId);
      const nextPage = clampPage(action.page, tab?.docMeta.numPages ?? state.opened?.docMeta.numPages ?? 1);
      const { currentPage, history, navigation } = leaf ?? state;
      const fromAnchor = departureAnchor(action.fromAnchor, currentPage);
      return navigate(state, windowId, nextPage, action.skipHistory ? history : pushHistory(history, currentPage, nextPage, action.rect, fromAnchor), {
        sequence: navigation.sequence + 1,
        matchId: null,
        ...(action.rect && { rect: action.rect }),
        ...(action.anchorY !== undefined && { anchorY: action.anchorY }),
        ...(action.pulse && { pulsePage: nextPage }),
        ...(action.instant && { instant: action.instant }),
      });
    }
    case 'history-step': {
      const { windowId, leaf, tab } = resolveNavigationWindow(state, action.windowId);
      const { history, navigation } = leaf ?? state;
      const stepped = stepHistory(history, action.delta, action.currentAnchor);
      if (!stepped) return state;
      const nextPage = clampPage(stepped.entry.page, tab?.docMeta.numPages ?? state.opened?.docMeta.numPages ?? 1);
      const anchorY = stepped.entry.anchor?.y;
      return navigate(state, windowId, nextPage, stepped.history, {
        sequence: navigation.sequence + 1,
        matchId: null,
        fromHistory: true,
        // A recorded reading-line anchor is more precise than the entry's target rectangle.
        ...(anchorY !== undefined ? { anchorY } : stepped.entry.rect && { rect: stepped.entry.rect }),
      });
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
      return updateSearch(state, { ...emptySearch, searchQuery: action.query, isSearching: Boolean(action.query.trim()) });
    case 'results':
      if (action.query !== state.searchQuery || action.instance !== state.opened?.instance) return state;
      return updateSearch(state, { isSearching: false, searchMatches: action.matches, searchError: action.error ?? null });
    case 'match': {
      const { windowId, tabId, leaf, tab } = resolveNavigationWindow(state, action.windowId);
      const match = (tab?.search.searchMatches ?? state.searchMatches)[action.index];
      if (!match) return state;
      const { currentPage, history, navigation } = leaf ?? state;
      const patch = { activeMatchIndex: action.index };
      const updated = tab && tabId !== state.activeTabId
        ? { ...state, tabs: replaceTab(state.tabs, tab.tabId, (tab) => ({ ...tab, search: { ...tab.search, ...patch } })) }
        : updateSearch(state, patch);
      return navigate(
        updated, windowId, match.pageNumber,
        pushHistory(history, currentPage, match.pageNumber, undefined, departureAnchor(action.fromAnchor, currentPage)),
        { sequence: navigation.sequence + 1, matchId: match.id },
      );
    }
  }
}

export type DocumentMetaPatch = {
  [K in 'citation' | 'glossary' | 'level' | 'pinned' | 'pinnedAt' | 'collections' | 'collectionsUpdatedAt' | 'keepCached' | 'finishedAt']?:
    PdfDocumentMeta[K] | null;
};

export function applyMetaPatch(meta: PdfDocumentMeta, patch: Partial<PdfDocumentMeta>): PdfDocumentMeta {
  const result = { ...meta, ...patch };
  for (const key of Object.keys(patch) as (keyof PdfDocumentMeta)[]) {
    if (result[key] === undefined) delete result[key];
  }
  return result;
}
