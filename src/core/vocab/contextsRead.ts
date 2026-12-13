import type { VocabContext, VocabEntry } from '../../types';

export function entryContexts(entry: VocabEntry): VocabContext[] {
  if (entry.contexts) return entry.contexts;
  const sentence = entry.contextSentence;
  if (!sentence) return [];
  const lower = sentence.toLowerCase();
  const match = [entry.word, entry.normalized].find((word) => word && lower.includes(word.toLowerCase()));
  return [{
    id: `saved:${entry.id}`, sentence, source: 'saved', primary: true, addedAt: entry.createdAt,
    wordStart: match ? lower.indexOf(match.toLowerCase()) : -1, wordLength: match?.length ?? 0,
    documentName: entry.documentName ?? '', pageNumber: entry.pageNumber ?? 1,
    ...(entry.documentId ? { documentId: entry.documentId, rects: entry.rects } : {}),
  }];
}

export function primaryContext(contexts: readonly VocabContext[]): VocabContext | undefined {
  return contexts.find((context) => context.primary) ?? contexts[0];
}

export function withContexts(entry: VocabEntry, contexts: VocabContext[]): VocabEntry {
  return { ...entry, contexts, contextSentence: primaryContext(contexts)?.sentence };
}
