import type { PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../../types';
import { renderedAnnotationMode } from './render';

// PDF.js OPS codes, kept as numbers so this module needs no runtime import from pdfjs-dist (mocked in tests).
const OPS_DEPENDENCY = 1;
const OPS_SAVE = 10;
const OPS_RESTORE = 11;
const OPS_TRANSFORM = 12;
const OPS_BEGIN_MARKED_CONTENT = 69;
const OPS_BEGIN_MARKED_CONTENT_PROPS = 70;
const OPS_END_MARKED_CONTENT = 71;
const OPS_FORM_BEGIN = 74;
const OPS_FORM_END = 75;
const OPS_BEGIN_ANNOTATION = 80;
const OPS_END_ANNOTATION = 81;
const OPS_PAINT_IMAGE = 85;
const OPS_PAINT_INLINE_IMAGE = 86;

/** The PDF.js operator codes the probe relies on, by OPS name (checked against pdfjs-dist in tests). */
export const FIGURE_PROBE_OPS = {
  dependency: OPS_DEPENDENCY, save: OPS_SAVE, restore: OPS_RESTORE, transform: OPS_TRANSFORM,
  beginMarkedContent: OPS_BEGIN_MARKED_CONTENT, beginMarkedContentProps: OPS_BEGIN_MARKED_CONTENT_PROPS,
  endMarkedContent: OPS_END_MARKED_CONTENT, paintFormXObjectBegin: OPS_FORM_BEGIN, paintFormXObjectEnd: OPS_FORM_END,
  beginAnnotation: OPS_BEGIN_ANNOTATION, endAnnotation: OPS_END_ANNOTATION, paintImageXObject: OPS_PAINT_IMAGE,
  paintInlineImageXObject: OPS_PAINT_INLINE_IMAGE,
} as const;

/**
 * Everything the probe draws: image paints plus what places them (transforms, form matrices and clips, and
 * optional-content visibility). Text, paths and shadings are skipped, so the probe costs a fraction of a render.
 */
const PROBE_OPS = new Set([
  OPS_DEPENDENCY, OPS_SAVE, OPS_RESTORE, OPS_TRANSFORM, OPS_BEGIN_MARKED_CONTENT, OPS_BEGIN_MARKED_CONTENT_PROPS,
  OPS_END_MARKED_CONTENT, OPS_FORM_BEGIN, OPS_FORM_END, OPS_PAINT_IMAGE, OPS_PAINT_INLINE_IMAGE,
]);

/** Width in pixels of the throwaway canvas; image positions come from transforms, not pixels. */
export const FIGURE_PROBE_WIDTH = 96;
/** Images smaller than this on both axes (fraction of the page) are icons, bullets or rules, not figures. */
export const FIGURE_MIN_SIDE = 0.04;
/** Images or merged groups covering this much of the page are backgrounds or scans, lit as a band instead. */
export const FIGURE_BACKGROUND_AREA = 0.8;
/** Image strips closer than this (fraction of the page) form one figure. */
const FIGURE_MERGE_GAP = 0.01;

const area = (rect: NormalizedRect) => rect.width * rect.height;

function near(a: NormalizedRect, b: NormalizedRect, gap: number) {
  return a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap
    && a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap;
}

function union(a: NormalizedRect, b: NormalizedRect): NormalizedRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/**
 * Figure boxes from PDF.js image coordinates: three corners (origin, then along each image edge) per image,
 * normalized to the probe canvas. `scaleX` / `scaleY` correct for the canvas being rounded to whole pixels.
 */
export function figureRects(coordinates: ArrayLike<number> | null | undefined, scaleX = 1, scaleY = 1): NormalizedRect[] {
  if (!coordinates) return [];
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  let boxes: NormalizedRect[] = [];
  for (let index = 0; index + 5 < coordinates.length; index += 6) {
    const [x0, y0, x1, y1, x2, y2] = Array.from({ length: 6 }, (_, offset) => coordinates[index + offset]);
    const xs = [x0, x1, x2, x1 + x2 - x0].map((x) => clamp(x * scaleX));
    const ys = [y0, y1, y2, y1 + y2 - y0].map((y) => clamp(y * scaleY));
    const box = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    if (!(box.width > 0 && box.height > 0)) continue;
    if (box.width < FIGURE_MIN_SIDE && box.height < FIGURE_MIN_SIDE) continue;
    if (area(box) >= FIGURE_BACKGROUND_AREA) continue;
    boxes.push(box);
  }
  // Tiled or striped images become one figure.
  for (let merged = true; merged;) {
    merged = false;
    const next: NormalizedRect[] = [];
    for (const box of boxes) {
      const index = next.findIndex((other) => near(other, box, FIGURE_MERGE_GAP));
      if (index >= 0) {
        next[index] = union(next[index], box);
        merged = true;
      } else next.push(box);
    }
    boxes = next;
  }
  return boxes.filter((box) => area(box) < FIGURE_BACKGROUND_AREA).sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Where a page's images sit, in unrotated page fractions. Runs one image-only PDF.js render on a tiny offscreen
 * canvas with `recordImages`, reusing the operator list (and decoded images) of the page's normal render, so the
 * worker does no extra parsing and no page canvas is redrawn. Annotation appearances are left out.
 */
export async function extractPageFigures(page: PDFPageProxy): Promise<NormalizedRect[]> {
  try {
    let coordinates: ArrayLike<number> | null | undefined = page.imageCoordinates;
    let scaleX = 1;
    let scaleY = 1;
    if (!coordinates) {
      if (typeof document === 'undefined' || typeof page.render !== 'function') return [];
      const base = page.getViewport({ scale: 1, rotation: 0 });
      if (!(base.width > 0 && base.height > 0)) return [];
      const viewport = page.getViewport({ scale: FIGURE_PROBE_WIDTH / base.width, rotation: 0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      let annotationDepth = 0;
      const task = page.render({
        canvas,
        viewport,
        annotationMode: renderedAnnotationMode(page),
        recordImages: true,
        operationsFilter: (index, { fnArray }) => {
          const op = fnArray[index];
          if (op === OPS_BEGIN_ANNOTATION) annotationDepth++;
          else if (op === OPS_END_ANNOTATION) annotationDepth = Math.max(0, annotationDepth - 1);
          else return annotationDepth === 0 && PROBE_OPS.has(op);
          return false;
        },
      });
      await task.promise;
      coordinates = page.imageCoordinates;
      scaleX = canvas.width / viewport.width;
      scaleY = canvas.height / viewport.height;
      canvas.width = canvas.height = 0;
    }
    return figureRects(coordinates, scaleX, scaleY);
  } catch {
    // A cancelled or failed probe leaves the lamp on text paragraphs only.
    return [];
  }
}
