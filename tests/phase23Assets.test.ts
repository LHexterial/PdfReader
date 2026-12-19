import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'postcss';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Collections, DeskSearch, KeepOnDevice, NotOnDevice, PinMark, ReadingLog, TextIndex } from '../src/components/icons/library';
import { EmptyCollectionIllustration } from '../src/components/icons/EmptyIllustrations';
import { enMessages, type MessageKey } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

const read = (path: string) => readFileSync(path, 'utf8');
const icons = { PinMark, Collections, KeepOnDevice, NotOnDevice, ReadingLog, DeskSearch, TextIndex };

for (const [name, Icon] of Object.entries(icons)) {
  it(`renders ${name} with currentColor at 16 and 20`, () => {
    for (const size of [16, 20]) {
      const svg = renderToStaticMarkup(createElement(Icon, { size }));
      expect(svg).toMatch(/^<svg\b[^>]*stroke="currentColor"/);
      expect(svg).toContain(`width="${size}"`);
      expect(svg).toContain(`height="${size}"`);
    }
  });
}

it('hides the empty collection drawing from assistive technology', () => {
  expect(renderToStaticMarkup(createElement(EmptyCollectionIllustration))).toMatch(/^<svg\b[^>]*aria-hidden="true"/);
});

it.each(['library-shelf', 'pin-lozenge', 'spot-text-index'])('keeps %s clean for inline use', (name) => {
  const svg = read(`src/components/ornaments/art/${name}.svg`);
  expect(svg).toMatch(/^<svg viewBox="[\d .]+"/);
  expect(svg).not.toMatch(/<style|<title|<!--|xmlns=/);
  expect(svg.match(/^<svg[^>]*>/)![0]).not.toMatch(/\s(width|height)="/);
  expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b(?!\))/i);
  expect(svg).not.toMatch(/--illus-|var\(--[\w-]+\s*,/);
  expect(svg).not.toMatch(/sparkle|star/i);
});

it('keeps crosshatch a black mask imported only by lazy Phase 23 stylesheets', () => {
  const css = read('src/components/ornaments/motifs/crosshatch.css');
  const tile = css.match(/--motif-crosshatch:\s*url\("(data:image\/svg\+xml,[^"]+)"\)/);
  expect(tile).not.toBeNull();
  const svg = decodeURIComponent(tile![1]);
  expect(svg).toMatch(/stroke=['"]#000['"]/);
  expect(svg).not.toMatch(/#(?!000\b)[0-9a-f]{3,8}|sparkle|star/i);

  for (const name of ['tokens', 'app', 'annotations', 'motion']) {
    const entry = `src/styles/${name}.css`;
    parse(read(entry)).walkAtRules('import', ({ params }) => {
      expect(params, entry).not.toMatch(/(?:crosshatch|library|deskSearch)\.css/);
    });
  }

  const library = join('src', 'components', 'library', 'library.css');
  const allowed = [library, join('src', 'components', 'layout', 'deskSearch.css')];
  const importers = new Set<string>();
  for (const file of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !/\.(?:[cm]?[jt]sx?|css)$/.test(file.name)) continue;
    const path = join(file.parentPath, file.name);
    const source = read(path);
    if (!source.includes('crosshatch.css')) continue;
    expect(allowed, path).toContain(path);
    parse(source).walkAtRules('import', ({ params }) => {
      if (params.includes('crosshatch.css')) importers.add(path);
    });
  }
  expect(importers).toContain(library);
});

// Preserve the media query and selector so an override cannot pass in the wrong theme or mode.
function tokenBlocks(path: string) {
  const blocks: Record<string, Record<string, string>> = {};
  parse(read(path)).walkRules((rule) => {
    const media = rule.parent?.type === 'atrule' ? rule.parent.params : '';
    const key = media + rule.selector;
    rule.walkDecls(/^--/, ({ prop, value }) => {
      (blocks[key] ??= {})[prop] = value;
    });
  });
  return blocks;
}

it('matches kit tokens in Paper, Sepia, Dark, high contrast and forced colours', () => {
  const kit = tokenBlocks('design/phase23/tokens/phase23.next.css');
  const app = tokenBlocks('src/styles/tokens.css');
  expect(Object.keys(kit).length).toBeGreaterThanOrEqual(5);
  for (const [key, tokens] of Object.entries(kit)) expect(app[key], key).toMatchObject(tokens);

  // Both themed shells also match the base Paper selector.
  for (const theme of ['sepia', 'dark']) {
    const selector = `.app-shell[data-theme="${theme}"]`;
    expect({ ...app['.app-shell'], ...app[selector] }).toMatchObject({ ...kit['.app-shell'], ...kit[selector] });
  }
});

it('matches permanent Phase 23 copy in both locales', () => {
  // The current phase owns the two release strings.
  const rows = read('design/phase23/copy/strings.md').split('\n')
    .filter((line) => line.startsWith('| `') && !line.includes('*(WP11)*'));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map((cell) => cell.trim());
    expect(cells, row).toHaveLength(3);
    const key = cells[0].replace(/\s*\*\(WP11\)\*$/, '').slice(1, -1) as MessageKey;
    expect(enMessages[key], key).toBe(cells[1]);
    expect(zhCNMessages[key], key).toBe(cells[2]);
  }
});
