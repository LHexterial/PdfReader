import { pdfDateYear, shortAuthor } from '../text/quote';
import { linesFromTextItems, type IndexLine } from './referenceIndex';
import type { CitationField } from '../../types';
export type { FirstPages } from '../phase24Contracts';

import type { CitationKey, DetectCitation, FirstPages, LoadFirstPages, ToBibTeX, ToRis } from '../phase24Contracts';

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const ascii = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

function parts(author: string) {
  const words = clean(author).split(' ');
  const family = words.pop()!;
  return { family, given: words.join(' ') };
}

export const citationKey: CitationKey = ({ authors, year, title }) => {
  const author = authors[0] ?? '';
  const family = /\p{Script=Han}/u.test(author) ? '' : ascii(parts(author).family);
  const word = title.split(/\s+/).map(ascii).find(w => w && !/^(a|an|the|on|of|for|in|to|and|with)$/.test(w));
  return ((family || 'ref') + (year ?? '') + (family && word || '')).slice(0, 64);
};

function escapeTex(value: string) {
  return value.replace(/[\\{}%&$#_~^]/g, char => {
    if (char === '\\') return '\\textbackslash{}';
    if (char === '~') return '\\textasciitilde{}';
    if (char === '^') return '\\textasciicircum{}';
    return '\\' + char;
  });
}

const range = /\s*[-–—]+\s*/g;

export const toBibTeX: ToBibTeX = r => {
  const fields: string[] = [];
  function add(name: string, value?: string) {
    if (!clean(value)) return;
    let text = clean(value);
    if (name === 'title') {
      text = text.replace(/[\p{L}\p{M}\d]+|[^\p{L}\p{M}\d]+/gu, token =>
        /.\p{Lu}/u.test(token) ? '{' + token + '}' : escapeTex(token));
    } else text = escapeTex(text);
    fields.push('  ' + name + ' = {' + text + '}');
  }
  add('title', r.title);
  add('author', r.authors.map(clean).filter(Boolean).join(' and '));
  add(r.type === 'inproceedings' ? 'booktitle' : 'journal', r.venue);
  add('year', r.year?.toString());
  add('volume', r.volume);
  add('pages', r.pages?.replace(range, '--'));
  add('doi', r.doi);
  if (clean(r.arxiv)) {
    add('eprint', r.arxiv);
    add('archivePrefix', 'arXiv');
  }
  add('url', r.url);
  return ['@' + r.type + '{' + r.key, ...fields].join(',\n') + (fields.length ? '' : ',') + '\n}';
};

const types = { article: 'JOUR', inproceedings: 'CONF', misc: 'GEN', thesis: 'THES', book: 'BOOK' };

export const toRis: ToRis = r => {
  const lines: string[] = [];
  function add(tag: string, value?: string) {
    if (clean(value)) lines.push(tag + '  - ' + clean(value));
  }
  add('TY', types[r.type]);
  add('TI', r.title);
  for (const author of r.authors) {
    const { family, given } = parts(author);
    add('AU', given ? family + ', ' + given : family);
  }
  add('PY', r.year?.toString());
  add(r.type === 'inproceedings' ? 'T2' : 'JO', r.venue);
  add('VL', r.volume);
  const [start, end] = r.pages?.split(range) ?? [];
  add('SP', start);
  add('EP', end);
  add('DO', r.doi);
  add('UR', clean(r.url) || (clean(r.arxiv) ? 'https://arxiv.org/abs/' + clean(r.arxiv) : undefined));
  return [...lines, 'ER  - ', ''].join('\r\n');
};

const conference = /Proceedings|Conference|Workshop|Symposium|会议/i;
const journal = /Journal|Transactions|Letters|学报|杂志/i;
const venuePattern = /Proceedings of|In Advances in|\b(?:Conference|Symposium|Workshop|Journal|Transactions|Letters)\b|会议|学报|杂志/i;
const affiliation = /@|University|Institute|大学|研究所|Inc\.|Lab\b|Department|School of/i;
const boundary = /^(?:abstract\b|keywords?\b|(?:1\.?\s+)?introduction\b|摘要|关键词)/i;
const publication = /^[a-z-]+\/\d{7}|©|copyright|arXiv:|10\.\d{4,9}\/|thesis|dissertation|学位论文|硕士|博士/i;

function names(value: unknown): string[] {
  const text = clean(value).replace(/[*†‡§¶∗⁰¹²³⁴⁵⁶⁷⁸⁹ᵃ-ᵿʰ-ʸⁱⁿ]+/gu, '');
  // shortAuthor abbreviates lists longer than two. Ask it about each
  // possible surname-first pair separately, preserving the full list.
  return text.split(/;|；|，|、|\band\b|&|·/i).flatMap(group => {
    if (affiliation.test(group)) return [];
    const pieces = group.split(',').map(clean).filter(Boolean);
    if (pieces.length === 2 && shortAuthor(group, 'en')?.includes(',')) {
      return [pieces[1] + ' ' + pieces[0]];
    }
    return pieces;
  }).filter(name => name.length <= 200 && /\p{L}/u.test(name));
}

