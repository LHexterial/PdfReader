import { useSyncExternalStore } from 'react';

/**
 * The document whose finish seal the open session card shows, if any. The document's own ending reads it to keep one
 * seal per view (style guide §4.5). Kept apart from the session store so the viewer doesn't load that store (and its
 * storage reads) just to know this.
 */
let sealedDocument: string | undefined;
const listeners = new Set<() => void>();

export function setSessionSeal(documentId: string | undefined) {
  if (sealedDocument === documentId) return;
  sealedDocument = documentId;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const read = () => sealedDocument;

export function useSessionSeal() {
  return useSyncExternalStore(subscribe, read, read);
}
