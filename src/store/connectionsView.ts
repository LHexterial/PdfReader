import { useSyncExternalStore } from 'react';
import { createExternalState } from './externalState';

/** The papers a document cites, or those that cite it. */
export type ConnectionSide = 'cites' | 'citedBy';
type Request = { documentId: string; side?: ConnectionSide; anchor?: HTMLElement; nonce: number };
const state = createExternalState<{ request?: Request }>({});
let nonce = 0;

/** Opens the Connections float for the document in the active pane, at the control that asked. */
export function openConnections(request: Omit<Request, 'nonce'>): void {
  state.patch({ request: { ...request, nonce: ++nonce } });
}

export function closeConnections(): void {
  if (state.getSnapshot().request) state.patch({ request: undefined });
}

export function useConnectionsRequest(): Request | undefined {
  return useSyncExternalStore(state.subscribe, state.getSnapshot).request;
}
