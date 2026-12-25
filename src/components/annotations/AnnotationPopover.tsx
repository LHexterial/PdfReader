import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { ArrowUpRight, TextQuote, Trash2, X } from 'lucide-react';
import { runCommand } from '../../core/commands/catalogue';
import { RegionRecognize } from '../icons';
import { ColorMeanings } from '../icons/craft';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { annotationKindLabel, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import type { AnnotationPopoverState } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { useAreaRecognition } from '../../store/useAreaRecognition';
import { useColorMeanings } from '../../store/meaningsView';
import { resolveAmbience } from '../../store/readerState';
import { useOptionalReaderSelector } from '../../store/useReaderStore';
import type { AnnotationRecord } from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { panelSize, positionPopover } from '../../utils/positioning';
import { getActiveReader } from '../../utils/readerDom';
import { useSheetDragDismiss } from '../../utils/useSheetDragDismiss';
import { useTransientState } from '../../utils/useTransientState';
import { CopyStateIcon, IconButton, useCopyConfirmation } from '../layout/controls';
import { Presence, usePresenceClosing } from '../../utils/presence';
import { ColorDot } from './ColorDot';
import { useMeaningsEditor } from './MeaningsSwitch';
import { NoteCommentField } from './NoteCommentField';
import './meaningTag.css';

export function AnnotationPopover({ documentId, layout, focusMode }: {
  documentId?: string;
  layout: string;
  focusMode: boolean;
}) {
  const actions = useAnnotationActions();
  const { documentId: currentId, activePopover, annotations } = useAnnotationStore();
  const effectiveScale = useOptionalReaderSelector((state) => state?.state.effectiveScale);
  const fullLayout = effectiveScale === undefined ? layout : `${layout}:${effectiveScale}`;
  const previousLayout = useRef(fullLayout);
  useLayoutEffect(() => {
    if (previousLayout.current !== fullLayout) actions.closePopover();
    previousLayout.current = fullLayout;
  }, [actions, fullLayout]);

  const note = documentId && currentId === documentId && activePopover
    ? annotations.find(({ id, pageNumber }) => id === activePopover.id && pageNumber === activePopover.pageNumber)
    : undefined;
  return <Presence show={Boolean(note)}>
    {note && activePopover && <AnnotationCard key={note.id} note={note} popover={activePopover} focusMode={focusMode} />}
  </Presence>;
}

function AnnotationCard({ note, popover, focusMode }: {
  note: AnnotationRecord;
  popover: AnnotationPopoverState;
  focusMode: boolean;
}) {
  const { locale, t } = useI18n();
  const closing = usePresenceClosing();
  const actions = useAnnotationActions();
  const openEditor = useAnnotationEditor();
  const recognizeArea = useAreaRecognition();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const root = useRef<HTMLElement>(null);
  const comment = useRef<HTMLTextAreaElement>(null);
  const [copyStatus, setCopyStatus] = useTransientState<MessageKey>();
  const [copyConfirmed, confirmCopy] = useCopyConfirmation();
  const [quoteConfirmed, confirmQuote] = useCopyConfirmation();
  const quoteFormat = useOptionalReaderSelector((store) => store && resolveAmbience(store.state.preferences).paper.quoteFormat);
  const meaning = useColorMeanings()[note.color];
  const editor = useMeaningsEditor();
  const kind = annotationKindLabel(locale, note.kind);
  const labels = { kind: locale === 'en' ? kind.toLowerCase() : kind };
  const hasQuote = Boolean(note.quote.trim());

  async function copy(text: string, confirm: () => void) {
    setCopyStatus();
    const copied = await copyToClipboard(text);
    if (copied) confirm();
    setCopyStatus(copied ? 'app.copied' : 'app.clipboardUnavailable', copied);
  }

  useSheetDragDismiss(root, compactTouchUi && !closing, actions.closePopover);

  useLayoutEffect(() => {
    const card = root.current!;
    if (compactTouchUi) {
      for (const property of ['left', 'top', 'max-width', 'max-height']) card.style.removeProperty(property);
      delete card.dataset.placement;
    }
    if (compactTouchUi || closing) return;
    const viewport = window.visualViewport;
    const position = () => {
      const view = {
        width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
        left: viewport?.offsetLeft, top: viewport?.offsetTop,
      };
      card.style.maxWidth = `${Math.max(0, view.width - 16)}px`;
      card.style.maxHeight = `${Math.max(0, view.height - 16)}px`;
      const { top, left, placement } = positionPopover(popover.anchorRect, panelSize(card), view);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      card.dataset.placement = placement;
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(card);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [popover, compactTouchUi, closing]);

  useLayoutEffect(() => {
    if (!closing && popover.focusComment) comment.current?.focus({ preventScroll: true });
  }, [popover, closing]);

  useLayoutEffect(() => {
    const card = root.current!;
    if (closing) return;
    const reader = getActiveReader();
    const scrollLeft = reader?.scrollLeft ?? 0;
    const scrollTop = reader?.scrollTop ?? 0;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !card.contains(event.target)) actions.closePopover();
    };
    const click = (event: MouseEvent) => {
      // Pointer clicks are handled on pointerdown, before a page hit can open the card.
      if (event.detail === 0) outside(event);
    };
    const scroll = () => {
      if (reader && Math.hypot(reader.scrollLeft - scrollLeft, reader.scrollTop - scrollTop) > 32) {
        actions.closePopover();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', click, true);
    reader?.addEventListener('scroll', scroll);
    if (!compactTouchUi) window.addEventListener('resize', actions.closePopover);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', click, true);
      reader?.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', actions.closePopover);
    };
  }, [actions, popover, compactTouchUi, closing]);

  return <section className={compactTouchUi ? "annotation-popover" : "annotation-popover float-rise"} ref={root} aria-label={t('annot.popoverAria')}
    data-sheet={compactTouchUi || undefined} data-color={note.color}>
    <div className="float-scroll scroll-area">
      <div className="annotation-popover-tools">
        <div className="annotation-popover-colors" role="group" aria-label={t('notes.colorSelectAria', labels)}>
          {annotationColorOptions.map((color) => <ColorDot key={color} color={color} aria-pressed={note.color === color}
            onClick={() => void actions.update(note, { color })} />)}
          <IconButton label={t('meanings.edit')} aria-expanded={Boolean(editor.Editor)}
            onClick={() => editor.Editor ? editor.close() : void editor.open()}><ColorMeanings /></IconButton>
        </div>
        <div className="annotation-popover-actions">
          {hasQuote && <IconButton label={t('annot.copyQuote')} onClick={() => void copy(note.quote, confirmCopy)}>
            <CopyStateIcon copied={copyConfirmed} /></IconButton>}
          {hasQuote && <IconButton label={t('annot.copyAsQuote')} onClick={async () => {
            const quote = await runCommand('format_quote', { annotationId: note.id, format: quoteFormat },
              { documentId: note.documentId, locale });
            if (typeof quote === 'string') await copy(quote, confirmQuote);
          }}><CopyStateIcon copied={quoteConfirmed} icon={<TextQuote />} /></IconButton>}
          {!focusMode && note.kind === 'area' && note.rects.length > 0 &&
            <IconButton label={t('phase7.recognizeArea')} onClick={() => {
              actions.closePopover();
              recognizeArea(note);
            }}><RegionRecognize /></IconButton>}
          {!focusMode && <IconButton label={t('annot.openInNotes')} onClick={() => {
            actions.closePopover();
            openEditor(note);
          }}><ArrowUpRight /></IconButton>}
          <IconButton label={t('notes.deleteAria', labels)} onClick={() => {
            actions.closePopover();
            void actions.remove(note);
          }}><Trash2 /></IconButton>
          <IconButton label={t('annot.closePopover')} onClick={actions.closePopover}><X /></IconButton>
        </div>
      </div>
      {editor.Editor ? <editor.Editor /> : <>
        {meaning && <span className="meaning-tag">{meaning}</span>}
        {hasQuote && <blockquote>{note.quote}</blockquote>}
        <NoteCommentField note={note} inputRef={comment} label={t('notes.commentAria', labels)}
          placeholder={t('notes.commentPlaceholder')} />
      </>}
      {hasQuote && <span className="annotation-popover-status" role="status">{copyStatus && t(copyStatus)}</span>}
    </div>
  </section>;
}
