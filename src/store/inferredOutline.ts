import { useEffect, useSyncExternalStore } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  applyOutlineEdits, INFER_OUTLINE_ALGORITHM, INFER_OUTLINE_PAGE_LIMIT, storedInferredOutline,
} from '../core/pdf/storedOutline';
import type { InferPage } from '../core/pdf/inferOutline';
import { readerIdle, scanPageLayout } from '../core/pdf/paragraphCache';
import type { InferredOutline, OutlineItem } from '../types';
import type { OpenDocument } from './readerState';

/**
 * Phase 15 · runs outline inference for an open PDF without bookmarks: one page per idle moment (never while a pane
 * scrolls or zooms), showing what it has found so far, then storing the result with the document.
 */

/** Show what has been found after this many pages, and again every so often. */
const PARTIAL_EVERY = 8;

export interface OutlineScanProgress {
  documentId: string;
  done: number;
  total: number;
}

let progress: OutlineScanProgress | null = null;
const listeners = new Set<() => void>();

function setProgress(next: OutlineScanProgress | null) {
  progress = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The running scan, for the outline panel's "Detecting sections…" line. */
export function useOutlineScanProgress() {
  return useSyncExternalStore(subscribe, () => progress, () => null);
}

/** Reads every page's layout, reporting partial outlines as they firm up. Resolves undefined when aborted. */
export async function scanOutline(doc: PDFDocumentProxy, docInstance: number, { signal, onPartial, onProgress }: {
  signal: AbortSignal;
  onPartial?: (items: OutlineItem[]) => void;
  onProgress?: (done: number, total: number) => void;
}): Promise<OutlineItem[] | undefined> {
  const engine = await import('../core/pdf/inferOutline').catch(() => undefined);
  if (signal.aborted || !engine) return;
  const { inferOutline } = engine;
  const total = Math.min(doc.numPages, INFER_OUTLINE_PAGE_LIMIT);
  const pages: InferPage[] = [];
  let shown = 0;
  for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
    await readerIdle(signal);
    if (signal.aborted) return;
    try {
      pages.push({ pageNumber, layout: await scanPageLayout(doc, docInstance, pageNumber) });
    } catch {
      // A page that cannot be read (damaged, or the document closed) is left out.
    }
    if (signal.aborted) return;
    if (pageNumber % PARTIAL_EVERY === 0 || pageNumber === total) onProgress?.(pageNumber, total);
    if (pageNumber % PARTIAL_EVERY === 0 && pageNumber < total) {
      const partial = inferOutline(pages);
      if (partial.length && partial.length !== shown) {
        shown = partial.length;
        onPartial?.(partial);
      }
    }
  }
  return inferOutline(pages);
}

/**
 * Keeps the active document's inferred outline in step: shows the stored one, or scans when there is none (or it
 * came from older rules). Documents with their own bookmarks are left alone.
 */
export function useInferredOutline({ opened, enabled, showOutline, saveRecord }: {
  opened: OpenDocument | null;
  enabled: boolean;
  showOutline: (instance: number, outline: OutlineItem[]) => void;
  saveRecord: (documentId: string, record: InferredOutline, initial: InferredOutline | undefined) => void;
}) {
  const instance = opened?.instance;
  const record = opened?.docMeta.inferredOutline;
  const hasBookmarks = Boolean(opened?.outline.some(({ source }) => source !== 'inferred'));
  const showing = Boolean(opened?.outline.length);
  const documentId = opened?.docMeta.id;
  const doc = opened?.pdfDoc;

  // Hide an inferred outline the reader turned off, here or in settings.
  useEffect(() => {
    if (instance === undefined || hasBookmarks || !showing) return;
    if (!enabled || record?.hidden) showOutline(instance, []);
  }, [instance, hasBookmarks, showing, enabled, record?.hidden, showOutline]);

  useEffect(() => {
    if (instance === undefined || !doc || !documentId || hasBookmarks || !enabled || record?.hidden) return;
    const stored = storedInferredOutline(record);
    if (stored) {
      showOutline(instance, stored);
      return;
    }
    const controller = new AbortController();
    setProgress({ documentId, done: 0, total: Math.min(doc.numPages, INFER_OUTLINE_PAGE_LIMIT) });
    void scanOutline(doc, instance, {
      signal: controller.signal,
      onPartial: (items) => showOutline(instance, applyOutlineEdits(items, record?.edits)),
      onProgress: (done, total) => setProgress({ documentId, done, total }),
    }).then((items) => {
      if (controller.signal.aborted) return;
      if (progress?.documentId === documentId) setProgress(null);
      if (!items) return;
      // Edits made to an older result stay attached to the headings that still exist.
      saveRecord(documentId, { ...record, algorithm: INFER_OUTLINE_ALGORITHM, items }, record);
    });
    return () => {
      controller.abort();
      if (progress?.documentId === documentId) setProgress(null);
    };
    // `showing` is left out on purpose: showing partial results must not restart the scan.
  }, [instance, doc, documentId, hasBookmarks, enabled, record, showOutline, saveRecord]);
}
