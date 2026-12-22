import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPageText, peekPageText } from '../../core/pdf/pageText';
import { loadPageLayout, peekPageLayout } from '../../core/pdf/paragraphCache';
import type { PageTextLayout } from '../../core/pdf/paragraphCache';
import { rangeForUnit, textSpan, unitAt } from '../../core/text/selectionUnits';
import { TextSegmenter } from '../../core/text/segmenter';
import type { CommandContext, SelectionUnit, UnitSpan } from '../../core/phase28Contracts';
import type { PageTextModel } from '../../types';
import { currentUnit, selected } from './selectionState';
import { normalizeSelectionRect } from '../../utils/selection';

interface PageSource {
  doc: PDFDocumentProxy;
  docInstance: number;
  page: number;
  documentId: string;
  paneId: string;
  canSelect?: () => boolean;
}
type Point = { x: number; y: number };
const sources = new Map<HTMLElement, PageSource>();

function matchesContext(source: PageSource, ctx: CommandContext) {
  return source.documentId === ctx.documentId && (!ctx.paneId || ctx.paneId === source.paneId);
}

export function selectionSource(ctx: CommandContext) {
  for (const source of sources.values()) if (matchesContext(source, ctx)) return source;
}

function pointInLayer(layer: HTMLElement, x: number, y: number) {
  const bounds = layer.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  return normalizeSelectionRect({ left: x, right: x, top: y, bottom: y }, bounds, Number(layer.dataset.mainRotation));
}

// The vocabulary tokenizer deliberately omits short and non-Latin words. Use word segmentation for shrinking.
function wordAt(model: PageTextModel, layout: PageTextLayout, point: Point) {
  const sentence = unitAt(model, layout, point, 'sentence');
  const p = model.paragraphs.find(p => p.index === sentence?.paragraph);
  if (!p || !sentence || !layout.visualLines) return;
  const words = new TextSegmenter(undefined, { granularity: 'word' });
  let nearest: UnitSpan | undefined;
  let distance = Infinity;
  for (const { index, segment, isWordLike } of words.segment(p.text)) {
    if (!isWordLike || index < sentence.start || index >= sentence.end) continue;
    const span = textSpan(p, { start: index, end: index + segment.length }, layout.visualLines);
    for (const r of span?.rects ?? []) {
      if (point.y < r.y || point.y > r.y + r.height) continue;
      const gap = Math.max(r.x - point.x, point.x - r.x - r.width, 0);
      if (!gap) return span;
      if (gap < distance) { nearest = span; distance = gap; }
    }
  }
  return nearest;
}

function applyUnit(layer: HTMLElement, model: PageTextModel, layout: PageTextLayout, point: Point, unit: SelectionUnit) {
  const selection = document.getSelection();
  if (!selection) return false;
  const span = unit === 'word' ? wordAt(model, layout, point) : unitAt(model, layout, point, unit);
  const range = span && rangeForUnit(layer, span, model);
  if (!range || range.collapsed || !layer.isConnected) return false;
  selection.removeAllRanges();
  selection.addRange(range);
  if (!selection.rangeCount) return false;
  selected.set(selection.getRangeAt(0), { unit, point, page: model.pageNumber, range: range.cloneRange() });
  return true;
}

function load(source: PageSource, signal?: AbortSignal) {
  const { doc, docInstance, page } = source;
  return Promise.all([loadPageText(doc, docInstance, page, signal), loadPageLayout(doc, docInstance, page)]);
}

