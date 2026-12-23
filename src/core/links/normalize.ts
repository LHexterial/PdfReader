// Keep ordinary in-line hyphens as token boundaries. PDF line-end hyphens and
// discretionary hyphens inside a word should disappear before tokenization.
function fold(text: string) {
  return text.normalize('NFKD').replace(/\u00ad(?:[ \t]*\r?\n[ \t]*)?/g, '')
    .replace(/(\p{L})[-‐][ \t]*\r?\n[ \t]*(?=\p{L})/gu, '$1').toLowerCase();
}

export function title(text: string) {
  return fold(text).replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function entry(text: string) {
  return title(text).slice(0, 400).trimEnd();
}

// Punctuation that closes a title in every common style. A colon or a dash may only lead to its subtitle.
const boundary = /[.,;?!()[\]"“”«»。、〈〉《》「」『』【】]/;
const authorColon = /(?:[.)]|\b\p{L}{1,2}|\bal)\s*:/u;   // "Chen, B.: Title" and "Chen B: Title"

/** The word positions in `entry(text)` where a title can start or end. The end of a shortened entry isn't one. */
export function breaks(text: string) {
  const folded = fold(text).replace(/\p{M}/gu, '');
  const count = entry(text).split(' ').length;
  const result: number[] = [0];
  let index = 0, end = 0, year = false;
  for (const match of folded.matchAll(/[\p{L}\p{N}]+/gu)) {
    const gap = folded.slice(end, match.index);
    if (index && (year || boundary.test(gap) || authorColon.test(folded.slice(Math.max(0, end - 3), match.index)))) result.push(index);
    if (++index > count) return result.filter(at => at < count);
    end = match.index + match[0].length;
    year = /^(?:19|20)\d{2}[a-z]?$/.test(match[0]);
  }
  result.push(index);
  return result;
}

const stop = new Set('a an and as at by for from in of on or the to with'.split(' '));
export const contentWords = (norm: string) => norm.split(' ').filter(word => word && !stop.has(word));

function cleanDoi(match: string) {
  let value = match.replace(/[.,;:!?\]}。、“”’]+$/u, '');
  if (value.length > 300) return;
  // Parentheses may be part of a DOI, as in the older SICI identifiers.
  let extra = value.split(')').length - value.split('(').length;
  while (extra-- > 0 && value.endsWith(')')) value = value.slice(0, -1);
  return value.endsWith('/') ? undefined : value;
}

/** Every distinct identifier in the text, in order. */
export function dois(text: string) {
  return [...new Set(Array.from(fold(text).matchAll(/\b10\.\d{4,9}\/[^\s"<>]+/gu), ([match]) => cleanDoi(match))
    .filter(value => value !== undefined))];
}
export const doi = (text: string): string | undefined => dois(text)[0];

const id = /^(?:\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v\d+)?$/;
export function arxivs(text: string) {
  const value = fold(text).trim();
  if (id.test(value)) return [value.replace(/v\d+$/, '')];
  return [...new Set(Array.from(
    value.matchAll(/(?:\barxiv\s*:\s*|\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v\d+)?\b/g), match => match[1]))];
}
export const arxiv = (text: string): string | undefined => arxivs(text)[0];
