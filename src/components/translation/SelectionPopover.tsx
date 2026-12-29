import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { peekPageLayout } from '../../core/pdf/paragraphCache';
import { useOptionalReaderActions, useOptionalReaderSelector } from '../../store/useReaderStore';
import { selectionHintPending, spendSelectionHint } from '../layout/firstStepsState';
import { Presence } from '../../utils/presence';
import { Plate } from '../icons/sheet';
import { showMe, showQuestion } from './showMe';
import { AskPage } from '../icons/ask';
import { IconButton } from '../layout/controls';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { PdfDocumentMeta } from '../../types';
import { panelSize, positionPopover } from '../../utils/positioning';
import { getSelectionReader } from '../../utils/readerDom';
import { pdfSelectionSignature, readPdfSelection } from '../../utils/selection';
import { useSheetDragDismiss } from '../../utils/useSheetDragDismiss';
import { TranslationActions, TranslationCard } from './TranslationCard';
import { SelectionAnnotationActions } from './SelectionAnnotationActions';
import { SelectionUnitLabel } from './SelectionUnitLabel';
import { ColorHintLine } from './ColorHintLine';
import { LookupTimesLine } from './LookupTimesLine';
import { haptic } from '../../utils/haptics';
import '../layout/PopoverTail.css';