export async function stepSelection(grow: boolean, ctx: CommandContext) {
  const selection = document.getSelection();
  if (!selection?.rangeCount || ctx.signal?.aborted) return;
  const range = selection.getRangeAt(0);
  const start = range.startContainer;
  const layer = (start instanceof Element ? start : start.parentElement)?.closest<HTMLElement>('.textLayer');
  const source = layer && sources.get(layer);
  if (!layer || !source || !matchesContext(source, ctx) || !layer.contains(range.endContainer) ||
    source.canSelect?.() === false || isPanning(layer)) return;
  const state = currentUnit(range);
  let point = state?.point;
  if (!point) {
    const box = range.getClientRects()[0] ?? range.getBoundingClientRect();
    if (!box.height && !box.width) return;
    point = pointInLayer(layer, box.left + box.width / 2, box.top + box.height / 2);
  }
  if (!point) return;
  // A cold layout can resolve after the reader moves the caret, changes tools or closes this pane.
  const before = range.cloneRange();
  const loaded = await load(source, ctx.signal).catch(() => undefined);
  if (!loaded) return;
  const [model, layout] = loaded;
  if (ctx.signal?.aborted || sources.get(layer) !== source || source.canSelect?.() === false || isPanning(layer)
    || !selection.rangeCount || selection.getRangeAt(0) !== range || before.compareBoundaryPoints(Range.START_TO_START, range)
    || before.compareBoundaryPoints(Range.END_TO_END, range)) return;
  let unit = state?.unit;
  if (!unit) {
    const sentence = unitAt(model, layout, point, 'sentence');
    const mapped = sentence && rangeForUnit(layer, sentence, model);
    if (!mapped) return;
    const enclosing = mapped.compareBoundaryPoints(Range.START_TO_START, range) <= 0 &&
      mapped.compareBoundaryPoints(Range.END_TO_END, range) >= 0;
    if (!enclosing) {
      const paragraph = unitAt(model, layout, point, 'paragraph');
      const whole = paragraph && rangeForUnit(layer, paragraph, model);
      if (!whole || whole.compareBoundaryPoints(Range.START_TO_START, range) > 0 ||
        whole.compareBoundaryPoints(Range.END_TO_END, range) < 0) return;
      unit = grow && whole.toString() !== range.toString() ? 'sentence' : 'paragraph';
    } else unit = mapped.toString() === range.toString() ? 'sentence' : 'word';
  }
  const next = grow ? (unit === 'word' ? 'sentence' : 'paragraph') : (unit === 'paragraph' ? 'sentence' : 'word');
  if (next !== unit) return applyUnit(layer, model, layout, point, next);
}

const textLayers = new Map<HTMLElement, HTMLElement>();
let removeGlobalListeners: (() => void) | undefined;

const EDGE_THRESHOLD = 36;

function isPanning(element: Element) {
  return Boolean(element.closest('.reader-scroll[data-pan]'));
}

function resetLayer(end: HTMLElement, layer: HTMLElement) {
  if (layer.isConnected && (end.parentNode !== layer || end.nextSibling)) layer.append(end);
  end.style.width = '';
  end.style.height = '';
  end.style.userSelect = '';
  layer.classList.remove('selecting');
}

function skipAnchorRepositioning(textLayer: HTMLElement) {
  const { userAgent, userAgentData } = navigator as Navigator & {
    userAgentData?: { brands: { brand: string; version: string }[] };
  };
  if (/\bFirefox\//.test(userAgent)
    || getComputedStyle(textLayer).getPropertyValue('-moz-user-select') === 'none') return true;
  const chromium = userAgentData
    ? userAgentData.brands.find(({ brand }) => brand === 'Chromium')?.version
    : /\bChrome\/(\d+)/.exec(userAgent)?.[1];
  return Number.parseInt(chromium ?? '', 10) >= 148;
}

function anchorElement(range: Range, modifyStart: boolean) {
  const node = modifyStart ? range.startContainer : range.endContainer;
  let anchor: Node | null = node instanceof Element ? node : node.parentElement;
  if (anchor instanceof Element && anchor.matches('.highlight, .pdf-match')) anchor = anchor.parentElement;

  // An end offset of zero belongs to the previous text run.
  if (anchor && !modifyStart && range.endOffset === 0) {
    const layer = anchor instanceof Element ? anchor.closest('.textLayer') : null;
    if (!layer) return null;
    do {
      while (anchor && anchor !== layer && !anchor.previousSibling) anchor = anchor.parentNode;
      if (!anchor || anchor === layer) return null;
      anchor = anchor.previousSibling;
    } while (anchor && !anchor.hasChildNodes());
  }
  return anchor instanceof Element ? anchor : anchor?.parentElement;
}

