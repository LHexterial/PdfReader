#!/usr/bin/env node
/*
 * Phase 16 contrast matrix for design/phase16/tokens/tokens.next.css (plan §2.2.4).
 * Seed for tests/phase16Contrast.test.ts: the same pair list can move into a vitest `it.each`.
 *
 *   node design/phase16/tools/contrast.mjs            # prints the table, exits 1 if a pair fails
 *   node design/phase16/tools/contrast.mjs --md       # Markdown table (used for tokens/contrast-report.md)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(process.argv.find((a) => a.endsWith('.css')) ?? join(here, '../tokens/tokens.next.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

/** Splits top-level @media blocks out (brace-matched) so their rules never leak into the base themes. */
function splitMedia(text) {
  const media = [];
  let rest = '';
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf('@media', i);
    if (at < 0) { rest += text.slice(i); break; }
    rest += text.slice(i, at);
    const open = text.indexOf('{', at);
    let depth = 1, j = open + 1;
    while (depth && j < text.length) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    media.push({ query: text.slice(at + 6, open).trim(), body: text.slice(open + 1, j - 1) });
    i = j;
  }
  return { rest, media };
}
const { rest: css, media } = splitMedia(source);

/** selector → { name: value } */
function parseBlocks(source) {
  const blocks = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(source))) {
    const selector = m[1].trim();
    const vars = {};
    for (const decl of m[2].split(';')) {
      const d = decl.match(/^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/s);
      if (d) vars[d[1]] = d[2];
    }
    blocks.push({ selector, vars });
  }
  return blocks;
}
const blocks = parseBlocks(css);
const pickFrom = (list, pred) => Object.assign({}, ...list.filter((b) => pred(b.selector)).map((b) => b.vars));
const pick = (pred) => pickFrom(blocks, pred);
const more = parseBlocks(media.filter((m) => m.query.includes('prefers-contrast: more')).map((m) => m.body).join('\n'));
const pickMore = (pred) => pickFrom(more, pred);

const root = pick((s) => s === ':root');
const base = pick((s) => s === '.app-shell[data-design="next"]');
const themes = {
  light: { ...root, ...base },
  sepia: { ...root, ...base, ...pick((s) => s.endsWith('[data-theme="sepia"]')) },
  dark: { ...root, ...base, ...pick((s) => s.endsWith('[data-theme="dark"]')) },
};
// prefers-contrast: more, layered the way the cascade would apply it.
const baseMore = pickMore((s) => s === '.app-shell[data-design="next"]');
themes['light+more'] = { ...themes.light, ...baseMore };
themes['sepia+more'] = { ...themes.sepia, ...baseMore, ...pickMore((s) => s.endsWith('[data-theme="sepia"]')) };
themes['dark+more'] = { ...themes.dark, ...baseMore, ...pickMore((s) => s.endsWith('[data-theme="dark"]')) };
const paperMarks = Object.fromEntries(
  blocks.filter((b) => b.selector.includes('[data-paper=')).map((b) => [b.selector.match(/data-paper="(\w+)"/)[1], b.vars]),
);
// Paper colors live in the Phase 15 tokens and are unchanged by Phase 16.
const papers = { white: '#ffffff', sepia: '#f9f2df', dim: '#d8d4ca', night: '#1a1a1a' };

function resolve(vars, value, depth = 0) {
  if (depth > 10) throw new Error(`var() cycle at ${value}`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, n) => {
    if (!(n in vars)) throw new Error(`unknown token ${n}`);
    return resolve(vars, vars[n], depth + 1);
  });
}
function parseColor(value) {
  const v = value.trim();
  let m = v.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  throw new Error(`cannot parse color ${value}`);
}
const over = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1,
});
const lum = ({ r, g, b }) => {
  const c = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** [foreground, background, minimum, note] — background may itself be translucent and is composited on --desk. */
const PAIRS = [
  ...['--desk', '--sidebar', '--surface', '--raised'].flatMap((bg) => [
    ['--ink', bg, 4.5, 'body text'],
    ['--muted', bg, 4.5, 'secondary text'],
    ['--quiet', bg, 3, 'captions, placeholders, icons'],
    ['--accent', bg, 3, 'active icon / progress'],
    ['--focus-ring', bg, 3, 'focus ring'],
  ]),
  ['--accent-ink', '--surface', 4.5, 'accent text'],
  ['--accent-ink', '--raised', 4.5, 'accent text'],
  ['--accent-ink', '--accent-fill', 4.5, 'active row label'],
  ['--ink', '--accent-fill', 4.5, 'text on active row'],
  ['--primary-text', '--primary', 4.5, 'primary button'],
  ['--primary-text', '--primary-hover', 4.5, 'primary button hover'],
  ['--danger-ink', '--surface', 4.5, 'error text'],
  ['--ink', '--selection', 4.5, 'selected text (on surface)'],
  ['--tooltip-ink', '--tooltip-bg', 4.5, 'tooltip'],
  ['--match-ink', '--raised', 4.5, 'matched characters in command palette'],
  ['--caret', '--raised', 3, 'text caret'],
];
// In high-contrast mode, secondary and quiet text must reach body-text contrast, and lines must be visible as UI boundaries.
const MORE_PAIRS = ['--desk', '--surface', '--raised'].flatMap((bg) => [
  ['--quiet', bg, 4.5, 'quiet text, more contrast'],
  ['--muted', bg, 7, 'secondary text, more contrast (AAA)'],
  ['--strong-line', bg, 3, 'input borders, more contrast'],
]);

const rows = [];
for (const [theme, vars] of Object.entries(themes)) {
  const desk = parseColor(resolve(vars, vars['--desk']));
  const surface = parseColor(resolve(vars, vars['--surface']));
  for (const [fgName, bgName, min, note] of theme.endsWith('+more') ? [...PAIRS, ...MORE_PAIRS] : PAIRS) {
    let bg = parseColor(resolve(vars, vars[bgName]));
    bg = over(bg, bgName === '--selection' ? surface : desk);
    const fg = over(parseColor(resolve(vars, vars[fgName])), bg);
    const r = ratio(fg, bg);
    rows.push({ theme, fg: fgName, bg: bgName, ratio: r, min, ok: r >= min, note });
  }
}
for (const [paper, vars] of Object.entries(paperMarks)) {
  for (const name of ['--page-mark-accent', '--ribbon-fill']) {
    const r = ratio(parseColor(vars[name]), parseColor(papers[paper]));
    rows.push({ theme: `paper:${paper}`, fg: name, bg: 'paper', ratio: r, min: 4.3, ok: r >= 4.3, note: 'reading marker' });
  }
}

const failed = rows.filter((r) => !r.ok);
if (process.argv.includes('--md')) {
  console.log('| Theme | Foreground | Background | Ratio | Min | Result | Use |\n| --- | --- | --- | ---: | ---: | --- | --- |');
  for (const r of rows) {
    console.log(`| ${r.theme} | \`${r.fg}\` | \`${r.bg}\` | ${r.ratio.toFixed(2)} | ${r.min} | ${r.ok ? 'pass' : '**FAIL**'} | ${r.note} |`);
  }
} else {
  for (const r of rows) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.theme.padEnd(12)} ${r.fg.padEnd(20)} on ${r.bg.padEnd(14)} ${r.ratio.toFixed(2).padStart(6)} ≥ ${r.min}  ${r.note}`);
  }
  console.log(`\n${rows.length - failed.length}/${rows.length} pairs pass`);
}
process.exit(failed.length ? 1 : 0);
