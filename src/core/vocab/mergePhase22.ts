import type { DocumentGlossary, GlossaryTerm, KnownWordRecord, VocabContext, VocabEntry } from '../../types';
import { entryContexts, withContexts } from './contextsRead';

export function contextKey(sentence: string): string {
  return sentence.toLowerCase().replace(/[\p{P}\p{Nd}]/gu, '').trim().replace(/\s+/gu, ' ');
}

// Resolve equal clocks identically on every device, independent of locale.
function tie(a: unknown, b: unknown): number {
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  return left === right ? 0 : left < right ? -1 : 1;
}

function byDate(a: VocabContext, b: VocabContext) {
  return b.addedAt - a.addedAt || tie(a, b);
}

export function mergeContexts(a: readonly VocabContext[], b: readonly VocabContext[]): VocabContext[] {
  const unique = new Map<string, VocabContext>();
  for (const item of [...a, ...b]) {
    const key = contextKey(item.sentence);
    const prev = unique.get(key);
    if (!prev || (Boolean(item.primary) === Boolean(prev.primary) ? byDate(item, prev) < 0 : item.primary)) {
      unique.set(key, item);
    }
  }
  const items = [...unique.values()];
  const primary = items.filter((item) => item.primary).sort(byDate)[0];
  const rank = (item: VocabContext) => item === primary ? 2 : Number(item.source === 'manual' || item.source === 'saved');
  return items.sort((x, y) => rank(y) - rank(x) || byDate(x, y)).slice(0, 5)
    .map((item) => item.primary && item !== primary ? { ...item, primary: false } : item);
}

export function mergeEntryContexts(winner: VocabEntry, a: VocabEntry, b: VocabEntry): VocabEntry {
  if (!a.contexts && !b.contexts && (!a.contextSentence || !b.contextSentence || a.contextSentence === b.contextSentence)) {
    return winner.contextSentence ? winner : { ...winner, contextSentence: a.contextSentence ?? b.contextSentence };
  }
  return withContexts(winner, mergeContexts(entryContexts(a), entryContexts(b)));
}

export function mergeKnownWords(a: readonly KnownWordRecord[], b: readonly KnownWordRecord[]): KnownWordRecord[] {
  const records = new Map<string, KnownWordRecord>();
  const latest = (item: KnownWordRecord) => Math.max(item.at, item.removedAt ?? -Infinity);
  for (const item of [...a, ...b]) {
    const prev = records.get(item.lemma);
    if (!prev || latest(item) > latest(prev) || (latest(item) === latest(prev) && tie(item, prev) > 0)) {
      records.set(item.lemma, item);
    }
  }
  return [...records.keys()].sort().map((lemma) => records.get(lemma)!);
}

export function mergeGlossary(
  a: DocumentGlossary | undefined, b: DocumentGlossary | undefined, aOpenedAt: number, bOpenedAt: number,
): DocumentGlossary | undefined {
  if (!a || !b) return a ?? b;
  const base = (a.algorithm - b.algorithm || aOpenedAt - bOpenedAt || tie(a.items, b.items)) >= 0 ? a : b;
  const readers = new Map<string, GlossaryTerm>();
  const changed = new Map<string, Partial<GlossaryTerm>>();
  const changedAt = new Map<string, number>();
  const removed = new Set<string>();
  const time = (doc: DocumentGlossary, id: string) => {
    const times = doc.edits?.changedAt;
    return times && Object.hasOwn(times, id) ? times[id] : -Infinity;
  };
  for (const [doc, other] of [[a, b], [b, a]]) {
    for (const [id, at] of Object.entries(doc.edits?.changedAt ?? {})) {
      changedAt.set(id, Math.max(at, time(other, id)));
    }
    for (const id of doc.edits?.removed ?? []) {
      if (time(doc, id) >= time(other, id)) removed.add(id);
    }
    for (const [id, edit] of Object.entries(doc.edits?.changed ?? {})) {
      if (!changed.has(id) || time(doc, id) > time(other, id)
        || (time(doc, id) === time(other, id) && tie(edit, changed.get(id)) > 0)) changed.set(id, edit);
    }
    for (const item of doc.items) {
      if (item.source !== 'reader') continue;
      const id = item.id;
      if (!readers.has(id) || time(doc, id) > time(other, id)
        || (time(doc, id) === time(other, id) && tie(item, readers.get(id)) > 0)) readers.set(id, item);
    }
  }
  const items = base.items.filter((item) => item.source === 'detected' && !readers.has(item.id));
  for (const id of [...readers.keys()].sort()) {
    items.push({ ...readers.get(id)!, ...changed.get(id), id, source: 'reader' });
  }
  return {
    algorithm: base.algorithm, items,
    ...(a.edits || b.edits ? { edits: {
      changed: Object.fromEntries(changed), changedAt: Object.fromEntries(changedAt), removed: [...removed].sort(),
    } } : {}),
  };
}
