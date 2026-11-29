import './pdfWorker';
import { getDocument } from 'pdfjs-dist';

export function loadPdf(bytes: Uint8Array<ArrayBuffer>) {
  const assets = new URL(`${import.meta.env.BASE_URL}pdf-assets/`, document.baseURI);
  // PDF.js transfers ownership of the supplied buffer to its worker.
  return getDocument({
    data: bytes.slice(),
    cMapUrl: new URL('cmaps/', assets).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    wasmUrl: new URL('wasm/', assets).href,
    iccUrl: new URL('iccs/', assets).href,
    enableHWA: true,
  });
}
