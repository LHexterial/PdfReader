import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../../types';
import type { PageTextLayout } from './extractParagraphs';
import type { PageFigureDrawings } from './pageFigures';

/**
 * Phase 15 · the text block of a document, for "trim margins": fit width / page then fit this box instead of the
 * whole sheet. Sampled from the first pages, ignoring running heads and footers and the most extreme pages.
 */

/** Pages sampled from the start of the document. */
export const CONTENT_BOX_SAMPLE = 12;
/** Room kept around the box, as a share of the page. */
export const CONTENT_BOX_PADDING = 0.02;
const BAND = 0.06;
const OUTLIERS = 0.1;

export interface ContentSample {
  layout?: PageTextLayout;
  drawings?: PageFigureDrawings;
}

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One page's content edges: its body lines and figures, without the header and footer bands. */
export function pageContentEdges({ layout, drawings }: ContentSample): Edges | undefined {
  const rects: NormalizedRect[] = [];
  for (const line of layout?.visualLines ?? []) {
    if (line.noise || line.rect.y + line.rect.height <= BAND || line.rect.y >= 1 - BAND) continue;
    rects.push(line.rect);
  }
  for (const rect of [...(drawings?.images ?? []), ...(drawings?.shapes ?? []).map(({ rect }) => rect)]) {
    if (rect.width * rect.height >= 0.8 || rect.y + rect.height <= BAND || rect.y >= 1 - BAND) continue;
    rects.push(rect);
  }
  if (!rects.length) return;
  return {
    left: Math.min(...rects.map(({ x }) => x)),
    top: Math.min(...rects.map(({ y }) => y)),
    right: Math.max(...rects.map(({ x, width }) => x + width)),
    bottom: Math.max(...rects.map(({ y, height }) => y + height)),
  };
}

/**
 * The outermost value once the most extreme tenth is set aside (at least one page from five pages up; with fewer
 * pages every page counts, so no page is ever cut).
 */
function outermost(values: number[], direction: 1 | -1) {
  const sorted = [...values].sort((a, b) => (a - b) * direction);
  const skip = sorted.length >= 5 ? Math.max(1, Math.floor(sorted.length * OUTLIERS)) : 0;
  return sorted[skip];
}

/** A robust union: each edge goes as far out as all but the most extreme tenth of the pages. */
function robustUnion(edges: Edges[]): NormalizedRect | undefined {
  if (!edges.length) return;
  const left = Math.max(0, outermost(edges.map((edge) => edge.left), 1) - CONTENT_BOX_PADDING);
  const top = Math.max(0, outermost(edges.map((edge) => edge.top), 1) - CONTENT_BOX_PADDING);
  const right = Math.min(1, outermost(edges.map((edge) => edge.right), -1) + CONTENT_BOX_PADDING);
  const bottom = Math.min(1, outermost(edges.map((edge) => edge.bottom), -1) + CONTENT_BOX_PADDING);
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : undefined;
}

export interface ContentBoxes {
  /** Odd and even pages apart, for books whose inner and outer margins differ. */
  odd?: NormalizedRect;
  even?: NormalizedRect;
  /** Both together: what the zoom fits, so every page shares one scale. */
  all: NormalizedRect;
}

/** Content boxes from sampled pages (keyed by page number). Undefined when there is too little to go on. */
export function contentBoxes(samples: ReadonlyMap<number, ContentSample>): ContentBoxes | undefined {
  const odd: Edges[] = [];
  const even: Edges[] = [];
  for (const [pageNumber, sample] of samples) {
    const edges = pageContentEdges(sample);
    if (edges) (pageNumber % 2 ? odd : even).push(edges);
  }
  const all = robustUnion([...odd, ...even]);
  if (!all || odd.length + even.length < 2) return;
  const oddBox = odd.length >= 2 ? robustUnion(odd) : undefined;
  const evenBox = even.length >= 2 ? robustUnion(even) : undefined;
  // The shared box must hold both parities, so a fitted page never cuts into either.
  const merged = oddBox && evenBox ? {
    x: Math.min(oddBox.x, evenBox.x), y: Math.min(oddBox.y, evenBox.y),
    width: Math.max(oddBox.x + oddBox.width, evenBox.x + evenBox.width) - Math.min(oddBox.x, evenBox.x),
    height: Math.max(oddBox.y + oddBox.height, evenBox.y + evenBox.height) - Math.min(oddBox.y, evenBox.y),
  } : all;
  return { odd: oddBox, even: evenBox, all: merged };
}

const cache = new WeakMap<PDFDocumentProxy, Promise<ContentBoxes | undefined>>();

/** Samples the first pages once per document; `read` loads one page's layout and drawings. */
export function loadContentBoxes(doc: PDFDocumentProxy, read: (pageNumber: number) => Promise<ContentSample>) {
  let boxes = cache.get(doc);
  if (!boxes) {
    boxes = (async () => {
      const samples = new Map<number, ContentSample>();
      for (let pageNumber = 1; pageNumber <= Math.min(doc.numPages, CONTENT_BOX_SAMPLE); pageNumber++) {
        samples.set(pageNumber, await read(pageNumber).catch(() => ({})));
      }
      return contentBoxes(samples);
    })();
    cache.set(doc, boxes);
  }
  return boxes;
}
