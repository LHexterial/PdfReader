import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { annotationStorage, readerStorage } from '../core/storage/db';
import type { AnchorRect, AnnotationColor, AnnotationRecord, AnnotationTool, PdfDocumentMeta } from '../types';
import { pdfStem, shareOrDownloadFile } from '../utils/download';
import type { LocalizedMessage, MessageKey } from '../i18n';
import { createExternalState } from './externalState';
import type { OpenDocument } from './readerState';
import { useOptionalHistoryActions } from './useHistoryStore';
import type { HistoryActions, HistoryCommand } from './useHistoryStore';
import { createId } from '../utils/id';
import type { LeavingAnnotation, RecolouredAnnotation } from '../core/phase28Contracts';

export interface AnnotationPopoverState {
  id: string;
  pageNumber: number;
  anchorRect: AnchorRect;
  focusComment?: boolean;
}

type HistoryLabel = NonNullable<ReturnType<HistoryActions['getSnapshot']>['undoLabel']>;

interface AnnotationState {
  documentId?: string;
  annotations: AnnotationRecord[];
  activeTool: AnnotationTool;
  toolLocked: boolean;
  activeColor: AnnotationColor;
  focusedAnnotationId?: string;
  focusSequence: number;
  editingId?: string;
  activePopover?: AnnotationPopoverState;
  ready: boolean;
  error?: LocalizedMessage;
  exporting: boolean;
  exportFeedback?: MessageKey;
  nativeAnnotCount: number;
  nativeAnnotIds: string[];
  nativeBannerDismissed: boolean;
  importingNative: boolean;
  importFeedback?: LocalizedMessage;
  /** Annotations the reader created moments ago; the layer draws them in with an ink stroke. */
  freshAnnotationIds: readonly string[];
  /** Phase 28 W10 · deleted marks, drawn lifting off for {@link GHOST_ANNOTATION_MS}. Memory only. */
  leavingAnnotations: readonly LeavingAnnotation[];
  /** Phase 28 W10 · marks whose colour just changed, with the colour they fade from. Memory only. */
  recolouredAnnotations: readonly RecolouredAnnotation[];
}

/** Long enough for the staggered ink stroke on a multi-line highlight to finish (matches §2.6 600ms). */
export const FRESH_ANNOTATION_MS = 600;
/** How long a leaving or recoloured mark stays in the snapshot (plan W10). */
export const GHOST_ANNOTATION_MS = 320;
/** Plan §6 · at most this many leaving rects per page; past it a deleted mark just goes. */
export const GHOST_RECTS_PER_PAGE = 200;

type NewAnnotation = Omit<AnnotationRecord, 'id' | 'createdAt' | 'updatedAt'>;
type AnnotationChange = Partial<Pick<AnnotationRecord, 'comment' | 'color'>>;
type NativeMetadata = Pick<PdfDocumentMeta, 'importedPdfAnnotIds' | 'pdfAnnotationsSuppressed'>;

