import type { PDFDocumentProxy } from 'pdfjs-dist';
import { findTextReferences, getReferenceIndex, referenceKey, resolveReference } from '../../core/pdf/referenceIndex';
import type { ReferenceEntry } from '../../core/pdf/referenceIndex';
import { keepPeek, PEEK_HOVER_DELAY_MS, schedulePeekClose, showPeek } from '../../store/usePeekStore';
import { preloadPeekCard } from './PeekHost';

interface Hit {
  element: HTMLElement;
  /** Page-relative fractions of the displayed page. */
  rects: Array<{ left: number; top: number; right: number; bottom: number }>;
  entry: ReferenceEntry;
  label: string;
}

interface TextSegment {
  node: Text;
  start: number;
  end: number;
  whitespaceOnly: boolean;
}

function lineBounds(rect: DOMRect, rotation: number) {
  switch (rotation) {
    case 90: return { left: rect.top, right: rect.bottom, top: -rect.right, bottom: -rect.left, height: rect.width };
    case 180: return { left: -rect.right, right: -rect.left, top: -rect.bottom, bottom: -rect.top, height: rect.height };
    case 270: return { left: -rect.bottom, right: -rect.top, top: rect.left, bottom: rect.right, height: rect.width };
    default: return rect;
  }
}

function* textLines(textDivs: readonly HTMLElement[], rotation: number) {
  let text = '';
  let segments: TextSegment[] = [];
  let previous: ReturnType<typeof lineBounds> | undefined;
  for (const div of textDivs) {
    const value = div.textContent ?? '';
    if (!value) continue;
    const whitespaceOnly = !value.trim();
    if (!whitespaceOnly) {
      const rect = div.getBoundingClientRect();
      const current = rect.width > 0 && rect.height > 0 ? lineBounds(rect, rotation) : undefined;
      if (previous && current) {
        const overlap = Math.min(previous.bottom, current.bottom) - Math.max(previous.top, current.top);
        const height = Math.max(previous.height, current.height);
        const gap = current.left - previous.right;
        if (overlap < Math.min(previous.height, current.height) * 0.5 || current.left < previous.left - height * 0.15) {
          yield { text, segments };
          text = '';
          segments = [];
        } else if (gap > height * 0.15 && !/\s$/.test(text) && !/^\s/.test(value)) {
          text += ' ';
        }
      }
      previous = current;
    }
    if (text || !whitespaceOnly) {
      const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
      for (let child = walker.nextNode(); child; child = walker.nextNode()) {
        const node = child as Text;
        const start = text.length;
        text += node.data;
        segments.push({ node, start, end: text.length, whitespaceOnly: !node.data.trim() });
      }
    }
    if (div.nextSibling instanceof HTMLBRElement && text) {
      yield { text, segments };
      text = '';
      segments = [];
      previous = undefined;
    }
  }
  if (text) yield { text, segments };
}

function matchRects(segments: readonly TextSegment[], start: number, end: number) {
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return [];
  const rects: DOMRect[] = [];
  for (const segment of segments) {
    if (segment.start >= end) break;
    if (segment.whitespaceOnly || segment.end <= start) continue;
    const from = Math.max(0, start - segment.start);
    const to = Math.min(segment.end, end) - segment.start;
    if (!segment.node.data.slice(from, to).trim()) continue;
    range.setStart(segment.node, from);
    range.setEnd(segment.node, to);
    rects.push(...Array.from(range.getClientRects()));
  }
  return rects;
}

/**
 * Marks figure / table / citation references in a ready text layer and previews their targets on hover.
 * The marks are inert overlays (pointer-events: none): hits are found from pointer coordinates on the page, so the
 * text layer's words, selection and long-press behaviour are untouched. Returns a cleanup function.
 */
