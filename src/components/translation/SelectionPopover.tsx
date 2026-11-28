import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { PdfDocumentMeta } from '../../types';
import { positionPopover } from '../../utils/positioning';
import { pdfSelectionSignature, readPdfSelection } from '../../utils/selection';
import { useSheetDragDismiss } from '../../utils/useSheetDragDismiss';
import { TranslationActions, TranslationCard } from './TranslationCard';
import { SelectionAnnotationActions } from './SelectionAnnotationActions';

export function SelectionPopover({ documentId, documentMeta, layout, onPin }: {
  documentId?: number;
  documentMeta?: PdfDocumentMeta;
  layout: string;
  onPin?: () => void;
}) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const annotations = useAnnotationActions();
  const { activeTool, activePopover } = useAnnotationStore();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { activeSelection, popoverOpen, query, result, error, pending, streamPreview, streamStopped } = useTranslationState();
  const root = useRef<HTMLElement>(null);
  const closeSelection = useRef(store.dismissPopover);
  const anchor = activeSelection?.anchorRect;

  useSheetDragDismiss(root, compactTouchUi && documentId !== undefined && Boolean(activeSelection) && popoverOpen,
    () => closeSelection.current());

  useLayoutEffect(() => store.resetPdfSelection(), [documentId, store]);
  useLayoutEffect(() => closeSelection.current(), [layout, store]);
  useLayoutEffect(() => {
    if (activeTool !== 'select' || activePopover) closeSelection.current();
  }, [activeTool, activePopover, store]);

  useEffect(() => {
    if (documentId === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;
    let held = false;
    let armed = false;
    let signature = '';
    let reader: Element | null = null;
    let scrollOrigin: { x: number; y: number } | undefined;

    const cancelRead = () => {
      clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const close = () => {
      cancelRead();
      armed = false;
      held = false;
      scrollOrigin = undefined;
      store.dismissPopover();
    };
    closeSelection.current = close;
    const schedule = (delay: number) => {
      cancelRead();
      if (!armed || held || store.getSnapshot().settingsOpen || annotations.getSnapshot().activeTool !== 'select') return;
      const read = () => {
        frame = undefined;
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
      };
      if (delay === 0) frame = requestAnimationFrame(read);
      else timer = setTimeout(read, delay);
    };
    const pointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (root.current?.contains(event.target)) {
        if (!compactTouchUi) {
          cancelRead();
          armed = false;
        }
        return;
      }
      const stage = event.target.closest('.reader-scroll');
      if (event.button !== 0 || stage?.hasAttribute('data-pan')) {
        close();
        return;
      }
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
    const selectionChange = () => {
      if (frame === undefined) schedule(160);
    };
    const outsideClick = (event: MouseEvent) => {
      if (!compactTouchUi || !store.getSnapshot().popoverOpen || !(event.target instanceof Node)) return;
      if (root.current?.contains(event.target)) {
        // A pending read from a touch scroll must not replace the selection a tool is acting on.
        cancelRead();
        armed = false;
      } else {
        close();
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
      else if (event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)
        && !(event.target instanceof Node && root.current?.contains(event.target))) {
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
      if (!compactTouchUi) {
        // Native selection can scroll the reader through the frame that follows pointerup.
        if (!store.getSnapshot().popoverOpen && !held && frame === undefined) close();
      }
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
      cancelRead();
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
    const reader = document.querySelector('.reader-scroll');
    const scrollOrigin = { x: reader?.scrollLeft ?? 0, y: reader?.scrollTop ?? 0 };
    const scroll = () => {
      if (reader && Math.hypot(reader.scrollLeft - scrollOrigin.x, reader.scrollTop - scrollOrigin.y) >= 32) {
        closeSelection.current();
      }
    };
    reader?.addEventListener('scroll', scroll);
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
      reader?.removeEventListener('scroll', scroll);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor, popoverOpen, compactTouchUi]);

  if (documentId === undefined || !activeSelection || !popoverOpen) return null;
  return <section className="selection-popover" ref={root} data-sheet={compactTouchUi || undefined}
    aria-label={t(compactTouchUi ? 'mobile.selectionAria' : 'translate.selectedAria')}>
    <TranslationActions key={query} query={query} result={result} pending={pending}
      close={() => closeSelection.current()} closeLabel={compactTouchUi ? t('mobile.closeSelection') : undefined}
      pin={onPin && (() => { closeSelection.current(); onPin(); })}
      leading={documentMeta && <SelectionAnnotationActions selection={activeSelection} document={documentMeta}
        result={result} pending={pending} dismiss={() => closeSelection.current()} canOpenInspector={Boolean(onPin)} />} />
    <TranslationCard query={activeSelection.cleanedText} result={result} pending={pending} error={error}
      streamPreview={streamPreview} streamStopped={streamStopped} compact />
  </section>;
}