export function SelectionPopover({ documentId, documentMeta, windowId, layout, onPin }: {
  documentId?: number;
  documentMeta?: PdfDocumentMeta;
  windowId?: string;
  layout: string;
  onPin?: () => void;
}) {
  const { t, locale } = useI18n();
  const store = useTranslationActions();
  const readerActions = useOptionalReaderActions();
  const effectiveScale = useOptionalReaderSelector((state) => state?.state.effectiveScale);
  const fullLayout = effectiveScale === undefined ? layout : `${layout}:${effectiveScale}`;
  const annotations = useAnnotationActions();
  const { activeTool, activePopover } = useAnnotationStore();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { activeSelection, popoverOpen, query, result, error, pending, streamPreview, streamStopped } = useTranslationState();
  const root = useRef<HTMLElement>(null);
  const closeSelection = useRef(store.dismissPopover);
  const pointerReader = useRef<HTMLElement | null>(null);
  const previousWindow = useRef(windowId);
  const anchor = activeSelection?.anchorRect;
  const enabled = documentId !== undefined;

  const sheetOpen = compactTouchUi && documentId !== undefined && Boolean(activeSelection) && popoverOpen;
  useSheetDragDismiss(root, sheetOpen, () => closeSelection.current());
  useEffect(() => {
    if (sheetOpen) haptic('selection');
  }, [sheetOpen]);

  useLayoutEffect(() => store.resetPdfSelection(), [documentId, windowId, store]);
  useLayoutEffect(() => {
    const focusedFromPointer = windowId !== previousWindow.current && pointerReader.current
      && pointerReader.current.dataset.windowId === windowId;
    previousWindow.current = windowId;
    // The pointerdown that focuses a pane also starts its selection gesture.
    if (focusedFromPointer) store.dismissPopover();
    else closeSelection.current();
  }, [fullLayout, store, windowId]);
  useLayoutEffect(() => {
    if (activeTool !== 'select' || activePopover) closeSelection.current();
  }, [activeTool, activePopover, store]);

  const readSelection = useEffectEvent(() => {
    const opened = readerActions?.getOpenedDocument();
    return readPdfSelection(window.getSelection(), (page) =>
      opened && opened.instance === documentId ? peekPageLayout(opened.pdfDoc, opened.instance, page) : undefined);
  });

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;
    let held = false;
    let armed = false;
    let signature = '';
    let reader: HTMLElement | null = null;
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
      pointerReader.current = null;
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
        const owner = getSelectionReader();
        if (owner?.dataset.windowId && owner.dataset.activeWindow !== 'true') return;
        const selection = (!reader || owner === reader) ? readSelection() : undefined;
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
        reader = owner ?? reader;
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
      const stage = event.target.closest<HTMLElement>('.reader-scroll');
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
      pointerReader.current = armed ? stage : null;
      if (!compactTouchUi || window.getSelection()?.isCollapsed) signature = '';
    };
    const pointerUp = () => {
      pointerReader.current = null;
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
        const targetReader = event.target instanceof Element ? event.target.closest<HTMLElement>('.reader-scroll') : null;
        const owner = targetReader ?? getSelectionReader();
        if (owner) {
          reader = owner;
          armed = true;
          schedule(160);
        }
      }
    };
    const scroll = (event: Event) => {
      if (!reader || event.target !== reader) return;
      if (store.getSnapshot().popoverOpen) {
        const { scrollLeft, scrollTop } = reader;
        scrollOrigin ??= { x: scrollLeft, y: scrollTop };
        if (Math.hypot(scrollLeft - scrollOrigin.x, scrollTop - scrollOrigin.y) >= (compactTouchUi ? 24 : 32)) close();
      } else if (!compactTouchUi) {
        // Native selection can scroll the reader through the frame that follows pointerup.
        if (!held && frame === undefined) close();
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
      pointerReader.current = null;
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
  }, [enabled, store, annotations, compactTouchUi]);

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
      const { top, left, placement } = positionPopover(anchor, panelSize(card), view);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      card.style.setProperty('--popover-tail-x', `${anchor.left + anchor.width / 2 - left}px`);
      card.dataset.placement = placement;
      card.style.visibility = 'visible';
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(card);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      // A closing popover keeps its place while it fades out; it only resets to re-anchor while still open.
      if (store.getSnapshot().popoverOpen) {
        for (const property of ['left', 'top', 'max-width', 'max-height', 'visibility', '--popover-tail-x']) card.style.removeProperty(property);
        delete card.dataset.placement;
      }
      observer?.disconnect();
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor, popoverOpen, compactTouchUi, store]);

  const visible = documentId !== undefined && Boolean(activeSelection) && popoverOpen;
  // The hint is decided once per popover opening and spent when that popover closes, whatever closed it.
  const [hint, setHint] = useState(false);
  const hasDocument = Boolean(documentMeta);
  useEffect(() => {
    if (!visible || compactTouchUi || !hasDocument || !selectionHintPending()) return;
    setHint(true);
    return () => {
      spendSelectionHint();
      setHint(false);
    };
  }, [visible, compactTouchUi, hasDocument]);
  async function ask(figure = false) {
    if (!documentMeta || !readerActions || !activeSelection) return;
    const { createChatSession } = await import('../../store/chatSession');
    if (readerActions.getOpenedDocument()?.instance !== documentId) return;
    const chat = store.chats.get(documentMeta.id) ?? createChatSession(documentMeta.id);
    store.chats.set(documentMeta.id, chat);
    // Attaching ends a revision. Leave its replacement question for the reader to send.
    const { revision, block, draft } = chat.getSnapshot();
    if (figure && (revision || block) && !draft) chat.setDraft(showQuestion[locale]);
    chat.attach({ page: activeSelection.pageNumber, rect: activeSelection.normalizedRects[0], selection: activeSelection.normalizedRects,
      text: activeSelection.copyText || activeSelection.cleanedText });
    if (figure) chat.ask('figure');
    closeSelection.current();
    readerActions.setRightTab('ask', true, true);
  }

  // A changed selection has its own anchor and layout. Retire the previous card as a unit.
  return <Presence show={visible}>{visible && activeSelection && <section key={activeSelection.cleanedText}
    className={compactTouchUi ? "selection-popover" : "selection-popover float-rise"} ref={root} data-sheet={compactTouchUi || undefined}
    aria-label={t(compactTouchUi ? 'mobile.selectionAria' : 'translate.selectedAria')}>
    {!compactTouchUi && <span className="popover-tail" aria-hidden="true" />}
    <div className="float-scroll scroll-area">
      <TranslationActions key={query} query={query} result={result} pending={pending}
        close={() => closeSelection.current()} closeLabel={compactTouchUi ? t('mobile.closeSelection') : undefined}
        pin={onPin && (() => { closeSelection.current(); onPin(); })}
        leading={<>
          <SelectionUnitLabel selection={activeSelection} />
          {documentMeta && readerActions && <span style={{ display: 'flex' }}>
            <IconButton label={t('assistant.askSelection')} onClick={() => ask()}><AskPage /></IconButton>
            <IconButton label={showMe[locale]} onClick={() => ask(true)}><Plate /></IconButton>
          </span>}
          {documentMeta && <SelectionAnnotationActions selection={activeSelection} document={documentMeta}
            result={result} pending={pending} dismiss={() => closeSelection.current()} canOpenInspector={Boolean(onPin)} />}
        </>} />
      <TranslationCard query={activeSelection.cleanedText} result={result} pending={pending} error={error}
        streamPreview={streamPreview} streamStopped={streamStopped} compact />
      <LookupTimesLine query={activeSelection.cleanedText} selection={activeSelection} result={result} />
    </div>
    <ColorHintLine hint={hint} />
  </section>}</Presence>;
}
