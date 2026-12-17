import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { PdfDocumentMeta } from '../types';
import { createExternalState } from './externalState';
import type { HistoryActions } from './useHistoryStore';

const hidden = createExternalState({ ids: new Set<string>() });
export const getHiddenIds = (): ReadonlySet<string> => hidden.getSnapshot().ids;

// HistoryProvider disposes its toast in passive cleanup, after layout cleanup.
// A desk/Library swap alone leaves the toast active past this commit.
let leaving = false;
export function useHiddenIds() {
  useLayoutEffect(() => () => {
    leaving = true;
    queueMicrotask(() => { leaving = false; });
  }, []);
  return useSyncExternalStore(hidden.subscribe, getHiddenIds);
}

let finish: ((cancel?: boolean) => void) | undefined;
let unloading = false;
export const dropPendingRemoval = () => finish?.(true);

for (const event of ['pagehide', 'beforeunload']) {
  globalThis.addEventListener?.(event, () => {
    unloading = true;
    dropPendingRemoval();
  });
}

export function requestRemoval(target: PdfDocumentMeta | readonly PdfDocumentMeta[],
  { history, commit }: { history?: HistoryActions; commit: (id: string) => void }) {
  const docs = [target].flat();
  const count = docs.length;
  if (unloading || !count) return;
  finish?.();
  const ids = new Set(docs.map(doc => doc.id));
  let stop: () => void;
  finish = cancel => {
    finish = undefined;
    stop();
    hidden.patch({ ids: new Set() });
    if (!cancel) for (const id of ids) commit(id);
  };
  hidden.patch({ ids });
  if (history) {
    const toastId = () => history.getSnapshot().toast?.id;
    history.showToast({
      key: count > 1 ? 'library.removedMany' : 'library.removed',
      params: count > 1 ? { count } : { name: docs[0].name },
      action: { labelKey: 'history.undo', onAction() {
        if (id === toastId()) {
          dropPendingRemoval();
          history.dismissToast();
        }
      } },
    });
    const id = toastId();
    stop = history.subscribe(() => { if (id !== toastId()) finish?.(leaving && !toastId()); });
  } else {
    const timer = setTimeout(finish, 5000);
    stop = () => clearTimeout(timer);
  }
}
