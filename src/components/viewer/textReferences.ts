import type { PDFDocumentProxy } from 'pdfjs-dist';
import { findTextReferences, getReferenceIndex, resolveReference } from '../../core/pdf/referenceIndex';
import type { ReferenceEntry } from '../../core/pdf/referenceIndex';
import { keepPeek, PEEK_HOVER_DELAY_MS, schedulePeekClose, showPeek } from '../../store/usePeekStore';

interface Hit {
  element: HTMLElement;
  /** Page-relative fractions of the displayed page. */
  rects: Array<{ left: number; top: number; right: number; bottom: number }>;
  entry: ReferenceEntry;
  label: string;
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
  for (const div of textDivs) {
    const node = div.firstChild;
    const text = div.textContent ?? '';
    if (!text || !node || node.nodeType !== Node.TEXT_NODE) continue;
    for (const match of findTextReferences(text)) {
      const entry = resolveReference(index, match.keys);
      // A reference to the caption itself ("Figure 3:" on its own line) is not worth previewing.
      if (!entry || (entry.pageNumber === pageNumber && match.start === 0 && entry.kind !== 'reference')) continue;
      let clientRects: DOMRect[] = [];
      try {
        const range = document.createRange();
        range.setStart(node, match.start);
        range.setEnd(node, Math.min(match.end, node.textContent?.length ?? match.end));
        clientRects = typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : [];
      } catch {
        continue;
      }
      const rects = clientRects.filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => ({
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
    keepPeek();
    timer = setTimeout(() => {
      timer = undefined;
      const anchor = hit.element.getBoundingClientRect();
      showPeek({
        windowId, docInstance, trigger: 'pointer',
        anchor: { left: anchor.left, top: anchor.top, right: anchor.right, bottom: anchor.bottom, width: anchor.width, height: anchor.height },
        subject: {
          kind: 'internal', sourcePage: pageNumber, label: hit.label,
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
