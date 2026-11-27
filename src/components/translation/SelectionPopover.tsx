import { useEffect, useLayoutEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { PdfDocumentMeta } from '../../types';
import { positionPopover } from '../../utils/positioning';
import { pdfSelectionSignature, readPdfSelection } from '../../utils/selection';
import { TranslationActions, TranslationCard } from './TranslationCard';
import { SelectionAnnotationActions } from './SelectionAnnotationActions';

export function SelectionPopover({ documentId, documentMeta, layout, onPin }: {
  documentId?: number;
  documentMeta?: PdfDocumentMeta;
  layout: string;
  onPin: () => void;
}) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const annotations = useAnnotationActions();
  const { activeTool } = useAnnotationStore();
  const { activeSelection, popoverOpen, query, result, error, pending, streamPreview, streamStopped } = useTranslationState();
  const root = useRef<HTMLElement>(null);
  const anchor = activeSelection?.anchorRect;

  useLayoutEffect(() => store.resetPdfSelection(), [documentId, store]);
  useLayoutEffect(() => store.dismissPopover(), [layout, store]);
  useLayoutEffect(() => {
    if (activeTool !== 'select') store.dismissPopover();
  }, [activeTool, store]);

  useEffect(() => {
    if (documentId === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let armed = false;
    let signature = '';

    const close = () => {
      clearTimeout(timer);
      armed = false;
      store.dismissPopover();
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (!armed || held || store.getSnapshot().settingsOpen || annotations.getSnapshot().activeTool !== 'select') return;
      timer = setTimeout(() => {
        if (annotations.getSnapshot().activeTool !== 'select') return;
        const selection = readPdfSelection();
        if (!selection) {
          store.dismissPopover();
          signature = '';
          return;
        }
        const next = pdfSelectionSignature(selection);
        if (next === signature) return;
        signature = next;
        store.select(selection);
      }, delay);
    };
    const pointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || root.current?.contains(event.target)) return;
      close();
      armed = Boolean(event.target.closest('.reader-scroll')
        && !event.target.closest('.annotation-placement, .annotation-marker'));
      held = armed;
      signature = '';
    };
    const pointerUp = () => {
      held = false;
      schedule(0);
    };
    const selectionChange = () => schedule(160);
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
      else if (event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)) {
        const anchorNode = window.getSelection()?.anchorNode;
        if ((event.target instanceof Element && event.target.closest('.reader-scroll'))
          || anchorNode?.parentElement?.closest('.reader-scroll')) {
          armed = true;
          schedule(160);
        }
      }
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Element && event.target.matches('.reader-scroll')) close();
    };
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('pointerup', pointerUp);
    document.addEventListener('pointercancel', pointerUp);
    document.addEventListener('selectionchange', selectionChange);
    document.addEventListener('keydown', keyDown);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', close);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointerup', pointerUp);
      document.removeEventListener('pointercancel', pointerUp);
      document.removeEventListener('selectionchange', selectionChange);
      document.removeEventListener('keydown', keyDown);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', close);
    };
  }, [documentId, store, annotations]);

  useLayoutEffect(() => {
    const card = root.current;
    if (!card || !anchor || !popoverOpen) return;
    const viewport = window.visualViewport;
    const position = () => {
      const view = {
        width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
        left: viewport?.offsetLeft, top: viewport?.offsetTop,
      };
      card.style.maxWidth = `${Math.max(0, view.width - 16)}px`;
      card.style.maxHeight = `${Math.max(0, view.height - 16)}px`;
      const { top, left, placement } = positionPopover(anchor, card.getBoundingClientRect(), view);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      card.dataset.placement = placement;
      card.style.visibility = 'visible';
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
  }, [anchor, popoverOpen]);

  if (!activeSelection || !popoverOpen) return null;
  return <section className="selection-popover" ref={root} aria-label={t('translate.selectedAria')}
    onMouseDown={(event) => event.preventDefault()}>
    <TranslationActions key={query} query={query} result={result} pending={pending} close={store.dismissPopover}
      pin={() => { store.dismissPopover(); onPin(); }}
      leading={documentMeta && <SelectionAnnotationActions selection={activeSelection} document={documentMeta}
        result={result} pending={pending} dismiss={store.dismissPopover} />} />
    <TranslationCard query={activeSelection.cleanedText} result={result} pending={pending} error={error}
      streamPreview={streamPreview} streamStopped={streamStopped} compact />
  </section>;
}
