import { TextSegmenter } from './segmenter';

const segmenter = new TextSegmenter('en', { granularity: 'sentence' });
const abbreviations = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Fig|Eq|Sec|No|Vol|vs|et al|e\.g|i\.e|U\.S|U\.K))\.$/i;
const initial = /\b[A-Z]\.$/;
export const compoundPrefixes: ReadonlySet<string> = new Set('all cost cross data deep end evidence full high human in large long low multi non off on open out peer post pre real self semi short state sub time user well wide zero'.split(' '));
export const compoundSuffixes: ReadonlySet<string> = new Set('aware based driven free grade level like oriented related rich sized specific taking'.split(' '));

// Keep these hyphenation exceptions in sync with the built-in lexicon.
export const hyphenatedCompounds: ReadonlySet<string> = new Set([
  'command-line', 'context-aware', 'criterion-based', 'high-level', 'low-level', 'open-source',
  'real-time', 'self-contained', 'trade-off', 'well-being', 'well-known',
]);
export const joinedPrefixOrSuffixWords: ReadonlySet<string> = new Set([
  'allocate', 'allow', 'database', 'dataset', 'degrade', 'highlight', 'include', 'increment',
  'independent', 'index', 'indicate', 'indicator', 'infer', 'inference', 'infinite', 'information',
  'inherit', 'initialize', 'inject', 'input', 'insert', 'inspect', 'instance', 'integral',
  'integrate', 'integrity', 'intelligence', 'intention', 'interaction', 'interface', 'interleave',
  'intermediate', 'internal', 'interpolate', 'interpret', 'interpretation', 'interval', 'invariant',
  'inverse', 'invoke', 'nonlinear', 'offer', 'offset', 'ongoing', 'outcome', 'outline', 'output',
  'precise', 'precision', 'predict', 'preference', 'preliminary', 'premise', 'prepare', 'preserve',
  'subsequent', 'subset', 'substitute',
]);

/**
 * Whether a word broken across lines as `left-` / `right` is a real compound ("high-level") that keeps its hyphen,
 * rather than one word split by the typesetter ("algo-rithm").
 */
export function keepsLineEndHyphen(left: string, right: string) {
  const first = left.toLowerCase();
  const second = right.toLowerCase();
  return (/^\p{Lu}+$/u.test(left) && /^\p{Lu}+$/u.test(right)) || hyphenatedCompounds.has(first + '-' + second) || (
    (compoundPrefixes.has(first) || compoundSuffixes.has(second)) && !joinedPrefixOrSuffixWords.has(first + second)
  );
}

export function cleanPdfText(text: string) {
  return text.normalize('NFKC')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[—–]/g, ' - ')
    .replace(/‐|‑/g, '-')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00ad[^\S\n]*\n?[^\S\n]*/g, '')
    .replace(/([a-z]+)-[^\S\n]*\n[^\S\n]*(?=([a-z]+))/gi,
      (_, left: string, right: string) => left + (keepsLineEndHyphen(left, right) ? '-' : ''))
    .replace(/[^\S\n]*\n[^\S\n]*/g, '\n')
    .replace(/\n{2,}|\n/g, (breaks) => breaks.length > 1 ? '\n\n' : ' ')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}

export function isEquationNumber(text: string) {
  return /^\s*(?:\(\s*[A-Za-z]?\d+(?:\.\d+)*[a-z]?\s*\)|\[\s*\d+(?:\.\d+)*\s*\])\s*$/.test(text);
}

export function isSingleWord(text: string) {
  return /^[a-z]+(?:[-'][a-z]+)*$/i.test(text.trim());
}

export function wordQuery(text: string) {
  return text.trim().replace(/^["'([{«]+|["')\]}».,!?;:]+$/g, '');
}

export function selectionMatches(text: string, selectedText: string) {
  const needle = selectedText.trim().split(/\s+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  if (!needle) return [];
  const start = /^[a-z0-9]/i.test(selectedText.trim()) ? '(?<![\\p{L}\\p{N}])' : '';
  const end = /[a-z0-9]$/i.test(selectedText.trim()) ? '(?![\\p{L}\\p{N}])' : '';
  return [...text.matchAll(new RegExp(start + needle + end, 'giu'))];
}

const CONTEXT_LIMIT = 280;

export function extractContextSentence(pageText: string, selectedText: string, rawOffset?: number) {
  const text = cleanPdfText(pageText);
  const query = cleanPdfText(selectedText);
  let matches = selectionMatches(text, query);
  if (!matches.length && rawOffset !== undefined && query) {
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    matches = [...text.matchAll(new RegExp(literal, 'giu'))];
  }
  if (!matches.length) return '';
  const hint = rawOffset === undefined ? 0 : cleanPdfText(pageText.slice(0, rawOffset)).length;
  const match = matches.reduce((nearest, current) =>
    Math.abs(current.index - hint) < Math.abs(nearest.index - hint) ? current : nearest);
  const start = match.index;
  const end = start + match[0].length;
  const previousBreak = start < 2 ? -1 : text.lastIndexOf('\n\n', start - 2);
  const from = previousBreak < 0 ? 0 : previousBreak + 2;
  const nextBreak = text.indexOf('\n\n', end);
  const paragraph = text.slice(from, nextBreak === -1 ? undefined : nextBreak);
  const sentences: { start: number; end: number }[] = [];
  for (const { index, segment } of segmenter.segment(paragraph)) {
    const previous = sentences.at(-1);
    const earlier = previous ? text.slice(previous.start, previous.end).trimEnd() : '';
    if (previous && (abbreviations.test(earlier) || initial.test(earlier))) {
      previous.end = from + index + segment.length;
    } else {
      sentences.push({ start: from + index, end: from + index + segment.length });
    }
  }
  const containing = sentences.filter((sentence) => sentence.start < end && sentence.end > start);
  const first = containing[0]?.start ?? start;
  const last = containing.at(-1)?.end ?? end;
  if (last - first <= CONTEXT_LIMIT) return text.slice(first, last).trim();

  const capacity = CONTEXT_LIMIT - 2;
  const left = Math.max(first, Math.min(start - Math.floor(Math.max(0, capacity - (end - start)) / 2), last - capacity));
  const right = left + capacity;
  return (left > first ? '…' : '') + text.slice(left, right).trim() + (right < last ? '…' : '');
}
