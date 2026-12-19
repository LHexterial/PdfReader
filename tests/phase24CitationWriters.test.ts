import { expect, it } from 'vitest';
import { citationKey, toBibTeX, toRis } from '../src/core/pdf/citationMeta';

function parse(source: string) {
  let i = 0;
  function take(pattern: RegExp) {
    const match = pattern.exec(source.slice(i));
    if (!match) throw Error('Invalid BibTeX at ' + i);
    i += match[0].length;
    return match;
  }
  const [, type, key] = take(/^@(\w+)\{([a-z0-9_:-]+),\s*/);
  const fields: Record<string, string> = {};
  while (source[i] !== '}') {
    const name = take(/^(\w+)\s*=\s*\{/)[1];
    const start = i;
    let depth = 1;
    while (depth && i < source.length) {
      const c = source[i++];
      if (c === '\\') i++;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    if (depth || name in fields) throw Error('Malformed field ' + name);
    fields[name] = source.slice(start, i - 1);
    take(/^\s*/);
    if (source[i] !== '}') take(/^,\s*/);
  }
  take(/^}$/);
  return { type, key, fields };
}

const full = {
  type: 'inproceedings', key: 'muller2020gpu', title: 'The GPU & BERT — iPhone ü % _ { } \\ $ # ~ ^',
  authors: ['Éva Müller', 'Joe Hill'], year: 2020, venue: 'A & B', volume: '2',
  pages: '12–34', doi: '10.1234/a_b', arxiv: '2001.12345', url: 'https://example.org/#a',
} as const;
const record = { ...full, authors: [...full.authors] };

it('round trips every field with balanced capital protection and TeX escapes', () => {
  const source = toBibTeX(record);
  const expected = {
    title: 'The {GPU} \\& {BERT} — {iPhone} ü \\% \\_ \\{ \\} \\textbackslash{} \\$ \\# \\textasciitilde{} \\textasciicircum{}',
    author: 'Éva Müller and Joe Hill', booktitle: 'A \\& B', year: '2020', volume: '2', pages: '12--34',
    doi: '10.1234/a\\_b', eprint: full.arxiv, archivePrefix: 'arXiv', url: 'https://example.org/\\#a',
  };
  expect(parse(source)).toEqual({ type: full.type, key: full.key, fields: expected });
  expect(source.split('\n').slice(1, -1).map(line => /^  (\w+) = /.exec(line)?.[1])).toEqual(Object.keys(expected));
});

it('uses deterministic bounded ASCII keys', () => {
  expect(citationKey(record)).toBe(full.key);
  expect(citationKey({ ...record, authors: ['李明'] })).toBe('ref2020');
  expect(citationKey({ authors: [], title: '' })).toBe('ref');
  expect(citationKey({ ...record, title: 'a an the on of for in to and with ÁBC' })).toBe('muller2020abc');
  expect(citationKey({ ...record, title: 'A'.repeat(150) })).toMatch(/^[a-z0-9]{64}$/);
});

function risLines(source: string) {
  const lines = source.split('\r\n');
  expect(lines.pop()).toBe('');
  expect(lines.at(-1)).toBe('ER  - ');
  for (const line of lines) expect(line).toMatch(/^(TY|TI|AU|PY|T2|JO|VL|SP|EP|DO|UR|ER)  - .*$/);
  return lines;
}

it('writes ordered RIS fields and falls back to the arXiv URL', () => {
  expect(risLines(toRis(record))).toEqual([
    'TY  - CONF', 'TI  - ' + full.title, 'AU  - Müller, Éva', 'AU  - Hill, Joe', 'PY  - 2020',
    'T2  - A & B', 'VL  - 2', 'SP  - 12', 'EP  - 34', 'DO  - ' + full.doi, 'UR  - ' + full.url, 'ER  - ',
  ]);
  expect(risLines(toRis({ ...record, url: '' }))).toContain('UR  - https://arxiv.org/abs/2001.12345');
});

it('omits blanks and keeps RIS values on one line', () => {
  const types = { article: 'JOUR', inproceedings: 'CONF', misc: 'GEN', thesis: 'THES', book: 'BOOK' };
  for (const type of Object.keys(types) as (keyof typeof types)[]) {
    const empty = { type, key: 'ref', title: '', authors: [] };
    expect(parse(toBibTeX(empty))).toEqual({ type, key: 'ref', fields: {} });
    expect(risLines(toRis(empty))).toEqual(['TY  - ' + types[type], 'ER  - ']);
  }
  const journal = { ...record, type: 'article' as const, venue: 'Ice\r\nER  - Snow' };
  expect(parse(toBibTeX(journal)).fields.journal).toBe('Ice ER - Snow');
  expect(risLines(toRis(journal))).toContain('JO  - Ice ER - Snow');
});
