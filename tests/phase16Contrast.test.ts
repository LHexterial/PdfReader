import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Phase 16 §2.2.4 contrast matrix: three themes, their `prefers-contrast: more` variants, and the four paper modes.
 * Ported from design/phase16/tools/contrast.mjs; it reads the live src/styles/tokens.css.
 */
const source = readFileSync(resolve(__dirname, '../src/styles/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Splits top-level @media blocks out (brace-matched) so their rules never leak into the base themes. */
function splitMedia(text: string) {
  const media: { query: string; body: string }[] = [];
  let rest = '';
  let index = 0;
  while (index < text.length) {
    const at = text.indexOf('@media', index);
    if (at < 0) {
      rest += text.slice(index);
      break;
    }
    rest += text.slice(index, at);
    const open = text.indexOf('{', at);
    let depth = 1;
    let end = open + 1;
    while (depth && end < text.length) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}') depth--;
      end++;
    }
    media.push({ query: text.slice(at + 6, open).trim(), body: text.slice(open + 1, end - 1) });
    index = end;
  }
  return { rest, media };
}

type Vars = Record<string, string>;
function parseBlocks(text: string) {
  const blocks: { selector: string; vars: Vars }[] = [];
  for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const vars: Vars = {};
    for (const declaration of body.split(';')) {
      const match = declaration.match(/^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/s);
      if (match) vars[match[1]] = match[2];
    }
    blocks.push({ selector: selector.trim(), vars });
  }
  return blocks;
}

const { rest, media } = splitMedia(source);
const blocks = parseBlocks(rest);
const more = parseBlocks(media.filter(({ query }) => query.includes('prefers-contrast: more')).map(({ body }) => body).join('\n'));
const pick = (list: typeof blocks, test: (selector: string) => boolean): Vars =>
  Object.assign({}, ...list.filter(({ selector }) => test(selector)).map(({ vars }) => vars));

const root = pick(blocks, (selector) => selector === ':root');
const base = pick(blocks, (selector) => selector === '.app-shell');
const sepia = pick(blocks, (selector) => selector === '.app-shell[data-theme="sepia"]');
const dark = pick(blocks, (selector) => selector === '.app-shell[data-theme="dark"]');
const themes: Record<string, Vars> = {
  light: { ...root, ...base },
  sepia: { ...root, ...base, ...sepia },
  dark: { ...root, ...base, ...dark },
};
const baseMore = pick(more, (selector) => selector === '.app-shell');
themes['light+more'] = { ...themes.light, ...baseMore };
themes['sepia+more'] = { ...themes.sepia, ...baseMore, ...pick(more, (selector) => selector.endsWith('[data-theme="sepia"]')) };
themes['dark+more'] = { ...themes.dark, ...baseMore, ...pick(more, (selector) => selector.endsWith('[data-theme="dark"]')) };

const paperMarks = Object.fromEntries(blocks
  .filter(({ selector, vars }) => selector.startsWith('[data-paper=') && '--page-mark-accent' in vars)
  .map(({ selector, vars }) => [selector.match(/data-paper="(\w+)"/)![1], vars]));

function resolveVar(vars: Vars, value: string, depth = 0): string {
  if (depth > 10) throw new Error(`var() cycle at ${value}`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
    if (!(name in vars)) throw new Error(`unknown token ${name}`);
    return resolveVar(vars, vars[name], depth + 1);
  });
}

interface Rgba { r: number; g: number; b: number; a: number }
function parseColor(value: string): Rgba {
  const text = value.trim();
  let match = text.match(/^#([0-9a-f]{3,8})$/i);
  if (match) {
    let hex = match[1];
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('');
    const channel = (index: number) => parseInt(hex.slice(index, index + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: hex.length === 8 ? channel(6) / 255 : 1 };
  }
  match = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/);
  if (match) {
    const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
    return { r: +match[1], g: +match[2], b: +match[3], a: alpha };
  }
  throw new Error(`cannot parse color ${value}`);
}
const over = (fg: Rgba, bg: Rgba): Rgba => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1,
});
const luminance = ({ r, g, b }: Rgba) => {
  const channel = (value: number) => {
    const x = value / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a: Rgba, b: Rgba) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

type Pair = readonly [foreground: string, background: string, minimum: number, use: string];
const PAIRS: Pair[] = [
  ...['--desk', '--sidebar', '--surface', '--raised'].flatMap((bg): Pair[] => [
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
  ['--match-ink', '--raised', 4.5, 'matched characters in the command palette'],
  ['--caret', '--raised', 3, 'text caret'],
];
const MORE_PAIRS: Pair[] = ['--desk', '--surface', '--raised'].flatMap((bg): Pair[] => [
  ['--quiet', bg, 4.5, 'quiet text, more contrast'],
  ['--muted', bg, 7, 'secondary text, more contrast (AAA)'],
  ['--strong-line', bg, 3, 'input borders, more contrast'],
]);

const rows = Object.entries(themes).flatMap(([theme, vars]) => {
  const desk = parseColor(resolveVar(vars, vars['--desk']));
  const surface = parseColor(resolveVar(vars, vars['--surface']));
  return (theme.endsWith('+more') ? [...PAIRS, ...MORE_PAIRS] : PAIRS).map(([fg, bg, minimum, use]) => {
    const background = over(parseColor(resolveVar(vars, vars[bg])), bg === '--selection' ? surface : desk);
    const foreground = over(parseColor(resolveVar(vars, vars[fg])), background);
    return { label: `${theme}: ${fg} on ${bg} (${use})`, ratio: contrast(foreground, background), minimum };
  });
});
const papers: Record<string, string> = { white: '#ffffff', sepia: '#f9f2df', dim: '#d8d4ca', night: '#1a1a1a' };
const paperRows = Object.entries(paperMarks).flatMap(([paper, vars]) => ['--page-mark-accent', '--ribbon-fill'].map((name) => ({
  label: `paper ${paper}: ${name}`, ratio: contrast(parseColor(vars[name]), parseColor(papers[paper])), minimum: 4.3,
})));

describe('Phase 16 contrast matrix', () => {
  it('covers three themes with their high-contrast variants and four paper modes', () => {
    expect(Object.keys(themes)).toHaveLength(6);
    expect(Object.keys(paperMarks).sort()).toEqual(['dim', 'night', 'sepia', 'white']);
    expect(rows.length + paperRows.length).toBe(215);
  });

  it.each([...rows, ...paperRows])('$label reaches $minimum:1', ({ ratio, minimum }) => {
    expect(ratio).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps light-mode --paper white and the paper constants unchanged', () => {
    expect(themes.light['--paper']).toBe('#fff');
    expect(root['--paper-sepia']).toBe('#f9f2df');
    expect(root['--paper-night']).toBe('#1a1a1a');
  });
});
