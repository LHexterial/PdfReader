import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, DragEvent, FormEvent } from 'react';
import { ArrowLeft, FileDown, FileText, LoaderCircle, RefreshCw, TriangleAlert, Upload, X } from 'lucide-react';
import { annotationToolLabels } from './components/annotations/AnnotationTools';
import { DocumentTabs } from './components/layout/DocumentTabs';
import { SidebarResizeHandle } from './components/layout/SidebarResizeHandle';
import { ToastHost } from './components/layout/ToastHost';
import { TopBar } from './components/layout/TopBar';
import { WelcomeScreen } from './components/layout/WelcomeScreen';
import { IconButton } from './components/layout/controls';
import { SplitWorkspace } from './components/viewer/SplitWorkspace';
import { isPdfFile } from './core/pdf/document';
import { normalizeRotation, stepScale } from './core/pdf/zoom';
import { syncStorage, translationStorage } from './core/storage/db';
import { formatLocalizedMessage, useI18n } from './i18n';
import { consumeLaunchQueue, registerServiceWorker } from './platform/pwa';
import type { ServiceWorkerUpdateHandle } from './platform/pwa';
import { getRenderBudget, isMobileViewport, isNarrowReaderViewport, subscribeRuntimeViewport } from './platform/runtime';
import { clampSidebarWidth, resolveAmbience } from './store/readerState';
import { useReadingPace, useReadingPaceTracker } from './store/readingPace';
import { flattenSections, sectionEntryAt } from './core/pdf/outlineSections';
import { estimateRemainingSeconds } from './core/reading/pace';
import { createReadingWakeLock } from './platform/wakeLock';
import { clearPendingVocabBump } from './utils/flyTo';
import { prefersReducedMotion, setMotionPreference, subscribeReducedMotion } from './utils/motion';
import { subscribeScrollActivity } from './components/viewer/scrollActivity';
import { INACTIVE_PANE_DIM_FACTOR } from './components/viewer/lampTarget';
import { WARMTH_TICK_MS, warmthAt } from './core/ambience/warmth';
import {
  effectiveLampMode, lastLampMode, rememberLampMode, setLampOverride, useAmbienceRuntime,
} from './store/ambienceRuntime';
import { AnnotationProvider, useAnnotationActions, useAnnotationStore } from './store/useAnnotationStore';
import { BookmarkProvider, useBookmarkActions } from './store/useBookmarkStore';
import { HistoryProvider, useHistoryActions } from './store/useHistoryStore';
import { ReaderProvider, shallowEqual, useReaderActions, useReaderSelector } from './store/useReaderStore';
import { TranslationProvider, useTranslationActions, useTranslationState } from './store/useTranslationStore';
import { VocabProvider, useVocabActions } from './store/useVocabStore';
import { countLeaves } from './store/windowTree';
import type { Rotation, SyncSettings } from './types';
import { getActiveReader, getSelectionReader } from './utils/readerDom';
import { pdfSelectionSignature, readPdfSelection } from './utils/selection';
import { getReaderShortcut, isWindowChordModifier } from './utils/shortcuts';

const themeColors = { light: '#f4f3ef', sepia: '#eae2d0', dark: '#141517' };

const LeftSidebar = lazy(() => import('./components/layout/LeftSidebar')
  .then(({ LeftSidebar }) => ({ default: LeftSidebar })));
const RightInspector = lazy(() => import('./components/layout/RightInspector')
  .then(({ RightInspector }) => ({ default: RightInspector })));
const SelectionPopover = lazy(() => import('./components/translation/SelectionPopover')
  .then(({ SelectionPopover }) => ({ default: SelectionPopover })));
const AnnotationPopover = lazy(() => import('./components/annotations/AnnotationPopover')
  .then(({ AnnotationPopover }) => ({ default: AnnotationPopover })));
const FocusSearchBar = lazy(() => import('./components/layout/FocusSearchBar')
  .then(({ FocusSearchBar }) => ({ default: FocusSearchBar })));
const MobileBottomBar = lazy(() => import('./components/layout/MobileBottomBar')
  .then(({ MobileBottomBar }) => ({ default: MobileBottomBar })));
const ShortcutsModal = lazy(() => import('./components/layout/ShortcutsModal')
  .then(({ ShortcutsModal }) => ({ default: ShortcutsModal })));
const WorkspaceBackupModal = lazy(() => import('./components/layout/WorkspaceBackupModal')
  .then(({ WorkspaceBackupModal }) => ({ default: WorkspaceBackupModal })));
const AmbienceSettingsPanel = lazy(() => import('./components/layout/AmbienceSettingsPanel')
  .then(({ AmbienceSettingsPanel }) => ({ default: AmbienceSettingsPanel })));
const TranslationSettingsModal = lazy(() => import('./components/translation/TranslationSettingsModal')
  .then(({ TranslationSettingsModal }) => ({ default: TranslationSettingsModal })));

interface PanelFocusRequest {
  id: 'reader-search-query' | 'focus-search-query' | 'manual-translation';
  instance: number;
}

