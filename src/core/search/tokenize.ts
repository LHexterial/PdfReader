import type { SearchField, SearchToken } from '../../types';
import { pinyinInitial } from '../../utils/fuzzyMatch';
import { getLemmaCandidates } from '../text/lemmatizer';
import { TextSegmenter } from '../text/segmenter';

const words = new TextSegmenter('en', { granularity: 'word' });

export function searchTokens(text: string, field: SearchField): SearchToken[] {
  const tokens: SearchToken[] = [];
  // Keep runs intact across dictionary word boundaries. Offsets always refer to the original UTF-16 text.
  for (const run of text.matchAll(/\p{Script=Han}+|[^\p{Script=Han}]+/gu)) {
    if (/^\p{Script=Han}/u.test(run[0])) {
      const chars = [...run[0]];
      let start = run.index;
      for (let i = 0; i < Math.max(1, chars.length - 1); i++) {
        const term = chars[i] + (chars[i + 1] ?? '');
        tokens.push({ term, start, end: start + term.length, han: true });
        start += chars[i].length;
      }
      if (field === 'name' || field === 'heading') {
        const term = chars.map(pinyinInitial).join('');
        if (term) tokens.push({ term, start: run.index, end: run.index + run[0].length });
      }
      continue;
    }
    for (const { segment, index, isWordLike } of words.segment(run[0])) {
      if (!isWordLike) continue;
      for (const part of segment.matchAll(/\p{Nd}+|\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:['’][\p{Script=Latin}\p{M}]+)*/gu)) {
        const start = run.index + index + part.index;
        const term = part[0].normalize('NFKC').toLowerCase();
        const lemma = /^\p{Nd}/u.test(term) ? undefined : getLemmaCandidates(term).find(candidate => candidate !== term);
        tokens.push({ term, start, end: start + part[0].length, ...(lemma ? { lemma } : {}) });
      }
    }
  }
  return tokens;
}