export async function attachTextReferences(options: {
  doc: PDFDocumentProxy;
  docInstance: number;
  pageNumber: number;
  windowId: string;
  textDivs: readonly HTMLElement[];
  page: HTMLElement;
  signal: AbortSignal;
}): Promise<() => void> {
  const { doc, docInstance, pageNumber, windowId, textDivs, page, signal } = options;
  const index = await getReferenceIndex(doc, docInstance);
  if (signal.aborted || !index.size || !page.isConnected) return () => {};
  const box = page.getBoundingClientRect();
  if (!(box.width > 0 && box.height > 0)) return () => {};

  const layer = document.createElement('div');
  layer.className = 'text-reference-layer';
  layer.setAttribute('aria-hidden', 'true');
  const hits: Hit[] = [];
  const rotation = Number(page.querySelector('.textLayer')?.getAttribute('data-main-rotation'));
  for (const { text, segments } of textLines(textDivs, rotation)) {
    for (const match of findTextReferences(text)) {
      const entry = resolveReference(index, match.keys);
      // A reference to the caption itself ("Figure 3:" on its own line) is not worth previewing.
      if (!entry || (entry.pageNumber === pageNumber && match.start === 0 && entry.kind !== 'reference')) continue;
      const rects = matchRects(segments, match.start, match.end).filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => ({
        left: (rect.left - box.left) / box.width,
        top: (rect.top - box.top) / box.height,
        right: (rect.right - box.left) / box.width,
        bottom: (rect.bottom - box.top) / box.height,
      }));
      if (!rects.length) continue;
      const element = document.createElement('span');
      element.className = 'text-reference';
      const bounds = rects.reduce((all, rect) => ({
        left: Math.min(all.left, rect.left), top: Math.min(all.top, rect.top),
        right: Math.max(all.right, rect.right), bottom: Math.max(all.bottom, rect.bottom),
      }));
      Object.assign(element.style, {
        left: `${bounds.left * 100}%`, top: `${bounds.top * 100}%`,
        width: `${(bounds.right - bounds.left) * 100}%`, height: `${(bounds.bottom - bounds.top) * 100}%`,
      });
      layer.append(element);
      hits.push({ element, rects, entry, label: match.label });
    }
  }
  if (!hits.length) return () => {};
  page.append(layer);

  let hovered: Hit | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hitAt = (event: PointerEvent) => {
    const rect = page.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return undefined;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    return hits.find((hit) => hit.rects.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom));
  };
  const leave = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!hovered) return;
    delete hovered.element.dataset.hover;
    hovered = undefined;
    schedulePeekClose();
  };
  const onMove = (event: PointerEvent) => {
    // Embedded links take precedence; touch long-press stays with word selection.
    if (event.pointerType === 'touch' || (event.target as Element | null)?.closest?.('.pdf-link-hotspot')) {
      leave();
      return;
    }
    const hit = hitAt(event);
    if (hit === hovered) return;
    leave();
    if (!hit) return;
    hovered = hit;
    hit.element.dataset.hover = '';
    preloadPeekCard();
    keepPeek();
    timer = setTimeout(() => {
      timer = undefined;
      const anchor = hit.element.getBoundingClientRect();
      showPeek({
        windowId, docInstance, trigger: 'pointer',
        anchor: { left: anchor.left, top: anchor.top, right: anchor.right, bottom: anchor.bottom, width: anchor.width, height: anchor.height },
        subject: {
          kind: 'internal', sourcePage: pageNumber, label: hit.label,
          ...(hit.entry.kind === 'reference' && { referenceKey: referenceKey('reference', hit.entry.label) }),
          ...(hit.entry.kind === 'figure' && { captionBelow: true }),
          target: { pageNumber: hit.entry.pageNumber, top: hit.entry.top },
        },
      });
    }, PEEK_HOVER_DELAY_MS);
  };
  page.addEventListener('pointermove', onMove, { passive: true });
  page.addEventListener('pointerleave', leave);
  return () => {
    leave();
    page.removeEventListener('pointermove', onMove);
    page.removeEventListener('pointerleave', leave);
    layer.remove();
  };
}
