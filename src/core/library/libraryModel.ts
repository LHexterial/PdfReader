import type { AnnotationRecord, LibraryCardModel, LibraryCollection, LibraryFilter, LibrarySort,
  PdfDocumentMeta, ReadingLogEntry, ReadingSession, VocabEntry } from '../../types';
import { entryContexts, primaryContext } from '../vocab/contextsRead';
import { isDue, readReview } from '../vocab/fsrs';

export interface BuildCardsInput {
  documents: readonly PdfDocumentMeta[];
  cachedIds: ReadonlySet<string> | readonly string[];
  sessions: readonly ReadingSession[];
  annotations: readonly AnnotationRecord[];
  vocab: readonly VocabEntry[];
  collections: Record<string, LibraryCollection> | readonly LibraryCollection[];
  now?: number;
}

export function buildCards({ documents, cachedIds, sessions, annotations, vocab, collections,
  now = Date.now() }: BuildCardsInput): LibraryCardModel[] {
  const cached = new Set(cachedIds);
  const live = new Set(Object.values(collections).filter(c => c.removedAt === undefined).map(c => c.id));
  const byId = new Map<string, LibraryCardModel>();
  const cards = documents.map(meta => {
    const progress = meta.numPages > 0 ? Math.min(1, Math.max(0, meta.lastPage / meta.numPages)) : 0;
    const card = {
      meta, cached: cached.has(meta.id), progress, finished: meta.finishedAt !== undefined || progress >= 0.98,
      lastReadAt: meta.lastOpenedAt, addedAt: meta.addedAt ?? meta.lastOpenedAt,
      secondsOnDevice: 0, notes: 0, colors: {}, words: 0, due: 0,
      collections: (meta.collections ?? []).filter(id => live.has(id)),
    };
    byId.set(meta.id, card);
    return card;
  });
  for (const session of sessions) {
    const card = byId.get(session.documentId);
    if (!card) continue;
    card.secondsOnDevice += session.activeSeconds;
    if (session.finishedDocument) card.finished = true;
  }
  for (const note of annotations) {
    const card = byId.get(note.documentId);
    if (!card) continue;
    card.notes++;
    if (note.kind === 'highlight') card.colors[note.color] = (card.colors[note.color] ?? 0) + 1;
  }
  for (const entry of vocab) {
    const id = primaryContext(entryContexts(entry))?.documentId;
    const card = id && byId.get(id);
    if (!card) continue;
    card.words++;
    if (isDue(readReview(entry.review), now)) card.due++;
  }
  return cards;
}

export function sortCards(cards: readonly LibraryCardModel[], sort: LibrarySort, locale = 'en'): LibraryCardModel[] {
  const names = sort === 'name' && new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...cards].sort((a, b) => {
    const recent = b.lastReadAt - a.lastReadAt;
    if (a.meta.pinned && b.meta.pinned) return (b.meta.pinnedAt ?? 0) - (a.meta.pinnedAt ?? 0) || recent;
    if (a.meta.pinned || b.meta.pinned) return a.meta.pinned ? -1 : 1;
    if (names) return names.compare(a.meta.name, b.meta.name);
    if (sort === 'time') return b.secondsOnDevice - a.secondsOnDevice || recent;
    if (sort === 'added') return b.addedAt - a.addedAt || recent;
    if (sort === 'recent') return recent;
    if (sort === 'due') return b.due - a.due || recent;
    return b.progress - a.progress || recent;
  });
}

export function filterCards(cards: readonly LibraryCardModel[], filters: ReadonlySet<LibraryFilter> | readonly LibraryFilter[],
  tab: string): LibraryCardModel[] {
  const active = new Set(filters);
  return cards.filter(card =>
    (tab === 'all' || (tab === 'pinned' ? card.meta.pinned : card.collections.includes(tab)))
    && (!active.has('in-progress') || (!card.finished && card.progress >= 0.01 && card.progress < 0.98))
    && (!active.has('finished') || card.finished)
    && (!active.has('not-here') || !card.cached));
}

export function readingLog(sessions: readonly ReadingSession[], documentId: string): ReadingLogEntry[] {
  return sessions.filter(s => s.documentId === documentId).sort((a, b) => b.startedAt - a.startedAt)
    .map(({ startedAt, activeSeconds, pagesVisited }) => ({ startedAt, activeSeconds, pages: pagesVisited }));
}
