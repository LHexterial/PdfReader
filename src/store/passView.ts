import { useSyncExternalStore } from 'react';
import type { AnnotationColor } from '../types';
import { getActiveReader } from '../utils/readerDom';
import { createExternalState } from './externalState';
import { endSkim, getSkim, subscribeSkim } from './skimView';

/** Phase 28 · second pass (W4). Like skim: one pane at a time, never persisted. */
export type Pass = {
  paneId: string; documentId?: string; startedAt: number;
  /** The annotation the pass stands on. */
  stop?: string;
};
type PassState = {
  pass: Pass | null;
  /** The chip's colour filter for each document, kept for the session. Missing means every colour. */
  colors: Readonly<Record<string, readonly AnnotationColor[]>>;
  /** The pane whose document had no marks to walk. The chip says so for a moment; the pass never starts. */
  empty?: string;
};

export const PASS_EMPTY_MS = 2000;
let emptyTimer: ReturnType<typeof setTimeout> | undefined;

const state = createExternalState<PassState>({ pass: null, colors: {} });
const noColors: readonly AnnotationColor[] | undefined = undefined;

export const subscribePass = state.subscribe;

export function getPass(): Pass | null {
  return state.getSnapshot().pass;
}

/** R16 · starting the pass ends skim, and skim starting ends the pass. */
export function startPass(paneId: string, documentId?: string): void {
  endSkim();
  clearTimeout(emptyTimer);
  state.patch({ empty: undefined, pass: { paneId, documentId, startedAt: Date.now() } });
}

export function endPass(): void {
  if (getPass()) state.patch({ pass: null });
}

export function setPassStop(stop: string | undefined): void {
  const pass = getPass();
  if (pass && pass.stop !== stop) state.patch({ pass: { ...pass, stop } });
}

export function showPassEmpty(paneId: string): void {
  clearTimeout(emptyTimer);
  state.patch({ empty: paneId });
  emptyTimer = setTimeout(() => state.patch({ empty: undefined }), PASS_EMPTY_MS);
}

export function togglePass(paneId?: string, documentId?: string): void {
  const id = paneId ?? getActiveReader()?.dataset.windowId;
  if (id) getPass()?.paneId === id ? endPass() : startPass(id, documentId);
}

export function getPassColors(documentId: string): readonly AnnotationColor[] | undefined {
  return state.getSnapshot().colors[documentId] ?? noColors;
}

export function setPassColors(documentId: string, colors: readonly AnnotationColor[] | undefined): void {
  const { [documentId]: previous, ...rest } = state.getSnapshot().colors;
  if (previous === colors) return;
  state.patch({ colors: colors ? { ...rest, [documentId]: [...colors] } : rest });
}

export function usePassing(paneId?: string): boolean {
  return useSyncExternalStore(state.subscribe, () => paneId ? getPass()?.paneId === paneId : !!getPass());
}

export function usePassStop(paneId: string): string | undefined {
  return useSyncExternalStore(state.subscribe, () => {
    const pass = getPass();
    return pass?.paneId === paneId ? pass.stop : undefined;
  });
}

export function usePassEmpty(paneId?: string): boolean {
  return useSyncExternalStore(state.subscribe, () => {
    const { empty } = state.getSnapshot();
    return paneId ? empty === paneId : !!empty;
  });
}

export function usePassColors(documentId: string): readonly AnnotationColor[] | undefined {
  return useSyncExternalStore(state.subscribe, () => getPassColors(documentId));
}

subscribeSkim(() => { if (getSkim()) endPass(); });
