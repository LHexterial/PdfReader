import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = resolve(__dirname, '../src');
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const cssFiles = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, css: withoutComments(readFileSync(join(src, name), 'utf8')) }));
const tokens = withoutComments(readFileSync(join(src, 'styles/tokens.css'), 'utf8'));

const depthTokens = [
  'frame', 'frame-ink-soft', 'frame-grain', 'desk-card', 'desk-top', 'desk-light', 'desk-vignette', 'desk-inner',
  'sheet', 'float', 'float-solid', 'modal', 'well', 'well-on-desk', 'edge-light', 'edge-line', 'engrave-dark',
  'engrave-light', 'elev-1', 'elev-2', 'elev-3', 'elev-4', 'elev-page', 'well-shadow', 'pressed-fill',
  'pressed-shadow', 'pressed-ink', 'pressed-bar', 'glass-filter', 'accent-material', 'accent-edge', 'accent-glow',
  'keycap', 'keycap-edge', 'scroll-shade',
];

type Properties = Record<string, string>;
function properties(css: string): Properties {
  return Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)]
    .map(([, name, value]) => [name, value.trim()]));
}

function block(css: string, selector: RegExp): string {
  const body = css.match(selector)?.[1];
  expect(body, String(selector)).toBeDefined();
  return body!;
}

function mediaRules(query: string): Properties {
  const media = [...tokens.matchAll(/@media\s+([^{}]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
    .find(([, condition]) => condition.trim() === `(${query})`);
  expect(media, query).toBeDefined();
  return properties(block(media![2], /\.app-shell,\s*\.app-shell\[data-theme\]\s*\{([^{}]*)\}/));
}

function resolvedValue(vars: Properties, name: string, seen: string[] = []): string {
  const value = vars[name];
  if (!value || seen.includes(name)) throw new Error(`Missing or circular token ${[...seen, name].join(' → ')}`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, reference: string) => resolvedValue(vars, reference, [...seen, name]));
}

describe('Phase 17 layered desk', () => {
  it('resolves every depth token and inline SVG frame grain in each theme', () => {
    const root = properties(block(tokens, /:root\s*\{([^{}]*)\}/));
    const light = properties(block(tokens, /\.app-shell\s*\{([^{}]*)\}/));
    const sepia = properties(block(tokens, /\.app-shell\[data-theme="sepia"\]\s*\{([^{}]*)\}/));
    const dark = properties(block(tokens, /\.app-shell\[data-theme="dark"\]\s*\{([^{}]*)\}/));
    expect(tokens).not.toMatch(/--desk-grain|\[data-depth=/);
    for (const [theme, overrides] of Object.entries({ light: {}, sepia, dark })) {
      const vars: Properties = { ...root, ...light, ...overrides };
      for (const name of depthTokens) {
        expect(resolvedValue(vars, `--${name}`), `${theme} --${name}`).not.toBe('none');
      }
      const svg = vars['--frame-grain'].match(/^url\("data:image\/svg\+xml,([^"]+)"\)$/)?.[1];
      expect(svg, theme).toBeDefined();
      expect(decodeURIComponent(svg!)).toMatch(/^<svg\b.*<feTurbulence\b.*<\/svg>$/);
      expect(vars['--page-shadow'], theme).toBe('var(--elev-page)');
    }
  });

  it('uses only semantic tokens or none for component box-shadows', () => {
    const offenders = cssFiles.filter(({ name }) => !['styles/tokens.css', 'styles/motion.css'].includes(name))
      .flatMap(({ name, css }) => [...css.matchAll(/(?:^|[;{])\s*(?:-webkit-)?box-shadow\s*:\s*([^;}]+)/g)]
        .filter(([, value]) => !/^(?:none|var\(--[\w-]+\)(?:\s*,\s*var\(--[\w-]+\))*)\s*(?:!important)?$/.test(value))
        .map(([, value]) => `${name}: ${value.trim()}`));
    expect(offenders).toEqual([]);
  });

  it('keeps shadows and backdrop filters out of transitions and keyframes', () => {
    const offenders = cssFiles.flatMap(({ name, css }) => [
      ...[...css.matchAll(/(?:^|[;{])\s*(?:-webkit-)?transition(?:-property)?\s*:\s*([^;}]+)/g)]
        .filter(([, value]) => /\b(?:box-shadow|backdrop-filter|all)\b/.test(value))
        .map(([, value]) => `${name}: transition: ${value.trim()}`),
      ...[...css.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
        .filter(([, , body]) => /\b(?:box-shadow|backdrop-filter)\s*:/.test(body))
        .map(([, keyframe]) => `${name}: @keyframes ${keyframe}`),
    ]);
    expect(offenders).toEqual([]);
  });

  it('applies the accessibility and render-budget fallbacks to each theme', () => {
    const solidGlass = { '--float': 'var(--float-solid)', '--glass-filter': 'none' };
    const flatDesk = {
      '--frame-grain': 'none', '--desk-top': 'var(--desk)', '--desk-light': 'none', '--desk-vignette': 'none',
    };
    expect(mediaRules('prefers-reduced-transparency: reduce')).toMatchObject({
      ...solidGlass, '--toolbar': 'var(--desk)',
    });
    expect(properties(block(tokens, /\.app-shell\[data-reduced-glass="true"\]\s*\{([^{}]*)\}/))).toMatchObject(solidGlass);
    const highContrast = mediaRules('prefers-contrast: more');
    expect(highContrast).toMatchObject({ ...solidGlass, ...flatDesk, '--frame-ink-soft': 'var(--muted)' });
    const boundaries = { ...highContrast, '--strong-line': 'CanvasText' };
    for (const elevation of ['edge-line', 'elev-1', 'elev-2', 'elev-3', 'elev-4', 'elev-page']) {
      expect(resolvedValue(boundaries, `--${elevation}`)).toBe('0 0 0 1px CanvasText');
    }
    for (const well of ['well-shadow', 'pressed-shadow']) {
      expect(resolvedValue(boundaries, `--${well}`)).toBe('inset 0 0 0 1px CanvasText');
    }
    expect(mediaRules('forced-colors: active')).toMatchObject({ ...solidGlass, ...flatDesk });
  });
});
