import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { MessageKey } from '../i18n/en';
import { createExternalState } from './externalState';

export const MAX_HISTORY_STEPS = 50;
const TOAST_DURATION = 5000;

interface HistoryLabel {
  key: MessageKey;
  params?: Record<string, string | number>;
}

interface ToastMessage extends HistoryLabel {
  action?: { labelKey: MessageKey; onAction: () => void };
  actionDescription?: HistoryLabel;
  /** A drawing in place of the check, as raw SVG from `ornaments/art`. */
  art?: { svg: string; name: string };
}

export interface HistoryState {
  activeDocumentId?: string;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: HistoryLabel;
  redoLabel?: HistoryLabel;
  busy: boolean;
  toast?: ToastMessage & { id: number };
}

export interface HistoryCommand {
  labelKey: MessageKey;
  labelParams?: Record<string, string | number>;
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
  /** Names the change, so it can be undone on its own and not only from the top. */
  subject?: string;
}

interface HistoryEntry extends HistoryCommand {
  id: number;
}

interface DocumentHistory {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  recorded: number;
}

interface RecordOptions {
  toast?: HistoryLabel & { undoable?: boolean };
}

function labelFor(entry?: HistoryEntry): HistoryLabel | undefined {
  if (entry) return { key: entry.labelKey, params: entry.labelParams };
}

