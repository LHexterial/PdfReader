import type { TextSpan } from '../../types';
import { TextSegmenter } from './segmenter';

export const ABBREVIATIONS = [
  'et al.', 'e.g.', 'i.e.', 'cf.', 'Fig.', 'Figs.', 'Eq.', 'Eqs.', 'Sec.', 'No.', 'vs.', 'approx.', 'resp.',
  'Dr.', 'Prof.', 'Vol.',
] as const;
const abbreviation = new RegExp('\\b(?:' + ABBREVIATIONS.map(s => s.replaceAll('.', '\\.')).join('|') + ')$', 'i');
const sentences = new TextSegmenter('en', { granularity: 'sentence' });

export function* sentenceSteps(text: string, result: TextSpan[]) {
  for (const { segment, index } of sentences.segment(text)) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const start = index + segment.length - segment.trimStart().length;
    const end = start + trimmed.length;
    const previous = result.at(-1);
    const tail = previous && text.slice(Math.max(previous.start, previous.end - 32), previous.end);
    if (previous && tail && (abbreviation.test(tail) || /\b[A-Z]\.$/.test(tail)
      || (/\d\.$/.test(tail) && previous.end === start && /^\d/.test(trimmed))
      || (/\[[\d, –-]+\]\.?$/.test(tail) && /^\p{Ll}/u.test(trimmed)))) {
      previous.end = end;
    } else result.push({ start, end });
    yield;
  }
}

export function splitSentences(text: string): TextSpan[] {
  const result: TextSpan[] = [];
  for (const _ of sentenceSteps(text, result)) { /* drain synchronously */ }
  return result;
}
