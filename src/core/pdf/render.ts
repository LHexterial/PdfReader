import type { PDFPageProxy } from 'pdfjs-dist';
import { getRenderBudget } from '../../platform/runtime';

// Matches PDF.js AnnotationMode.ENABLE_FORMS without requiring runtime enum import in mocked tests.
const ANNOTATION_MODE_ENABLE_FORMS = 2;

export const MAX_CANVAS_PIXELS = 16_777_216;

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
