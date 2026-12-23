// @vitest-environment jsdom
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { parse } from 'postcss';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Cites, DeskLayout, OnDesk } from '../src/components/icons/desk';

const network = /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/;
const imports = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

for (const dir of ['links', 'layouts', 'calendar', 'commands']) {
  it(`keeps core/${dir} independent of AI and paper links offline`, () => {
    const root = join('src/core', dir);
    if (!existsSync(root)) return;
    for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!/\.[cm]?[jt]sx?$/.test(name)) continue;
      const file = join(root, name);
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, '');
      if (dir === 'links') expect(code, file).not.toMatch(network);
      for (const [, path] of code.matchAll(imports)) {
        const target = normalize(path.startsWith('.') ? join(dirname(file), path) : path).replaceAll('\\', '/');
        expect(target, file).not.toMatch(/(?:^|\/)(?:ai|ask)(?:\/|\.|$)|\/translation\/ai/i);
      }
    }
  });
}

function literalColors(css: string) {
  const offenders: string[] = [];
  const style = document.createElement('span').style;
  parse(css.replace(/\/\* stocks:begin \*\/[\s\S]*?\/\* stocks:end \*\//g, '')).walkDecls(decl => {
    // R3: page flags take the document's own colours from annotationColors, through this token.
    const value = decl.value.replace(/\/\*[\s\S]*?\*\//g, '').replaceAll('rgb(var(--annotation-rgb))', '');
    if (/#(?:[a-f\d]{3,8})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/i.test(value)) {
      offenders.push(value);
      return;
    }
    for (const token of value.match(/[\w-]+/g) ?? []) {
      if (!/^[a-z]+$/i.test(token) || /^(currentcolor|inherit|initial|unset|revert|transparent|canvastext|canvas)$/i.test(token)) continue;
      style.color = '';
      style.color = token;
      if (style.color) offenders.push(token);
    }
  });
  return offenders;
}

it('uses tokens outside the generated shelf stock block', () => {
  const path = 'src/components/library/shelf.css';
  if (existsSync(path)) expect(literalColors(readFileSync(path, 'utf8'))).toEqual([]);
  expect(literalColors('a{color:#fff;background:var(--paper, tomato)}')).toEqual(['#fff', 'tomato']);
  expect(literalColors('/* stocks:begin */ a{color:#fff} /* stocks:end */ b{color:var(--red)}')).toEqual([]);
  expect('fetch(url)').toMatch(network);
});

it('renders the desk icons at each kit size', () => {
  for (const icon of [OnDesk, Cites, DeskLayout]) {
    for (const size of [12, 16, 20]) {
      const svg = renderToStaticMarkup(createElement(icon, { size }));
      expect(svg).toContain(`width="${size}" height="${size}" viewBox="0 0 24 24"`);
    }
  }
});

it.skipIf(spawnSync('git', ['rev-parse', '--is-inside-work-tree']).status !== 0)('leaves android-port untouched', () => {
  expect(execFileSync('git', ['diff', '--name-only', '4ca3974c64f269f0d1b78edb5904f85332eca743',
    '--', 'android-port/'], { encoding: 'utf8' })).toBe('');
});
