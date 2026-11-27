import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { FileDown, FileText, LoaderCircle, RefreshCw, TriangleAlert, Upload, X } from 'lucide-react';
import { DocumentTabs } from './components/layout/DocumentTabs';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightInspector } from './components/layout/RightInspector';
import { TopBar } from './components/layout/TopBar';
import { WelcomeScreen } from './components/layout/WelcomeScreen';
import { IconButton } from './components/layout/controls';
import { SelectionPopover } from './components/translation/SelectionPopover';
import { stepScale } from './core/pdf/zoom';
import { syncStorage } from './core/storage/db';
import { useI18n } from './i18n';
import { consumeLaunchQueue, registerServiceWorker } from './platform/pwa';
import type { ServiceWorkerUpdateHandle } from './platform/pwa';
import { isMobileViewport, subscribeRuntimeViewport } from './platform/runtime';
import { AnnotationProvider, useAnnotationActions, useAnnotationStore } from './store/useAnnotationStore';
import { BookmarkProvider, useBookmarkActions } from './store/useBookmarkStore';
import { ReaderProvider, useReaderStore } from './store/useReaderStore';
import { TranslationProvider, useTranslationActions, useTranslationState } from './store/useTranslationStore';
import { VocabProvider, useVocabActions } from './store/useVocabStore';
import type { SyncSettings } from './types';
import { getReaderShortcut } from './utils/shortcuts';

const PdfViewer = lazy(() => import('./components/viewer/PdfViewer').then(({ PdfViewer }) => ({ default: PdfViewer })));
const MobileBottomBar = lazy(() => import('./components/layout/MobileBottomBar')
  .then(({ MobileBottomBar }) => ({ default: MobileBottomBar })));
const ShortcutsModal = lazy(() => import('./components/layout/ShortcutsModal')
  .then(({ ShortcutsModal }) => ({ default: ShortcutsModal })));
const WorkspaceBackupModal = lazy(() => import('./components/layout/WorkspaceBackupModal')
  .then(({ WorkspaceBackupModal }) => ({ default: WorkspaceBackupModal })));
const TranslationSettingsModal = lazy(() => import('./components/translation/TranslationSettingsModal')
  .then(({ TranslationSettingsModal }) => ({ default: TranslationSettingsModal })));

export default function App() {
  return <ReaderProvider><TranslationProvider><AnnotationProvider><BookmarkProvider><VocabProvider>
    <Workspace />
  </VocabProvider></BookmarkProvider></AnnotationProvider></TranslationProvider></ReaderProvider>;
}

