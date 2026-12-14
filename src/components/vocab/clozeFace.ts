import { getLemmaCandidates } from '../../core/text/lemmatizer';
import { entryContexts } from '../../core/vocab/contextsRead';
import type { VocabContext, VocabEntry } from '../../types';

export function eligibleContexts(entry: VocabEntry) {
  return entryContexts(entry).filter(({ sentence, wordStart, wordLength }) =>
    wordStart >= 0 && wordLength > 0 && wordStart + wordLength <= sentence.length &&
    (sentence.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0) >= 6);
}

export function chooseFace(entry: VocabEntry, rotation: Readonly<Record<string, string>>):
  { face: 'meaning' } | { face: 'cloze'; context: VocabContext } {
  const card = entry.review;
  if (card && (card.state === 'review' || card.state === 'relearning') && card.reps % 3 !== 0) {
    const contexts = eligibleContexts(entry);
    const last = contexts.findIndex(c => c.id === rotation[entry.id]);
    if (contexts.length) return { face: 'cloze', context: contexts[(last + 1) % contexts.length] };
  }
  return { face: 'meaning' };
}

export function surface({ sentence, wordStart, wordLength }: VocabContext) {
  return sentence.slice(wordStart, wordStart + wordLength);
}

// After the common prefix, skip one insertion, deletion or substitution.
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return a.slice(i + Number(a.length >= b.length)) === b.slice(i + Number(b.length >= a.length));
}

export function suggestedGrade(word: string, typed: string): 1 | 2 | 3 | undefined {
  const answer = typed.trim().toLowerCase();
  if (!answer) return;
  const candidates = getLemmaCandidates(word);
  if (getLemmaCandidates(answer).some(candidate => candidates.includes(candidate))) return 3;
  return (word.match(/\p{L}/gu)?.length ?? 0) >= 6 && oneEdit(word.toLowerCase(), answer) ? 2 : 1;
}
