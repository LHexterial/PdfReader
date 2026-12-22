import { useEffect, useRef } from 'react';
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { quoteCard, writeQuote } from '../../core/text/dragQuote';
import type { DraggedQuote } from '../../core/text/dragQuote';
import { cleanCopiedText, linesFromText } from '../../core/text/cleanCopy';
import { loadQuoteSource, peekQuoteSource } from '../../core/text/quote';
import { useI18n } from '../../i18n';
import { resolveAmbience } from '../../store/readerState';
import type { OpenDocument } from '../../store/readerState';
import { useOptionalReaderActions, useOptionalReaderSelector } from '../../store/useReaderStore';
import type { ReaderStoreValue } from '../../store/useReaderStore';
import type { AnnotationColor, AnnotationRecord } from '../../types';
import { readPdfSelection } from '../../utils/selection';
import { cleanSelectionCopy } from './useCleanCopy';
import './dragQuote.css';

const selectQuoteFormat = (store: ReaderStoreValue | null) =>
  store ? resolveAmbience(store.state.preferences).paper.quoteFormat : 'plain';

const layerOf = (node: EventTarget | null) =>
  (node instanceof Element ? node : node instanceof Node ? node.parentElement : null)?.closest<HTMLElement>('.textLayer');

/** Starts reading the document's author, title and page labels, so they are in memory by the time a drag begins. */
function prime({ pdfDoc, docMeta }: OpenDocument, locale: string) {
  void loadQuoteSource(pdfDoc, 1, docMeta.name, locale).catch(() => { /* The quote then travels without a credit. */ });
}

/** R26 · everything here is synchronous: the browser takes its picture of the card when `dragstart` returns. */
function useQuoteDrag() {
  const { locale, t } = useI18n();
  const format = useOptionalReaderSelector(selectQuoteFormat);
  return (data: DataTransfer, shell: Element, opened: OpenDocument, quote: Omit<DraggedQuote, 'source'>, color?: AnnotationColor) => {
    const source = peekQuoteSource(opened.pdfDoc, quote.payload.page, opened.docMeta.name, locale);
    writeQuote(data, { ...quote, source }, format, locale);
    const credit = source && t('dragQuote.source', {
      title: source.author ? [source.author, source.year].filter(Boolean).join(locale === 'zh-CN' ? '，' : ', ') : source.title ?? '',
      page: source.page,
    });
    const card = quoteCard(quote.text, credit, color);
    // Themes are set on the shell, so the card has to be inside it to take their colours.
    (shell.closest('.app-shell') ?? document.body).append(card);
    data.setDragImage(card, 0, 0);
    // The picture is taken by now. Waiting for `dragend` would leave the card behind when its page or row unmounts.
    setTimeout(() => card.remove());
  };
}

/** Phase 28 W9 · dragging a selection out of this reader's pages carries it as a quote with its source. */
export function useDragQuote(root: RefObject<HTMLElement | null>, opened: OpenDocument): void {
  const { locale } = useI18n();
  const drag = useQuoteDrag();
  const latest = useRef({ opened, locale, drag });
  latest.current = { opened, locale, drag };
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const onPointerDown = () => prime(latest.current.opened, latest.current.locale);
    const onDragStart = (event: DragEvent) => {
      const { opened, drag } = latest.current;
      const selection = window.getSelection();
      if (!event.dataTransfer || !layerOf(event.target) || !selection?.rangeCount) return;
      const text = cleanSelectionCopy(selection, node, opened.pdfDoc, opened.instance)?.text;
      const range = selection.getRangeAt(0);
      const layer = layerOf(range.startContainer);
      if (!text || !layer) return;
      // The whole quote travels, but its rects belong to one page: the first.
      const first = range.cloneRange();
      if (!layer.contains(range.endContainer)) first.setEnd(layer, layer.childNodes.length);
      const rects = readPdfSelection({
        rangeCount: 1, isCollapsed: false, getRangeAt: () => first, toString: () => first.toString(),
      } as unknown as Selection)?.normalizedRects ?? [];
      const page = Number(layer.closest<HTMLElement>('.pdf-page')?.dataset.pageNumber);
      drag(event.dataTransfer, node, opened, { text, payload: { documentId: opened.docMeta.id, page, rects, quote: text } });
    };
    node.addEventListener('pointerdown', onPointerDown, { passive: true });
    node.addEventListener('dragstart', onDragStart);
    return () => {
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('dragstart', onDragStart);
    };
  }, [root]);
}

/** Drag props for a highlight's row in Notes or its margin note. Marks without a quote have nothing to drag. */
export function useNoteDrag() {
  const { locale } = useI18n();
  const actions = useOptionalReaderActions();
  const drag = useQuoteDrag();
  return (note: AnnotationRecord) => {
    const text = cleanCopiedText(linesFromText(note.quote, note.pageNumber)).text;
    if (!text || !actions) return;
    const find = () => {
      const { opened, tabs } = actions.getReaderState();
      return [opened, ...tabs.map(({ runtime }) => runtime)].find((item) => item?.docMeta.id === note.documentId);
    };
    const ready = () => {
      const opened = find();
      if (opened) prime(opened, locale);
    };
    return {
      draggable: true,
      onPointerEnter: ready,
      onPointerDown({ currentTarget, target, pointerType }: ReactPointerEvent<HTMLElement>) {
        // Again, for a row that appeared under a resting pointer.
        ready();
        const from = target as Element;
        // A draggable parent would swallow text selection in the comment, and scrolling by touch.
        currentTarget.draggable = pointerType === 'mouse' ? !from.closest('textarea, select') : !!from.closest('.quote-grip');
      },
      onDragStart(event: ReactDragEvent<HTMLElement>) {
        const opened = find();
        if (!opened) return;
        event.stopPropagation();
        drag(event.dataTransfer, event.currentTarget, opened, {
          text, comment: note.comment,
          payload: { documentId: note.documentId, page: note.pageNumber, rects: note.rects, quote: text, annotationId: note.id },
        }, note.color);
      },
    };
  };
}
