import type { TextSpan, TextToken } from '../../types';
import { TextSegmenter } from './segmenter';
import { getLemmaCandidates } from './lemmatizer';
import { normalizeVocabWord } from './normalizeVocabWord';

const words = new TextSegmenter('en', { granularity: 'word' });

// Yield even for rejected words so long non-Latin paragraphs can pause.
// Segmenters split hyphenated compounds. Rejoin only adjacent word-like parts.
export function* tokenSteps(text: string, sentences: readonly TextSpan[]): Generator<TextToken | undefined> {
  let sentence = 0;
  let pending: TextSpan | undefined;
  function flush() {
    if (!pending) return;
    const { start, end } = pending;
    pending = undefined;
    const surface = text.slice(start, end).normalize('NFKC');
    if (!/^\p{Script=Latin}+(?:['’-]\p{Script=Latin}+)*$/u.test(surface) || [...surface].length < 2) return;
    while (sentence < sentences.length && start >= sentences[sentence].end) sentence++;
    const normalized = normalizeVocabWord(surface);
    return { start, end, surface, normalized, lemmas: getLemmaCandidates(normalized), sentence };
  }
  for (const { index, segment, isWordLike } of words.segment(text)) {
    if (!isWordLike) continue;
    if (pending && index === pending.end + 1 && /['’-]/.test(text[pending.end]) && /^\p{Script=Latin}+$/u.test(segment)) pending.end = index + segment.length;
    else {
      yield flush();
      pending = { start: index, end: index + segment.length };
    }
  }
  yield flush();
}

export function tokenize(text: string, sentences: readonly TextSpan[]): TextToken[] {
  return [...tokenSteps(text, sentences)].filter(token => token !== undefined);
}
