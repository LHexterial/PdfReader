import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { FileText, LoaderCircle, TriangleAlert, Upload, X } from 'lucide-react';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightInspector } from './components/layout/RightInspector';
import { ShortcutsModal } from './components/layout/ShortcutsModal';
import { TopBar } from './components/layout/TopBar';
import { WelcomeScreen } from './components/layout/WelcomeScreen';
import { IconButton } from './components/layout/controls';
import { stepScale } from './core/pdf/zoom';
import { ReaderProvider, useReaderStore } from './store/useReaderStore';
import { TranslationProvider, useTranslationActions } from './store/useTranslationStore';
import { AnnotationProvider, useAnnotationActions } from './store/useAnnotationStore';
import { VocabProvider, useVocabActions } from './store/useVocabStore';
import { SelectionPopover } from './components/translation/SelectionPopover';
import { TranslationSettingsModal } from './components/translation/TranslationSettingsModal';
import { getReaderShortcut } from './utils/shortcuts';

const PdfViewer = lazy(() => import('./components/viewer/PdfViewer').then(({ PdfViewer }) => ({ default: PdfViewer })));

export default function App() {
  return <ReaderProvider><TranslationProvider><AnnotationProvider><VocabProvider>
    <Workspace />
  </VocabProvider></AnnotationProvider></TranslationProvider></ReaderProvider>;
}

function Workspace() {
  const {
    state, openFile, goToPage, setLeftTab, setRightTab, setPreferences,
    cancel, dismissError, passwordPrompt, submitPassword, storageStatus,
  } = useReaderStore();
  const { opened, preferences, loading, error } = state;
  const annotationActions = useAnnotationActions();
  const translations = useTranslationActions();
  const vocab = useVocabActions();
  const openedId = opened?.docMeta.id;
  useLayoutEffect(() => { void annotationActions.openDocument(openedId); }, [annotationActions, openedId]);
  const picker = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [dismissedStorage, setDismissedStorage] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const openPicker = useCallback(() => picker.current?.click(), []);
  const openSearch = useCallback(() => {
    setLeftTab('search');
    requestAnimationFrame(() => document.getElementById('reader-search-query')?.focus());
  }, [setLeftTab]);
  const pinTranslation = () => {
    if (!preferences.rightInspectorOpen) setPreferences({ rightInspectorOpen: true });
    if (state.rightTab !== 'translate') setRightTab('translate');
    requestAnimationFrame(() => document.getElementById('manual-translation')?.focus({ preventScroll: true }));
  };
  const openShortcuts = () => {
    translations.dismissPopover();
    setShortcutsOpen(true);
  };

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
    if (!opened || command === 'highlight') return;
    if (command === 'escape') {
      const { activeTool } = annotationActions.getSnapshot();
      if (activeTool === 'select' && !translations.getSnapshot().popoverOpen) return;
      annotationActions.setTool('select');
      translations.dismissPopover();
    } else if (command === 'search') {
      openSearch();
    } else if (command === 'previous' || command === 'next') {
      const page = state.currentPage + (command === 'previous' ? -1 : 1);
      if (page >= 1 && page <= opened.docMeta.numPages) goToPage(page);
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
    <div className="app-shell" data-theme={preferences.theme} onDrop={handleDrop}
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
      <input type="file" accept=".pdf,application/pdf" ref={picker} hidden aria-label="Select a PDF"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (file) openFile(file);
        }} />
      <TopBar openPicker={openPicker} openSearch={openSearch} openShortcuts={openShortcuts} />
      {opened ? <div className="workspace"
        data-left={preferences.leftSidebarOpen} data-right={preferences.rightInspectorOpen}>
        {preferences.leftSidebarOpen && <LeftSidebar opened={opened} key={`navigation-${opened.instance}`} />}
        <Suspense fallback={<main className="viewer-wait" aria-busy="true" />}>
          <PdfViewer opened={opened} key={opened.instance} />
        </Suspense>
        {preferences.rightInspectorOpen && <RightInspector opened={opened} key={`inspector-${opened.instance}`} />}
      </div> : <WelcomeScreen openPicker={openPicker} dragging={dragging} />}
      <SelectionPopover documentId={opened?.instance} documentMeta={opened?.docMeta}
        layout={`${state.effectiveScale}:${preferences.rotation}:${preferences.viewMode}:${preferences.leftSidebarOpen}:${preferences.rightInspectorOpen}`}
        onPin={pinTranslation} />
      <TranslationSettingsModal />
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {dragging && <div className="drop-overlay" aria-hidden="true">
        <span><Upload /> Drop to open PDF</span>
      </div>}
      {(error || (storageStatus && !dismissedStorage)) && <div className="notification" role="alert">
        <TriangleAlert />
        <span>{error || 'Local storage is unavailable. Reading still works in this session.'}</span>
        <IconButton label="Dismiss message" onClick={error ? dismissError : () => setDismissedStorage(true)}><X /></IconButton>
      </div>}
      {loading && !passwordPrompt && <div className="loading-status" role="status">
        <LoaderCircle className="spinner" />
        <div><strong>Opening PDF</strong><span>{loading}</span></div>
        <IconButton label="Cancel opening" onClick={cancel}><X /></IconButton>
      </div>}
      {passwordPrompt && <PasswordDialog name={passwordPrompt.name} incorrect={passwordPrompt.incorrect}
        submit={submitPassword} cancel={cancel} />}
    </div>
  );
}

function PasswordDialog({ name, incorrect, submit, cancel }: {
  name: string; incorrect: boolean; submit: (password: string) => void; cancel: () => void;
}) {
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
      <h2 id="password-heading">Unlock PDF</h2>
      <p>{name} is password protected.</p>
      <label htmlFor="pdf-password">Password</label>
      <input id="pdf-password" type="password" value={value} onChange={(event) => setValue(event.target.value)}
        aria-invalid={incorrect} required autoFocus />
      {incorrect && <p className="password-error" role="alert">That password did not unlock the PDF.</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={cancel}>Cancel</button>
        <button type="submit" className="button primary">Unlock</button>
      </div>
    </form>
  </dialog>;
}
