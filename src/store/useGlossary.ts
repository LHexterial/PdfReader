import { useEffect, useSyncExternalStore } from 'react';
import { isAcronym, setGlossaryLookup, termId } from '../core/glossary/glossaryPrompt';
import { readerIdle } from '../core/pdf/paragraphCache';
import { detectTerms, TERMS_ALGORITHM, type DetectedTerm } from '../core/text/terms';
import type { DocumentGlossary, GlossaryTerm, PageTextSource, PdfDocumentMeta } from '../types';
import { createExternalState } from './externalState';
import { useHistoryActions, type HistoryActions } from './useHistoryStore';
import { useReaderActions, useReaderSelector, type ReaderStoreValue } from './useReaderStore';
import { setDocumentTerms } from './wordMarkSources';

export type TermFields = Pick<GlossaryTerm, 'term' | 'expansion' | 'translation'>;
export type GlossaryWriter = Pick<ReaderStoreValue, 'patchDocumentMeta' | 'setPreferences'>;

const empty: readonly GlossaryTerm[] = [];
const documents = new Map<string, DocumentGlossary>();
const positions = new Map<string, Map<string, DetectedTerm['definedAt']>>();
const effective = new Map<string, readonly GlossaryTerm[]>();
const { subscribe, patch } = createExternalState({});
let desk: readonly GlossaryTerm[] = empty;
let writer: GlossaryWriter;
let history: HistoryActions;

export function getGlossary(documentId: string): readonly GlossaryTerm[] {
  return effective.get(documentId) ?? desk;
}

setGlossaryLookup(getGlossary);

export function useGlossary(documentId: string): readonly GlossaryTerm[] {
  return useSyncExternalStore(subscribe, () => getGlossary(documentId));
}

function publish(documentId: string) {
  const { items, edits } = documents.get(documentId)!;
  const removed = new Set(edits?.removed);
  const byId = new Map<string, GlossaryTerm>();
  for (const item of [...items, ...desk]) {
    if (removed.has(item.id) || byId.has(item.id)) continue;
    byId.set(item.id, { ...item, ...edits?.changed?.[item.id] });
  }
  const terms = [...byId.values()];
  effective.set(documentId, terms);
  setDocumentTerms(documentId, terms.map(({ id, term }) => ({
    id, term, tokens: term.normalize('NFKC').split(/\s+/), caseSensitive: isAcronym(term),
    definedAt: positions.get(documentId)?.get(id),
  })));
  patch({});
}

// Mirror reader snapshots. Keep pending edits visible between a dispatch and
// the next React commit. An unscanned document must still trigger WP9's scan.
const unscanned: DocumentGlossary = { algorithm: 0, items: [] };

export function syncGlossary(
  reader: GlossaryWriter, actions: HistoryActions, open: readonly Pick<PdfDocumentMeta, 'id' | 'glossary'>[],
  everywhere: readonly GlossaryTerm[] = empty,
): void {
  writer = reader;
  history = actions;
  const changed = desk !== everywhere;
  desk = everywhere;
  const ids = new Set(open.map(doc => doc.id));
  for (const id of documents.keys()) {
    if (ids.has(id)) continue;
    documents.delete(id);
    positions.delete(id);
    effective.delete(id);
    setDocumentTerms(id, []);
    patch({});
  }
  for (const { id, glossary = unscanned } of open) {
    if (!changed && documents.get(id) === glossary) continue;
    documents.set(id, glossary);
    publish(id);
  }
}

export function useGlossaryRuntime(): void {
  const reader = useReaderActions();
  const actions = useHistoryActions();
  const open = useReaderSelector(s => s.state.tabs.map(tab => tab.docMeta),
    (a, b) => a.length === b.length && a.every((doc, i) => doc.id === b[i].id && doc.glossary === b[i].glossary));
  const everywhere = useReaderSelector(s => s.state.preferences.glossary);
  useEffect(() => {
    syncGlossary(reader, actions, open, everywhere);
  }, [reader, actions, open, everywhere]);
  useEffect(() => () => syncGlossary(writer, history, []), []);
}

function save(documentId: string, glossary: DocumentGlossary) {
  documents.set(documentId, glossary);
  writer.patchDocumentMeta(documentId, { glossary });
  publish(documentId);
}

export function applyDetection(documentId: string, items: readonly DetectedTerm[]): void {
  const doc = documents.get(documentId);
  if (!doc) return;
  positions.set(documentId, new Map(items.map(item => [item.id, item.definedAt])));
  const readers = doc.items.filter(item => item.source === 'reader');
  const ids = new Set(readers.map(item => item.id));
  const detected = items.filter(item => !ids.has(item.id)).map(({ definedAt, ...item }) => item);
  save(documentId, { ...doc, algorithm: TERMS_ALGORITHM, items: [...detected, ...readers] });
}

