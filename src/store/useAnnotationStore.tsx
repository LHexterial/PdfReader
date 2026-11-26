import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { annotationStorage } from '../core/storage/db';
import type { AnnotationColor, AnnotationRecord, AnnotationTool } from '../types';
import { downloadFile, pdfStem } from '../utils/download';
import { createExternalState } from './externalState';
import type { OpenDocument } from './readerState';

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
  exportFeedback?: string;
}

type NewAnnotation = Omit<AnnotationRecord, 'id' | 'createdAt' | 'updatedAt'>;

export function createAnnotationStore() {
  const external = createExternalState<AnnotationState>({
    annotations: [], activeTool: 'select', activeColor: 'amber', focusSequence: 0, ready: false, exporting: false,
  });
  const { getSnapshot, patch, enqueue } = external;
  let revision = 0;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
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
    async openDocument(documentId?: string) {
      if (documentId === getSnapshot().documentId) return;
      const request = ++revision;
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
      patch({ documentId, annotations: [], activeTool: 'select', editingId: undefined,
        focusedAnnotationId: undefined, ready: false, error: undefined, exporting: false, exportFeedback: undefined });
      if (!documentId) return;
      try {
        const annotations = await listSaved(documentId);
        if (request === revision) patch({ annotations, ready: true });
      } catch {
        if (request === revision) patch({ error: 'Could not load notes.' });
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
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
    },
    edit(id?: string) {
      patch({ editingId: id });
    },
    async create(draft: NewAnnotation) {
      const now = Date.now();
      const record = { ...draft, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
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
        const bytes = await exportAnnotatedPdf(opened.rawBytes, annotations);
        if (request !== revision) return;
        downloadFile(`${pdfStem(opened.docMeta.name)}-annotated.pdf`, bytes, 'application/pdf');
        patch({ exportFeedback: 'Annotated PDF downloaded.' });
      } catch (error) {
        if (request !== revision) return;
        patch({ exportFeedback: error instanceof Error && /encrypted/i.test(error.message)
          ? 'PDF export is unavailable for encrypted files.' : 'Could not export the annotated PDF.' });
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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') store.setTool('select');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      store.dispose();
    };
  }, [store]);
  return <AnnotationContext.Provider value={store}>{children}</AnnotationContext.Provider>;
}

export function useAnnotationActions() {
  return useContext(AnnotationContext);
}

export function useAnnotationStore() {
  const { subscribe, getSnapshot } = useAnnotationActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
