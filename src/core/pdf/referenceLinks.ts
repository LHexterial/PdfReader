import { sanitizeExternalUrl } from './links';

const doi = /10\.\d{4,9}\/\S+/i;
const arxiv = /arXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)\b|(?<![\w./-])[a-z-]+\/\d{7}\b/i;
const end = /(?<!\b(?:[A-Z]|al|eds|ed|Proc|Vol|vol|pp|no|Jr|St))[.?!](?= |$)/;

function sentence(text: string) {
  const stop = end.exec(text);
  return stop ? text.slice(0, stop.index + Number(stop[0] !== '.')) : text;
}

function title(text: string) {
  const quoted = text.match(/[“"]([^”"]+ [^”"]+)[”"]/);
  if (quoted) return quoted[1].replace(/[,.]$/, '');
  const marker = text.search(/\[(?:[JCMDRSPN]|EB\/OL|J\/OL)\]/);
  if (marker >= 0) return text.slice(0, marker).split('.').pop()!.trim();
  const year = /\((?:19|20)\d\d[a-z]?\)\. +/.exec(text);
  const authors = end.exec(text);
  const colon = text.indexOf(': ');
  const start = year ? year.index + year[0].length
    : colon >= 0 && colon < (authors?.index ?? Infinity) ? colon + 2
    : authors ? authors.index + 2 : 0;
  return sentence(text.slice(start).replace(/^(?:19|20)\d\d[a-z]?\. +/, ''));
}

export function scholarQuery(text: string) {
  const clean = text.replace(/[\uD800-\uDFFF]/gu, '�').normalize('NFKC').trim().replace(/^(?:\[\d+\]|\d+\.|\([^()]+, *(?:19|20)\d\d[a-z]?\))\s*/, '')
    .replace(/-\s+(?=\p{Ll})/gu, '').replace(/\s+/g, ' ');
  const candidate = title(clean).trim();
  const words = candidate.split(' ').length;
  const han = candidate.match(/\p{Script=Han}/gu)?.length ?? 0;
  const valid = (words >= 2 && words <= 40 || han >= 4 && han <= 80)
    && !doi.test(candidate) && !arxiv.test(candidate) && !/https?:\/\//i.test(candidate)
    && !/^(?:In|Proceedings|Journal|arXiv)\b/i.test(candidate);
  const fallback = clean.replace(/https?:\/\/\S+/gi, '').replace(new RegExp('(?:doi: *)?' + doi.source, 'ig'), '')
    .replace(new RegExp(arxiv.source, 'ig'), '').replace(/\s+/g, ' ').trim();
  const cut = fallback.lastIndexOf(' ', 200);
  const query = valid ? candidate : fallback.length <= 200 ? fallback : fallback.slice(0, Math.max(0, cut));
  if (query.length >= 12) return query;
}

export function referenceLinks(text: string) {
  const id = text.match(arxiv);
  const code = text.match(doi)?.[0].replace(/[.,;)]+$/, '');
  const query = scholarQuery(text);
  const url = query && sanitizeExternalUrl('https://scholar.google.com/scholar?q=' + encodeURIComponent(query));
  return {
    arxiv: id ? sanitizeExternalUrl('https://arxiv.org/abs/' + (id[1] ?? id[0])) ?? undefined : undefined,
    doi: code ? sanitizeExternalUrl('https://doi.org/' + code) ?? undefined : undefined,
    scholar: query && url ? { url, query } : undefined,
  };
}
