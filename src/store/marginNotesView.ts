import { useSyncExternalStore } from 'react';
import type { ReaderPreferences } from '../types';
import { getActiveReader } from '../utils/readerDom';
import { createExternalState } from './externalState';
import { resolveAmbience } from './readerState';

const key = 'lexipdf-last-margin-mode';
let ticks: boolean | undefined;
let toggle: (() => void) | undefined;

export function registerPreferenceWriter(read: () => ReaderPreferences,
  write: (patch: Partial<ReaderPreferences>) => void): () => void {
  const run = () => {
    const ambience = resolveAmbience(read());
    const mode = ambience.paper.marginNotes;
    const off = mode === 'off';
    if (!off) ticks = mode === 'ticks';
    try {
      if (off) ticks ??= localStorage.getItem(key) === 'ticks';
      else localStorage.setItem(key, mode ?? 'auto');
    } catch { /* retain the session mode */ }
    write({ ambience: { ...ambience, paper: { ...ambience.paper, marginNotes: off ? ticks ? 'ticks' : 'auto' : 'off' } } });
  };
  toggle = run;
  return () => { if (toggle === run) toggle = undefined; };
}

export function toggleMarginNotes(): void {
  toggle?.();
}

// Each registration has its own identity, even for repeated callbacks.
function registry<T>() {
  const stack: { value: T }[] = [];
  return {
    add(value: T) {
      const entry = { value };
      stack.push(entry);
      return () => {
        const index = stack.indexOf(entry);
        if (index >= 0) stack.splice(index, 1);
      };
    },
    last: (matches: (value: T) => boolean) => stack.findLast(entry => matches(entry.value))?.value,
  };
}

type Navigator = { step(direction: 1 | -1): boolean };
const navigators = registry<{ paneId: string; nav: Navigator }>();
const selections = registry<() => boolean>();

export function registerMarginNavigator(paneId: string, nav: Navigator): () => void {
  return navigators.add({ paneId, nav });
}

export function navigateMarginNotes(direction: 1 | -1): boolean {
  const id = getActiveReader()?.dataset.windowId;
  return navigators.last(item => item.paneId === id)?.nav.step(direction) ?? false;
}

export function registerSelectionNote(run: () => boolean): () => void {
  return selections.add(run);
}

export function runSelectionNote(): boolean {
  return selections.last(() => true)?.() ?? false;
}

type Request = { id: string; nonce: number };
const state = createExternalState<{ request?: Request }>({});
let nonce = 0;

export function requestMarginEditor(annotationId: string): void {
  state.patch({ request: { id: annotationId, nonce: ++nonce } });
}

export function useMarginEditorRequest(): Request | undefined {
  return useSyncExternalStore(state.subscribe, state.getSnapshot).request;
}

export function takeMarginEditorRequest(nonce: number): void {
  if (state.getSnapshot().request?.nonce === nonce) state.patch({ request: undefined });
}
