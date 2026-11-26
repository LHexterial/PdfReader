import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { FileText, LoaderCircle, TriangleAlert, Upload, X } from 'lucide-react';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightInspector } from './components/layout/RightInspector';
import { TopBar } from './components/layout/TopBar';
import { WelcomeScreen } from './components/layout/WelcomeScreen';
import { IconButton } from './components/layout/controls';
import { lazy, Suspense } from 'react';
import { ReaderProvider, useReaderStore } from './store/useReaderStore';
import { TranslationProvider } from './store/useTranslationStore';
import { AnnotationProvider, useAnnotationActions } from './store/useAnnotationStore';
import { VocabProvider } from './store/useVocabStore';
import { SelectionPopover } from './components/translation/SelectionPopover';
import { TranslationSettingsModal } from './components/translation/TranslationSettingsModal';

const PdfViewer = lazy(() => import('./components/viewer/PdfViewer').then(({ PdfViewer }) => ({ default: PdfViewer })));

export default function App() {
  return <ReaderProvider><TranslationProvider><AnnotationProvider><VocabProvider>
    <Workspace />
  </VocabProvider></AnnotationProvider></TranslationProvider></ReaderProvider>;
}

function Workspace() {
  const {
    state, openFile, setLeftTab, setRightTab, setPreferences, cancel, dismissError, passwordPrompt, submitPassword, storageStatus,
  } = useReaderStore();
  const { opened, preferences, loading, error } = state;
  const annotationActions = useAnnotationActions();
  const openedId = opened?.docMeta.id;
  useLayoutEffect(() => { void annotationActions.openDocument(openedId); }, [annotationActions, openedId]);
  const picker = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [dismissedStorage, setDismissedStorage] = useState(false);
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
  const hasDocument = Boolean(opened);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (!event.metaKey && !event.ctrlKey) || event.altKey || passwordPrompt) return;
      const key = event.key.toLowerCase();
      if (key === 'o') {
        event.preventDefault();
        openPicker();
      } else if (key === 'f' && hasDocument) {
        event.preventDefault();
        openSearch();
      }
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [hasDocument, openPicker, openSearch, passwordPrompt]);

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
      <TopBar openPicker={openPicker} openSearch={openSearch} />
      {opened ? <div className="workspace"
        data-left={preferences.leftSidebarOpen} data-right={preferences.rightInspectorOpen}>
        {preferences.leftSidebarOpen && <LeftSidebar opened={opened} key={opened.instance} />}
        <Suspense fallback={<main className="viewer-wait" aria-busy="true" />}>
          <PdfViewer opened={opened} key={opened.instance} />
        </Suspense>
        {preferences.rightInspectorOpen && <RightInspector opened={opened} key={opened.instance} />}
      </div> : <WelcomeScreen openPicker={openPicker} dragging={dragging} />}
      <SelectionPopover documentId={opened?.instance} documentMeta={opened?.docMeta}
        layout={`${state.effectiveScale}:${preferences.rotation}:${preferences.viewMode}:${preferences.leftSidebarOpen}:${preferences.rightInspectorOpen}`}
        onPin={pinTranslation} />
      <TranslationSettingsModal />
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
