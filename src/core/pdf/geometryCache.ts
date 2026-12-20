import type { PDFDocumentProxy } from 'pdfjs-dist';
import { readPageGeometry, type PageGeometry } from './document';

// One long document per browser tab. No schema migration or persistent user data.
// Only callers that have verified the file's content hash may supply the key.
const slot = 'lexipdf:page-geometry';
const version = 1;

function validPage(page: PageGeometry) {
  return page && Number.isFinite(page.width) && page.width > 0
    && Number.isFinite(page.height) && page.height > 0 && [0, 90, 180, 270].includes(page.rotation);
}

export function forgetGeometry(id: string) {
  try {
    if (JSON.parse(sessionStorage.getItem(slot) ?? 'null')?.id === id) sessionStorage.removeItem(slot);
  } catch { /* Optional storage may be unavailable. */ }
}

export async function readCachedGeometry(doc: PDFDocumentProxy, signal: AbortSignal, id: string) {
  signal.throwIfAborted();
  if (doc.numPages < 500 || doc.numPages > 5000) return readPageGeometry(doc, signal);
  try {
    const entry = JSON.parse(sessionStorage.getItem(slot) ?? 'null');
    if (entry?.version === version && entry.id === id && Array.isArray(entry.pages)
      && entry.pages.length === doc.numPages && entry.pages.every(validPage)) {
      return entry.pages as PageGeometry[];
    }
  } catch { /* Rebuild a missing or damaged entry from the original PDF. */ }

  const pages = await readPageGeometry(doc, signal);
  signal.throwIfAborted();
  try {
    sessionStorage.setItem(slot, JSON.stringify({ version, id, pages }));
  } catch { /* A full or disabled session store must never prevent opening a PDF. */ }
  return pages;
}
