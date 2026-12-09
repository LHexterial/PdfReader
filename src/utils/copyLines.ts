import type { CopyLine } from '../core/text/cleanCopy';
import { bandKey, copyLineBand, looksLikeMath } from '../core/text/cleanCopy';
import type { PageTextLayout } from '../core/pdf/paragraphCache';
import type { NormalizedRect } from '../types';

/**
 * Phase 15 · reads the lines of a DOM selection over PDF.js text layers, with each line's place on its page, so
 * cleanCopiedText can rebuild paragraphs. Text outside the text layers (page badges between pages) is skipped.
 */

const TEXT_LAYER = '.pdf-page .textLayer';

/** The text layer holding a node, if any. */
export function textLayerOf(node: Node | null) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node as Element : node?.parentElement;
  return element?.closest<HTMLElement>(TEXT_LAYER) ?? null;
}

/**
 * The unrotated page height in PDF units. PDF.js writes the layer size as
 * `round(down, var(--total-scale-factor) * 792px, …)`, so the plain number is the one before "px".
 */
export function textLayerPageHeight(layer: HTMLElement) {
  const height = layer.style.height;
  const raw = /\*\s*([\d.]+)px/.exec(height)?.[1];
  if (raw) return Number(raw);
  const scale = Number(layer.style.getPropertyValue('--scale-factor')) || 1;
  const userUnit = Number(layer.style.getPropertyValue('--user-unit')) || 1;
  return parseFloat(height) / (scale * userUnit);
}

/** The positioned PDF.js span around a text node; search highlights may sit in between. */
function positionedSpan(node: Node, layer: HTMLElement) {
  for (let element = node.parentElement; element && element !== layer; element = element.parentElement) {
    if (element.style.top && element.style.left) return element;
  }
  return null;
}

interface Pending {
  text: string;
  page: number;
  top: number;
  left: number;
  height: number;
}

/** Lines of the range, in document order, or undefined unless it starts and ends inside PDF text layers. */
export function collectCopyLines(range: Range): CopyLine[] | undefined {
  const startLayer = textLayerOf(range.startContainer);
  const endLayer = textLayerOf(range.endContainer);
  if (!startLayer || !endLayer) return;
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root.nodeType === Node.ELEMENT_NODE ? root : root.parentNode!,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const lines: CopyLine[] = [];
  let line: Pending | undefined;
  let lineEnded = false;
  let layer: HTMLElement | null = null;
  let page = 0;
  let pageHeight = 0;
  const flush = () => {
    if (line?.text.trim()) lines.push({
      ...line, left: Number.isFinite(line.left) ? line.left : 0, top: Number.isFinite(line.top) ? line.top : 0.5,
    });
    line = undefined;
  };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).tagName === 'BR' && textLayerOf(node)) lineEnded = true;
      continue;
    }
    const nodeLayer = textLayerOf(node);
    if (!nodeLayer) continue;
    if (nodeLayer !== layer) {
      layer = nodeLayer;
      page = Number(layer.closest<HTMLElement>('.pdf-page')?.dataset.pageNumber) || 0;
      pageHeight = textLayerPageHeight(layer);
      lineEnded = true;
    }
    const value = node.textContent ?? '';
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : value.length;
    const text = value.slice(from, to);
    if (!text) continue;
    const span = positionedSpan(node, layer);
    const top = parseFloat(span?.style.top ?? '') / 100;
    const left = parseFloat(span?.style.left ?? '') / 100;
    const fontHeight = parseFloat(span?.style.getPropertyValue('--font-height') ?? '');
    const height = Number.isFinite(fontHeight) && pageHeight > 0 ? fontHeight / pageHeight : 0;
    const placed = Number.isFinite(top) && Number.isFinite(left);
    if (line && !lineEnded && placed && height > 0 && Math.abs(top - line.top) > Math.max(height, line.height) * 0.65) {
      lineEnded = true;
    }
    if (lineEnded) flush();
    lineEnded = false;
    if (!line) {
      if (!text.trim()) continue;
      line = { text, page, top: placed ? top : NaN, left: placed ? left : NaN, height };
    } else {
      line.text += text;
      if (placed) {
        if (!Number.isFinite(line.top)) line.top = top;
        line.left = Number.isFinite(line.left) ? Math.min(line.left, left) : left;
      }
      line.height = Math.max(line.height, height);
    }
  }
  flush();
  return lines;
}

const contains = (rect: NormalizedRect, x: number, y: number, slack: number) =>
  x >= rect.x - slack && x <= rect.x + rect.width + slack && y >= rect.y - slack && y <= rect.y + rect.height + slack;

/**
 * Adds what the cached page layout knows: the paragraph each line belongs to, running heads, and display math.
 * Without a layout, math is judged from the text alone.
 */
export function annotateCopyLines(lines: readonly CopyLine[],
  layoutOf: (page: number) => PageTextLayout | undefined): CopyLine[] {
  return lines.map((line) => {
    const layout = layoutOf(line.page);
    const x = line.left + 0.002;
    const y = line.top + line.height / 2;
    // Text layer and layout share the unrotated page's coordinates, so page rotation does not matter here.
    const paragraph = layout?.paragraphs.find(({ rect }) => contains(rect, x, y, 0.004))?.index;
    const visual = layout?.visualLines?.find(({ rect }) => contains(rect, x, y, 0.002));
    const band = copyLineBand(line.top, line.height);
    const key = band && bandKey(visual?.text ?? line.text);
    const repeats = key && [-2, -1, 1, 2].some((offset) =>
      layoutOf(line.page + offset)?.visualLines?.some(({ text, rect }) =>
        copyLineBand(rect.y, rect.height) === band && Math.abs(rect.y - line.top) <= 0.025 && bandKey(text) === key));
    return {
      ...line,
      paragraph,
      noise: repeats || undefined,
      math: (visual ? visual.mathLike : true) && looksLikeMath(line.text),
    };
  });
}
