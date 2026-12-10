import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Phase 16 §2.2.4 contrast matrix: three themes, their `prefers-contrast: more` variants, and the four paper modes.
 * The Phase 17 depth matrix also covers the three base themes. Both matrices read the live tokens.css.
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
const DARK_PAIRS: Pair[] = [
  ['--page-rim', '--desk', 1.4, 'page edge'],
  ['--frame', '--desk', 1.13, 'decorative frame and desk separation'],
];

// Ported from design/phase17/tools/contrast-depth.mjs. Both accent stops carry small labels.
const DEPTH_PAIRS: Pair[] = [
  ['--ink', '--frame', 4.5, 'body text on the frame'],
  ['--muted', '--frame', 4.5, 'secondary text on the frame'],
  ['--frame-ink-soft', '--frame', 4.5, 'tab labels on the frame'],
  ['--frame-ink-soft', '--well', 4.5, 'tab labels in a recessed well'],
  ['--ink', '--desk', 4.5, 'text on the desk'],
  ['--muted', '--sheet', 4.5, 'secondary text on sheets'],
  ['--muted', '--float-solid', 4.5, 'secondary text on floats'],
  ['--muted', '--well', 4.5, 'secondary text in wells'],
  ['--ink', '--well', 4.5, 'text in wells'],
  ['--pressed-ink', '--pressed-fill', 4.5, 'pressed toggle icon and label'],
  ['--pressed-bar', '--pressed-fill', 3, 'pressed toggle indicator'],
  ['--pressed-bar', '--sheet', 3, 'pressed toggle indicator against the pill'],
  ['--pressed-bar', '--desk', 3, 'active-tab underline'],
  ['--primary-text', 'accent-bottom', 4.5, 'label on the bottom accent stop'],
  ['--primary-text', 'accent-top', 4.5, 'label on the top accent stop'],
];

const depthRows = ['light', 'sepia', 'dark'].flatMap((theme) => {
  const vars = themes[theme];
  const color = (name: string) => parseColor(resolveVar(vars, vars[name]));
  const material = resolveVar(vars, vars['--accent-material']);
  const stops = material.match(/^linear-gradient\(180deg,\s*(#[\da-f]+),\s*(#[\da-f]+)\)$/i);
  if (!stops) throw new Error(`cannot extract accent stops for ${theme} from ${material}`);
  const gradientColors = { 'accent-top': parseColor(stops[1]), 'accent-bottom': parseColor(stops[2]) };
  // The base matrix already measures Dark ink on desk. Use that slot for the new frame/desk pair.
  const pairs = theme === 'dark' ? DEPTH_PAIRS.filter(([fg, bg]) => fg !== '--ink' || bg !== '--desk') : DEPTH_PAIRS;
  return pairs.map(([fg, bg, minimum, use]) => {
    const background = bg === 'accent-top' || bg === 'accent-bottom' ? gradientColors[bg] : color(bg);
    const backgrounds = bg === '--float-solid'
      ? [background, over(color('--float'), color('--frame')), over(color('--float'), color('--desk'))]
      : [background];
    return {
      label: `${theme}: ${fg} on ${bg} (${use})`,
      ratio: Math.min(...backgrounds.map((surface) => contrast(over(color(fg), surface), surface))),
      minimum,
    };
  });
});

const rows = Object.entries(themes).flatMap(([theme, vars]) => {
  const desk = parseColor(resolveVar(vars, vars['--desk']));
  const surface = parseColor(resolveVar(vars, vars['--surface']));
  const pairs = [...PAIRS, ...(theme.endsWith('+more') ? MORE_PAIRS : []), ...(theme === 'dark' ? DARK_PAIRS : [])];
  return pairs.map(([fg, bg, minimum, use]) => {
    const background = over(parseColor(resolveVar(vars, vars[bg])), bg === '--selection' ? surface : desk);
    const foreground = over(parseColor(resolveVar(vars, vars[fg])), background);
    return { label: `${theme}: ${fg} on ${bg} (${use})`, ratio: contrast(foreground, background), minimum };
  });
});
const papers: Record<string, string> = { white: '#ffffff', sepia: '#f9f2df', dim: '#d8d4ca', night: '#1a1a1a' };
const paperRows = Object.entries(paperMarks).flatMap(([paper, vars]) => ['--page-mark-accent', '--ribbon-fill'].map((name) => ({
  label: `paper ${paper}: ${name}`, ratio: contrast(parseColor(vars[name]), parseColor(papers[paper])), minimum: 4.3,
})));

describe('Phase 16 and 17 contrast matrix', () => {
  it('covers the three themes, their high-contrast variants, the paper modes and the depth materials', () => {
    expect(Object.keys(themes)).toHaveLength(6);
    expect(Object.keys(paperMarks).sort()).toEqual(['dim', 'night', 'sepia', 'white']);
    expect(rows.length + paperRows.length).toBe(217);
    expect(depthRows).toHaveLength(44);
    expect(rows.length + paperRows.length + depthRows.length).toBe(261);
  });

  it.each([...rows, ...paperRows, ...depthRows])('$label reaches $minimum:1', ({ ratio, minimum }) => {
    expect(ratio).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps light-mode --paper white and the paper constants unchanged', () => {
    expect(themes.light['--paper']).toBe('#fff');
    expect(root['--paper-sepia']).toBe('#f9f2df');
    expect(root['--paper-night']).toBe('#1a1a1a');
  });

  it('uses a transparent page rim in Light and Sepia and the stronger rim in high-contrast Dark', () => {
    expect(base['--page-rim']).toBe('transparent');
    expect(sepia['--page-rim']).toBe('transparent');
    expect(themes['dark+more']['--page-rim']).toBe('var(--strong-line)');
  });
});
