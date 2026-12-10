import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'postcss';
import { describe, expect, it } from 'vitest';

/** Every stylesheet except the two token files, which are the only places literal scales may live. */
function componentStylesheets() {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith('.css') && !/styles\/(tokens|motion)\.css$/.test(path)) files.push(path);
    }
  };
  walk('src');
  return files;
}

function declarations(property: RegExp) {
  const found: Array<{ where: string; value: string }> = [];
  for (const file of componentStylesheets()) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      const match = line.match(property);
      if (match) found.push({ where: `${file.replace(/^src\//, '')}:${index + 1}`, value: match[1].trim() });
    });
  }
  return found;
}

describe('Phase 16 tokens', () => {
  const tokens = readFileSync('src/styles/tokens.css', 'utf8');

  it('defines the radius, spacing and type scales once', () => {
    for (const [name, value] of [['xs', '4px'], ['sm', '8px'], ['md', '12px'], ['lg', '16px'], ['xl', '24px'], ['full', '999px']]) {
      expect(tokens).toMatch(new RegExp(`--radius-${name}:\\s*${value};`));
    }
    for (const step of ['xs', 'sm', 'md', 'lg', 'xl', '2xl', 'display']) {
      expect(tokens).toMatch(new RegExp(`--text-${step}:\\s*\\d+px;\\s*--leading-${step}:\\s*\\d+px;`));
    }
    expect(tokens).toMatch(/--rail-width:\s*52px;/);
    expect(tokens).toMatch(/--weight-sans-strong:\s*560;/);
  });

  it('uses radius tokens for every pixel radius outside the token files', () => {
    const literal: string[] = [];
    for (const file of [...componentStylesheets(), 'src/styles/motion.css']) {
      parse(readFileSync(file, 'utf8'), { from: file }).walkDecls(/^border(?:-[\w-]+)?-radius$/i, ({ value, source }) => {
        if (/\dpx\b/i.test(value)) literal.push(`${file}:${source?.start?.line} ${value}`);
      });
    }
    expect(literal).toEqual([]);
  });

  it('uses type tokens for every pixel font size outside the token files', () => {
    const sizes = declarations(/font-size:\s*([^;]+);/).filter(({ value }) => /\d+px/.test(value));
    const shorthands = declarations(/\bfont:\s*([^;]+);/).filter(({ value }) => /\d+px/.test(value.replace(/var\([^)]*\)/g, '')));
    expect([...sizes, ...shorthands]).toEqual([]);
  });

  it('caps interface weights at the 560 sans token', () => {
    const heavy = declarations(/font-weight:\s*(\d+)/).filter(({ value }) => Number(value) > 560);
    expect(heavy).toEqual([]);
  });

  it('keeps theme colors in the manifest, html and app shell in step', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as Record<string, unknown>;
    const html = readFileSync('index.html', 'utf8');
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(manifest.theme_color).toBe('#f6f4ee');
    expect(manifest.background_color).toBe('#f6f4ee');
    expect(html).toContain('<meta name="theme-color" content="#f6f4ee"');
    expect(app).toContain("light: '#f6f4ee'");
    expect(tokens).toMatch(/--warm-10:\s*#f6f4ee;/i);
    expect(tokens).toMatch(/--desk:\s*var\(--warm-10\);/);
  });
});
