import type { CitationKey, ToBibTeX, ToRis } from '../phase24Contracts';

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
