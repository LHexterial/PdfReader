import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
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
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { activeSelection, popoverOpen, query, result, error, pending, streamPreview, streamStopped } = useTranslationState();
  const root = useRef<HTMLElement>(null);
  const closeSelection = useRef(store.dismissPopover);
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
    let reader: Element | null = null;
    let scrollOrigin: { x: number; y: number } | undefined;

    const close = () => {
      clearTimeout(timer);
      armed = false;
      held = false;
      scrollOrigin = undefined;
      store.dismissPopover();
    };
    closeSelection.current = close;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (!armed || held || store.getSnapshot().settingsOpen || annotations.getSnapshot().activeTool !== 'select') return;
      timer = setTimeout(() => {
        if (annotations.getSnapshot().activeTool !== 'select') return;
        const selection = readPdfSelection();
        if (!selection) {
          if (!compactTouchUi) {
            store.dismissPopover();
            signature = '';
          }
          return;
        }
        const next = pdfSelectionSignature(selection);
        if (next === signature) return;
        signature = next;
        if (reader) scrollOrigin = { x: reader.scrollLeft, y: reader.scrollTop };
        store.select(selection);
      }, delay);
    };
    const pointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || root.current?.contains(event.target)) return;
      const stage = event.target.closest('.reader-scroll');
      if (compactTouchUi && store.getSnapshot().popoverOpen) {
        // A finger may be starting a scroll or moving a native selection handle.
        if (stage) held = armed = true;
        return;
      }
      close();
      reader = stage;
      armed = Boolean(stage && !event.target.closest('.annotation-placement, .annotation-marker, .pdf-link-hotspot'));
      held = armed;
      if (!compactTouchUi || window.getSelection()?.isCollapsed) signature = '';
    };
    const pointerUp = () => {
      held = false;
      schedule(0);
    };
    const selectionChange = () => schedule(160);
    const outsideClick = (event: MouseEvent) => {
      if (compactTouchUi && store.getSnapshot().popoverOpen
        && event.target instanceof Node && !root.current?.contains(event.target)) close();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
      else if (event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)) {
        const anchorNode = window.getSelection()?.anchorNode;
        if ((event.target instanceof Element && event.target.closest('.reader-scroll'))
          || anchorNode?.parentElement?.closest('.reader-scroll')) {
          reader = anchorNode?.parentElement?.closest('.reader-scroll')
            ?? (event.target instanceof Element ? event.target.closest('.reader-scroll') : null);
          armed = true;
          schedule(160);
        }
      }
    };
    const scroll = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.matches('.reader-scroll')) return;
      if (!compactTouchUi) close();
      else if (store.getSnapshot().popoverOpen) {
        const { scrollLeft, scrollTop } = event.target;
        scrollOrigin ??= { x: scrollLeft, y: scrollTop };
        if (Math.hypot(scrollLeft - scrollOrigin.x, scrollTop - scrollOrigin.y) >= 24) close();
      }
    };
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('pointerup', pointerUp);
    document.addEventListener('pointercancel', pointerUp);
    document.addEventListener('selectionchange', selectionChange);
    document.addEventListener('click', outsideClick, true);
    document.addEventListener('keydown', keyDown);
    document.addEventListener('scroll', scroll, true);
    if (!compactTouchUi) window.addEventListener('resize', close);
    return () => {
      closeSelection.current = store.dismissPopover;
      clearTimeout(timer);
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointerup', pointerUp);
      document.removeEventListener('pointercancel', pointerUp);
      document.removeEventListener('selectionchange', selectionChange);
      document.removeEventListener('click', outsideClick, true);
      document.removeEventListener('keydown', keyDown);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', close);
    };
  }, [documentId, store, annotations, compactTouchUi]);

  useLayoutEffect(() => {
    const card = root.current;
    if (!card || !anchor || !popoverOpen || compactTouchUi) return;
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
      for (const property of ['left', 'top', 'max-width', 'max-height', 'visibility']) card.style.removeProperty(property);
      delete card.dataset.placement;
      observer?.disconnect();
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor, popoverOpen, compactTouchUi]);

  if (!activeSelection || !popoverOpen) return null;
  return <section className="selection-popover" ref={root} data-sheet={compactTouchUi || undefined}
    aria-label={t(compactTouchUi ? 'mobile.selectionAria' : 'translate.selectedAria')}
    onMouseDown={(event) => event.preventDefault()}>
    <TranslationActions key={query} query={query} result={result} pending={pending}
      close={() => closeSelection.current()} closeLabel={compactTouchUi ? t('mobile.closeSelection') : undefined}
      pin={() => { closeSelection.current(); onPin(); }}
      leading={documentMeta && <SelectionAnnotationActions selection={activeSelection} document={documentMeta}
        result={result} pending={pending} dismiss={() => closeSelection.current()} />} />
    <TranslationCard query={activeSelection.cleanedText} result={result} pending={pending} error={error}
      streamPreview={streamPreview} streamStopped={streamStopped} compact />
  </section>;
}
