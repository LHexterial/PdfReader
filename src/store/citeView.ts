import { useSyncExternalStore } from 'react';
import { createExternalState } from './externalState';

type Request = { documentId: string; nonce: number };
const state = createExternalState<{ request?: Request }>({});
let nonce = 0;

export function openCite(documentId: string): void {
  state.patch({ request: { documentId, nonce: ++nonce } });
}

export function closeCite(): void {
  state.patch({ request: undefined });
}

export function useCiteRequest(): Request | undefined {
  return useSyncExternalStore(state.subscribe, state.getSnapshot).request;
}
