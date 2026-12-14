import { useEffect, useSyncExternalStore } from 'react';
import { knownWordsStorage } from '../core/storage/db';
import { effectiveKnown, formatKnownList, validLemma } from '../core/vocab/knownWords';
import type { KnownWordRecord, VocabEntry } from '../types';
import { createExternalState } from './externalState';
import type { HistoryActions, HistoryCommand } from './useHistoryStore';
import { setKnownSource } from './wordMarkSources';

type Records = Record<string, KnownWordRecord>;
type Source = KnownWordRecord['source'];
export interface KnownState {
  ready: boolean;
  records: Readonly<Records>;
  known: ReadonlySet<string>;
}

const { getSnapshot, subscribe, patch, enqueue } = createExternalState<KnownState>({
  ready: false, records: {}, known: new Set(),
});
let history: HistoryActions | undefined;
let entries: readonly VocabEntry[] = [];
let mature = true;

function publish(records: Records) {
  const known = effectiveKnown(Object.values(records), entries, mature);
  setKnownSource(known);
  patch({ records, known, ready: true });
}

export function attachKnownHistory(actions: HistoryActions): () => void {
  history = actions;
  return () => { if (history === actions) history = undefined; };
}

export function setKnownVocabulary(vocabulary: readonly VocabEntry[], matureAsKnown: boolean): void {
  entries = vocabulary;
  mature = matureAsKnown;
  if (getSnapshot().ready) publish(getSnapshot().records);
}

async function ensureLoaded() {
  if (!getSnapshot().ready) publish(await knownWordsStorage.get());
}

export function loadKnownWords(reload = false): Promise<void> {
  return enqueue(async () => {
    if (reload) publish(await knownWordsStorage.get());
    else await ensureLoaded();
  });
}

export function useKnownWords(): KnownState {
  useEffect(() => {
    void loadKnownWords().catch(() => history?.showToast({ key: 'history.failed' }));
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot);
}

export function knownVersion(): number {
  return getSnapshot().known.size;
}

export function exportText(): string {
  return formatKnownList(Object.values(getSnapshot().records));
}

// Replay only affected lemmas. Even undo is a new sync event, including
// a tombstone when undoing the first mark of a previously absent word.
type Changes = Map<string, Source | undefined>;
async function apply(changes: Changes) {
  const records = { ...getSnapshot().records };
  for (const [lemma, source] of changes) {
    const old = Object.hasOwn(records, lemma) ? records[lemma] : undefined;
    const now = Math.max(Date.now(), (old?.at ?? 0) + 1, (old?.removedAt ?? 0) + 1);
    if (source) records[lemma] = { lemma, source, at: now };
    else if (old) records[lemma] = { ...old, removedAt: now };
  }
  await knownWordsStorage.put(records);
  publish(records);
}

function edit(lemma: string | null, source?: Source): Promise<void> {
  const actions = history;
  const doc = actions?.getSnapshot().activeDocumentId;
  const record = doc === undefined ? undefined : actions?.captureRecord(doc);
  return enqueue(async () => {
    await ensureLoaded();
    const records = getSnapshot().records;
    const before: Changes = new Map(), after: Changes = new Map();
    for (const word of lemma === null ? Object.keys(records) : [lemma]) {
      if (lemma !== null && !validLemma(word)) continue;
      const old = Object.hasOwn(records, word) ? records[word] : undefined;
      const active = old && old.removedAt === undefined;
      if (Boolean(active) === Boolean(source)) continue;
      before.set(word, active ? old.source : undefined);
      after.set(word, source);
    }
    if (!after.size) return;
    await apply(after);
    const command: HistoryCommand = {
      labelKey: lemma ? 'history.actionMarkKnown' : 'history.actionClearKnown',
      undo: () => enqueue(() => apply(before)),
      redo: () => enqueue(() => apply(after)),
    };
    const toast = {
      key: !lemma ? 'known.cleared' : source ? 'gloss.markedKnown' : 'gloss.markedUnknown',
      params: lemma ? { word: lemma } : undefined,
      undoable: true,
    } as const;
    if (record) record(command, { toast });
    else if (actions) {
      actions.showToast({
        ...toast,
        action: { labelKey: 'history.undoAction', onAction() {
          actions.dismissToast();
          void enqueue(() => apply(before)).catch(() => actions.showToast({ key: 'history.failed' }));
        } },
      });
    }
  });
}

export function markKnown(lemma: string, source: Source = 'reader'): Promise<void> {
  return edit(lemma, source);
}

export function markUnknown(lemma: string): Promise<void> {
  return edit(lemma);
}

export function clearAll(): Promise<void> {
  return edit(null);
}

export function importLemmas(lemmas: readonly string[]): Promise<number> {
  return enqueue(async () => {
    await ensureLoaded();
    const records = getSnapshot().records;
    const changes: Changes = new Map();
    for (const lemma of lemmas) {
      if (validLemma(lemma) && (!Object.hasOwn(records, lemma) || records[lemma].removedAt !== undefined)) {
        changes.set(lemma, 'import');
      }
    }
    if (changes.size) await apply(changes);
    return changes.size;
  });
}
