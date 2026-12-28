import type { PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../../types';

export async function cropPdfAreaToDataUrl(
  page: PDFPageProxy, rect: NormalizedRect,
  { scale = 2, maxEdge = 1600, signal, rotation = 0 }: { rotation?: number; scale?: number; maxEdge?: number; signal?: AbortSignal } = {},
): Promise<string> {
  signal?.throwIfAborted();
  const viewport = page.getViewport({ scale: 1, rotation });
  const clamp = (fraction: number) => Math.max(0, Math.min(1, fraction));
  const left = clamp(rect.x) * viewport.width;
  const top = clamp(rect.y) * viewport.height;
  const width = clamp(rect.x + rect.width) * viewport.width - left;
  const height = clamp(rect.y + rect.height) * viewport.height - top;
  if (![left, top, width, height, scale, maxEdge].every(Number.isFinite)
    || width <= 0 || height <= 0 || scale <= 0 || maxEdge < 1) {
    throw new Error('The selected PDF area has invalid dimensions.');
  }

  const density = Math.min(scale, Math.floor(maxEdge) / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * density));
  canvas.height = Math.max(1, Math.round(height * density));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A Canvas 2D context is required to crop the PDF area.');

  // PDF.js applies its CropBox viewport transform after this scale and translation.
  // Render directly into the clipped bitmap so even a small selection needs only one canvas.
  const sx = canvas.width / width;
  const sy = canvas.height / height;
  const task = page.render({
    canvas, canvasContext: context, viewport,
    transform: [sx, 0, 0, sy, -left * sx, -top * sy], background: '#ffffff',
  });
  const cancel = () => task.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal?.throwIfAborted();
    return canvas.toDataURL('image/png');
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    canvas.width = 0;
    canvas.height = 0;
  }
}