function byline(text: string) {
  const candidates = names(text);
  return candidates.every(name =>
      /^[\p{Script=Han}]{2,5}$/u.test(name) || /^(?:\p{Lu}[\p{L}.'’-]* ){1,5}\p{Lu}[\p{L}.'’-]*$/u.test(name)) ? candidates : [];
}

function frontMatter(lines: IndexLine[]) {
  const stop = lines.findIndex(line => boundary.test(line.text));
  const front = lines.slice(0, stop < 0 ? undefined : stop);
  let start = -1;
  for (const [i, line] of front.entries()) {
    if (publication.test(line.text) || venuePattern.test(line.text) || affiliation.test(line.text)) continue;
    // A byline followed by a large section heading still ends the title search.
    if (start >= 0 && line.fontSize < front[start].fontSize && byline(line.text).length) break;
    if (start < 0 || line.fontSize > front[start].fontSize) start = i;
  }
  if (start < 0) return { title: '', authors: [] };
  let end = start + 1;
  while (front[end]?.fontSize === front[start].fontSize && !publication.test(front[end].text)
    && !affiliation.test(front[end].text) && !venuePattern.test(front[end].text)) end++;
  const authors: string[] = [];
  for (const { text } of front.slice(end)) {
    if (publication.test(text) || venuePattern.test(text)) break;
    if (affiliation.test(text)) continue;
    const candidates = byline(text);
    if (!candidates.length) break;
    authors.push(...candidates);
  }
  const title = front.slice(start, end).map(line => line.text).join(' ');
  return { title: !authors.length && /[。.]$/.test(title) ? '' : title, authors };
}

export const detectCitation: DetectCitation = ({ lines, info, xmp }, fileName) => {
  const pages = lines.slice(0, 2).map(page => page.map(line => ({ ...line, text: clean(line.text) }))
    .filter(line => line.text).sort((a, b) => a.top - b.top));
  const first: IndexLine[] = [];
  const stamps: string[] = [];
  // After the front matter only accept publication stamps in page margins.
  scan: for (const [i, rows] of pages.entries()) {
    let body = i > 0;
    for (const line of rows) {
      const { text, top } = line;
      if (/^(?:\d+\.?\s*)?(?:references?|bibliography|参考文献)\s*[:：.]?$/i.test(text)) break scan;
      if (!i) first.push(line);
      body ||= boundary.test(text);
      if (!body || top <= .15 || top >= .9 || /^arXiv:.*\[[a-z]/i.test(text)) stamps.push(text);
    }
  }
  const page = first.map(line => line.text);
  const text = stamps.join('\n');
  const front = frontMatter(first);
  const candidate = clean(info.Title);
  const bad = candidate === fileName || /\.\w+$|[\\/]|^(untitled|microsoft word|document\d*)/i.test(candidate);
  const title = (clean(xmp?.get('dc:title')) || (!bad && candidate) || front.title).slice(0, 500);
  const creators = xmp?.get('dc:creator');
  const authors = [(Array.isArray(creators) ? creators : [creators]).flatMap(names), names(info.Author), front.authors]
    .find(list => list.length)?.slice(0, 100) ?? [];
  const doi = text.match(/(?:^\d{4}, *\d+\(\d+\):[\d−–-]+ *\[|^|[·|] *)(?:doi: *|doi +)?(?:https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)/im)?.[1].replace(/[.,;)\]]+$/, '');
  const arxiv = text.match(/(?:^|[·|] *)arXiv: *(\d{4}\.\d{4,5}(?:v\d+)?)\b/im)?.[1]
    ?? text.match(/^(?:arXiv: *)?([a-z-]+\/\d{7}(?:v\d+)?)\b/im)?.[1];
  const yy = arxiv?.split('/').at(-1)?.slice(0, 2);
  const venue = page.find(line => venuePattern.test(line) && line !== title);
  const printedYear = page.filter(line => line === venue || /©|copyright/i.test(line))
    .join('\n').match(/\b(?:19|20)\d{2}\b/)?.[0];
  const year = Number(pdfDateYear(xmp?.get('xmp:CreateDate') ?? xmp?.get('xmp:createdate'))
    ?? (yy && (arxiv?.includes('/') && yy >= '91' ? '19' : '20') + yy) ?? printedYear ?? pdfDateYear(info.CreationDate)) || undefined;
  const type = venue && conference.test(venue) ? 'inproceedings' : venue && journal.test(venue) ? 'article'
    : /thesis|dissertation|学位论文|硕士|博士/i.test(page.join('\n')) ? 'thesis' : 'misc';
  const key = citationKey({ authors, title, year });
  const found: CitationField[] = [];
  if (type !== 'misc') found.push('type');
  if (title) found.push('title');
  if (authors.length) found.push('authors');
  if (year) found.push('year');
  if (venue) found.push('venue');
  if (doi && doi.length <= 300) found.push('doi');
  if (arxiv && arxiv.length <= 300) found.push('arxiv');
  if (key !== 'ref') found.push('key');
  return { record: { type, title, authors, key, year, venue: venue?.slice(0, 300),
    doi: found.includes('doi') ? doi : undefined, arxiv: found.includes('arxiv') ? arxiv : undefined }, found };
};

export const loadFirstPages = async (doc: Parameters<LoadFirstPages>[0], signal?: AbortSignal,
  checkpoint?: () => Promise<void>): Promise<FirstPages> => {
  signal?.throwIfAborted();
  const { info, metadata } = await doc.getMetadata();
  signal?.throwIfAborted();
  const lines: IndexLine[][] = [];
  for (let i = 1; i <= Math.min(2, doc.numPages); i++) {
    await checkpoint?.();
    const page = await doc.getPage(i);
    signal?.throwIfAborted();
    const { items } = await page.getTextContent();
    signal?.throwIfAborted();
    lines.push(linesFromTextItems(items, page.view));
  }
  return { lines, info: info as FirstPages['info'], xmp: metadata ?? undefined };
};
