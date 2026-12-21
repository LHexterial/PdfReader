import { useSyncExternalStore } from 'react';
import type { AnnotationColor } from '../types';
import { getActiveReader } from '../utils/readerDom';
import { createExternalState } from './externalState';
import { endSkim, getSkim, subscribeSkim } from './skimView';

/** Phase 28 · second pass (W4). Like skim: one pane at a time, never persisted. */
export type Pass = { paneId: string; documentId?: string; startedAt: number };
type PassState = {
  pass: Pass | null;
  /** The chip's colour filter for each document, kept for the session. Missing means every colour. */
  colors: Readonly<Record<string, readonly AnnotationColor[]>>;
};

const state = createExternalState<PassState>({ pass: null, colors: {} });
const noColors: readonly AnnotationColor[] | undefined = undefined;

export const subscribePass = state.subscribe;

export function getPass(): Pass | null {
  return state.getSnapshot().pass;
}

/** R16 · starting the pass ends skim, and skim starting ends the pass. */
export function startPass(paneId: string, documentId?: string): void {
  endSkim();
  state.patch({ pass: { paneId, documentId, startedAt: Date.now() } });
}

export function endPass(): void {
  if (getPass()) state.patch({ pass: null });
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

export function usePassColors(documentId: string): readonly AnnotationColor[] | undefined {
  return useSyncExternalStore(state.subscribe, () => getPassColors(documentId));
}

subscribeSkim(() => { if (getSkim()) endPass(); });
