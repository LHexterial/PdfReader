import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { captureLayout, createLayout, currentLayout, freeName, nameError, updateLayout } from '../../core/layouts/deskLayouts';
import type { LayoutDraft, LayoutError } from '../../core/layouts/deskLayouts';
import { layoutLeaves } from '../../core/layouts/serialize';
import type { DeskLayout } from '../../core/phase29Contracts';
import { useI18n } from '../../i18n';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { Presence, useModalDialog } from '../../utils/presence';
import { onDialogBackdropClick } from './controls';
import { LayoutDiagram, useLayoutDocuments } from './LayoutDiagram';
import { useSavedLayouts } from './layoutsMenu';

export default function DeskLayoutDialog({ name, onClose }: { name?: string; onClose(): void }) {
  const layouts = useSavedLayouts();
  const reader = useReaderActions();
  const [show, setShow] = useState(true);
  // The windows as they were when the reader asked, positions included.
  const [draft] = useState(() => captureLayout(reader));
  useEffect(() => { if (!draft) onClose(); }, [draft, onClose]);
  if (!draft || !layouts) return null;
  return <Presence show={show} onExited={onClose}>
    <Editor draft={draft} layouts={layouts} suggested={name} onClose={() => setShow(false)} />
  </Presence>;
}

function Editor({ draft, layouts, suggested, onClose }: {
  draft: LayoutDraft; layouts: readonly DeskLayout[]; suggested?: string; onClose(): void;
}) {
  const { t } = useI18n();
  const history = useOptionalHistoryActions();
  const describe = useLayoutDocuments();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  useModalDialog(dialog);
  const [source] = useState(() => currentLayout(layouts, draft));
  const [name, setName] = useState(() => {
    if (suggested) return suggested;
    if (source) return source.name;
    const leaves = layoutLeaves(draft.tree);
    // The part before a subtitle: "Attention + 1".
    const title = describe(leaves[draft.activeLeaf].documentId).title.split(/[:：]\s/)[0];
    return freeName(layouts, title, text => leaves.length < 2 ? text : t('layouts.defaultName', { title: text, count: leaves.length - 1 }));
  });
  const [positions, setPositions] = useState(source?.positions ?? true);
  const [refused, setRefused] = useState<LayoutError>();
  const [busy, setBusy] = useState(false);
  const taken = name.trim() === source?.name ? undefined : nameError(layouts, name, source?.id);
  // `refused` answers one press of a button. It must not lock the other button.
  const error = refused ?? taken;
  const message = error === 'not-found' || !error ? undefined : error;
  const blank = !name.trim();

  async function save(asNew: boolean) {
    const problem = nameError(layouts, name, asNew ? undefined : source?.id);
    if (busy || blank) return;
    if (problem && (asNew || name.trim() !== source?.name)) {
      setRefused(problem);
      field.current?.select();
      return;
    }
    setBusy(true);
    try {
      const result = source && !asNew
        ? await updateLayout(source.id, { ...draft, name, positions }) : await createLayout(name, positions, draft);
      if ('error' in result) return setRefused(result.error);
      history?.showToast({ key: source && !asNew ? 'layouts.updated' : 'layouts.saved', params: { name: result.layout.name } });
      onClose();
    } catch {
      history?.showToast({ key: 'app.storageUnavailable' });
    } finally {
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="password-dialog layout-dialog scroll-area" aria-labelledby={id}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => onDialogBackdropClick(event, onClose)}>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); void save(!source); }}>
      <h2 id={id}>{t('layouts.dialogTitle')}</h2>
      <label htmlFor={id + '-name'}>{t('layouts.name')}</label>
      <input id={id + '-name'} ref={field} autoFocus value={name} autoComplete="off" onFocus={event => event.target.select()}
        aria-invalid={message ? true : undefined} aria-describedby={id + '-hint'}
        onChange={event => { setName(event.target.value); setRefused(undefined); }} />
      <p id={id + '-hint'} className="layout-hint" role="status">{message && t(message)}</p>
      <LayoutDiagram tree={draft.tree} activeLeaf={draft.activeLeaf} describe={describe} />
      <label className="layout-positions">
        <input type="checkbox" checked={positions} onChange={event => setPositions(event.target.checked)}
          aria-describedby={id + '-positions'} />
        <span>{t('layouts.positions')}</span>
        <small id={id + '-positions'}>{t('layouts.positionsHint')}</small>
      </label>
      <div className="dialog-actions">
        {source ? <>
          <button type="button" className="button secondary" disabled={busy || blank} onClick={() => void save(true)}>{t('layouts.saveAsNew')}</button>
          <button type="submit" className="button primary layout-update" disabled={busy || blank || !!taken}>
            <span>{t('layouts.update', { name: source.name })}</span></button>
        </> : <>
          <button type="button" className="button secondary" onClick={onClose}>{t('app.cancel')}</button>
          <button type="submit" className="button primary" disabled={busy || blank || !!taken}>{t('layouts.saveButton')}</button>
        </>}
      </div>
    </form>
  </dialog>;
}
