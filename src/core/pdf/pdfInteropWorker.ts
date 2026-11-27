/// <reference lib="webworker" />

import { exportAnnotatedPdf } from './exportPdf';
import { extractPdfLibAnnotations, scanPdfLibAnnotations } from './pdfLibAnnotations';
import type { PdfInteropRequest, PdfInteropResponse } from './pdfInteropClient';

const scope = self as unknown as DedicatedWorkerGlobalScope;

function processRequest(request: PdfInteropRequest) {
  switch (request.type) {
    case 'scan': return scanPdfLibAnnotations(request.rawBytes);
    case 'extract': return extractPdfLibAnnotations(request.rawBytes);
    case 'export': return exportAnnotatedPdf(request.rawBytes, request.annotations, request.options);
  }
}

scope.onmessage = async ({ data }: MessageEvent<PdfInteropRequest>) => {
  try {
    const result = await processRequest(data);
    const response: PdfInteropResponse = { ok: true, result };
    scope.postMessage(response, result instanceof Uint8Array ? [result.buffer] : []);
  } catch (error) {
    const response: PdfInteropResponse = { ok: false, error: error instanceof Error ? error.message : String(error) };
    scope.postMessage(response);
  }
};
