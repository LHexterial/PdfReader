import { useId, useRef, type KeyboardEvent } from 'react';
import { Ellipsis, StickyNote } from 'lucide-react';
import { annotationColorOptions } from '../../../core/pdf/annotationStyles';
import { useI18n } from '../../../i18n';
import { useAnnotationActions } from '../../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../../store/useAnnotationEditor';
import type { AnnotationRecord } from '../../../types';
import { copyToClipboard } from '../../../utils/clipboard';
import { ColorDot } from '../../annotations/ColorDot';
import { Popover } from '../../layout/controls';
import { QuoteGrip } from '../QuoteGrip';
import { useNoteDrag } from '../useDragQuote';
import { MarginEditor } from './MarginEditor';

export function NoteText({ note }: { note: AnnotationRecord }) {
  return <div className="margin-text scroll-area">{note.kind === 'note' && <StickyNote aria-hidden="true" />}{note.comment}</div>;
}

function arrows(event: KeyboardEvent<HTMLDivElement>) {
  const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
  if (!step || event.altKey) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  buttons[(buttons.indexOf(event.target as HTMLButtonElement) + step + buttons.length) % buttons.length].focus();
}

export function MarginNote({ note, editing, edit, exit, full, clipped, expand, remove }: {
  note: AnnotationRecord; editing: boolean; edit(): void; exit(): void;
  full: boolean; clipped: boolean; expand(): void; remove(): void;
}) {
  const { t, locale } = useI18n();
  const actions = useAnnotationActions();
  const panel = useAnnotationEditor();
  const description = useId();
  const article = useRef<HTMLElement>(null);
  const drag = useNoteDrag()(note);
  return <article className="margin-note" data-full={full || undefined} data-color={note.color} ref={article} tabIndex={0}
    aria-describedby={description} aria-keyshortcuts="Enter"
    onDoubleClick={event => { if (!(event.target as Element).closest('button,textarea')) edit(); }}
    onKeyDown={event => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter') { event.preventDefault(); edit(); }
    }}>
    <span className="visually-hidden" id={description}>{note.kind === 'note' ? t('margin.sticky')
      : note.kind === 'area' ? t('margin.onArea', { page: note.pageNumber.toLocaleString(locale) })
      : t('margin.on', { quote: Array.from(note.quote).slice(0, 80).join('') })}</span>
    {editing ? <MarginEditor note={note} onExit={() => {
      if (document.activeElement === article.current?.querySelector('textarea')) article.current?.focus({ preventScroll: true });
      exit();
    }} /> : <>
      {drag && <QuoteGrip {...drag} />}
      <NoteText note={note} />
      {clipped && <button className="margin-more hit" onClick={expand}>{t('margin.readMore')}</button>}
      <Popover className="margin-menu" label={t('margin.menuAria')} trigger={<Ellipsis />}>
        {dismiss => <div onKeyDown={arrows}>
          <div className="margin-colors" role="group" aria-label={t('margin.changeColor')}>
            {annotationColorOptions.map(color => <ColorDot key={color} color={color} aria-pressed={note.color === color}
              onClick={() => { dismiss(); void actions.update(note, { color }); }} />)}
          </div>
          <button onClick={() => { dismiss(); panel(note); }}>{t('margin.showInPanel')}</button>
          <button onClick={() => { dismiss(); void copyToClipboard(note.comment); }}>{t('margin.copy')}</button>
          <button onClick={() => { dismiss(); remove(); }}>{t('margin.delete')}</button>
        </div>}
      </Popover>
    </>}
  </article>;
}
