import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import * as icons from '../src/components/icons';
import { EmptyGlossaryIllustration } from '../src/components/icons/EmptyIllustrations';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

const read = (path: string) => readFileSync(path, 'utf8');
const names = ['Cloze', 'WordContexts', 'GlossSuggest', 'WordKnown', 'ReadingLevel', 'Glossary'] as const;

it.each(names)('%s inherits the current colour at both sizes', (name) => {
  for (const size of [16, 20]) {
    const svg = renderToStaticMarkup(createElement(icons[name], { size }));
    expect(svg).toMatch(/^<svg [^>]*stroke="currentColor"/);
    expect(svg).toContain(`width="${size}" height="${size}"`);
  }
});

it.each(['context-primary', 'known-tick', 'spot-known-words', 'spot-words-first', 'words-first'])(
  '%s is clean inline art', (name) => {
    const svg = read(`src/components/ornaments/art/${name}.svg`);
    expect(svg).toMatch(/^<svg viewBox="[\d .]+"/);
    expect(svg).not.toMatch(/<style|<title|<!--|xmlns=/);
    expect(svg.match(/^<svg[^>]*>/)![0]).not.toMatch(/\s(width|height)="/);
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b(?!\))/i);
    expect(svg).not.toMatch(/--illus-|var\(--[\w-]+\s*,/);
    expect(svg).not.toMatch(/sparkle|star/i);
  },
);

it('hides the glossary illustration from assistive technology', () => {
  expect(renderToStaticMarkup(createElement(EmptyGlossaryIllustration))).toMatch(/^<svg [^>]*aria-hidden="true"/);
});

// Keep selectors and media queries separate so a fallback cannot mask a missing override.
function declarations(path: string) {
  const result = new Map<string, Record<string, string>>();
  postcss.parse(read(path)).walkRules((rule) => {
    const media = rule.parent?.type === 'atrule' ? rule.parent.params : '';
    const scope = media + rule.selector;
    const values = result.get(scope) ?? {};
    rule.walkDecls(/^--/, ({ prop, value }) => { values[prop] = value; });
    result.set(scope, values);
  });
  return result;
}

it('matches kit values for every theme, paper mode and contrast override', () => {
  const kit = declarations('design/phase22/tokens/phase22.next.css');
  const app = declarations('src/styles/tokens.css');
  for (const [scope, values] of kit) expect(app.get(scope), scope).toMatchObject(values);

  // Paper defaults on .app-shell apply to Sepia and Dark before their overrides.
  for (const theme of ['paper', 'sepia', 'dark']) {
    const selector = `.app-shell[data-theme="${theme}"]`;
    const effective = (css: typeof kit) => ({ ...css.get('.app-shell'), ...css.get(selector) });
    expect(effective(app), theme).toMatchObject(effective(kit));
  }
});

it('matches permanent Phase 22 copy in both catalogues', () => {
  const rows = read('design/phase22/copy/strings.md').split('\n')
    .filter((line) => line.startsWith('| `'));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const [, key, en, zh] = row.split('|').map((cell) => cell.trim());
    // The current phase owns the two release strings.
    if (key.endsWith('*(WP11)*')) continue;
    expect(key).toMatch(/^`[\w.]+`$/);
    const id = key.slice(1, -1) as keyof typeof enMessages;
    expect(enMessages[id], id).toBe(en);
    expect(zhCNMessages[id], id).toBe(zh);
  }
  expect(Object.keys(zhCNMessages).sort()).toEqual(Object.keys(enMessages).sort());
  for (const [key, value] of Object.entries(zhCNMessages)) expect(value, key).not.toMatch(/。$/);
});
