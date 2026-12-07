import type { PDFPageProxy } from 'pdfjs-dist';
import { getRenderBudget } from '../../platform/runtime';

// Matches PDF.js AnnotationMode.ENABLE_FORMS without requiring runtime enum import in mocked tests.
const ANNOTATION_MODE_ENABLE_FORMS = 2;

export const MAX_CANVAS_PIXELS = 16_777_216;
/** PDF.js AnnotationMode.ENABLE, its render default. */
const ANNOTATION_MODE_ENABLE = 1;

const annotationModes = new WeakMap<PDFPageProxy, number>();

/**
 * The annotation mode the page was last drawn with. A later render with the same mode reuses the operator list
 * PDF.js already holds for the page instead of asking the worker to parse the page (and decode its images) again.
 */
export function renderedAnnotationMode(page: PDFPageProxy) {
  return annotationModes.get(page) ?? ANNOTATION_MODE_ENABLE;
}

export function rasterSize(width: number, height: number, dpr: number) {
  // Guard Canvas limits for unusually large PDFs while retaining native DPR for normal pages.
  const density = Math.min(dpr, 16_384 / Math.max(width, height), Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
  const pixelWidth = Math.max(1, Math.round(width * density));
  const pixelHeight = Math.max(1, Math.round(height * density));
  return { pixelWidth, pixelHeight, scaleX: pixelWidth / width, scaleY: pixelHeight / height };
}

export function renderBitmap(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  viewport: ReturnType<PDFPageProxy['getViewport']>,
  dpr: number,
  suppressMarkupAnnotations = false,
) {
  const { pixelWidth, pixelHeight, scaleX, scaleY } = rasterSize(
    viewport.width, viewport.height, Math.min(dpr, getRenderBudget().maxDpr),
  );
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  canvas.getContext('2d', { alpha: false });
  annotationModes.set(page, suppressMarkupAnnotations ? ANNOTATION_MODE_ENABLE_FORMS : ANNOTATION_MODE_ENABLE);
  return page.render({
    canvas,
    viewport,
    transform: [scaleX, 0, 0, scaleY, 0, 0],
    background: '#ffffff',
    ...(suppressMarkupAnnotations ? { annotationMode: ANNOTATION_MODE_ENABLE_FORMS } : {}),
  });
}

export function isCancelled(error: unknown) {
  return error instanceof Error
    && (error.name === 'RenderingCancelledException' || error.name === 'AbortException');
}
