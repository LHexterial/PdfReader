import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { annotationStorage, readerStorage } from '../core/storage/db';
import type { AnnotationColor, AnnotationRecord, AnnotationTool, PdfDocumentMeta } from '../types';
import { pdfStem, shareOrDownloadFile } from '../utils/download';
import type { MessageKey } from '../i18n/en';
import { createExternalState } from './externalState';
import type { OpenDocument } from './readerState';
import { createId } from '../utils/id';

interface AnnotationState {
  documentId?: string;
  annotations: AnnotationRecord[];
  activeTool: AnnotationTool;
  activeColor: AnnotationColor;
  focusedAnnotationId?: string;
  focusSequence: number;
  editingId?: string;
  ready: boolean;
  error?: string;
  exporting: boolean;
  exportFeedback?: MessageKey;
  nativeAnnotCount: number;
  nativeAnnotIds: string[];
  nativeBannerDismissed: boolean;
  importingNative: boolean;
  importFeedback?: string;
}

type NewAnnotation = Omit<AnnotationRecord, 'id' | 'createdAt' | 'updatedAt'>;

export function createAnnotationStore() {
  const external = createExternalState<AnnotationState>({
    annotations: [], activeTool: 'select', activeColor: 'amber', focusSequence: 0, ready: false, exporting: false,
    nativeAnnotCount: 0, nativeAnnotIds: [], nativeBannerDismissed: false, importingNative: false,
  });
  const { getSnapshot, patch, enqueue } = external;
  let revision = 0;
  let scanController: AbortController | null = null;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let importTimer: ReturnType<typeof setTimeout> | undefined;
  const listSaved = (documentId: string) => enqueue(() => annotationStorage.list(documentId));

  async function write(documentId: string, job: () => Promise<void>) {
    try {
      await enqueue(job);
      const { documentId: current, ready, error } = getSnapshot();
      if (current === documentId && ready && error) patch({ error: undefined });
      return true;
    } catch {
      if (getSnapshot().documentId === documentId) patch({ error: 'Could not save changes to notes.' });
      return false;
    }
  }

  return {
    subscribe: external.subscribe,
    getSnapshot,
    listSaved,
    async openDocument(documentId?: string, opened?: OpenDocument) {
      if (documentId === getSnapshot().documentId) return;
      const request = ++revision;
      scanController?.abort();
      scanController = null;
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
      clearTimeout(importTimer);
      patch({
        documentId, annotations: [], activeTool: 'select', editingId: undefined,
        focusedAnnotationId: undefined, ready: false, error: undefined, exporting: false, exportFeedback: undefined,
        nativeAnnotCount: 0, nativeAnnotIds: [], nativeBannerDismissed: false, importingNative: false,
        importFeedback: undefined,
      });
      if (!documentId) return;
      try {
        const annotations = await listSaved(documentId);
        if (request === revision) patch({ annotations, ready: true });
      } catch {
        if (request === revision) patch({ error: 'Could not load notes.' });
      }
      if (!opened || request !== revision) return;
      const controller = new AbortController();
      scanController = controller;
      try {
        const { scanNativeAnnotations } = await import('../core/pdf/importPdfAnnotations');
        const summary = await scanNativeAnnotations(opened.pdfDoc, opened.rawBytes, controller.signal);
        const meta = await readerStorage.getDocument(documentId).catch(() => undefined);
        if (request !== revision || controller.signal.aborted) return;
        const already = new Set(meta?.importedPdfAnnotIds ?? opened.docMeta.importedPdfAnnotIds ?? []);
        const pendingIds = summary.annotIds.filter((id) => !already.has(id));
        patch({
          nativeAnnotCount: pendingIds.length,
          nativeAnnotIds: pendingIds,
        });
      } catch {
        // Ignore scan errors or cancellations.
      }
    },
    async reload() {
      const documentId = getSnapshot().documentId;
      if (!documentId) return;
      const request = revision;
      try {
        const [annotations, meta] = await Promise.all([
          listSaved(documentId),
          readerStorage.getDocument(documentId).catch(() => undefined),
        ]);
        if (request === revision) {
          const importedIds = new Set(meta?.importedPdfAnnotIds);
          const nativeAnnotIds = getSnapshot().nativeAnnotIds.filter((id) => !importedIds.has(id));
          patch({ annotations, ready: true, error: undefined, nativeAnnotIds, nativeAnnotCount: nativeAnnotIds.length });
        }
      } catch {
        if (request === revision) patch({ error: 'Could not load notes.' });
      }
    },
    dismissNativeBanner() {
      patch({ nativeBannerDismissed: true });
    },
    async importNativeAnnotations(
      opened: OpenDocument,
      updateDocMeta: (
        id: string,
        metaPatch: Partial<Pick<PdfDocumentMeta, 'importedPdfAnnotIds' | 'pdfAnnotationsSuppressed'>>,
      ) => void,
    ) {
      const request = revision;
      if (getSnapshot().importingNative || opened.docMeta.id !== getSnapshot().documentId) return 0;
      clearTimeout(importTimer);
      patch({ importingNative: true, importFeedback: undefined });
      try {
        const already = new Set(opened.docMeta.importedPdfAnnotIds ?? []);
        const { extractNativeAnnotations } = await import('../core/pdf/importPdfAnnotations');
        const { records, nativeIds } = await extractNativeAnnotations(
          opened.rawBytes, opened.pdfDoc, opened.docMeta.id, already,
        );
        if (request !== revision) return 0;
        if (records.length) {
          await enqueue(() => annotationStorage.saveMany(records));
        }
        const mergedIds = Array.from(new Set([...already, ...nativeIds]));
        updateDocMeta(opened.docMeta.id, {
          importedPdfAnnotIds: mergedIds,
          pdfAnnotationsSuppressed: true,
        });
        const refreshed = await listSaved(opened.docMeta.id);
        if (request !== revision) return 0;
        patch({
          annotations: refreshed,
          nativeAnnotCount: 0,
          nativeAnnotIds: [],
          nativeBannerDismissed: true,
          importingNative: false,
          importFeedback: `Imported ${records.length} annotations from PDF.`,
        });
        importTimer = setTimeout(() => patch({ importFeedback: undefined }), 5000);
        return records.length;
      } catch {
        if (request === revision) {
          patch({ importingNative: false, importFeedback: 'Could not import annotations from this PDF.' });
          importTimer = setTimeout(() => patch({ importFeedback: undefined }), 5000);
        }
        return 0;
      }
    },
    setTool(activeTool: AnnotationTool) {
      if (activeTool !== getSnapshot().activeTool) patch({ activeTool });
    },
    setColor(activeColor: AnnotationColor) {
      if (activeColor !== getSnapshot().activeColor) patch({ activeColor });
    },
    focus(id: string) {
      clearTimeout(focusTimer);
      patch({ focusedAnnotationId: id, focusSequence: getSnapshot().focusSequence + 1 });
      focusTimer = setTimeout(() => patch({ focusedAnnotationId: undefined }), 1800);
    },
    dispose() {
      scanController?.abort();
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
      clearTimeout(importTimer);
    },
    edit(id?: string) {
      patch({ editingId: id });
    },
    async create(draft: NewAnnotation) {
      const now = Date.now();
      const record = { ...draft, id: createId(), createdAt: now, updatedAt: now };
      const saved = await write(draft.documentId, async () => {
        await annotationStorage.save(record);
        if (getSnapshot().documentId === draft.documentId) {
          patch({ annotations: [...getSnapshot().annotations, record] });
        }
      });
      return saved ? record : undefined;
    },
    update(record: AnnotationRecord, change: Partial<Pick<AnnotationRecord, 'comment' | 'color'>>) {
      return write(record.documentId, async () => {
        const next = await annotationStorage.update(record.id, change);
        if (next && getSnapshot().documentId === record.documentId) {
          patch({ annotations: getSnapshot().annotations.map((item) => item.id === next.id ? next : item) });
        }
      });
    },
    async appendComment(id: string, documentId: string, content: string) {
      let found = false;
      const saved = await write(documentId, async () => {
        const next = await annotationStorage.update(id, (record) => {
          if (record.documentId !== documentId || record.kind !== 'area') return;
          found = true;
          const comment = record.comment.trimEnd();
          if (comment === content || comment.endsWith('\n\n' + content)) return;
          return { comment: comment ? comment + '\n\n' + content : content };
        });
        if (next && getSnapshot().documentId === documentId) {
          patch({ annotations: getSnapshot().annotations.map((item) => item.id === id ? next : item) });
        }
      });
      return saved && found;
    },
    remove(record: AnnotationRecord) {
      return write(record.documentId, async () => {
        await annotationStorage.remove(record.id);
        if (getSnapshot().documentId === record.documentId) {
          patch({
            annotations: getSnapshot().annotations.filter(({ id }) => id !== record.id),
            editingId: getSnapshot().editingId === record.id ? undefined : getSnapshot().editingId,
          });
        }
      });
    },
    async exportPdf(opened: OpenDocument) {
      const request = revision;
      if (getSnapshot().exporting || !getSnapshot().ready || opened.docMeta.id !== getSnapshot().documentId) return;
      clearTimeout(feedbackTimer);
      patch({ exporting: true, exportFeedback: undefined });
      try {
        // Snapshot after pending edits and keep the original source bytes intact.
        const annotations = await listSaved(opened.docMeta.id);
        const { exportAnnotatedPdf } = await import('../core/pdf/exportPdf');
        const replaceIds = opened.docMeta.importedPdfAnnotIds?.length
          ? new Set(opened.docMeta.importedPdfAnnotIds)
          : undefined;
        const bytes = await exportAnnotatedPdf(opened.rawBytes, annotations, {
          replaceNativeAnnotIds: replaceIds,
        });
        if (request !== revision) return;
        const result = await shareOrDownloadFile(`${pdfStem(opened.docMeta.name)}-annotated.pdf`, bytes, 'application/pdf');
        if (request === revision && result !== 'cancelled') {
          patch({ exportFeedback: result === 'shared' ? 'annot.exportPdfShared' : 'annot.exportPdfDone' });
        }
      } catch (error) {
        if (request !== revision) return;
        patch({ exportFeedback: error instanceof Error && /encrypted/i.test(error.message)
          ? 'annot.exportPdfEncrypted' : 'annot.exportPdfError' });
      } finally {
        if (request === revision) {
          patch({ exporting: false });
          feedbackTimer = setTimeout(() => patch({ exportFeedback: undefined }), 5000);
        }
      }
    },
  };
}

const AnnotationContext = createContext(createAnnotationStore());

export function AnnotationProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createAnnotationStore);
  useEffect(() => store.dispose, [store]);
  return <AnnotationContext.Provider value={store}>{children}</AnnotationContext.Provider>;
}

export function useAnnotationActions() {
  return useContext(AnnotationContext);
}

export function useAnnotationStore() {
  const { subscribe, getSnapshot } = useAnnotationActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