export function createAnnotationStore(history?: HistoryActions) {
  const external = createExternalState<AnnotationState>({
    annotations: [], activeTool: 'select', toolLocked: false, activeColor: 'amber', focusSequence: 0, ready: false, exporting: false,
    nativeAnnotCount: 0, nativeAnnotIds: [], nativeBannerDismissed: false, importingNative: false,
    freshAnnotationIds: [], leavingAnnotations: [], recolouredAnnotations: [],
  });
  const { getSnapshot, patch, enqueue } = external;
  let revision = 0;
  let scanController: AbortController | null = null;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let importTimer: ReturnType<typeof setTimeout> | undefined;
  let scannedNativeIds: string[] = [];
  const commentEditors = new Map<string, Set<() => void>>();
  const listRecords = (documentId: string) => enqueue(() => annotationStorage.list(documentId));
  function flushComments(documentId: string) {
    commentEditors.get(documentId)?.forEach((commit) => commit());
    return enqueue(async () => {});
  }
  let disposed = false;
  const freshTimers = new Map<string, ReturnType<typeof setTimeout>>();
  function clearFresh(id?: string) {
    if (id !== undefined) {
      const timer = freshTimers.get(id);
      if (timer !== undefined) clearTimeout(timer);
      freshTimers.delete(id);
      const current = getSnapshot().freshAnnotationIds;
      if (current.includes(id)) patch({ freshAnnotationIds: current.filter((fresh) => fresh !== id) });
      return;
    }
    for (const timer of freshTimers.values()) clearTimeout(timer);
    freshTimers.clear();
    if (getSnapshot().freshAnnotationIds.length) patch({ freshAnnotationIds: [] });
  }
  function markFresh(id: string) {
    if (disposed) return;
    patch({ freshAnnotationIds: [...getSnapshot().freshAnnotationIds.filter((fresh) => fresh !== id), id] });
    clearTimeout(freshTimers.get(id));
    freshTimers.set(id, setTimeout(() => {
      freshTimers.delete(id);
      if (!disposed) patch({ freshAnnotationIds: getSnapshot().freshAnnotationIds.filter((fresh) => fresh !== id) });
    }, FRESH_ANNOTATION_MS));
  }
  const ghostTimers = new Set<ReturnType<typeof setTimeout>>();
  function expireGhosts() {
    const now = Date.now();
    const { leavingAnnotations, recolouredAnnotations } = getSnapshot();
    const leaving = leavingAnnotations.filter(({ at }) => now - at < GHOST_ANNOTATION_MS);
    const recoloured = recolouredAnnotations.filter(({ at }) => now - at < GHOST_ANNOTATION_MS);
    if (leaving.length !== leavingAnnotations.length || recoloured.length !== recolouredAnnotations.length) {
      patch({ leavingAnnotations: leaving, recolouredAnnotations: recoloured });
    }
  }
  function clearGhosts() {
    ghostTimers.forEach(clearTimeout);
    ghostTimers.clear();
    const { leavingAnnotations, recolouredAnnotations } = getSnapshot();
    if (leavingAnnotations.length || recolouredAnnotations.length) patch({ leavingAnnotations: [], recolouredAnnotations: [] });
  }
  /** Visual only: these records are never written anywhere and expire on their own. */
  function addGhosts(leaving: readonly AnnotationRecord[], recoloured: readonly Omit<RecolouredAnnotation, 'at'>[]) {
    if (disposed || (!leaving.length && !recoloured.length)) return;
    const at = Date.now();
    const snapshot = getSnapshot();
    const leavingIds = new Set(leaving.map(({ id }) => id));
    const recolouredIds = new Set(recoloured.map(({ id }) => id));
    const kept = snapshot.leavingAnnotations.filter(({ record }) => !leavingIds.has(record.id));
    const rects = new Map<number, number>();
    for (const { record } of kept) rects.set(record.pageNumber, (rects.get(record.pageNumber) ?? 0) + record.rects.length);
    const added = leaving.filter((record) => {
      const count = (rects.get(record.pageNumber) ?? 0) + record.rects.length;
      if (count > GHOST_RECTS_PER_PAGE) return false;
      rects.set(record.pageNumber, count);
      return true;
    });
    patch({
      leavingAnnotations: [...kept, ...added.map((record) => ({ record, at }))],
      recolouredAnnotations: [
        ...snapshot.recolouredAnnotations.filter(({ id }) => !recolouredIds.has(id)),
        ...recoloured.map(({ id, previous }) => ({ id, previous, at })),
      ],
    });
    const timer = setTimeout(() => {
      ghostTimers.delete(timer);
      if (!disposed) expireGhosts();
    }, GHOST_ANNOTATION_MS);
    ghostTimers.add(timer);
  }
  function closePopover() {
    const { documentId, activePopover } = getSnapshot();
    if (!activePopover) return;
    if (documentId) void flushComments(documentId);
    patch({ activePopover: undefined });
  }
  function listSaved(documentId: string) {
    void flushComments(documentId);
    return listRecords(documentId);
  }

  async function write(documentId: string, job: () => Promise<void>) {
    try {
      await enqueue(job);
      const { documentId: current, ready, error } = getSnapshot();
      if (current === documentId && ready && error) patch({ error: undefined });
      return true;
    } catch {
      if (getSnapshot().documentId === documentId) patch({ error: { key: 'annot.saveError' } });
      return false;
    }
  }

  function upsertRecord(record: AnnotationRecord) {
    const { annotations, documentId } = getSnapshot();
    if (documentId !== record.documentId) return;
    const previous = annotations.find(({ id }) => id === record.id);
    if (previous && previous.color !== record.color) addGhosts([], [{ id: record.id, previous: previous.color }]);
    patch({ annotations: annotations.some(({ id }) => id === record.id)
      ? annotations.map((item) => item.id === record.id ? record : item)
      : [...annotations, record] });
  }

  async function restoreRecord(record: AnnotationRecord) {
    const restored = await annotationStorage.save({ ...record, updatedAt: Math.max(Date.now(), record.updatedAt + 1) });
    if (restored) upsertRecord(restored);
  }

  async function removeById(id: string, documentId: string) {
    clearFresh(id);
    await annotationStorage.removeMany([id]);
    const { annotations, editingId, activePopover, documentId: current } = getSnapshot();
    if (current === documentId) {
      const leaving = annotations.find((item) => item.id === id);
      if (leaving) addGhosts([leaving], []);
      patch({
        annotations: annotations.filter((item) => item.id !== id),
        editingId: editingId === id ? undefined : editingId,
        activePopover: activePopover?.id === id ? undefined : activePopover,
      });
    }
  }

  function editCommand(id: string, undo: AnnotationChange, redo: AnnotationChange): HistoryCommand {
    const apply = (change: AnnotationChange) => enqueue(async () => {
      const updated = await annotationStorage.update(id, change);
      if (!updated) throw new Error('Annotation is missing.');
      upsertRecord(updated);
    });
    return {
      labelKey: undo.comment === undefined ? 'history.actionChangeColor' : 'history.actionEditNote',
      undo: () => apply(undo),
      redo: () => apply(redo),
    };
  }

  function pendingNativeAnnotations(importedIds?: string[]) {
    const imported = new Set(importedIds);
    const nativeAnnotIds = scannedNativeIds.filter((id) => !imported.has(id));
    return { nativeAnnotIds, nativeAnnotCount: nativeAnnotIds.length };
  }

  return {
    subscribe: external.subscribe,
    getSnapshot,
    listSaved,
    flushComments,
    openPopover(id: string, pageNumber: number, anchorRect: AnchorRect, focusComment?: boolean) {
      const { activeTool, toolLocked, annotations, activePopover, documentId } = getSnapshot();
      const note = annotations.find((note) => note.id === id && note.pageNumber === pageNumber);
      if (!note || (activeTool !== 'select' && (!toolLocked || activeTool !== note.kind))) return;
      if (documentId && activePopover && activePopover.id !== id) void flushComments(documentId);
      patch({ activePopover: { id, pageNumber, anchorRect, focusComment } });
    },
    closePopover,
    registerCommentEditor(documentId: string, commit: () => void) {
      const editors = commentEditors.get(documentId) ?? new Set();
      commentEditors.set(documentId, editors);
      editors.add(commit);
      return () => {
        editors.delete(commit);
        if (!editors.size) commentEditors.delete(documentId);
      };
    },
    async openDocument(documentId?: string, opened?: OpenDocument) {
      if (documentId === getSnapshot().documentId) {
        if (getSnapshot().toolLocked) {
          closePopover();
          patch({ activeTool: 'select', toolLocked: false });
        }
        return;
      }
      closePopover();
      const request = ++revision;
      scanController?.abort();
      scanController = null;
      scannedNativeIds = [];
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
      clearTimeout(importTimer);
      clearFresh();
      clearGhosts();
      patch({
        documentId, annotations: [], activeTool: 'select', toolLocked: false, editingId: undefined,
        focusedAnnotationId: undefined, ready: false, error: undefined, exporting: false, exportFeedback: undefined,
        nativeAnnotCount: 0, nativeAnnotIds: [], nativeBannerDismissed: false, importingNative: false,
        importFeedback: undefined, freshAnnotationIds: [],
      });
      if (!documentId) return;
      try {
        const annotations = await listRecords(documentId);
        if (request === revision) patch({ annotations, ready: true });
      } catch {
        if (request === revision) patch({ error: { key: 'annot.loadError' } });
      }
      if (!opened || request !== revision) return;
      const controller = new AbortController();
      scanController = controller;
      try {
        const { scanNativeAnnotations } = await import('../core/pdf/importPdfAnnotations');
        const summary = await scanNativeAnnotations(opened.pdfDoc, opened.rawBytes, controller.signal);
        await enqueue(async () => {
          const meta = await readerStorage.getDocument(documentId).catch(() => undefined);
          if (request !== revision || controller.signal.aborted) return;
          scannedNativeIds = summary.annotIds;
          patch(pendingNativeAnnotations((meta ?? opened.docMeta).importedPdfAnnotIds));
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
        await enqueue(async () => {
          const [annotations, meta] = await Promise.all([
            annotationStorage.list(documentId),
            readerStorage.getDocument(documentId).catch(() => undefined),
          ]);
          if (request === revision) {
            clearFresh();
            // A sync tombstone or a recolour from another device animates like a local change.
            const { activePopover, annotations: before, ready } = getSnapshot();
            if (ready) {
              const after = new Map(annotations.map((record) => [record.id, record]));
              addGhosts(before.filter(({ id }) => !after.has(id)), before.flatMap(({ id, color }) => {
                const next = after.get(id);
                return next && next.color !== color ? [{ id, previous: color }] : [];
              }));
            }
            patch({
              annotations, ready: true, error: undefined, ...pendingNativeAnnotations(meta?.importedPdfAnnotIds),
              activePopover: activePopover && annotations.some(({ id }) => id === activePopover.id)
                ? activePopover : undefined,
            });
          }
        });
      } catch {
        if (request === revision) patch({ error: { key: 'annot.loadError' } });
      }
    },
    dismissNativeBanner() {
      patch({ nativeBannerDismissed: true });
    },
    async importNativeAnnotations(
      opened: OpenDocument,
      updateDocMeta: (
        id: string,
        metaPatch: NativeMetadata,
        options: { persisted: true },
      ) => void,
    ) {
      const request = revision;
      const documentId = opened.docMeta.id;
      if (getSnapshot().importingNative || documentId !== getSnapshot().documentId) return 0;
      const recordHistory = history?.captureRecord(documentId);
      clearTimeout(importTimer);
      patch({ importingNative: true, importFeedback: undefined });
      try {
        const { extractNativeAnnotations } = await import('../core/pdf/importPdfAnnotations');
        const { records: extracted, nativeIds } = await extractNativeAnnotations(
          opened.rawBytes, opened.pdfDoc, documentId,
        );
        return await enqueue(async () => {
          if (request !== revision) return 0;
          const meta = await readerStorage.getDocument(documentId) ?? opened.docMeta;
          if (request !== revision) return 0;
          const previous = {
            importedPdfAnnotIds: meta.importedPdfAnnotIds,
            pdfAnnotationsSuppressed: meta.pdfAnnotationsSuppressed,
          };
          const already = new Set(previous.importedPdfAnnotIds);
          const records = extracted.filter(({ sourcePdfAnnotId }) => !sourcePdfAnnotId || !already.has(sourcePdfAnnotId));
          const next = {
            importedPdfAnnotIds: Array.from(new Set([...already, ...nativeIds])),
            pdfAnnotationsSuppressed: true,
          };
          const ids = new Set(records.map(({ id }) => id));
          const wasDismissed = getSnapshot().nativeBannerDismissed;
          async function applyImport(imported: boolean) {
            const metadata = imported ? next : previous;
            const storageMetadata = { documentId, fallbackDocument: meta, ...metadata };
            const saved = imported ? await annotationStorage.saveMany(records, storageMetadata) : [];
            if (!imported) await annotationStorage.removeMany([...ids], storageMetadata);
            updateDocMeta(documentId, metadata, { persisted: true });
            const { documentId: current, annotations, editingId, activePopover } = getSnapshot();
            if (current !== documentId) return;
            clearTimeout(importTimer);
            patch({
              annotations: [...annotations.filter(({ id }) => !ids.has(id)), ...saved],
              ...pendingNativeAnnotations(metadata.importedPdfAnnotIds),
              nativeBannerDismissed: imported || wasDismissed,
              importFeedback: undefined,
              editingId: !imported && editingId && ids.has(editingId) ? undefined : editingId,
              activePopover: !imported && activePopover && ids.has(activePopover.id) ? undefined : activePopover,
            });
          }
          await applyImport(true);
          if (next.importedPdfAnnotIds.length !== already.size || !previous.pdfAnnotationsSuppressed) {
            recordHistory?.({
              labelKey: 'history.actionImportAnnotations',
              undo: () => enqueue(() => applyImport(false)),
              redo: () => enqueue(() => applyImport(true)),
            });
          }
          if (request === revision) {
            patch({ importingNative: false, importFeedback: { key: 'notes.nativeImported', params: { count: records.length } } });
            importTimer = setTimeout(() => patch({ importFeedback: undefined }), 2500);
          }
          return records.length;
        });
      } catch {
        if (request === revision) {
          patch({ importingNative: false, importFeedback: { key: 'notes.nativeImportError' } });
        }
        return 0;
      }
    },
    setTool(activeTool: AnnotationTool) {
      const { activeTool: previousTool, toolLocked } = getSnapshot();
      if (activeTool !== 'select' || previousTool !== 'select') closePopover();
      if (activeTool !== previousTool || (activeTool === 'select' && toolLocked)) {
        patch({ activeTool, toolLocked: activeTool !== 'select' && toolLocked });
      }
    },
    setToolLocked(locked: boolean) {
      const { toolLocked, activeTool } = getSnapshot();
      if (activeTool !== 'select' && locked !== toolLocked) patch({ toolLocked: locked });
    },
    setColor(activeColor: AnnotationColor) {
      if (activeColor !== getSnapshot().activeColor) patch({ activeColor });
    },
    focus(id: string) {
      clearTimeout(focusTimer);
      patch({ focusedAnnotationId: id, focusSequence: getSnapshot().focusSequence + 1 });
      focusTimer = setTimeout(() => patch({ focusedAnnotationId: undefined }), 1800);
    },
    activate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      scanController?.abort();
      clearTimeout(focusTimer);
      clearTimeout(feedbackTimer);
      clearTimeout(importTimer);
      clearFresh();
      clearGhosts();
    },
    edit(id?: string) {
      patch({ editingId: id });
    },
    async create(draft: NewAnnotation) {
      const recordHistory = history?.captureRecord(draft.documentId);
      const now = Date.now();
      const record = { ...draft, id: createId(), createdAt: now, updatedAt: now };
      let saved: AnnotationRecord | undefined;
      const ok = await write(draft.documentId, async () => {
        saved = await annotationStorage.save(record);
        if (!saved || disposed) return;
        upsertRecord(saved);
        if (getSnapshot().documentId === saved.documentId) markFresh(saved.id);
        recordHistory?.({
          labelKey: 'history.actionCreateAnnotation',
          undo: () => enqueue(() => removeById(record.id, record.documentId)),
          redo: () => enqueue(() => restoreRecord(record)),
        });
      });
      return ok ? saved : undefined;
    },
    update(record: AnnotationRecord, change: AnnotationChange, options?: {
      previous?: Pick<AnnotationRecord, 'comment' | 'color'>;
      skipHistory?: boolean;
      toast?: HistoryLabel;
    }) {
      const recordHistory = options?.skipHistory ? undefined : history?.captureRecord(record.documentId);
      return write(record.documentId, async () => {
        const undo: AnnotationChange = {};
        const redo: AnnotationChange = {};
        const next = await annotationStorage.update(record.id, (current) => {
          const before = options?.previous ?? current;
          const updates: AnnotationChange = {};
          if (change.comment !== undefined) {
            if (change.comment !== current.comment) updates.comment = change.comment;
            if (change.comment !== before.comment) {
              undo.comment = before.comment;
              redo.comment = change.comment;
            }
          }
          if (change.color !== undefined) {
            if (change.color !== current.color) updates.color = change.color;
            if (change.color !== before.color) {
              undo.color = before.color;
              redo.color = change.color;
            }
          }
          if (updates.comment !== undefined || updates.color !== undefined) return updates;
        });
        if (next) upsertRecord(next);
        if (redo.comment !== undefined || redo.color !== undefined) recordHistory?.(
          editCommand(record.id, undo, redo), options?.toast ? { toast: { ...options.toast, undoable: true } } : undefined,
        );
      });
    },
    async appendComment(id: string, documentId: string, content: string) {
      const recordHistory = history?.captureRecord(documentId);
      let found = false;
      const saved = await write(documentId, async () => {
        let previous = '';
        const next = await annotationStorage.update(id, (record) => {
          if (record.documentId !== documentId || record.kind !== 'area') return;
          found = true;
          const comment = record.comment.trimEnd();
          if (comment === content || comment.endsWith('\n\n' + content)) return;
          previous = record.comment;
          return { comment: comment ? comment + '\n\n' + content : content };
        });
        if (next) {
          upsertRecord(next);
          recordHistory?.(editCommand(id, { comment: previous }, { comment: next.comment }));
        }
      });
      return saved && found;
    },
    remove(record: AnnotationRecord) {
      const { activePopover, documentId } = getSnapshot();
      if (documentId === record.documentId && activePopover?.id === record.id) void flushComments(documentId);
      const recordHistory = history?.captureRecord(record.documentId);
      return write(record.documentId, async () => {
        const saved = await annotationStorage.get(record.id);
        if (!saved) return;
        await removeById(saved.id, saved.documentId);
        recordHistory?.({
          labelKey: 'history.actionDeleteAnnotation',
          undo: () => enqueue(() => restoreRecord(saved)),
          redo: () => enqueue(() => removeById(saved.id, saved.documentId)),
        }, { toast: { key: 'history.deletedAnnotation', undoable: true } });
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
        const { pdfInteropClient } = await import('../core/pdf/pdfInteropClient');
        const replaceIds = opened.docMeta.importedPdfAnnotIds?.length
          ? new Set(opened.docMeta.importedPdfAnnotIds)
          : undefined;
        const bytes = await pdfInteropClient.export(opened.rawBytes, annotations, {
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
  const history = useOptionalHistoryActions();
  const [store] = useState(() => createAnnotationStore(history));
  useEffect(() => {
    // Re-activate on mount so React StrictMode's simulated unmount/remount does not leave the store disposed.
    store.activate();
    return () => store.dispose();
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