function Workspace() {
  const {
    state, openFile, goToPage, goBack, goForward, switchTab, setLeftTab, setRightTab, setPreferences,
    cancel, dismissError, passwordPrompt, submitPassword, storageStatus,
    updateOpenedDocMeta, reloadFromStorage,
  } = useReaderStore();
  const { locale, t } = useI18n();
  const { opened, preferences, loading, error, tabs } = state;
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const mobileReader = mobile && Boolean(opened);
  const [immersiveChrome, setImmersiveChrome] = useState(false);
  const immersive = mobileReader && immersiveChrome;
  useEffect(() => {
    if (!mobileReader) setImmersiveChrome(false);
  }, [mobileReader]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const annotationActions = useAnnotationActions();
  const { nativeAnnotCount, nativeBannerDismissed, importingNative } = useAnnotationStore();
  const bookmarkActions = useBookmarkActions();
  const translations = useTranslationActions();
  const vocab = useVocabActions();
  const openedId = opened?.docMeta.id;
  const openedInstance = opened?.instance;
  useLayoutEffect(() => translations.changeDocument(), [translations, openedInstance]);
  useLayoutEffect(() => {
    void annotationActions.openDocument(openedId, opened ?? undefined);
    void bookmarkActions.openDocument(openedId);
  }, [annotationActions, bookmarkActions, openedId, openedInstance]);
  const shell = useRef<HTMLDivElement>(null);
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
    requestAnimationFrame(() => document.getElementById('reader-search-query')?.focus());
  }, [setLeftTab]);
  const pinTranslation = () => {
    translations.setInspectorMode('lookup');
    setRightTab('translate', true, true);
    requestAnimationFrame(() => document.getElementById('manual-translation')?.focus({ preventScroll: true }));
  };
  const openShortcuts = () => {
    translations.dismissPopover();
    setShortcutsOpen(true);
  };
  const openBackup = () => {
    translations.dismissPopover();
    setBackupOpen(true);
  };
  const toggleImmersive = () => {
    if (!immersive) setPreferences({ leftSidebarOpen: false, rightInspectorOpen: false });
    setImmersiveChrome(!immersive);
  };

  useEffect(() => registerServiceWorker((handle) => setPwaUpdate(handle)), []);
  const refreshWorkspace = useCallback(async (source: 'backup' | 'sync' = 'backup') => {
    await Promise.all([
      reloadFromStorage(source),
      annotationActions.reload(),
      bookmarkActions.reload(),
      vocab.reload(),
      translations.reload(),
    ]);
  }, [annotationActions, bookmarkActions, reloadFromStorage, translations, vocab]);

  const runSync = useCallback(async (settings: SyncSettings, signal?: AbortSignal) => {
    setSyncCount((count) => count + 1);
    try {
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
  }, [refreshWorkspace]);

  useEffect(() => {
    consumeLaunchQueue((files) => {
      for (const file of files) openFile(file);
    });
  }, [openFile]);

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    const shortcut = getReaderShortcut(event);
    if (!shortcut) return;
    const { command } = shortcut;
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
    if (command === 'switch-tab') {
      const targetTab = tabs[shortcut.index];
      if (!targetTab) return;
      event.preventDefault();
      void switchTab(targetTab.tabId);
      return;
    }
    if (!opened || command === 'highlight') return;
    if (command === 'escape') {
      const { activeTool } = annotationActions.getSnapshot();
      if (activeTool !== 'select' || translations.getSnapshot().popoverOpen) {
        annotationActions.setTool('select');
        translations.dismissPopover();
      } else if (immersive && !document.querySelector('dialog[open]')) setImmersiveChrome(false);
      else return;
    } else if (command === 'search') {
      openSearch();
    } else if (command === 'previous' || command === 'next') {
      const page = state.currentPage + (command === 'previous' ? -1 : 1);
      if (page >= 1 && page <= opened.docMeta.numPages) goToPage(page);
    } else if (command === 'history-back') {
      goBack();
    } else if (command === 'history-forward') {
      goForward();
    } else if (command === 'bookmark') {
      void bookmarkActions.togglePage(
        opened.docMeta.id,
        state.currentPage,
        t('bookmarks.defaultTitle', { page: state.currentPage }),
      );
    } else if (command === 'gloss') {
      vocab.setInlineGloss(!vocab.getSnapshot().showInlineGloss);
    } else {
      const scale = command === 'reset-zoom' ? 1 : stepScale(state.effectiveScale, command === 'zoom-in' ? 1 : -1);
      if (scale !== state.effectiveScale || command === 'reset-zoom') setPreferences({ fitMode: 'manual', scale });
    }
    event.preventDefault();
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleShortcut(event);
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const isFileDrag = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  function handleDrop(event: DragEvent) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    const file = files.find(({ type, name }) => type === 'application/pdf' || /\.pdf$/i.test(name)) ?? files[0];
    if (file) openFile(file);
  }

  return (
    <div className="app-shell" ref={shell} data-theme={preferences.theme} data-tabs={tabs.length >= 2}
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
      <input type="file" accept=".pdf,application/pdf" ref={picker} hidden aria-label={t('app.selectPdf')}
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (file) openFile(file);
        }} />
      <div className="reader-chrome" inert={immersive}>
        <TopBar
          openPicker={openPicker}
          openSearch={openSearch}
          openShortcuts={openShortcuts}
          openBackup={openBackup}
          syncing={syncCount > 0}
        />
        <DocumentTabs openPicker={openPicker} />
      </div>
      {opened ? <div className="workspace"
        data-left={preferences.leftSidebarOpen} data-right={preferences.rightInspectorOpen}
        data-inspector-overlay={state.inspectorOverlay || undefined}>
        {preferences.leftSidebarOpen && <LeftSidebar opened={opened} key={`navigation-${opened.instance}`} />}
        <Suspense fallback={<main className="viewer-wait" aria-busy="true" />}>
          <PdfViewer opened={opened} key={opened.instance} onImmersiveTap={mobileReader ? toggleImmersive : undefined} />
        </Suspense>
        {nativeAnnotCount > 0 && !nativeBannerDismissed && (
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
        {preferences.rightInspectorOpen && <RightInspector opened={opened} key={`inspector-${opened.instance}`} />}
      </div> : <WelcomeScreen openPicker={openPicker} openBackup={openBackup} dragging={dragging} />}
      {mobileReader && <Suspense fallback={null}>
        <MobileBottomBar immersive={immersive} onToggleImmersive={toggleImmersive} />
      </Suspense>}
      <SelectionPopover documentId={opened?.instance} documentMeta={opened?.docMeta}
        layout={`${state.effectiveScale}:${preferences.rotation}:${preferences.viewMode}:${preferences.leftSidebarOpen}:${preferences.rightInspectorOpen}`}
        onPin={pinTranslation} />
      <TranslationSettings />
      <LaunchSync readerReady={state.preferencesReady} runSync={runSync} />
      {backupOpen && <Suspense fallback={null}>
        <WorkspaceBackupModal
          onClose={() => setBackupOpen(false)}
          onRestored={refreshWorkspace}
          onSync={runSync}
          syncing={syncCount > 0}
        />
      </Suspense>}
      {shortcutsOpen && <Suspense fallback={null}>
        <ShortcutsModal onClose={() => setShortcutsOpen(false)} />
      </Suspense>}
      {dragging && <div className="drop-overlay" aria-hidden="true">
        <span><Upload /> {t('app.dropToOpen')}</span>
      </div>}
      {(error || (storageStatus && !dismissedStorage)) && <div className="notification" role="alert">
        <TriangleAlert />
        <span>{error || t('app.storageUnavailable')}</span>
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