function FocusPanelInput({ request, onHandled }: {
  request: PanelFocusRequest; onHandled?: (request: PanelFocusRequest) => void;
}) {
  useLayoutEffect(() => {
    const focus = () => {
      const input = document.getElementById(request.id);
      input?.focus({ preventScroll: true });
      if (input instanceof HTMLInputElement) input.select();
      onHandled?.(request);
    };
    if (request.id === 'focus-search-query') {
      focus();
      return;
    }
    // The sidebar tab update can commit after the focus request.
    const frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [request, onHandled]);
  return null;
}

export default function App() {
  return <ReaderProvider><HistoryProvider><TranslationProvider><AnnotationProvider><BookmarkProvider><VocabProvider>
    <Workspace />
  </VocabProvider></BookmarkProvider></AnnotationProvider></TranslationProvider></HistoryProvider></ReaderProvider>;
}

/** Section ticks become noise beyond this many chapters. */
const MAX_PROGRESS_TICKS = 60;

function ChromeProgressBar() {
  const { t } = useI18n();
  const { currentPage, numPages, documentId, activeWindowId, outline, sectionProgress } = useReaderSelector(({ state }) => ({
    currentPage: state.currentPage, numPages: state.opened?.docMeta.numPages ?? 0, documentId: state.opened?.docMeta.id,
    activeWindowId: state.activeWindowId,
    outline: state.opened?.outline, sectionProgress: resolveAmbience(state.preferences).sectionProgress,
  }), shallowEqual);
  useReadingPaceTracker(documentId, currentPage, true, activeWindowId);
  const pace = useReadingPace();
  const sections = useMemo(() => sectionProgress && outline ? flattenSections(outline, numPages, 0) : [],
    [sectionProgress, outline, numPages]);
  const progress = Math.min(1, Math.max(0, currentPage / Math.max(1, numPages)));
  const sectionEntry = sectionEntryAt(sections, currentPage);
  const section = sectionEntry?.section;
  const sectionIndex = sectionEntry ? sectionEntry.index + 1 : 0;
  const ratio = (page: number) => (page - 1) / Math.max(1, numPages);
  const remaining = section ? estimateRemainingSeconds(pace, currentPage, section) : undefined;
  const roundedMinutes = remaining === undefined ? undefined : Math.round(remaining / 60);
  const hint = section && (roundedMinutes === undefined
    ? t('progress.chapterPosition', { index: sectionIndex, title: section.title })
    : roundedMinutes < 1
      ? t('progress.chapterAlmostDone', { index: sectionIndex, title: section.title })
      : t('progress.chapterMinutesLeft', { index: sectionIndex, title: section.title, minutes: roundedMinutes }));
  return <>
    <div className="chrome-progress" aria-hidden="true">
      {section && <i className="chrome-progress-section" style={{
        left: `${ratio(section.pageNumber) * 100}%`,
        width: `${(section.endPage - section.pageNumber + 1) / Math.max(1, numPages) * 100}%`,
      }} />}
      <span style={{ transform: `scaleX(${progress})` }} />
      {sections.length > 1 && sections.length <= MAX_PROGRESS_TICKS && sections.slice(1).map(({ id, pageNumber }) =>
        <b key={id} className="chrome-progress-tick" style={{ left: `${ratio(pageNumber) * 100}%` }} />)}
    </div>
    {hint && <div className="chrome-progress-hit" role="group" tabIndex={0} aria-label={hint} title={hint}>
      <span className="chrome-progress-tooltip" aria-hidden="true">{hint}</span>
    </div>}
  </>;
}

function Workspace() {
  const {
    openFiles, goToPage, goBack, goForward, switchTab, setLeftTab, setRightTab, setPreferences,
    cancel, dismissError, submitPassword, getReaderState,
    updateOpenedDocMeta, reloadFromStorage, getOpenedDocument, flushProgress, changeQuery, splitWindow,
    focusWindowDirection, cycleWindow, closeWindow, onlyWindow, equalizeSplits,
  } = useReaderActions();
  const {
    opened, preferences, preferencesReady, loading, error, activeTabId, activeWindowId, deskOpen, windowCount,
    effectiveScale, inspectorOverlay, canGoBack, passwordPrompt, storageStatus,
  } = useReaderSelector(({ state, canGoBack, passwordPrompt, storageStatus }) => ({
    opened: state.opened, preferences: state.preferences, preferencesReady: state.preferencesReady,
    loading: state.loading, error: state.error, activeTabId: state.activeTabId, activeWindowId: state.activeWindowId,
    deskOpen: state.deskOpen, windowCount: countLeaves(state.windowTree), effectiveScale: state.effectiveScale,
    inspectorOverlay: state.inspectorOverlay, canGoBack, passwordPrompt, storageStatus,
  }), shallowEqual);
  const tabs = useReaderSelector(({ state }) => state.tabs, (a, b) => a === b || (
    a.length === b.length && a.every(({ tabId, documentId }, index) => (
      tabId === b[index].tabId && documentId === b[index].documentId
    ))
  ));
  const { locale, t } = useI18n();
  const hasWorkspace = Boolean(opened) || windowCount > 1;
  const readerOpen = hasWorkspace && !deskOpen;
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const narrow = useSyncExternalStore(subscribeRuntimeViewport, isNarrowReaderViewport);
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const mobileReader = mobile && readerOpen;
  const [immersiveChrome, setImmersiveChrome] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const preFocusPanels = useRef<Pick<typeof preferences, 'leftSidebarOpen' | 'rightInspectorOpen'> | null>(null);
  const focused = readerOpen && focusMode;
  const [focusSearch, setFocusSearch] = useState<PanelFocusRequest | null>(null);
  const [panelFocus, setPanelFocus] = useState<PanelFocusRequest | null>(null);
  const focusSearchOpen = focused && !!opened && focusSearch?.instance === opened.instance;
  const immersive = mobileReader && immersiveChrome && !focused;
  const panels = (focused && preFocusPanels.current) || preferences;
  const resizable = readerOpen && !focused && !narrow;
  const leftWidth = clampSidebarWidth('left', preferences.leftSidebarWidth);
  const rightWidth = clampSidebarWidth('right', preferences.rightInspectorWidth);
  const leftResizeHandle = useMemo(() => resizable && <SidebarResizeHandle side="left" width={leftWidth}
    onResize={(leftSidebarWidth) => setPreferences({ leftSidebarWidth })} />, [resizable, leftWidth, setPreferences]);
  const rightResizeHandle = useMemo(() => resizable && <SidebarResizeHandle side="right" width={rightWidth}
    onResize={(rightInspectorWidth) => setPreferences({ rightInspectorWidth })} />, [resizable, rightWidth, setPreferences]);
  const workspaceStyle = {
    ...(resizable && panels.leftSidebarOpen ? { '--left-width': `${leftWidth}px` } : {}),
    ...(resizable && panels.rightInspectorOpen ? { '--right-width': `${rightWidth}px` } : {}),
  } as CSSProperties;
  const showTabs = tabs.length >= 2 || (tabs.length > 0 && (deskOpen || focused))
    || (readerOpen && !compactTouchUi && windowCount > 1);
  const appName = t('app.name');
  const browserTitle = readerOpen && opened ? t('app.documentTitle', { name: opened.docMeta.name }) : appName;
  useLayoutEffect(() => {
    document.title = browserTitle;
    return () => { document.title = appName; };
  }, [appName, browserTitle]);
  useLayoutEffect(() => {
    if (!focusSearchOpen && focusSearch) setFocusSearch(null);
  }, [focusSearch, focusSearchOpen]);
  const clearPanelFocus = useCallback((request: PanelFocusRequest) => {
    setPanelFocus((current) => current === request ? null : current);
  }, []);
  useLayoutEffect(() => {
    setPanelFocus((request) => {
      if (!request || !readerOpen || focused || request.instance !== opened?.instance) return null;
      const panelOpen = request.id === 'reader-search-query' ? panels.leftSidebarOpen : panels.rightInspectorOpen;
      return panelOpen ? request : null;
    });
  }, [readerOpen, focused, opened?.instance, panels.leftSidebarOpen, panels.rightInspectorOpen]);
  useEffect(() => {
    if (!mobileReader) setImmersiveChrome(false);
  }, [mobileReader]);
  useEffect(() => {
    if (!readerOpen) exitFocusMode();
  }, [readerOpen]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const ambience = resolveAmbience(preferences);
  const { motion, delights, keepAwake, warmth, lamp, paperTexture } = ambience;
  const ambienceRuntime = useAmbienceRuntime();
  const lampMode = effectiveLampMode(lamp.mode, ambienceRuntime);
  const { schedule: warmthSchedule, strength: warmthStrength, startMinutes, endMinutes } = warmth;
  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    if (warmthSchedule === 'off') {
      node.style.removeProperty('--paper-warmth');
      node.style.removeProperty('--warmth-transition');
      return;
    }
    const settings = { schedule: warmthSchedule, strength: warmthStrength, startMinutes, endMinutes };
    const apply = () => node.style.setProperty('--paper-warmth', warmthAt(new Date(), settings).toFixed(3));
    let settle: number | undefined;
    // A settings change, or coming back after sleep, shows at once; minute ticks glide over a full minute.
    const applyNow = () => {
      node.style.setProperty('--warmth-transition', '600ms');
      apply();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => node.style.setProperty('--warmth-transition', `${WARMTH_TICK_MS}ms`), 700);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') applyNow();
    };
    applyNow();
    const tick = window.setInterval(apply, WARMTH_TICK_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(settle);
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [warmthSchedule, warmthStrength, startMinutes, endMinutes]);
  useEffect(() => {
    setMotionPreference(motion);
    const root = document.documentElement;
    const apply = () => { root.dataset.motion = prefersReducedMotion() ? 'reduced' : 'full'; };
    apply();
    return subscribeReducedMotion(apply);
  }, [motion]);
  useEffect(() => {
    document.documentElement.dataset.delights = delights ? 'on' : 'off';
    if (!delights) clearPendingVocabBump();
  }, [delights]);
  const wakeLock = useRef<ReturnType<typeof createReadingWakeLock>>(null);
  useEffect(() => {
    const lock = createReadingWakeLock();
    wakeLock.current = lock;
    const noteActivity = () => lock.noteActivity();
    const unsubscribe = subscribeScrollActivity(noteActivity);
    window.addEventListener('pointerdown', noteActivity, { passive: true });
    window.addEventListener('keydown', noteActivity, { passive: true });
    window.addEventListener('wheel', noteActivity, { passive: true });
    window.addEventListener('scroll', noteActivity, { passive: true, capture: true });
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', noteActivity);
      window.removeEventListener('keydown', noteActivity);
      window.removeEventListener('wheel', noteActivity);
      window.removeEventListener('scroll', noteActivity, true);
      lock.dispose();
      wakeLock.current = null;
    };
  }, []);
  useEffect(() => {
    wakeLock.current?.setActive(readerOpen && keepAwake);
  }, [readerOpen, keepAwake]);
  useEffect(() => {
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', themeColors[preferences.theme]);
  }, [preferences.theme]);
  const annotationActions = useAnnotationActions();
  const quickHighlightPending = useRef(false);
  const { activeTool, toolLocked, nativeAnnotCount, nativeBannerDismissed, importingNative } = useAnnotationStore();
  const bookmarkActions = useBookmarkActions();
  const history = useHistoryActions();
  const translations = useTranslationActions();
  const vocab = useVocabActions();
  const openedId = opened?.docMeta.id;
  const openedInstance = opened?.instance;
  const previousDocumentIds = useRef(new Set<string>());
  useEffect(() => {
    history.setActiveDocument(openedId);
  }, [history, openedId]);
  useEffect(() => {
    const documentIds = new Set(tabs.map(({ documentId }) => documentId));
    for (const id of previousDocumentIds.current) {
      if (!documentIds.has(id)) history.clearDocument(id);
    }
    previousDocumentIds.current = documentIds;
  }, [history, tabs]);
  useLayoutEffect(() => translations.changeDocument(), [translations, openedInstance]);
  useLayoutEffect(() => {
    if (!hasWorkspace) translations.resetPdfSelection();
  }, [hasWorkspace, translations]);
  useLayoutEffect(() => {
    void annotationActions.openDocument(openedId, opened ?? undefined);
    void bookmarkActions.openDocument(openedId);
  }, [annotationActions, bookmarkActions, openedId, openedInstance]);
  useLayoutEffect(() => {
    const unsubscribeAnnotations = annotationActions.subscribe(() => {
      if (annotationActions.getSnapshot().activePopover) translations.dismissPopover();
    });
    const unsubscribeTranslations = translations.subscribe(() => {
      if (translations.getSnapshot().popoverOpen) annotationActions.closePopover();
    });
    return () => {
      unsubscribeAnnotations();
      unsubscribeTranslations();
    };
  }, [annotationActions, translations]);
  useLayoutEffect(() => {
    if (deskOpen) annotationActions.closePopover();
  }, [annotationActions, deskOpen]);
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = shell.current;
    if (!readerOpen || !node) return;
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    }
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [readerOpen]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = shell.current!.style;
    const update = () => {
      if (viewport.scale !== 1) return;
      style.setProperty('--visual-viewport-height', `${viewport.height}px`);
      style.setProperty('--visual-viewport-top', `${viewport.offsetTop}px`);
      style.setProperty('--visual-viewport-bottom', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  const picker = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [dismissedStorage, setDismissedStorage] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const [pwaUpdate, setPwaUpdate] = useState<ServiceWorkerUpdateHandle | null>(null);
  const openPicker = useCallback(() => picker.current?.click(), []);
  const openSearch = useCallback(() => {
    setLeftTab('search');
    if (openedInstance !== undefined) setPanelFocus({ id: 'reader-search-query', instance: openedInstance });
  }, [openedInstance, setLeftTab]);
  const closeFocusSearch = useCallback(() => {
    setFocusSearch(null);
    if (shell.current) getActiveReader(shell.current)?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!focusSearchOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || getReaderShortcut(event)?.command !== 'escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeFocusSearch();
    };
    document.addEventListener('keydown', onEscape, true);
    return () => document.removeEventListener('keydown', onEscape, true);
  }, [focusSearchOpen, closeFocusSearch]);
  const pinTranslation = () => {
    translations.setInspectorMode('lookup');
    setRightTab('translate', true, true);
    if (openedInstance !== undefined) setPanelFocus({ id: 'manual-translation', instance: openedInstance });
  };
  const openShortcuts = useCallback(() => {
    translations.dismissPopover();
    setShortcutsOpen(true);
  }, [translations]);
  const openBackup = useCallback(() => {
    translations.dismissPopover();
    setBackupOpen(true);
  }, [translations]);
  const toggleImmersive = useCallback(() => {
    if (!immersive) setPreferences({ leftSidebarOpen: false, rightInspectorOpen: false });
    setImmersiveChrome(!immersive);
  }, [immersive, setPreferences]);
  const exitFocusMode = useCallback(() => {
    preFocusPanels.current = null;
    // Lamp changes made in focus mode were session-only, so leaving restores the stored state exactly.
    setLampOverride(null);
    setFocusMode(false);
  }, []);
  const { leftSidebarOpen, rightInspectorOpen } = preferences;
  const toggleFocusMode = useCallback(() => {
    if (focused) {
      exitFocusMode();
    } else if (readerOpen) {
      preFocusPanels.current = { leftSidebarOpen, rightInspectorOpen };
      translations.dismissPopover();
      setImmersiveChrome(false);
      setLampOverride(ambience.focusPreset.lamp && ambience.lamp.mode === 'off' ? lastLampMode() : null);
      setFocusMode(true);
    }
  }, [focused, exitFocusMode, readerOpen, leftSidebarOpen, rightInspectorOpen, translations, ambience]);
  const toggleLamp = useCallback(() => {
    const current = effectiveLampMode(ambience.lamp.mode);
    const next = current === 'off' ? lastLampMode() : 'off';
    rememberLampMode(current);
    if (focused) setLampOverride(next);
    else setPreferences({ ambience: { ...ambience, lamp: { ...ambience.lamp, mode: next } } });
  }, [ambience, focused, setPreferences]);
  const toggleRuler = useCallback(() => {
    setPreferences({ ambience: { ...ambience, ruler: { ...ambience.ruler, enabled: !ambience.ruler.enabled } } });
  }, [ambience, setPreferences]);
  const [ambiencePanelOpen, setAmbiencePanelOpen] = useState(false);
  const openAmbiencePanel = useCallback(() => {
    translations.dismissPopover();
    setAmbiencePanelOpen(true);
  }, [translations]);

  useEffect(() => registerServiceWorker((handle) => setPwaUpdate(handle)), []);
  useEffect(() => {
    const pruneCache = () => { void translationStorage.pruneCache().catch(() => {}); };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(pruneCache);
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(pruneCache, 3000);
    return () => window.clearTimeout(id);
  }, []);
  const refreshWorkspace = useCallback(async (source: 'backup' | 'sync' = 'backup') => {
    history.clearAll();
    await Promise.all([
      reloadFromStorage(source),
      annotationActions.reload(),
      bookmarkActions.reload(),
      vocab.reload(),
      translations.reload(),
    ]);
  }, [annotationActions, bookmarkActions, history, reloadFromStorage, translations, vocab]);

  const runSync = useCallback(async (settings: SyncSettings, signal?: AbortSignal) => {
    setSyncCount((count) => count + 1);
    try {
      await flushProgress();
      const { runWorkspaceSync } = await import('./core/sync/syncEngine');
      try {
        const result = await runWorkspaceSync(settings, signal);
        if (result.localChanged && !signal?.aborted) await refreshWorkspace('sync');
        return result;
      } catch (error) {
        if (error instanceof Error && 'localChanged' in error && error.localChanged && !signal?.aborted) {
          await refreshWorkspace('sync');
        }
        throw error;
      }
    } finally {
      setSyncCount((count) => count - 1);
    }
  }, [flushProgress, refreshWorkspace]);

  useEffect(() => {
    let active = true;
    consumeLaunchQueue((files) => {
      if (active) void openFiles(files);
    });
    return () => { active = false; };
  }, [openFiles]);

  const [windowChord, setWindowChord] = useState(false);
  const windowChordTimer = useRef<number | undefined>(undefined);
  const clearWindowChord = useCallback(() => {
    window.clearTimeout(windowChordTimer.current);
    windowChordTimer.current = undefined;
    setWindowChord(false);
  }, []);
  const canUseWindowChord = readerOpen && !compactTouchUi;
  useLayoutEffect(() => {
    if (!canUseWindowChord) clearWindowChord();
  }, [canUseWindowChord, clearWindowChord]);

  const handleWindowChord = useEffectEvent((event: KeyboardEvent) => {
    if (!canUseWindowChord || windowChordTimer.current === undefined
      || isWindowChordModifier(event.key)) return;
    clearWindowChord();
    const shortcut = getReaderShortcut(event, true);
    if (!shortcut) return;
    // Handle chord keys before target handlers and the Escape listeners on document.
    event.preventDefault();
    event.stopPropagation();
    switch (shortcut.command) {
      case 'split-vertical': splitWindow('vertical'); break;
      case 'split-horizontal': splitWindow('horizontal'); break;
      case 'window-left': focusWindowDirection('left'); break;
      case 'window-down': focusWindowDirection('down'); break;
      case 'window-up': focusWindowDirection('up'); break;
      case 'window-right': focusWindowDirection('right'); break;
      case 'window-next': cycleWindow(1); break;
      case 'window-prev': cycleWindow(-1); break;
      case 'window-close': closeWindow(); break;
      case 'window-only': onlyWindow(); break;
      case 'window-equalize': equalizeSplits(); break;
      case 'escape': break;
    }
  });

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    const shortcut = getReaderShortcut(event);
    if (!shortcut) return;
    const { command } = shortcut;
    if (command === 'window-prefix') {
      if (!canUseWindowChord) return;
      event.preventDefault();
      setWindowChord(true);
      windowChordTimer.current = window.setTimeout(clearWindowChord, 1800);
      return;
    }
    if (command === 'shortcuts') {
      event.preventDefault();
      if (shortcutsOpen) setShortcutsOpen(false);
      else openShortcuts();
      return;
    }
    if (command === 'open') {
      event.preventDefault();
      openPicker();
      return;
    }
    if (command === 'switch-tab' || command === 'prev-tab' || command === 'next-tab') {
      if (command !== 'switch-tab' && tabs.length < 2) return;
      const currentIndex = tabs.findIndex((tab) => tab.tabId === activeTabId);
      const offset = command === 'prev-tab' ? -1 : 1;
      const index = command === 'switch-tab' ? shortcut.index : (currentIndex + offset + tabs.length) % tabs.length;
      const targetTab = tabs[index];
      if (!targetTab) return;
      event.preventDefault();
      void switchTab(targetTab.tabId);
      return;
    }
    if (!opened || deskOpen) return;
    const currentState = getReaderState();
    const { currentPage, effectiveScale, searchQuery } = currentState;
    if (command === 'highlight') {
      const { ready, activeTool } = annotationActions.getSnapshot();
      if (!ready || activeTool !== 'select' || quickHighlightPending.current) return;
      const selectionReader = getSelectionReader();
      if (selectionReader?.dataset.windowId && selectionReader.dataset.windowId !== activeWindowId) return;
      const selection = readPdfSelection();
      if (!selection?.normalizedRects.length) return;
      const signature = pdfSelectionSignature(selection);
      const { popoverOpen, activeSelection, settings } = translations.getSnapshot();
      if (popoverOpen) {
        if (!activeSelection || pdfSelectionSignature(activeSelection) !== signature) return;
      } else if (settings.autoPopupOnSelect) return;

      quickHighlightPending.current = true;
      void annotationActions.create({
        documentId: opened.docMeta.id, pageNumber: selection.pageNumber, kind: 'highlight', color: shortcut.color,
        rects: selection.normalizedRects, quote: selection.cleanedText, comment: '',
      }).then((note) => {
        if (!note || getOpenedDocument()?.instance !== opened.instance) return;
        annotationActions.setColor(shortcut.color);
        const current = readPdfSelection();
        if (current && getSelectionReader() === selectionReader && pdfSelectionSignature(current) === signature) {
          window.getSelection()?.removeAllRanges();
        }
        if (translations.getSnapshot().activeSelection === activeSelection) translations.dismissPopover();
      }).finally(() => { quickHighlightPending.current = false; });
    } else if (command === 'escape') {
      const { activeTool, activePopover } = annotationActions.getSnapshot();
      if (activeTool !== 'select') {
        annotationActions.setTool('select');
        translations.dismissPopover();
      } else if (activePopover) annotationActions.closePopover();
      else if (translations.getSnapshot().popoverOpen) {
        annotationActions.setTool('select');
        translations.dismissPopover();
      } else if (immersive && !document.querySelector('dialog[open]')) setImmersiveChrome(false);
      else return;
    } else if (command === 'undo' || command === 'redo') {
      const documentId = opened.docMeta.id;
      void annotationActions.flushComments(documentId).then(() => history[command](documentId));
    } else if (command === 'search') {
      const selectionWindow = getSelectionReader()?.dataset.windowId;
      const selectedText = (!selectionWindow || selectionWindow === activeWindowId)
        ? readPdfSelection()?.cleanedText.trim().replace(/\s+/g, ' ').slice(0, 200).trimEnd() : undefined;
      if (selectedText && selectedText !== searchQuery) changeQuery(selectedText);
      if (focused) setFocusSearch({ id: 'focus-search-query', instance: opened.instance });
      else openSearch();
    } else if (command === 'focus-page-input') {
      if (focused || immersive) return;
      const input = document.querySelector<HTMLInputElement>('#reader-page-number');
      input?.focus({ preventScroll: true });
      input?.select();
    } else if (command === 'toggle-left-sidebar') {
      if (focused) return;
      setPreferences({ leftSidebarOpen: !preferences.leftSidebarOpen });
    } else if (command === 'toggle-right-inspector') {
      if (focused) return;
      setPreferences({ rightInspectorOpen: !preferences.rightInspectorOpen });
    } else if (command === 'rotate-cw') {
      setPreferences({ rotation: normalizeRotation(preferences.rotation + 90) as Rotation });
    } else if (command === 'previous' || command === 'next') {
      const page = currentPage + (command === 'previous' ? -1 : 1);
      if (page >= 1 && page <= opened.docMeta.numPages) goToPage(page, undefined, undefined, true);
    } else if (command === 'history-back') {
      goBack();
    } else if (command === 'history-forward') {
      goForward();
    } else if (command === 'bookmark') {
      void bookmarkActions.togglePage(
        opened.docMeta.id,
        currentPage,
        t('bookmarks.defaultTitle', { page: currentPage }),
      );
    } else if (command === 'gloss') {
      vocab.setInlineGloss(!vocab.getSnapshot().showInlineGloss);
    } else if (command === 'toggle-focus-mode') {
      toggleFocusMode();
    } else if (command === 'toggle-lamp') {
      toggleLamp();
    } else if (command === 'toggle-ruler') {
      toggleRuler();
    } else if (command === 'fit-width' || command === 'fit-page') {
      setPreferences({ fitMode: command });
    } else {
      const scale = command === 'reset-zoom' ? 1
        : stepScale(effectiveScale, command === 'zoom-in' ? 1 : -1, currentState.preferences.zoomStepPercent);
      if (scale !== effectiveScale || command === 'reset-zoom') setPreferences({ fitMode: 'manual', scale });
    }
    event.preventDefault();
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleShortcut(event);
    const onWindowChord = (event: KeyboardEvent) => handleWindowChord(event);
    window.addEventListener('keydown', onWindowChord, true);
    window.addEventListener('blur', clearWindowChord);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onWindowChord, true);
      window.removeEventListener('blur', clearWindowChord);
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(windowChordTimer.current);
    };
  }, [clearWindowChord]);

  const isFileDrag = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  function handleDrop(event: DragEvent) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    const pdfs = files.filter(isPdfFile);
    void openFiles(pdfs.length ? pdfs : files.slice(0, 1));
  }
  const popoverLayout = [
    activeWindowId, openedInstance, effectiveScale, preferences.rotation, preferences.viewMode, preferences.doublePageCover,
    panels.leftSidebarOpen,
    panels.rightInspectorOpen, leftWidth, rightWidth, inspectorOverlay, focused, immersive,
  ].join(':');

  return (
    <div className="app-shell" ref={shell} style={{ '--lamp-pane-dim': lamp.dim * INACTIVE_PANE_DIM_FACTOR } as CSSProperties} data-theme={preferences.theme} data-tabs={showTabs}
      data-focus-mode={focused || undefined}
      data-lamp={readerOpen && lampMode !== 'off' ? lampMode : undefined}
      data-warmth={warmthSchedule !== 'off' || undefined}
      data-paper-texture={paperTexture && !compactTouchUi || undefined}
      data-mobile-reader={mobileReader || undefined} data-immersive={immersive || undefined} onDrop={handleDrop}
      onDragEnter={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!isFileDrag(event)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}>
      <input type="file" accept=".pdf,application/pdf" multiple ref={picker} hidden aria-label={t('app.selectPdf')}
        onChange={(event) => {
          const input = event.currentTarget;
          const files = Array.from(input.files ?? []);
          input.value = '';
          void openFiles(files);
        }} />
      <div className="reader-chrome" inert={immersive}>
        {!focused && <TopBar
          openPicker={openPicker}
          openSearch={openSearch}
          openShortcuts={openShortcuts}
          openBackup={openBackup}
          onToggleFocusMode={toggleFocusMode}
          openAmbienceSettings={openAmbiencePanel}
          syncing={syncCount > 0}
        />}
        <DocumentTabs openPicker={openPicker} focusMode={focused} onExitFocusMode={exitFocusMode} />
        {readerOpen && opened && <ChromeProgressBar />}
      </div>
      {hasWorkspace && <div className="workspace" hidden={deskOpen} style={workspaceStyle}
        data-left={!focused && panels.leftSidebarOpen} data-right={!focused && panels.rightInspectorOpen}
        data-inspector-overlay={inspectorOverlay || undefined}>
        {focusSearchOpen && <Suspense fallback={null}>
          <FocusSearchBar onClose={closeFocusSearch} />
          <FocusPanelInput request={focusSearch} />
        </Suspense>}
        {readerOpen && !focused && activeTool !== 'select' && <div className="tool-mode-banner">
          <span>{t(annotationToolLabels[activeTool])}</span>
          <button type="button" className="button secondary" aria-pressed={toolLocked}
            onClick={() => annotationActions.setToolLocked(!toolLocked)}>{t('annot.continuous')}</button>
          <button type="button" className="button secondary" aria-keyshortcuts="Escape"
            onClick={() => annotationActions.setTool('select')}>{t('annot.done')}</button>
        </div>}
        {narrow && !focused && (panels.leftSidebarOpen || panels.rightInspectorOpen) && (
          <div className="drawer-backdrop" aria-hidden="true"
            onClick={() => setPreferences({ leftSidebarOpen: false, rightInspectorOpen: false })} />
        )}
        {opened && panels.leftSidebarOpen && <Suspense fallback={null}>
          <LeftSidebar opened={opened} hidden={focused} key={`navigation-${opened.instance}`} resizeHandle={leftResizeHandle} />
          {readerOpen && !focused && panelFocus?.id === 'reader-search-query' && panelFocus.instance === opened.instance
            && <FocusPanelInput request={panelFocus} onHandled={clearPanelFocus} />}
        </Suspense>}
        <SplitWorkspace immersive={immersive} onImmersiveTap={mobileReader && !focused ? toggleImmersive : undefined} />
        {opened && !focused && nativeAnnotCount > 0 && !nativeBannerDismissed && (
          <div className="native-import-banner" role="status">
            <FileDown aria-hidden="true" />
            <span>
              {t(nativeAnnotCount === 1 ? 'notes.nativeBannerSingle' : 'notes.nativeBannerPlural', { count: nativeAnnotCount })}
            </span>
            <button
              type="button"
              className="button primary"
              disabled={importingNative}
              onClick={() => void annotationActions.importNativeAnnotations(opened, updateOpenedDocMeta)}
            >
              {importingNative ? t('notes.nativeImporting') : t('notes.nativeImportAction')}
            </button>
            <button type="button" className="button secondary" onClick={annotationActions.dismissNativeBanner}>
              {t('notes.nativeDismiss')}
            </button>
          </div>
        )}
        {opened && panels.rightInspectorOpen && <Suspense fallback={null}>
          <RightInspector opened={opened} hidden={focused} key={`inspector-${opened.instance}`} resizeHandle={rightResizeHandle} />
          {readerOpen && !focused && panelFocus?.id === 'manual-translation' && panelFocus.instance === opened.instance
            && <FocusPanelInput request={panelFocus} onHandled={clearPanelFocus} />}
        </Suspense>}
      </div>}
      {!readerOpen && <WelcomeScreen openPicker={openPicker} openBackup={openBackup} dragging={dragging} />}
      {mobileReader && !focused && canGoBack && <button className="mobile-history-back" type="button" onClick={goBack}>
        <ArrowLeft aria-hidden="true" /> {t('topbar.back')}
      </button>}
      {mobileReader && !focused && <Suspense fallback={null}>
        <MobileBottomBar immersive={immersive} onToggleImmersive={toggleImmersive} />
      </Suspense>}
      {hasWorkspace && <>
        <Suspense fallback={null}>
          <SelectionPopover documentId={readerOpen ? opened?.instance : undefined} documentMeta={opened?.docMeta}
            windowId={activeWindowId ?? undefined} layout={popoverLayout} onPin={focused ? undefined : pinTranslation} />
        </Suspense>
        <Suspense fallback={null}>
          <AnnotationPopover documentId={readerOpen ? openedId : undefined} layout={popoverLayout} focusMode={focused} />
        </Suspense>
      </>}
      <TranslationSettings />
      <LaunchSync readerReady={preferencesReady} runSync={runSync} />
      {backupOpen && <Suspense fallback={null}>
        <WorkspaceBackupModal
          onClose={() => setBackupOpen(false)}
          onRestored={refreshWorkspace}
          onSync={runSync}
          syncing={syncCount > 0}
        />
      </Suspense>}
      {ambiencePanelOpen && <Suspense fallback={null}>
        <AmbienceSettingsPanel onClose={() => setAmbiencePanelOpen(false)} />
      </Suspense>}
      {shortcutsOpen && <Suspense fallback={null}>
        <ShortcutsModal onClose={() => setShortcutsOpen(false)} />
      </Suspense>}
      {dragging && <div className="drop-overlay" aria-hidden="true">
        <span><Upload /> {t('app.dropToOpen')}</span>
      </div>}
      {(error || (storageStatus && !dismissedStorage)) && <div className="notification" role="alert">
        <TriangleAlert />
        <span>{error ? formatLocalizedMessage(t, error) : t('app.storageUnavailable')}</span>
        <IconButton label={t('app.dismissMessage')} onClick={error ? dismissError : () => setDismissedStorage(true)}><X /></IconButton>
      </div>}
      {pwaUpdate && <div className="pwa-update-toast" role="status">
        <RefreshCw aria-hidden="true" />
        <span>{t('pwa.updateReady')}</span>
        <button type="button" className="button primary" onClick={() => pwaUpdate.applyUpdate()}>{t('pwa.reload')}</button>
        <IconButton label={t('app.dismissMessage')} onClick={() => setPwaUpdate(null)}><X /></IconButton>
      </div>}
      {loading && !passwordPrompt && <div className="loading-status" role="status">
        <LoaderCircle className="spinner" />
        <div><strong>{t('app.openingPdf')}</strong><span>{loading}</span></div>
        <IconButton label={t('app.cancelOpening')} onClick={cancel}><X /></IconButton>
      </div>}
      {passwordPrompt && <PasswordDialog name={passwordPrompt.name} incorrect={passwordPrompt.incorrect}
        submit={submitPassword} cancel={cancel} />}
      {windowChord && canUseWindowChord && <div className="window-chord-hint" role="status" aria-live="polite">
        {t('windows.chordHint')}
      </div>}
      <ToastHost />
    </div>
  );
}

