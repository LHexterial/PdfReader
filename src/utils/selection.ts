import type { AnchorRect, NormalizedRect, SelectionPayload } from '../types';
import { cleanPdfText, extractContextSentence, isSingleWord, wordQuery } from '../core/text/cleanPdfText';
import { cleanCopiedText } from '../core/text/cleanCopy';
import type { PageTextLayout } from '../core/pdf/paragraphCache';
import { annotateCopyLines, collectCopyLines, textLayerPageHeight } from './copyLines';

const clamp = (value: number) => Math.max(0, Math.min(value, 1));

export function normalizeSelectionRect(
  rect: Pick<AnchorRect, 'left' | 'right' | 'top' | 'bottom'>,
  page: AnchorRect,
  rotation: number,
): NormalizedRect {
  const left = clamp((rect.left - page.left) / page.width);
  const right = clamp((rect.right - page.left) / page.width);
  const top = clamp((rect.top - page.top) / page.height);
  const bottom = clamp((rect.bottom - page.top) / page.height);
  const width = right - left;
  const height = bottom - top;
  switch ((rotation % 360 + 360) % 360) {
    case 90: return { x: top, y: 1 - right, width: height, height: width };
    case 180: return { x: 1 - right, y: 1 - bottom, width, height };
    case 270: return { x: 1 - bottom, y: left, width: height, height: width };
    default: return { x: left, y: top, width, height };
  }
}

function layerOf(node: Node | null) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node as Element : node?.parentElement;
  return element?.closest<HTMLElement>('.pdf-page .textLayer');
}

function reconstructText(layer: HTMLElement, selection: Range) {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const pageHeight = textLayerPageHeight(layer);
  let previousLine: { top: number; fontHeight: number } | undefined;
  let lineBreak = false;
  let text = '';
  let start: number | undefined;
  let end = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLElement) {
      if (node.tagName === 'BR') lineBreak = true;
      continue;
    }
    const str = node.textContent ?? '';
    if (!str) continue;
    const span = node.parentElement?.closest<HTMLElement>('span[role="presentation"]');
    const top = parseFloat(span?.style.top ?? '') * pageHeight / 100;
    const fontHeight = parseFloat(span?.style.getPropertyValue('--font-height') ?? '');
    const hasLinePosition = Number.isFinite(top) && Number.isFinite(fontHeight);
    const shift = previousLine && hasLinePosition ? Math.abs(top - previousLine.top) : 0;
    const newLine = lineBreak || shift > fontHeight * .65;
    if (newLine && text) {
      const paragraph = previousLine && hasLinePosition && (
        shift > Math.max(fontHeight, previousLine.fontHeight) * 1.85 ||
        Math.abs(fontHeight - previousLine.fontHeight) > Math.min(fontHeight, previousLine.fontHeight) * .35
      );
      text += paragraph ? '\n\n' : '\n';
    }
    if (selection.comparePoint(node, str.length) >= 0 && selection.comparePoint(node, 0) <= 0) {
      const from = node === selection.startContainer ? selection.startOffset : 0;
      const to = node === selection.endContainer ? selection.endOffset : str.length;
      if (from < to) {
        start ??= text.length + from;
        end = text.length + to;
      }
    }
    text += str;
    lineBreak = false;
    if (hasLinePosition) previousLine = { top, fontHeight };
  }
  return { text, start, end };
}

function anchorBounds(rects: DOMRect[]): AnchorRect {
  const left = Math.min(...rects.map((rect) => rect.left));
  const right = Math.max(...rects.map((rect) => rect.right));
  const top = Math.min(...rects.map((rect) => rect.top));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

// A fully selected PDF.js span can contribute both its inline box and its glyph box.
// Compare in unrotated page coordinates so a nested box never darkens the same text twice.
function uniqueTextBoxes(boxes: NormalizedRect[]) {
  const epsilon = .0001;
  return boxes.filter((box, index) => !boxes.some((other, i) => {
    if (i === index || Math.abs(other.x - box.x) >= epsilon || Math.abs(other.width - box.width) >= epsilon) return false;
    if (Math.abs(other.height - box.height) < epsilon) {
      return i < index && Math.abs(other.y - box.y) < epsilon;
    }
    return other.height > box.height && other.y <= box.y + epsilon
      && other.y + other.height >= box.y + box.height - epsilon;
  }));
}

export function readPdfSelection(selection = window.getSelection(), layoutOf?: (page: number) => PageTextLayout | undefined): SelectionPayload | undefined {
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const layer = layerOf(range.startContainer);
  if (!layer || layer !== layerOf(range.endContainer)) return;
  const page = layer.closest<HTMLElement>('.pdf-page');
  if (!page) return;
  const pageNumber = Number(page.dataset.pageNumber);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return;
  const bounds = page.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const rects = Array.from(range.getClientRects()).filter((rect) =>
    rect.width > 0 && rect.height > 0 && rect.right > bounds.left && rect.left < bounds.right
    && rect.bottom > bounds.top && rect.top < bounds.bottom
  );
  if (!rects.length) return;

  const reconstructed = reconstructText(layer, range);
  const text = reconstructed.start === undefined ? selection.toString()
    : reconstructed.text.slice(reconstructed.start, reconstructed.end);
  const cleanedText = cleanPdfText(text);
  if (!cleanedText || !/[\p{L}\p{N}]/u.test(cleanedText)) return;
  const rotation = Number(layer.dataset.mainRotation) || 0;
  const normalizedRects = uniqueTextBoxes(rects.map((rect) => normalizeSelectionRect(rect, bounds, rotation)));

  // Anchor to the visible part of the selection if the range extends beyond the scrolling reader.
  const viewport = layer.closest('.reader-scroll')?.getBoundingClientRect();
  const visible = viewport ? rects.filter((rect) => rect.right > viewport.left && rect.left < viewport.right
    && rect.bottom > viewport.top && rect.top < viewport.bottom) : rects;
  const lines = collectCopyLines(range) ?? [];
  const copyText = cleanCopiedText(layoutOf ? annotateCopyLines(lines, layoutOf) : lines).text;
  return {
    text, cleanedText, copyText: copyText || undefined,
    isSingleWord: isSingleWord(wordQuery(cleanedText)),
    pageNumber,
    contextSentence: extractContextSentence(reconstructed.text, cleanedText, reconstructed.start),
    anchorRect: anchorBounds(visible.length ? visible : rects),
    normalizedRects,
  };
}

export function pdfSelectionSignature({ pageNumber, text, normalizedRects }: SelectionPayload) {
  return JSON.stringify([pageNumber, text, normalizedRects]);
}
