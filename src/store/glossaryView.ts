import { useSyncExternalStore } from 'react';

export type OutlineViewMode = 'contents' | 'glossary';

export interface GlossaryOpenOptions {
  documentId?: string;
  termIds?: string[];
  editTermId?: string;
  addDraft?: string;
}

export interface GlossaryOpenRequest extends GlossaryOpenOptions {
  sequence: number;
}

const MODE_PREFIX = 'lexipdf:outline-mode:';
const modeMemory = new Map<string, OutlineViewMode>();
const listeners = new Set<() => void>();
let request: GlossaryOpenRequest | null = null;
let sequence = 0;
let version = 0;

function emit() {
  version++;
  for (const listener of listeners) listener();
}

export function subscribeGlossaryView(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getOutlineMode(documentId?: string): OutlineViewMode {
  if (!documentId) return 'contents';
  const cached = modeMemory.get(documentId);
  if (cached) return cached;
  try {
    const stored = window.sessionStorage.getItem(MODE_PREFIX + documentId);
    if (stored === 'glossary' || stored === 'contents') {
      modeMemory.set(documentId, stored);
      return stored;
    }
  } catch { /* sessionStorage unavailable */ }
  return 'contents';
}

export function setOutlineMode(documentId: string, mode: OutlineViewMode): void {
  if (modeMemory.get(documentId) === mode) return;
  modeMemory.set(documentId, mode);
  try {
    window.sessionStorage.setItem(MODE_PREFIX + documentId, mode);
  } catch { /* sessionStorage unavailable */ }
  emit();
}

export function useOutlineMode(documentId?: string): OutlineViewMode {
  useSyncExternalStore(subscribeGlossaryView, () => version, () => version);
  return getOutlineMode(documentId);
}

export function openGlossary(options: GlossaryOpenOptions = {}): void {
  if (options.documentId) setOutlineMode(options.documentId, 'glossary');
  request = { ...options, sequence: ++sequence };
  emit();
}

export function getGlossaryRequest(): GlossaryOpenRequest | null {
  return request;
}

export function consumeGlossaryRequest(seq: number): void {
  if (request?.sequence !== seq) return;
  request = null;
  emit();
}

export function useGlossaryRequest(): GlossaryOpenRequest | null {
  useSyncExternalStore(subscribeGlossaryView, () => version, () => version);
  return request;
}

export function resetGlossaryViewForTests(): void {
  modeMemory.clear();
  request = null;
  sequence = 0;
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(MODE_PREFIX)) window.sessionStorage.removeItem(key);
    }
  } catch { /* ignore */ }
  emit();
}
