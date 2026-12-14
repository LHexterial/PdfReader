import type { VocabContext, VocabEntry } from '../../types';
import { tokenSteps } from '../text/tokens';
import { contextKey } from './mergePhase22';
import { localDay } from './glossExposure';

export { contextKey };

function words(sentence: string) {
  return new Set(contextKey(sentence).split(' ').filter(Boolean));
}

export function isDifferent(sentence: string, kept: readonly VocabContext[]): boolean {
  const incoming = words(sentence);
  return kept.every(context => {
    const other = words(context.sentence);
    let shared = 0;
    for (const word of incoming) if (other.has(word)) shared++;
    return shared < 0.8 * (incoming.size + other.size - shared);
  });
}

export function locateWord(sentence: string, entry: Pick<VocabEntry, 'normalized' | 'lemma'>) {
  const matches = (word: string) => word === entry.normalized || word === entry.lemma;
  for (const token of tokenSteps(sentence, [])) {
    if (token && (matches(token.normalized) || token.lemmas.some(matches))) {
      return { wordStart: token.start, wordLength: token.end - token.start };
    }
  }
  return { wordStart: -1, wordLength: 0 };
}

// Keep the same UTF-16 coordinate system as the page model. Reserve space for both ellipses.
export function trimSentence(sentence: string, wordStart: number, wordLength: number) {
  if (sentence.length <= 400) return { sentence, wordStart, wordLength };
  // A single oversized token has no internal word boundary to cut at.
  if (wordLength > 398) {
    const word = sentence.slice(wordStart, wordStart + wordLength);
    if (wordLength <= 400) return { sentence: word, wordStart: 0, wordLength };
    return { sentence: word.slice(0, 399).replace(/[\uD800-\uDBFF]$/, '') + '…', wordStart: -1, wordLength: 0 };
  }
  const start = Math.max(0, wordStart);
  const end = start + wordLength;
  let left = Math.max(0, Math.min(sentence.length - 398, start - Math.floor((398 - wordLength) / 2)));
  let right = left + 398;
  while (left > 0 && left < start && !/\s/u.test(sentence[left - 1])) left++;
  while (right < sentence.length && right > end && !/\s/u.test(sentence[right])) right--;
  while (left < start && /\s/u.test(sentence[left])) left++;
  while (right > end && /\s/u.test(sentence[right - 1])) right--;
  const prefix = left ? '…' : '';
  return {
    sentence: prefix + sentence.slice(left, right) + (right < sentence.length ? '…' : ''),
    wordStart: wordStart < 0 ? -1 : wordStart - left + prefix.length, wordLength,
  };
}

export function setPrimary(contexts: VocabContext[], id: string): VocabContext[] {
  if (!contexts.some(item => item.id === id)) return contexts;
  return contexts.map(item => ({ ...item, primary: item.id === id }));
}

export function removeContext(contexts: VocabContext[], id: string): VocabContext[] {
  const remaining = contexts.filter(item => item.id !== id);
  if (remaining.length === contexts.length) return contexts;
  if (remaining.length && !remaining.some(item => item.primary)) {
    remaining[0] = { ...remaining[0], primary: true };
  }
  return remaining;
}

type Candidate = Omit<VocabContext, 'addedAt'>;
type Capture = { contexts: VocabContext[]; result: 'added' | 'replaced' | 'duplicate' | 'full' | 'daily-limit' };

export function captureContext(contexts: VocabContext[], candidate: Candidate, now: number): Capture {
  const { sentence, wordStart, wordLength, documentId, source } = candidate;
  const trimmed = trimSentence(sentence, wordStart, wordLength);
  if (!isDifferent(trimmed.sentence, contexts)) return { contexts, result: 'duplicate' };
  if (documentId && (source === 'lookup' || source === 'seen')) {
    const today = localDay(new Date(now));
    if (contexts.some(item => item.documentId === documentId && localDay(new Date(item.addedAt)) === today)) {
      return { contexts, result: 'daily-limit' };
    }
  }
  const kept = makeRoom(contexts);
  if (!kept) return { contexts, result: 'full' };
  const next = [...kept, { ...candidate, ...trimmed, addedAt: now }];
  const primary = !kept.length || source === 'saved' || candidate.primary;
  return { contexts: primary ? setPrimary(next, candidate.id) : next, result: kept === contexts ? 'added' : 'replaced' };
}

export function addManual(contexts: VocabContext[], candidate: Omit<Candidate, 'source'>, now: number): Capture {
  return captureContext(contexts, { ...candidate, source: 'manual' }, now);
}

function makeRoom(contexts: VocabContext[]) {
  if (contexts.length < 5) return contexts;
  const oldest = contexts.filter(item => !item.primary && (item.source === 'seen' || item.source === 'lookup'))
    .sort((a, b) => a.addedAt - b.addedAt)[0];
  return oldest && contexts.filter(item => item !== oldest);
}

/** Restore the removed item without rolling back later captures or document unlinking. */
export function restoreContext(contexts: VocabContext[], before: VocabContext[], id: string): VocabContext[] {
  const index = before.findIndex(item => item.id === id);
  if (index < 0) return contexts;
  const removed = before[index];
  const kept = makeRoom(contexts.filter(item => item.id !== id));
  if (!kept) throw new Error('vocab.contextFull');
  const next = kept.map(item => {
    if (!removed.primary || !item.primary) return item;
    const previous = before.find(original => original.id === item.id);
    const { primary: _, ...rest } = item;
    return previous?.primary === undefined ? rest : { ...rest, primary: previous.primary };
  });
  next.splice(index, 0, removed);
  return next;
}
