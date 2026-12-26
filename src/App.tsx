import { CiteHost } from './components/layout/CiteHost';
import { LayoutsHost } from './components/layout/LayoutsHost';
import { registerPreferenceWriter } from './store/marginNotesView';
import { registerSidebarWriter } from './store/pagesView';
import { endPass, usePassEmpty, usePassing } from './store/passView';
import { endSkim, useSkimming } from './store/skimView';
import { installTooltips } from './components/layout/tooltipHost';
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { ComponentType, CSSProperties, DragEvent, FormEvent } from 'react';
import { ArrowLeft, FileDown, FileText, LoaderCircle, RefreshCw, TriangleAlert, Upload, X } from 'lucide-react';
import { AnnotationPill, annotationToolLabels } from './components/annotations/AnnotationTools';
import { resolveToolbarItems } from './components/annotations/toolbarRegistry';
import { DocumentTabs } from './components/layout/DocumentTabs';
import { SettingsHost } from './components/layout/SettingsHost';
import { ShellCommandsProvider } from './components/layout/shellActions';
import type { SettingsCategory, ShellCommands } from './components/layout/shellActions';
import { SidebarRail } from './components/layout/SidebarRail';
import { SidebarResizeHandle } from './components/layout/SidebarResizeHandle';
import { WhatsNewCard } from './components/layout/WhatsNewCard';
import { ToastHost, ToastPortal } from './components/layout/ToastHost';
import { TopBar } from './components/layout/TopBar';
import { DropZoneArt, WelcomeScreen } from './components/layout/WelcomeScreen';
import { dismissPopovers, IconButton } from './components/layout/controls';
import { isPdfFile } from './core/pdf/document';
import { syncStorage, translationStorage } from './core/storage/db';
import { formatLocalizedMessage, useI18n } from './i18n';
import { consumeLaunchQueue, registerServiceWorker } from './platform/pwa';
import type { ServiceWorkerUpdateHandle } from './platform/pwa';
import { getRenderBudget, isMobileViewport, isNarrowReaderViewport, subscribeRuntimeViewport } from './platform/runtime';
import { clampSidebarWidth, resolveAmbience, resolveBufferBarMode, shouldShowBufferBar } from './store/readerState';
import { useReadingPace } from './store/readingPace';
import {
  closeEyeRest, dismissSessionEndCard, firstFinishPage, reloadReadingRhythm, useReadingEndCard, useReadingEyeRest, useReadingSessionTracker,
} from './store/useReadingSessionStore';
import { stopAutoScroll, toggleAutoScroll, useAutoScrollActive } from './components/viewer/autoScrollState';
import { flattenSections, sectionEntryAt } from './core/pdf/outlineSections';
import { estimateRemainingSeconds } from './core/reading/pace';
import {
  effectiveLampMode, INACTIVE_PANE_DIM_FACTOR, lastLampMode, rememberLampMode, setLampOverride,
} from './store/ambienceRuntime';
import { useAmbienceEffects } from './store/useAmbienceEffects';
import { AnnotationProvider, useAnnotationActions, useAnnotationStore } from './store/useAnnotationStore';
import { BookmarkProvider, useBookmarkActions } from './store/useBookmarkStore';
import { HistoryProvider, useHistoryActions } from './store/useHistoryStore';
import { useReaderShortcuts } from './store/useReaderShortcuts';
import { registerPaletteOpener } from './store/deskSearchView';
import { returnToLibrary } from './store/libraryView';
import { lastDocument, ReaderProvider, shallowEqual, useReaderActions, useReaderSelector } from './store/useReaderStore';
import { TranslationProvider, useTranslationActions, useTranslationState } from './store/useTranslationStore';
import { VocabProvider, useVocabActions } from './store/useVocabStore';
import { countLeaves } from './store/windowTree';
import type { PdfDocumentMeta, ReadingTheme, SyncSettings } from './types';
import { abortActiveViewTransition, canRunViewTransition, runViewTransition, useReducedMotion } from './utils/motion';
import { DURATION } from './utils/motionTokens';
import { getActiveReader } from './utils/readerDom';
import { getReaderShortcut } from './utils/shortcuts';
import { Presence, useModalDialog } from './utils/presence';
import { preloadable } from './utils/preloadable';
import { ReviewHost } from './components/vocab/ReviewHost';

const themeColors = { light: '#f6f4ee', sepia: '#ece4d3', dark: '#1f1e1c' };

