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

const stop = new Set('a an and as at by for from in of on or the to with'.split(' '));
export const contentWords = (norm: string) => norm.split(' ').filter(word => word && !stop.has(word));

export function doi(text: string) {
  let value = fold(text).match(/\b10\.\d{4,9}\/[^\s"<>]+/u)?.[0].replace(/[.,;:!?\]}。、“”’]+$/u, '');
  if (!value || value.length > 300) return;
  // Parentheses may be part of a DOI, as in the older SICI identifiers.
  let extra = value.split(')').length - value.split('(').length;
  while (extra-- > 0 && value.endsWith(')')) value = value.slice(0, -1);
  return value.endsWith('/') ? undefined : value;
}

const id = /^(?:\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v\d+)?$/;
export function arxiv(text: string) {
  const value = fold(text).trim();
  const match = value.match(/(?:\barxiv\s*:\s*|\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v\d+)?\b/);
  return match?.[1] ?? (id.test(value) ? value.replace(/v\d+$/, '') : undefined);
}
