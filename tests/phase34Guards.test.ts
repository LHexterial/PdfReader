import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseSync } from 'rolldown/utils';
import { expect, it } from 'vitest';

const dirs = ['src/core/plates', 'src/components/plates'];
const read = (file: string) => readFileSync(file, 'utf8');

it('keeps plate sources away from executable code, HTML sinks, network and d3', () => {
  for (const dir of dirs) if (existsSync(dir)) {
    for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(n => /\.[jt]sx?$/.test(n))) {
      expect(read(join(dir, name)), name).not.toMatch(/\b(?:(?:eval|Function|fetch)\s*\(|innerHTML|dangerouslySetInnerHTML\b)|['"]d3(?:-|['"/])/);
    }
  }
  const pkg = JSON.parse(read('package.json'));
  expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(k => /^d3(?:-|$)/.test(k))).toEqual([]);
});

it('requires a lazy boundary on every path from startup to plates', () => {
  const seen = new Set<string>();
  function visit(file: string, chain: string[]) {
    if (seen.has(file)) return;
    seen.add(file);
    const path = [...chain, file];
    expect(dirs.some(dir => file.startsWith(dir + '/')), path.join(' → ')).toBe(false);
    for (const stmt of parseSync(file, read(file)).program.body) {
      if (stmt.type === 'ImportDeclaration') {
        if (stmt.importKind === 'type' || (stmt.specifiers.length && stmt.specifiers.every(s =>
          s.type === 'ImportSpecifier' && s.importKind === 'type'))) continue;
      } else if ((stmt.type !== 'ExportNamedDeclaration' && stmt.type !== 'ExportAllDeclaration') ||
        stmt.exportKind === 'type' || !stmt.source) continue;
      const spec = stmt.source!.value;
      if (!spec.startsWith('.')) continue;
      const base = join(dirname(file), spec).replace(/\.[jt]sx?$/, '');
      const next = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map(ext => base + ext).find(existsSync);
      if (next) visit(next, path);
    }
  }
  visit('src/main.tsx', []);
  expect(seen.has('src/App.tsx')).toBe(true);
});
