import type { NormalizedRect, TierLevel } from '../types';

export interface TierSource {
  level: TierLevel;                              // the reader's glossTier
  lemmaFor?(word: string): string;
  above(lemma: string): boolean;                 // lemma has a tier tag and its easiest tag is above `level`
  meaning(lemma: string): string | undefined;    // short meaning (≤ 10 characters)
}
export interface MarkTerm { id: string; term: string; tokens: string[]; caseSensitive: boolean; definedAt?: { page: number; paragraph: number; sentence: number } }
export interface SavedGlossSeen { normalized: string; documentId: string; pageNumber: number; sentence: string; wordStart: number; wordLength: number; rects: NormalizedRect[] }
export interface KnownAnnouncement { lemma: string; documentId?: string; pageNumber?: number; rects?: NormalizedRect[] }
export interface TermPeekHandler { open(termId: string, documentId: string, anchor: DOMRect, trigger: 'pointer' | 'focus'): void; close(): void }

interface WordMarkInputs {
  known: ReadonlySet<string>;
  tier: TierSource | undefined;
  terms: readonly MarkTerm[];
  version: number;
}

function channel<T>() {
  const listeners = new Set<(event: T) => void>();
  return {
    subscribe(listener: (event: T) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    emit(event: T) {
      for (const listener of [...listeners]) {
        try { listener(event); } catch { /* One subscriber cannot block another page. */ }
      }
    },
  };
}

const inputs = channel<void>();
const announcements = channel<KnownAnnouncement>();
const sightings = channel<SavedGlossSeen>();
const documents = new Map<string, readonly MarkTerm[]>();
const snapshots = new Map<string, WordMarkInputs>();
let shared: WordMarkInputs = { known: new Set(), tier: undefined, terms: [], version: 0 };
let peek: TermPeekHandler | undefined;

function publish(patch: Partial<Pick<WordMarkInputs, 'known' | 'tier'>>) {
  snapshots.clear();
  shared = { ...shared, ...patch, version: shared.version + 1 };
  inputs.emit();
}

export function setKnownSource(known: ReadonlySet<string>): void {
  publish({ known });
}

export function setTierSource(source: TierSource | undefined): void {
  publish({ tier: source });
}

export function setDocumentTerms(documentId: string, terms: readonly MarkTerm[]): void {
  if (terms.length) documents.set(documentId, terms);
  else documents.delete(documentId);
  publish({});
}

export function getWordMarkInputs(documentId: string): WordMarkInputs {
  const terms = documents.get(documentId);
  if (!terms) return shared;
  let snapshot = snapshots.get(documentId);
  if (!snapshot) {
    snapshot = { ...shared, terms };
    snapshots.set(documentId, snapshot);
  }
  return snapshot;
}

export function subscribeWordMarkInputs(listener: () => void): () => void {
  return inputs.subscribe(listener);
}

export function announceKnown(event: KnownAnnouncement): void {
  announcements.emit(event);
}

export function subscribeKnownAnnouncements(listener: (event: KnownAnnouncement) => void): () => void {
  return announcements.subscribe(listener);
}

export function emitSavedGlossSeen(event: SavedGlossSeen): void {
  sightings.emit(event);
}

export function subscribeSavedGlossSeen(listener: (event: SavedGlossSeen) => void): () => void {
  return sightings.subscribe(listener);
}

export function registerTermPeekHandler(handler?: TermPeekHandler): void {
  peek = handler;
}

export function getTermPeekHandler(): TermPeekHandler | undefined {
  return peek;
}