// On reopen the frozen record has only page and top. Recover sentence
// offsets from just those pages, without rewriting metadata or rescanning.
export async function restoreDefinitionPositions(
  documentId: string, source: PageTextSource, signal: AbortSignal,
): Promise<void> {
  const doc = documents.get(documentId);
  if (!doc || positions.has(documentId)) return;
  const definitions = new Map<string, DetectedTerm['definedAt']>();
  const pages = new Map<number, Set<string>>();
  for (const { source: kind, firstPage, id } of doc.items) {
    if (kind !== 'detected' || !firstPage || firstPage > source.numPages) continue;
    const ids = pages.get(firstPage) ?? new Set<string>();
    ids.add(id);
    pages.set(firstPage, ids);
  }
  for (const [page, ids] of pages) {
    await readerIdle(signal);
    signal.throwIfAborted();
    const model = await source.load(page, signal);
    await readerIdle(signal);
    signal.throwIfAborted();
    for (const block of model.paragraphs) {
      for (const item of detectTerms(block, page)) {
        if (ids.delete(item.id)) definitions.set(item.id, item.definedAt);
      }
      if (!ids.size) break;
    }
  }
  const current = documents.get(documentId);
  if (!current || !definitions.size) return;
  const restored = new Map(positions.get(documentId));
  for (const { id, source } of current.items) {
    const position = definitions.get(id);
    if (source === 'detected' && position && !restored.has(id)) restored.set(id, position);
  }
  if (restored.size) {
    positions.set(documentId, restored);
    publish(documentId);
  }
}

function fields(input: TermFields): TermFields {
  const clean = (value = '', limit = 80) => value.replace(/\s+/g, ' ').trim().slice(0, limit);
  return { term: clean(input.term), expansion: clean(input.expansion, 160), translation: clean(input.translation) };
}

function update(documentId: string, id: string, removed: boolean, change?: TermFields) {
  const doc = documents.get(documentId);
  if (!doc) return;
  const edits = doc.edits;
  const hidden = new Set(edits?.removed);
  if (removed) hidden.add(id);
  else hidden.delete(id);
  const now = Math.max(Date.now(), (edits?.changedAt?.[id] ?? 0) + 1);
  const base = doc.items.find(item => item.id === id);
  const items = change && !base ? [...doc.items, { ...change, id, source: 'reader' as const }] : doc.items;
  // A translation edit must not freeze a detector-supplied expansion.
  const delta = change && base?.source === 'detected'
    ? Object.fromEntries(Object.entries(change).filter(([key, value]) => value !== (base[key as keyof TermFields] ?? '')))
    : change;
  save(documentId, { ...doc, items, edits: {
    changed: delta ? { ...edits?.changed, [id]: delta } : edits?.changed,
    changedAt: { ...edits?.changedAt, [id]: now }, removed: [...hidden],
  } });
}

function duplicate(documentId: string, term: string, except?: string) {
  const id = termId(term);
  if (!getGlossary(documentId).some(t => t.id !== except && (t.id === id || termId(t.term) === id))) return false;
  history.showToast({ key: 'glossary.duplicate', params: { term } });
  return true;
}

export function addTerm(documentId: string, partial: TermFields): string | undefined {
  const change = fields(partial);
  const { term } = change;
  if (!term || !documents.has(documentId) || duplicate(documentId, term)) return;
  const id = termId(term);
  update(documentId, id, false, change);
  history.showToast({ key: 'glossary.addedToast', params: { term } });
  return id;
}

export function editTerm(documentId: string, id: string, partial: Partial<TermFields>): void {
  const item = getGlossary(documentId).find(t => t.id === id);
  if (!item) return;
  const change = fields({ ...item, ...partial });
  if (!change.term || duplicate(documentId, change.term, id)) return;
  // Preserve the detection id so renames survive a rescan.
  update(documentId, id, false, change);
}

export function removeTerm(documentId: string, id: string): void {
  if (!documents.has(documentId) || !getGlossary(documentId).some(t => t.id === id)) return;
  const recordHistory = history.captureRecord(documentId);
  const redo = () => update(documentId, id, true);
  redo();
  recordHistory({
    labelKey: 'history.actionRemoveTerm', undo: () => update(documentId, id, false), redo,
  }, { toast: { key: 'glossary.removed', undoable: true } });
}

export function setUseEverywhere(term: GlossaryTerm, on: boolean): boolean {
  const next = desk.filter(t => t.id !== term.id);
  if (on) {
    if (next.length >= 200) return false;
    next.push({ ...fields(term), id: term.id, source: 'reader' });
  }
  desk = next;
  writer.setPreferences({ glossary: next });
  documents.forEach((_, id) => publish(id));
  return true;
}