// The pane shell and its viewer are needed together only once a document opens.
const workspacePane = preloadable(async () => {
  const [workspace] = await Promise.all([import('./components/viewer/SplitWorkspace'), import('./components/viewer/PdfViewer')]);
  await workspace.preloadPdfViewer();
  return { default: workspace.SplitWorkspace };
});
const leftSidebar = preloadable(() => import('./components/layout/LeftSidebar'));
const rightInspector = preloadable(() => import('./components/layout/RightInspector'));
const TouchDimmer = lazy(() => import('./components/viewer/TouchDimmer').then(({ TouchDimmer }) => ({ default: TouchDimmer })));
const SkimChip = lazy(() => import('./components/viewer/SkimChip'));
const PassChip = lazy(() => import('./components/viewer/pass/PassChip').then(({ PassChip }) => ({ default: PassChip })));
const DeskRuntime = lazy<ComponentType>(() => import('./components/library/DeskRuntime').catch(() => ({ default: () => null })));
const LearningRuntime = lazy<ComponentType>(() => import('./components/learning/LearningRuntime').catch(() => ({ default: () => null })));
const SelectionPopover = lazy(() => import('./components/translation/SelectionPopover')
  .then(({ SelectionPopover }) => ({ default: SelectionPopover })));
const AnnotationPopover = lazy(() => import('./components/annotations/AnnotationPopover')
  .then(({ AnnotationPopover }) => ({ default: AnnotationPopover })));
const FocusSearchBar = lazy(() => import('./components/layout/FocusSearchBar')
  .then(({ FocusSearchBar }) => ({ default: FocusSearchBar })));
const MobileBottomBar = lazy(() => import('./components/layout/MobileBottomBar')
  .then(({ MobileBottomBar }) => ({ default: MobileBottomBar })));
const CommandPalette = lazy(() => import('./components/layout/CommandPalette'));
const BufferListPopover = lazy(() => import('./components/layout/BufferListPopover'));
const ToolbarCustomizeTray = lazy(() => import('./components/annotations/ToolbarCustomizeTray'));
const SessionEndCard = lazy(() => import('./components/reading/SessionEndCard')
  .then(({ SessionEndCard }) => ({ default: SessionEndCard })));
const EyeRestCard = lazy(() => import('./components/reading/EyeRestCard')
  .then(({ EyeRestCard }) => ({ default: EyeRestCard })));
const AutoScrollControl = lazy(() => import('./components/reading/AutoScrollControl')
  .then(({ AutoScrollControl }) => ({ default: AutoScrollControl })));

/** Shown once, the first time a touch reader opens a document, while tap zones are still off. */
const tapZonesHintKey = 'lexipdf-tap-zones-hint';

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
  const { currentPage, numPages, outline, sectionProgress } = useReaderSelector(({ state }) => ({
    currentPage: state.currentPage, numPages: state.opened?.docMeta.numPages ?? 0,
    outline: state.opened?.outline, sectionProgress: resolveAmbience(state.preferences).sectionProgress,
  }), shallowEqual);
  // Page dwell for the pace estimate comes from the reading session tracker (useReadingSessionTracker).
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
    {hint && <div className="chrome-progress-hit" role="group" tabIndex={0} aria-label={hint} data-tip={hint} />}
  </>;
}

