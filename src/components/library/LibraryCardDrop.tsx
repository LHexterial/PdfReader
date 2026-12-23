import { lazy, Suspense, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { JSX } from 'react';
import { reattachFile } from '../../core/library/reattach';
import { isPdfFile } from '../../core/pdf/document';
import { useI18n } from '../../i18n';
import type { PageTarget } from '../../store/readerState';
import { useOptionalHistoryActions, type HistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import type { PdfDocumentMeta } from '../../types';
import { motionDuration } from '../../utils/motionTokens';
import { useModalDialog } from '../../utils/presence';
import { onDialogBackdropClick } from '../layout/controls';
import { deskHost, waitForDeskHost } from './CacheNotices';
import './LibraryCardDrop.css';

const DropZoneArt = lazy(() => import('../ornaments/DropZoneArt'));

interface Mismatch {
  name: string;
  file: File;
  openFiles(files: File[]): void;
}

function DifferentFileDialog({ name, file, openFiles, close }: Mismatch & { close(): void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useModalDialog(dialog);
  return <dialog ref={dialog} className="password-dialog different-file-dialog scroll-area"
    aria-labelledby={id} aria-describedby={id + '-body'} onCancel={close}
    onKeyDown={event => event.stopPropagation()}
    onClick={event => {
      event.stopPropagation();
      onDialogBackdropClick(event, close);
    }}>
    <h2 id={id}>{t('library.differentFile')}</h2>
    <p id={id + '-body'}>{t('library.differentFileBody', { file: file.name, name })}</p>
    <div className="dialog-actions">
      <button type="button" className="button secondary" onClick={close}>{t('app.cancel')}</button>
      <button type="button" className="button primary" onClick={() => {
        close();
        openFiles([file]);
      }}>{t('library.openAsNew')}</button>
    </div>
  </dialog>;
}

export interface FileToGoTarget {
  page: number;
  rect?: [number, number, number, number];
}

function pickPdf(): Promise<File | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf';
    input.hidden = true;
    document.body.append(input);
    let timer: number | undefined;
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      input.remove();
    }
    function finish() {
      cleanup();
      resolve(input.files?.[0] ?? null);
    }
    // Some pickers restore window focus before dispatching change and omit cancel.
    function onFocus() {
      timer = window.setTimeout(finish, 300);
    }
    input.onchange = input.oncancel = finish;
    window.addEventListener('focus', onFocus, { once: true });
    try {
      input.click();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function openFileToGo(
  meta: PdfDocumentMeta,
  target: FileToGoTarget,
  options?: {
    openAt?: (meta: PdfDocumentMeta, target: PageTarget) => Promise<boolean> | void;
    openFiles?: (files: File[]) => void;
    history?: HistoryActions;
    pickFile?: () => Promise<File | null>;
  },
): Promise<'reattached' | 'different' | 'cancelled' | 'error'> {
  try {
    const file = await (options?.pickFile ?? pickPdf)();
    if (!file) return 'cancelled';
    const result = await reattachFile(meta, file);
    const needsHost = result === 'different' || (result === 'reattached' && !options?.openAt);
    const host = needsHost ? await waitForDeskHost() : deskHost;
    const history = options?.history ?? host?.history;
    if (result === 'different') {
      if (!host) return 'error';
      host.showMismatch(<DifferentFileDialog name={meta.name} file={file}
        openFiles={options?.openFiles ?? host.openFiles} close={() => host.showMismatch(null)} />);
    } else if (result === 'reattached') {
      const openAt = options?.openAt ?? host?.openRecent;
      if (!openAt) return 'error';
      const destination: PageTarget = { page: target.page };
      if (target.rect) {
        const [x, y, width, height] = target.rect;
        destination.rect = { x, y, width, height };
      }
      history?.showToast({ key: 'library.reattached', params: { name: meta.name } });
      if (await openAt(meta, destination) === false) return 'error';
    } else {
      history?.showToast({ key: 'app.storageUnavailable' });
    }
    return result;
  } catch {
    (options?.history ?? deskHost?.history)?.showToast({ key: 'app.storageUnavailable' });
    return 'error';
  }
}

function isFileDrag({ dataTransfer }: DragEvent) {
  return dataTransfer?.types.includes('Files') && !dataTransfer.types.includes('application/x-lexipdf-library-cards');
}

export function LibraryCardDrop(props: { meta: PdfDocumentMeta; onReattached(meta: PdfDocumentMeta): void }): JSX.Element | null {
  const { meta, onReattached } = props;
  const { t } = useI18n();
  const history = useOptionalHistoryActions();
  const { openFiles } = useReaderActions();
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [different, setDifferent] = useState<File | null>(null);

  async function attach(file: File) {
    const card = picker.current?.closest<HTMLElement>('.library-card');
    // A layout can hold a document that has left the Library, and then only the file knows its name.
    const result = await reattachFile(meta.size ? meta : { ...meta, name: file.name, size: file.size }, file);
    if (result === 'different') {
      setDifferent(file);
    } else if (result === 'error') {
      history?.showToast({ key: 'app.storageUnavailable' });
    } else {
      if (card?.isConnected) {
        card.dataset.state = 'reattached';
        const duration = motionDuration(3);
        if (duration) await new Promise(resolve => setTimeout(resolve, duration));
      }
      history?.showToast({ key: 'library.reattached', params: { name: meta.name } });
      onReattached(meta);
    }
  }

  const onFile = useEffectEvent(attach);
  useEffect(() => {
    const input = picker.current!;
    const card = input.closest<HTMLElement>('.library-card, .spine, .missing-pane');
    let depth = 0;
    function open(event: Event) {
      if ((event as CustomEvent<{ documentId: string }>).detail?.documentId === meta.id) input.click();
    }
    function drag(event: DragEvent) {
      if (!isFileDrag(event)) return;
      event.stopPropagation();
      event.preventDefault();
      if (event.type === 'dragenter') {
        if (++depth === 1) setOver(true);
      } else if (event.type === 'dragleave') {
        depth = Math.max(0, depth - 1);
        if (!depth) setOver(false);
      } else if (event.type === 'dragover') {
        event.dataTransfer!.dropEffect = 'copy';
      } else {
        depth = 0;
        setOver(false);
        const file = Array.from(event.dataTransfer!.files).find(isPdfFile);
        if (file) void onFile(file);
      }
    }
    const events = ['dragenter', 'dragleave', 'dragover', 'drop'] as const;
    for (const type of events) card?.addEventListener(type, drag);
    window.addEventListener('lexipdf:open-ghost-file', open);
    return () => {
      for (const type of events) card?.removeEventListener(type, drag);
      window.removeEventListener('lexipdf:open-ghost-file', open);
    };
  }, [meta.id]);

  const label = t('library.dropToOpen', { name: meta.name });
  return <>
    <input hidden ref={picker} type="file" accept="application/pdf" onClick={event => event.stopPropagation()}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void attach(file);
      }} />
    {over && <span className="library-card-crops" role="status" aria-label={label}>
      <Suspense fallback={null}><DropZoneArt /></Suspense>
      <span className="visually-hidden">{label}</span>
    </span>}
    {different && <DifferentFileDialog name={meta.name} file={different} openFiles={openFiles} close={() => setDifferent(null)} />}
  </>;
}