export function createHistoryStore() {
  const { getSnapshot, subscribe, patch, enqueue } = createExternalState<HistoryState>({
    canUndo: false, canRedo: false, busy: false,
  });
  const documents = new Map<string, DocumentHistory>();
  let workspaceRevision = 0;
  let nextId = 0;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let toastDeadline = 0;
  let toastRemaining = 0;
  let toastDocumentId: string | undefined;

  function getStacks(documentId: string) {
    let stacks = documents.get(documentId);
    if (!stacks) {
      stacks = { undo: [], redo: [], recorded: 0 };
      documents.set(documentId, stacks);
    }
    return stacks;
  }

  function refresh(activeDocumentId = getSnapshot().activeDocumentId, busy = getSnapshot().busy) {
    const stacks = activeDocumentId === undefined ? undefined : documents.get(activeDocumentId);
    const undoLabel = labelFor(stacks?.undo.at(-1));
    const redoLabel = labelFor(stacks?.redo.at(-1));
    patch({ activeDocumentId, busy, undoLabel, redoLabel, canUndo: !!undoLabel, canRedo: !!redoLabel });
  }

  function dismissToast() {
    clearTimeout(toastTimer);
    toastTimer = undefined;
    toastRemaining = 0;
    toastDocumentId = undefined;
    if (getSnapshot().toast) patch({ toast: undefined });
  }

  function startToastTimer() {
    toastDeadline = Date.now() + toastRemaining;
    toastTimer = setTimeout(dismissToast, toastRemaining);
  }

  function pauseToast() {
    if (toastTimer === undefined) return;
    toastRemaining = Math.max(0, toastDeadline - Date.now());
    clearTimeout(toastTimer);
    toastTimer = undefined;
  }

  function resumeToast() {
    if (toastTimer === undefined && getSnapshot().toast) startToastTimer();
  }

  function showToast(message: ToastMessage, documentId?: string) {
    clearTimeout(toastTimer);
    const id = ++nextId;
    toastDocumentId = message.action ? documentId : undefined;
    toastRemaining = TOAST_DURATION;
    startToastTimer();
    patch({ toast: { ...message, id } });
  }

  function replay(direction: 'undo' | 'redo', documentId = getSnapshot().activeDocumentId,
    expected?: { entryId: number; toastId: number }) {
    if (documentId === undefined) return Promise.resolve();
    const stacks = documents.get(documentId);
    if (!stacks) return Promise.resolve();
    return enqueue(async () => {
      if (documents.get(documentId) !== stacks) return;
      if (expected && getSnapshot().toast?.id !== expected.toastId) return;
      const entry = stacks[direction].at(-1);
      if (expected && entry?.id !== expected.entryId) {
        dismissToast();
        return;
      }
      if (!entry) return;

      stacks[direction].pop();
      const recorded = stacks.recorded;
      refresh(getSnapshot().activeDocumentId, true);
      try {
        await entry[direction]();
        if (documents.get(documentId) !== stacks) return;

        if (direction === 'redo') {
          // A new edit committed during redo belongs above the replayed entry.
          const newEntries = stacks.recorded - recorded;
          stacks.undo.splice(Math.max(0, stacks.undo.length - newEntries), 0, entry);
          if (stacks.undo.length > MAX_HISTORY_STEPS) stacks.undo.shift();
        } else if (stacks.recorded === recorded) {
          stacks.redo.push(entry);
        }

        if (expected || getSnapshot().activeDocumentId === documentId) {
          showToast({
            key: direction === 'undo' ? 'history.undone' : 'history.redone',
            actionDescription: labelFor(entry),
          });
        }
      } catch {
        if (documents.get(documentId) !== stacks) return;
        if (direction === 'undo') {
          const newEntries = stacks.recorded - recorded;
          stacks.undo.splice(Math.max(0, stacks.undo.length - newEntries), 0, entry);
          if (stacks.undo.length > MAX_HISTORY_STEPS) stacks.undo.shift();
        } else if (stacks.recorded === recorded) {
          stacks.redo.push(entry);
        }
        if (expected || getSnapshot().activeDocumentId === documentId) showToast({ key: 'history.failed' });
      } finally {
        refresh(getSnapshot().activeDocumentId, false);
      }
    });
  }

  function record(documentId: string | undefined, command: HistoryCommand, options?: RecordOptions) {
    const activeDocumentId = getSnapshot().activeDocumentId;
    const docId = documentId ?? activeDocumentId;
    const toast = options?.toast;
    if (docId === undefined) {
      if (toast) showToast({ key: toast.key, params: toast.params });
      return;
    }

    const stacks = getStacks(docId);
    const entryId = ++nextId;
    stacks.undo.push({ ...command, id: entryId });
    if (stacks.undo.length > MAX_HISTORY_STEPS) stacks.undo.shift();
    stacks.redo.length = 0;
    stacks.recorded++;
    if (activeDocumentId === docId) refresh();

    if (toastDocumentId === docId && !toast) dismissToast();
    if (toast) {
      const toastId = nextId + 1;
      showToast({
        key: toast.key,
        params: toast.params,
        action: toast.undoable ? {
          labelKey: 'history.undoAction',
          onAction: () => void replay('undo', docId, { entryId, toastId }),
        } : undefined,
      }, docId);
    }
  }

  return {
    getSnapshot,
    subscribe,
    record,
    // Capture the document before a queued write. Closing a tab or reloading the workspace
    // invalidates this recorder even if the write finishes after the history was cleared.
    captureRecord(documentId?: string) {
      const target = documentId ?? getSnapshot().activeDocumentId;
      const stacks = target === undefined ? undefined : getStacks(target);
      const revision = workspaceRevision;
      return (command: HistoryCommand, options?: RecordOptions) => {
        if (workspaceRevision !== revision) return;
        if (target === undefined) {
          const toast = options?.toast;
          if (toast) showToast({ key: toast.key, params: toast.params });
        } else if (documents.get(target) === stacks) {
          record(target, command, options);
        }
      };
    },
    setActiveDocument(documentId?: string) {
      if (toastDocumentId !== undefined && toastDocumentId !== documentId) dismissToast();
      if (getSnapshot().activeDocumentId !== documentId) {
        // An explicit undefined should clear the active document.
        patch({ activeDocumentId: documentId });
        refresh();
      }
    },
    undo: (documentId?: string) => replay('undo', documentId),
    redo: (documentId?: string) => replay('redo', documentId),
    // For historyEntry.ts, which undoes one change out of order.
    stacksOf: (documentId: string) => documents.get(documentId),
    enqueue, refresh,
    clearDocument(documentId: string) {
      documents.delete(documentId);
      if (toastDocumentId === documentId) dismissToast();
      if (getSnapshot().activeDocumentId === documentId) refresh();
    },
    clearAll() {
      workspaceRevision++;
      documents.clear();
      dismissToast();
      refresh();
    },
    showToast,
    dismissToast,
    pauseToast,
    resumeToast,
    dispose() {
      workspaceRevision++;
      documents.clear();
      dismissToast();
    },
  };
}

export type HistoryActions = ReturnType<typeof createHistoryStore>;
const HistoryContext = createContext<HistoryActions | undefined>(undefined);
const emptyHistory: HistoryState = { canUndo: false, canRedo: false, busy: false };
const getEmptyHistory = () => emptyHistory;
const subscribeToEmptyHistory = () => () => {};

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createHistoryStore);
  useEffect(() => store.dispose, [store]);
  return <HistoryContext.Provider value={store}>{children}</HistoryContext.Provider>;
}

export function useOptionalHistoryActions() {
  return useContext(HistoryContext);
}

export function useHistoryActions() {
  const history = useOptionalHistoryActions();
  if (!history) throw new Error('HistoryProvider is required.');
  return history;
}

export function useHistoryStore() {
  const history = useOptionalHistoryActions();
  return useSyncExternalStore(
    history?.subscribe ?? subscribeToEmptyHistory,
    history?.getSnapshot ?? getEmptyHistory,
  );
}