function Workspace() {
  const readerActions = useReaderActions();
  const {
    openFiles, goBack, setLeftTab, setRightTab, setPreferences, cancel, dismissError, submitPassword,
    updateOpenedDocMeta, reloadFromStorage, flushProgress,
  } = readerActions;
  const {
    opened, preferences, preferencesReady, loading, error, activeTabId, activeWindowId, deskOpen, windowCount, paneMissing,
    inspectorOverlay, canGoBack, passwordPrompt, storageStatus,
  } = useReaderSelector(({ state, canGoBack, passwordPrompt, storageStatus }) => ({
    opened: state.opened, preferences: state.preferences, preferencesReady: state.preferencesReady,
    loading: state.loading, error: state.error, activeTabId: state.activeTabId, activeWindowId: state.activeWindowId,
    deskOpen: state.deskOpen, windowCount: countLeaves(state.windowTree),
    // A layout of one document whose file isn't here still shows its pane.
    paneMissing: state.windowTree?.kind === 'leaf' && !!state.windowTree.missing,
    inspectorOverlay: state.inspectorOverlay, canGoBack, passwordPrompt, storageStatus,
  }), shallowEqual);
  const tabs = useReaderSelector(({ state }) => state.tabs, (a, b) => a === b || (
    a.length === b.length && a.every(({ tabId, documentId }, index) => (
      tabId === b[index].tabId && documentId === b[index].documentId
    ))
  ));
  const { locale, t } = useI18n();
  const hasWorkspace = Boolean(opened) || windowCount > 1 || paneMissing;
  // Overlap the first viewer import with file reading and PDF.js setup.
  useEffect(() => {
    if (loading) void workspacePane.preload().catch(() => {});
  }, [loading]);
  const readerOpen = hasWorkspace && !deskOpen;
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const narrow = useSyncExternalStore(subscribeRuntimeViewport, isNarrowReaderViewport);
  const renderBudget = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { compactTouchUi } = renderBudget;
  const mobileReader = mobile && readerOpen;
  const [immersiveChrome, setImmersiveChrome] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const preFocusPanels = useRef<Pick<typeof preferences, 'leftSidebarOpen' | 'rightInspectorOpen'> | null>(null);
  const focused = readerOpen && focusMode;
  const pillShown = readerOpen && Boolean(opened) && !compactTouchUi && !focused;
  const [toolbarEditorDocument, setToolbarEditorDocument] = useState<number>();
  const toolbarEditing = readerOpen && !!opened && toolbarEditorDocument === opened.instance;
  const toolbarItems = useMemo(() => resolveToolbarItems(preferences.toolbar), [preferences.toolbar]);
  useEffect(() => {
    if (!toolbarEditing) setToolbarEditorDocument(undefined);
  }, [toolbarEditing, opened?.instance, readerOpen]);
  const [focusSearch, setFocusSearch] = useState<PanelFocusRequest | null>(null);
  const [panelFocus, setPanelFocus] = useState<PanelFocusRequest | null>(null);
  const focusSearchOpen = focused && !!opened && focusSearch?.instance === opened.instance;
  const immersive = mobileReader && immersiveChrome && !focused;
  const panels = (focused && preFocusPanels.current) || preferences;
  const SplitWorkspace = workspacePane.use(hasWorkspace);
  const LeftSidebar = leftSidebar.use(Boolean(opened && panels.leftSidebarOpen));
  const RightInspector = rightInspector.use(Boolean(opened && panels.rightInspectorOpen));
  const resizable = readerOpen && !focused && !narrow;
  const leftWidth = clampSidebarWidth('left', preferences.leftSidebarWidth);
  const rightWidth = clampSidebarWidth('right', preferences.rightInspectorWidth);
  const leftResizeHandle = useMemo(() => resizable && <SidebarResizeHandle side="left" width={leftWidth}
    onResize={(leftSidebarWidth) => setPreferences({ leftSidebarWidth })} />, [resizable, leftWidth, setPreferences]);
  const rightResizeHandle = useMemo(() => resizable && <SidebarResizeHandle side="right" width={rightWidth}
    onResize={(rightInspectorWidth) => setPreferences({ rightInspectorWidth })} />, [resizable, rightWidth, setPreferences]);
  // The collapsed sidebar becomes a 52px icon rail on wide screens (§2.5.2).
  const showRail = readerOpen && !focused && !narrow && !compactTouchUi && !panels.leftSidebarOpen && Boolean(opened);
  // The docked inspector's margins are inside its grid track.
  const dockedInspector = resizable && panels.rightInspectorOpen && !inspectorOverlay;
  const shellLayout = {
    ...(resizable && panels.leftSidebarOpen ? { '--left-width': `${leftWidth}px` } : {}),
    ...(showRail ? { '--left-width': 'var(--rail-width)' } : {}),
    ...(resizable && panels.rightInspectorOpen ? { '--right-width': `${rightWidth}px` } : {}),
    // A closing panel keeps its width while the grid moves on (LeftSidebar.css, RightInspector.css).
    '--left-panel': `${leftWidth}px`, '--right-panel': `${rightWidth}px`,
    '--desk-margin-left': panels.leftSidebarOpen || showRail ? '0px' : 'var(--space-2)',
    '--desk-margin-right': dockedInspector ? '0px' : 'var(--space-2)',
    ...(inspectorOverlay ? { '--right-track': '0px' } : {}),
    ...(resizable ? {
      '--desk-left': 'calc(var(--left-track) + var(--desk-margin-left))',
      '--desk-right': 'calc(var(--right-track) + var(--desk-margin-right) + var(--desk-gutter, 0px))',
    } : {}),
  };
  const tabsAtRest = shouldShowBufferBar({
    tabCount: tabs.length, deskOpen, focusMode: false, otherWindowCount: Math.max(0, windowCount - 1),
    compactTouchUi, mode: resolveBufferBarMode(preferences),
  });
  const showTabs = tabsAtRest || (focused && tabs.length > 0);
  const tabsJoinDesk = !focused && !narrow && !deskOpen && !compactTouchUi;
  const tabsDeskOffset = tabsJoinDesk && panels.leftSidebarOpen ? `${leftWidth}px` : showRail ? 'var(--rail-width)' : '0px';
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
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => installTooltips(shell.current!), []);
  const reducedMotion = useReducedMotion();
  // Phase 20 · R7: the page centres on the desk minus its scrollbar gutter, so the page pill counts the gutter too.
  useLayoutEffect(() => {
    const root = shell.current;
    if (!root || !readerOpen) return;
    const measure = () => {
      // The waiting desk reserves the same gutter, so a first measure before the viewer mounts is already right.
      const desk = root.querySelector<HTMLElement>('.reader-scroll,.viewer-wait');
      const gutter = desk ? desk.offsetWidth - desk.clientWidth - desk.clientLeft * 2 : 0;
      root.style.setProperty('--desk-gutter', `${Math.max(0, gutter)}px`);
      return desk;
    };
    const desk = measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    if (desk) observer?.observe(desk);
    return () => observer?.disconnect();
  }, [readerOpen, opened?.docMeta.id]);
  const lastFocus = useRef(focused);
  useLayoutEffect(() => {
    const root = shell.current;
    const changed = lastFocus.current !== focused;
    lastFocus.current = focused;
    if (!root || !readerOpen || !changed || reducedMotion) return;
    root.dataset.focusTransition = focused ? 'enter' : 'exit';
    const timer = setTimeout(() => delete root.dataset.focusTransition, DURATION[3]);
    return () => {
      clearTimeout(timer);
      delete root.dataset.focusTransition;
    };
  }, [focused, readerOpen, reducedMotion]);
  const { ambience, lampMode } = useAmbienceEffects({ shell, preferences, readerOpen });
  const { lamp, paperTexture, warmth: { schedule: warmthSchedule } } = ambience;
  const endCard = useReadingEndCard();
  const eyeRest = useReadingEyeRest();
  const autoScrollActive = useAutoScrollActive();
  useEffect(() => {
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', themeColors[preferences.theme]);
  }, [preferences.theme]);
  const annotationActions = useAnnotationActions();
  const { activeTool, toolLocked, nativeAnnotCount, nativeBannerDismissed, importingNative } = useAnnotationStore();
  const bookmarkActions = useBookmarkActions();
  const history = useHistoryActions();
  const translations = useTranslationActions();
  const vocab = useVocabActions();
  const openedId = opened?.docMeta.id;
  const openedInstance = opened?.instance;
  const skimming = useSkimming();
  const passing = usePassing();
  const passEmpty = usePassEmpty();
  useLayoutEffect(() => registerPreferenceWriter(() => readerActions.getReaderState().preferences, setPreferences),
    [readerActions, setPreferences]);
  useLayoutEffect(() => registerSidebarWriter(() => openedId, ({ leftTab }) => setLeftTab(leftTab)),
    [openedId, setLeftTab]);
  useLayoutEffect(endSkim, [activeWindowId, openedInstance, deskOpen, focused]);
  useLayoutEffect(endPass, [activeWindowId, openedInstance, deskOpen, focused]);
  useLayoutEffect(() => {
    if (skimming || passing) annotationActions.setTool('select');
  }, [skimming, passing, annotationActions]);
  useEffect(() => {
    if (import.meta.env.DEV) {
      const hook: Record<string, unknown> = {
        annotations: annotationActions,
        async seedLibrary(count: number) {
          const { seedLibrary } = await import('./core/library/seedLibrary');
          await seedLibrary(count);
          await readerActions.reloadFromStorage();
        },
      };
      Object.assign(window, { __lexipdf: hook });
      // Phase 28 · the placeholder and pass stores for the evidence toolkit, loaded on demand (dev builds only).
      void Promise.all([import('./store/placeholdersView'), import('./store/passView')]).then(([placeholders, pass]) => {
        Object.assign(hook, { placeholders: placeholders.placeholdersView, pass });
      });
      return () => { Reflect.deleteProperty(window, '__lexipdf'); };
    }
  }, [annotationActions, readerActions]);
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const openDocumentIds = useMemo(() => [...new Set(tabs.map(({ documentId }) => documentId))], [tabs]);
  const finishPage = useReaderSelector(({ recents, state }) => firstFinishPage(openedId
    ? recents.find(({ id }) => id === openedId) ?? (state.opened?.docMeta.id === openedId ? state.opened.docMeta : undefined)
    : undefined));
  useReadingSessionTracker({
    reader: readerActions,
    readerOpen: readerOpen && Boolean(opened), documentId: openedId, documentName: opened?.docMeta.name, finishPage,
    page: opened ? currentPage : undefined, openDocumentIds, annotations: annotationActions, vocab, rhythm: ambience.rhythm,
  });
  useEffect(() => {
    if (!readerOpen) {
      stopAutoScroll();
      closeEyeRest();
    }
  }, [readerOpen]);
  useEffect(() => stopAutoScroll(), [openedInstance]);
  useEffect(() => {
    if (!readerOpen || !openedInstance || !compactTouchUi || ambience.tapZones !== 'off') return;
    try {
      if (window.localStorage.getItem(tapZonesHintKey)) return;
      window.localStorage.setItem(tapZonesHintKey, '1');
    } catch {
      return;
    }
    history.showToast({ key: 'touch.tapZonesTip' });
  }, [readerOpen, openedInstance, compactTouchUi, ambience.tapZones, history]);
  const openWordFromSession = useCallback((word: string) => {
    const entry = vocab.getSnapshot().entries.find(({ normalized }) => normalized === word);
    dismissSessionEndCard();
    if (deskOpen) readerActions.closeDesk();
    setRightTab('vocab', true);
    if (entry) vocab.focus(entry.id);
  }, [vocab, deskOpen, readerActions, setRightTab]);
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
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory | null>(null);
  const shortcutsOpen = settingsCategory === 'shortcuts';
  const setShortcutsOpen = useCallback((open: boolean) => setSettingsCategory(open ? 'shortcuts' : null), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteReturnFocus = useRef<HTMLElement | null>(null);
  const [bufferList, setBufferList] = useState<{ anchor: HTMLElement | null } | null>(null);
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
  const openSettings = useCallback((category: SettingsCategory) => {
    dismissPopovers();
    setBufferList(null);
    translations.dismissPopover();
    if (category === 'translation') translations.openSettings();
    else if (translations.getSnapshot().settingsOpen) translations.closeSettings();
    setSettingsCategory(category);
  }, [translations]);
  // Phase 28 W6 · the lookup history lives in the inspector; on the desk, its settings are the nearest thing.
  const openLookups = useEffectEvent(() => {
    if (!readerOpen) return openSettings('vocabulary');
    exitFocusMode();
    translations.dismissPopover();
    translations.setInspectorMode('lookup');
    setRightTab('translate', true, true);
  });
  useEffect(() => {
    const open = () => openLookups();
    window.addEventListener('lexipdf:open-lookups', open);
    return () => window.removeEventListener('lexipdf:open-lookups', open);
  }, []);
  // Commands that show something in the Library come here from the reader.
  const showDesk = useEffectEvent(() => { if (readerOpen) toggleDesk(); });
  useEffect(() => {
    const open = () => showDesk();
    window.addEventListener('lexipdf:open-desk', open);
    return () => window.removeEventListener('lexipdf:open-desk', open);
  }, []);
  const openShortcuts = useCallback(() => openSettings('shortcuts'), [openSettings]);
  const openBackup = useCallback(() => openSettings('backup'), [openSettings]);
  const openCommandPalette = useCallback(() => {
    dismissPopovers();
    translations.dismissPopover();
    paletteReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setBufferList(null);
    setPaletteOpen(true);
  }, [translations]);
  useEffect(() => registerPaletteOpener(openCommandPalette), [openCommandPalette]);
  const closeCommandPalette = useCallback((restoreFocus = true) => {
    setPaletteOpen(false);
    const target = paletteReturnFocus.current;
    paletteReturnFocus.current = null;
    if (restoreFocus && target?.isConnected) requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open]')) target.focus({ preventScroll: true });
    });
  }, []);
  const openBufferList = useCallback((anchor: HTMLElement | null = null) => {
    dismissPopovers();
    translations.dismissPopover();
    setBufferList(anchor && bufferList?.anchor === anchor ? null : { anchor });
  }, [bufferList, translations]);
  const closeBufferList = useCallback(() => setBufferList(null), []);
  const openToolbarEditor = useCallback(() => {
    if (!readerOpen || openedInstance === undefined) return;
    dismissPopovers();
    annotationActions.closePopover();
    translations.dismissPopover();
    translations.closeSettings();
    setSettingsCategory(null);
    setBufferList(null);
    closeCommandPalette(false);
    setToolbarEditorDocument(openedInstance);
  }, [annotationActions, closeCommandPalette, openedInstance, readerOpen, translations]);
  const closeToolbarEditor = useCallback(() => {
    setToolbarEditorDocument(undefined);
    requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open]')) {
        shell.current?.querySelector<HTMLElement>('.annotation-pill:not([data-editing]) button:not(:disabled)')
          ?.focus({ preventScroll: true });
      }
    });
  }, []);
  useEffect(() => {
    if (!toolbarEditing) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || getReaderShortcut(event)?.command !== 'escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeToolbarEditor();
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [closeToolbarEditor, toolbarEditing]);
  const setTheme = useCallback((next: ReadingTheme, origin?: HTMLElement | null) => {
    if (next === preferences.theme) {
      // Cancel any pending transition to another theme if the reader clicked back to the current theme.
      abortActiveViewTransition(false);
      return;
    }
    const box = origin?.getBoundingClientRect();
    const shellNode = shell.current;
    // One frame without transitions, so hundreds of colors don't animate under the wipe (details §4.5).
    shellNode?.classList.add('theme-switching');
    requestAnimationFrame(() => requestAnimationFrame(() => shellNode?.classList.remove('theme-switching')));
    // The circle grows from the control that was used; flushSync is used only inside a live view transition.
    runViewTransition((inTransition) => {
      if (inTransition) flushSync(() => setPreferences({ theme: next }));
      else setPreferences({ theme: next });
    }, box && (box.width > 0 || box.height > 0)
      ? { origin: { x: box.left + box.width / 2, y: box.top + box.height / 2 } }
      : undefined);
  }, [preferences.theme, setPreferences]);
  const handoff = useRef<AbortController>(undefined);
  const deskCommit = useCallback((documentId: string, toDesk: boolean) => {
    handoff.current?.abort();
    const { signal } = handoff.current = new AbortController();
    const root = shell.current;
    if (!root || !canRunViewTransition()) return undefined;
    // Plan W7 · the motion never holds a document up: what isn't ready 200 ms after the click is left out.
    const ready = import('./components/library/deskTransition').then(({ prepareHandoff }) => prepareHandoff({
      documentId, toDesk, root, signal, loadViewer: workspacePane.preload, currentPage: () => readerActions.getReaderState().currentPage,
    })).catch(() => undefined);
    const late = new Promise<undefined>((resolve) => setTimeout(resolve, 200));
    return async (activate: () => void, opening?: AbortSignal) => {
      const commit = await Promise.race([ready, late]);
      if (signal.aborted || opening?.aborted) return;
      if (commit) await commit(activate, opening);
      else activate();
    };
  }, [readerActions]);
  const toggleDesk = useCallback(() => {
    const { deskOpen, opened, activeTabId, tabs } = readerActions.getReaderState();
    const tab = tabs.find(({ tabId }) => tabId === activeTabId);
    const documentId = opened?.docMeta.id ?? tab?.documentId;
    const commit = documentId ? deskCommit(documentId, !deskOpen) : undefined;
    if (deskOpen && !opened && tab) {
      void readerActions.switchTab(tab.tabId, commit);
      return;
    }
    const activate = deskOpen ? readerActions.closeDesk : readerActions.openDesk;
    if (commit) void commit(activate);
    else activate();
  }, [deskCommit, readerActions]);
  useEffect(() => {
    lastDocument.commit = (documentId) => {
      // First, so the motion knows where the page lands.
      returnToLibrary(documentId);
      return deskCommit(documentId, true);
    };
    return () => { lastDocument.commit = undefined; };
  }, [deskCommit]);
  const openingId = useRef<string>(undefined);
  const openDeskRecent = useCallback((meta: PdfDocumentMeta) => {
    // A second click on a document that is still loading would start it over.
    if (openingId.current === meta.id && readerActions.getReaderState().loading) return;
    openingId.current = meta.id;
    const commit = deskCommit(meta.id, false);
    const mine = handoff.current;
    void readerActions.openRecent(meta, undefined, commit).then((shown) => { if (!shown) mine?.abort(); });
  }, [deskCommit, readerActions]);
  const switchDeskTab = useCallback((tabId: string, documentId: string) => {
    void readerActions.switchTab(tabId, deskCommit(documentId, false));
  }, [deskCommit, readerActions]);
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
  // Warm closed side panels after a document opens so their first toggle does not leave a blank gap while loading.
  useEffect(() => {
    if (!readerOpen) return;
    const timer = setTimeout(() => {
      for (const panel of [leftSidebar, rightInspector]) void panel.preload().catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [readerOpen]);
  const toggleFocusMode = useCallback(() => {
    if (focused) {
      exitFocusMode();
    } else if (readerOpen) {
      preFocusPanels.current = { leftSidebarOpen, rightInspectorOpen };
      if (annotationActions.getSnapshot().activeTool !== 'select') annotationActions.setTool('select');
      translations.dismissPopover();
      setImmersiveChrome(false);
      setLampOverride(ambience.focusPreset.lamp && ambience.lamp.mode === 'off' ? lastLampMode() : null);
      setToolbarEditorDocument(undefined);
      setFocusMode(true);
    }
  }, [focused, exitFocusMode, readerOpen, leftSidebarOpen, rightInspectorOpen, annotationActions, translations, ambience]);
  const toggleLamp = useCallback(() => {
    endSkim();
    endPass();
    const current = effectiveLampMode(ambience.lamp.mode);
    const next = current === 'off' ? lastLampMode() : 'off';
    rememberLampMode(current);
    if (focused) setLampOverride(next);
    else setPreferences({ ambience: { ...ambience, lamp: { ...ambience.lamp, mode: next } } });
  }, [ambience, focused, setPreferences]);
  const toggleRuler = useCallback(() => {
    setPreferences({ ambience: { ...ambience, ruler: { ...ambience.ruler, enabled: !ambience.ruler.enabled } } });
  }, [ambience, setPreferences]);
  const shellCommands = useMemo<ShellCommands>(() => ({
    openPicker, openSearch, openSettings, openCommandPalette, openBufferList, openToolbarEditor,
    focused, toggleFocusMode, toggleLamp, toggleRuler, setTheme, toggleDesk, switchDeskTab,
  }), [openPicker, openSearch, openSettings, openCommandPalette, openBufferList, openToolbarEditor,
    focused, toggleFocusMode, toggleLamp, toggleRuler, setTheme, toggleDesk, switchDeskTab]);

  const [learningReady, setLearningReady] = useState(false);
  useEffect(() => registerServiceWorker((handle) => setPwaUpdate(handle)), []);
  useEffect(() => {
    const pruneCache = () => {
      setLearningReady(true);
      void translationStorage.pruneCache().catch(() => {});
    };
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
      source === 'backup' ? reloadReadingRhythm() : undefined,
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
    }, (count) => {
      if (active) history.showToast({ key: 'error.launchFiles', params: { count } });
    });
    return () => { active = false; };
  }, [openFiles, history]);

  const canUseWindowChord = readerOpen && !compactTouchUi && !toolbarEditing;
  const { windowChord } = useReaderShortcuts({
    readerActions, annotationActions, bookmarkActions, history, translations, vocab, t,
    opened, preferences, tabs, activeTabId, activeWindowId, deskOpen, focused, immersive,
    canUseWindowChord, shortcutsOpen, openPicker, openSearch, openShortcuts, setShortcutsOpen,
    setImmersiveChrome, setFocusSearch, toggleFocusMode, toggleLamp, toggleRuler, toggleAutoScroll, openCommandPalette,
  });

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
    activeWindowId, openedInstance, preferences.rotation, preferences.viewMode, preferences.doublePageCover,
    panels.leftSidebarOpen, showRail,
    panels.rightInspectorOpen, leftWidth, rightWidth, inspectorOverlay, focused, immersive,
  ].join(':');

  return (<ShellCommandsProvider value={shellCommands}>
    <div className="app-shell" ref={shell} style={{
      ...shellLayout,
      '--lamp-pane-dim': lamp.dim * INACTIVE_PANE_DIM_FACTOR, '--tabs-desk-offset': tabsDeskOffset,
    } as CSSProperties} data-theme={preferences.theme} data-tabs={showTabs}
      data-focus-mode={focused || undefined} data-tabs-at-rest={tabsAtRest || undefined}
      data-compact-touch-ui={compactTouchUi || undefined}
      data-reduced-glass={renderBudget.maxActivePdfRuntimes <= 1 || undefined}
      data-lamp={readerOpen && lampMode !== 'off' ? lampMode : undefined}
      data-warmth={warmthSchedule !== 'off' || undefined}
      data-paper-texture={paperTexture && !compactTouchUi || undefined}
      data-mobile-reader={mobileReader || undefined} data-immersive={immersive || undefined}
      data-reader-open={readerOpen ? 'true' : 'false'} data-volume-keys={ambience.volumeKeys}
      data-auto-scroll={autoScrollActive ? 'on' : 'off'}
      data-eye-rest={readerOpen && eyeRest ? 'true' : undefined} onDrop={handleDrop}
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
        <Presence show={!focused}><TopBar syncing={syncCount > 0} /></Presence>
        <DocumentTabs openPicker={openPicker} focusMode={focused} onExitFocusMode={exitFocusMode} onOpenBuffers={openBufferList} />
        {readerOpen && opened && (!showTabs || focused) && <ChromeProgressBar />}
      </div>
      <CiteHost />
      <LayoutsHost />
      {hasWorkspace && <div className="workspace" hidden={deskOpen}
        data-left={!focused && panels.leftSidebarOpen} data-right={!focused && panels.rightInspectorOpen}
        data-inspector-overlay={inspectorOverlay || undefined} data-rail={showRail || undefined}>
        {showRail && <SidebarRail openPicker={openPicker} openSearch={openSearch}
          tabCount={tabs.length} tabsVisible={showTabs} buffersOpen={Boolean(bufferList)} onOpenBuffers={openBufferList} />}
        {focusSearchOpen && <Suspense fallback={null}>
          <FocusSearchBar onClose={closeFocusSearch} />
          <FocusPanelInput request={focusSearch} />
        </Suspense>}
        {skimming ? <Suspense fallback={null}><SkimChip /></Suspense> :
        openedId && activeWindowId && (passing || passEmpty) ? <Suspense fallback={null}><PassChip documentId={openedId} paneId={activeWindowId} /></Suspense> :
        <Presence show={readerOpen && !focused && activeTool !== 'select'}>
          <div className="tool-mode-chip" role="group" aria-label={t(annotationToolLabels[activeTool])}>
            <span className="tool-mode-chip-label" role="status">{t(annotationToolLabels[activeTool])}</span>
            <button type="button" className="button" aria-pressed={toolLocked}
              onClick={() => annotationActions.setToolLocked(!toolLocked)}>{t('annot.continuous')}</button>
            <button type="button" className="button" aria-keyshortcuts="Escape"
              onClick={() => annotationActions.setTool('select')}>{t('annot.done')}</button>
          </div>
        </Presence>}
        <Presence show={narrow && !focused && (panels.leftSidebarOpen || panels.rightInspectorOpen)}>
          <div className="drawer-backdrop" aria-hidden="true"
            onClick={() => setPreferences({ leftSidebarOpen: false, rightInspectorOpen: false })} />
        </Presence>
        {/* Keyed by document: closing or switching one removes its panels at once, so no exit holds on to a closed PDF. */}
        <Presence key={`navigation-${opened?.instance}`} show={Boolean(opened && panels.leftSidebarOpen)}>{opened && <Suspense fallback={null}>
          <LeftSidebar opened={opened} hidden={focused} resizeHandle={leftResizeHandle} />
          {readerOpen && !focused && panelFocus?.id === 'reader-search-query' && panelFocus.instance === opened.instance
            && <FocusPanelInput request={panelFocus} onHandled={clearPanelFocus} />}
        </Suspense>}</Presence>
        <Suspense fallback={null}><SplitWorkspace pillShown={pillShown} immersive={immersive} focused={focused}
          onImmersiveTap={mobileReader && !focused ? toggleImmersive : undefined} /></Suspense>
        {readerOpen && opened && (toolbarEditing
          ? <Suspense fallback={<AnnotationPill opened={opened} focused={focused} items={toolbarItems} quiet={false} editing />}>
            <ToolbarCustomizeTray opened={opened} focused={focused} items={toolbarItems} onDone={closeToolbarEditor} />
          </Suspense>
          : !compactTouchUi && <AnnotationPill opened={opened} focused={focused} items={toolbarItems}
            quiet={focused || lampMode !== 'off' || autoScrollActive} />)}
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
        <Presence key={`inspector-${opened?.instance}`} show={Boolean(opened && panels.rightInspectorOpen)}>{opened && <Suspense fallback={null}>
          <RightInspector opened={opened} hidden={focused} overlay={inspectorOverlay} resizeHandle={rightResizeHandle} />
          {readerOpen && !focused && panelFocus?.id === 'manual-translation' && panelFocus.instance === opened.instance
            && <FocusPanelInput request={panelFocus} onHandled={clearPanelFocus} />}
        </Suspense>}</Presence>
      </div>}
      {!readerOpen && <WelcomeScreen openPicker={openPicker} openBackup={openBackup} dragging={dragging}
        onOpenRecent={openDeskRecent} onResume={toggleDesk} />}
      {!readerOpen && <WhatsNewCard />}
      {mobileReader && !focused && canGoBack && <button className="mobile-history-back" type="button" onClick={() => goBack()}>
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
      {readerOpen && compactTouchUi && ambience.edgeDimmer && <Suspense fallback={null}><TouchDimmer enabled /></Suspense>}
      <Presence show={readerOpen && autoScrollActive}><Suspense fallback={null}>
        <AutoScrollControl activeWindowId={activeWindowId} />
      </Suspense></Presence>
      <Presence show={Boolean(endCard)}>{endCard && <Suspense fallback={null}>
        <SessionEndCard key={endCard.id} session={endCard} theme={preferences.theme}
          onOpenWord={hasWorkspace ? openWordFromSession : undefined} />
      </Suspense>}</Presence>
      <Presence show={Boolean(readerOpen && eyeRest && !endCard)}>{eyeRest && <Suspense fallback={null}>
        <EyeRestCard key={eyeRest.key} />
      </Suspense>}</Presence>
      <LaunchSync readerReady={preferencesReady} runSync={runSync} />
      <ReviewHost />
      {learningReady && <Suspense fallback={null}><LearningRuntime /></Suspense>}
      {learningReady && <Suspense fallback={null}><DeskRuntime /></Suspense>}
      <SettingsHost category={settingsCategory} onCategory={setSettingsCategory}
        backup={{ onRestored: refreshWorkspace, onSync: runSync, syncing: syncCount > 0 }} />
      <Presence show={paletteOpen}><Suspense fallback={null}>
        <CommandPalette onClose={closeCommandPalette} />
      </Suspense></Presence>
      <Presence show={Boolean(bufferList)}>{bufferList && <Suspense fallback={null}>
        <BufferListPopover anchor={bufferList.anchor} onClose={closeBufferList} openPicker={openPicker} />
      </Suspense>}</Presence>
      {dragging && readerOpen && <div className="drop-overlay" aria-hidden="true">
        <Suspense fallback={null}><DropZoneArt art /></Suspense>
        <span className="drop-label"><Upload /> {t('app.dropToOpen')}</span>
      </div>}
      {(error || (storageStatus && !dismissedStorage)) && <div className="notification" role="alert">
        <TriangleAlert />
        <span>{error ? formatLocalizedMessage(t, error) : t('app.storageUnavailable')}</span>
        <IconButton label={t('app.dismissMessage')} onClick={error ? dismissError : () => setDismissedStorage(true)}><X /></IconButton>
      </div>}
      <ToastPortal><Presence show={Boolean(pwaUpdate)}>{pwaUpdate && <div className="pwa-update-toast float-rise" role="status">
        <RefreshCw aria-hidden="true" />
        <span>{t('pwa.updateReady')}</span>
        <button type="button" className="button primary" onClick={() => pwaUpdate.applyUpdate()}>{t('pwa.reload')}</button>
        <IconButton label={t('app.dismissMessage')} onClick={() => setPwaUpdate(null)}><X /></IconButton>
      </div>}</Presence></ToastPortal>
      {loading && !passwordPrompt && <div className="loading-status" role="status">
        <LoaderCircle className="spinner" />
        <div><strong>{t('app.openingPdf')}</strong><span>{loading}</span></div>
        <IconButton label={t('app.cancelOpening')} onClick={cancel}><X /></IconButton>
      </div>}
      <Presence show={Boolean(passwordPrompt)}>{passwordPrompt && <PasswordDialog name={passwordPrompt.name}
        incorrect={passwordPrompt.incorrect} submit={submitPassword} cancel={cancel} />}</Presence>
      {windowChord && canUseWindowChord && <div className="window-chord-hint" role="status" aria-live="polite">
        {t('windows.chordHint')}
      </div>}
      <ToastHost />
    </div>
  </ShellCommandsProvider>);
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

function PasswordDialog({ name, incorrect, submit, cancel }: {
  name: string; incorrect: boolean; submit: (password: string) => void; cancel: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState('');
  useModalDialog(dialog);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(value);
  }
  return <dialog ref={dialog} className="password-dialog scroll-area" aria-labelledby="password-heading" onCancel={cancel}>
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