function bindGlobalListeners() {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let isPointerDown = false;
  let dragReader: HTMLElement | null = null;
  let pointerY = 0;
  let frame: number | undefined;
  let prevRange: Range | undefined;
  let skipRepositioning: boolean | undefined;

  function stopScroll() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function autoScroll() {
    frame = undefined;
    if (!isPointerDown || !dragReader?.isConnected || isPanning(dragReader)) return;
    const { top, bottom } = dragReader.getBoundingClientRect();
    const topDistance = pointerY - top;
    const bottomDistance = bottom - pointerY;
    const distance = Math.min(topDistance, bottomDistance);
    if (bottom <= top || distance >= EDGE_THRESHOLD) return;

    const speed = 4 + 14 * (1 - Math.max(0, distance) / EDGE_THRESHOLD);
    const before = dragReader.scrollTop;
    dragReader.scrollTop += topDistance < bottomDistance ? -speed : speed;
    if (dragReader.scrollTop !== before) frame = requestAnimationFrame(autoScroll);
  }

  function finishDrag() {
    isPointerDown = false;
    dragReader = null;
    stopScroll();
    prevRange = undefined;
    textLayers.forEach(resetLayer);
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    isPointerDown = true;
    dragReader = null;
    stopScroll();
    if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
    const layer = event.target.closest<HTMLElement>('.textLayer');
    if (layer && textLayers.has(layer) && !isPanning(layer)) dragReader = layer.closest('.reader-scroll');
  }, options);
  document.addEventListener('pointermove', (event) => {
    if (!isPointerDown || !dragReader || isPanning(dragReader) || event.pointerType === 'touch') return;
    pointerY = event.clientY;
    frame ??= requestAnimationFrame(autoScroll);
  }, options);
  document.addEventListener('pointerup', finishDrag, options);
  document.addEventListener('pointercancel', finishDrag, options);
  window.addEventListener('blur', finishDrag, options);
  document.addEventListener('keyup', () => {
    if (!isPointerDown) textLayers.forEach(resetLayer);
  }, options);

  document.addEventListener('selectionchange', () => {
    const selection = document.getSelection();
    if (!selection?.rangeCount) {
      prevRange = undefined;
      textLayers.forEach(resetLayer);
      return;
    }

    const activeLayers = new Set<HTMLElement>();
    for (let index = 0; index < selection.rangeCount; index++) {
      const range = selection.getRangeAt(index);
      if (range.collapsed && !isPointerDown) continue;
      for (const layer of textLayers.keys()) {
        if (!layer.isConnected || isPanning(layer) || activeLayers.has(layer)) continue;
        if (range.intersectsNode?.(layer)) activeLayers.add(layer);
      }
    }
    for (const [layer, end] of textLayers) {
      if (activeLayers.has(layer)) layer.classList.add('selecting');
      else resetLayer(end, layer);
    }

    const firstActive = activeLayers.values().next().value;
    if (!firstActive) {
      prevRange = undefined;
      return;
    }
    skipRepositioning ??= skipAnchorRepositioning(firstActive);
    if (skipRepositioning) return;

    const range = selection.getRangeAt(0);
    let modifyStart = false;
    if (prevRange) {
      try {
        modifyStart = range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0
          || range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0;
      } catch {
        // Virtualized pages can leave the previous range in a different tree.
      }
    }
    const anchor = anchorElement(range, modifyStart);
    const parent = anchor?.parentElement;
    const layer = parent?.closest<HTMLElement>('.textLayer');
    const end = layer && activeLayers.has(layer) ? textLayers.get(layer) : undefined;
    if (anchor && parent && layer && end && anchor !== end && !end.contains(parent)) {
      end.style.width = layer.style.width;
      end.style.height = layer.style.height;
      end.style.userSelect = 'text';
      const position = modifyStart ? anchor : anchor.nextSibling;
      if (position !== end && (end.parentNode !== parent || end.nextSibling !== position)) {
        parent.insertBefore(end, position);
      }
    }
    prevRange = range.cloneRange();
  }, options);

  return () => {
    stopScroll();
    controller.abort();
  };
}

export function registerTextLayer(textLayer: HTMLElement, endOfContent: HTMLElement, source?: PageSource): () => void {
  let touch = false;
  function pointerDown(event: PointerEvent) {
    touch = event.pointerType === 'touch';
  }
  function mouseDown(event: MouseEvent) {
    if (event.button !== 0 || isPanning(textLayer)) return;
    textLayer.classList.add('selecting');
    if (event.detail < 2 || touch || !source || event.defaultPrevented || source.canSelect?.() === false
      || window.matchMedia?.('(pointer: coarse)').matches) return;
    // The second click reads the page, so the third finds it ready even on a page nobody has selected on yet.
    if (event.detail === 2) return void load(source).catch(() => { /* As below. */ });
    const { doc, docInstance, page } = source;
    const model = peekPageText(doc, docInstance, page);
    const layout = peekPageLayout(doc, docInstance, page);
    const point = pointInLayer(textLayer, event.clientX, event.clientY);
    if (model && layout && point && applyUnit(textLayer, model, layout, point, event.detail === 3 ? 'sentence' : 'paragraph')) {
      event.preventDefault();
    } else {
      void load(source).catch(() => { /* Native selection remains available on malformed pages. */ });
    }
  }
  if (source) sources.set(textLayer, source);
  textLayers.set(textLayer, endOfContent);
  textLayer.addEventListener('pointerdown', pointerDown);
  textLayer.addEventListener('mousedown', mouseDown);
  removeGlobalListeners ??= bindGlobalListeners();

  return () => {
    textLayer.removeEventListener('pointerdown', pointerDown);
    textLayer.removeEventListener('mousedown', mouseDown);
    resetLayer(endOfContent, textLayer);
    sources.delete(textLayer);
    textLayers.delete(textLayer);
    if (textLayers.size === 0) {
      removeGlobalListeners?.();
      removeGlobalListeners = undefined;
    }
  };
}