function LaunchSync({ readerReady, runSync }: {
  readerReady: boolean;
  runSync: (settings: SyncSettings, signal?: AbortSignal) => Promise<unknown>;
}) {
  const { settingsReady } = useTranslationState();
  const syncOnLaunch = useEffectEvent((settings: SyncSettings, signal: AbortSignal) => runSync(settings, signal));
  useEffect(() => {
    if (!readerReady || !settingsReady || navigator.onLine === false) return;
    const controller = new AbortController();
    const { signal } = controller;
    void syncStorage.readSettings().then((settings) => {
      if (!signal.aborted && settings.backend !== 'none' && settings.autoSyncOnLaunch) {
        return syncOnLaunch(settings, signal);
      }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [readerReady, settingsReady]);
  return null;
}

function TranslationSettings() {
  const { settingsOpen, settingsReady } = useTranslationState();
  return settingsOpen && settingsReady ? <Suspense fallback={null}>
    <TranslationSettingsModal />
  </Suspense> : null;
}

function PasswordDialog({ name, incorrect, submit, cancel }: {
  name: string; incorrect: boolean; submit: (password: string) => void; cancel: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState('');
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(value);
  }
  return <dialog ref={dialog} className="password-dialog" aria-labelledby="password-heading" onCancel={cancel}>
    <form onSubmit={onSubmit}>
      <span className="panel-icon"><FileText /></span>
      <h2 id="password-heading">{t('password.title')}</h2>
      <p>{t('password.description', { name })}</p>
      <label htmlFor="pdf-password">{t('password.label')}</label>
      <input id="pdf-password" type="password" value={value} onChange={(event) => setValue(event.target.value)}
        aria-invalid={incorrect} required autoFocus />
      {incorrect && <p className="password-error" role="alert">{t('password.incorrect')}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={cancel}>{t('app.cancel')}</button>
        <button type="submit" className="button primary">{t('password.unlock')}</button>
      </div>
    </form>
  </dialog>;
}
