import type { AnnotationRecord, PdfNativeAnnotationSummary } from '../../types';
import type { ExportPdfOptions } from './exportPdf';
import type { NativeAnnotationDescriptor } from './nativeAnnotations';

export type PdfInteropRequest = { rawBytes: Uint8Array } & (
  | { type: 'scan' }
  | { type: 'extract' }
  | { type: 'export'; annotations: readonly AnnotationRecord[]; options?: ExportPdfOptions }
);

interface PdfInteropResults {
  scan: PdfNativeAnnotationSummary;
  extract: NativeAnnotationDescriptor[];
  export: Uint8Array<ArrayBuffer>;
}

export type PdfInteropResponse<Result = PdfInteropResults[keyof PdfInteropResults]> =
  | { ok: true; result: Result }
  | { ok: false; error: string };

// Keep one idle worker, with a separate worker for each concurrent request so
// cancelling a scan does not interrupt an import or export.
let idleWorker: Worker | undefined;

function acquireWorker(): Worker | undefined {
  if (typeof Worker === 'undefined') return;
  if (idleWorker) {
    const worker = idleWorker;
    idleWorker = undefined;
    return worker;
  }
  try {
    return new Worker(new URL('./pdfInteropWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return undefined;
  }
}

function requestWorker<Type extends keyof PdfInteropResults>(
  request: Extract<PdfInteropRequest, { type: Type }>,
  signal?: AbortSignal,
): Promise<PdfInteropResults[Type]> | undefined {
  signal?.throwIfAborted();
  const worker = acquireWorker();
  if (!worker) return;
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
    };
    const fail = (error: unknown) => {
      cleanup();
      worker.terminate();
      reject(error);
    };
    const abort = () => fail(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<PdfInteropResponse<PdfInteropResults[Type]>>) => {
      if (!data.ok) {
        fail(new Error(data.error));
        return;
      }
      cleanup();
      if (idleWorker) worker.terminate();
      else idleWorker = worker;
      resolve(data.result);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail(new Error(event.message || 'The PDF interop worker failed.'));
    };
    worker.onmessageerror = () => fail(new Error('Could not read the PDF interop worker response.'));
    try {
      // The source bytes belong to the open document. Structured cloning keeps
      // its buffer available to later scans, imports, and exports.
      worker.postMessage(request);
    } catch (error) {
      fail(error);
    }
  });
}

export const pdfInteropClient = {
  async scan(rawBytes: Uint8Array, signal?: AbortSignal) {
    const pending = requestWorker<'scan'>({ type: 'scan', rawBytes }, signal);
    if (pending) return pending;
    const { scanPdfLibAnnotations } = await import('./pdfLibAnnotations');
    signal?.throwIfAborted();
    return scanPdfLibAnnotations(rawBytes, signal);
  },
  async extract(rawBytes: Uint8Array) {
    const pending = requestWorker<'extract'>({ type: 'extract', rawBytes });
    if (pending) return pending;
    const { extractPdfLibAnnotations } = await import('./pdfLibAnnotations');
    return extractPdfLibAnnotations(rawBytes);
  },
  async export(rawBytes: Uint8Array, annotations: readonly AnnotationRecord[], options?: ExportPdfOptions) {
    const pending = requestWorker<'export'>({ type: 'export', rawBytes, annotations, options });
    if (pending) return pending;
    const { exportAnnotatedPdf } = await import('./exportPdf');
    return exportAnnotatedPdf(rawBytes, annotations, options);
  },
};
