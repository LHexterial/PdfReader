#!/usr/bin/env node
/*
 * Phase 28 · copies the kit's three spot drawings into src/components/ornaments/art/, ready to inline with
 * <Ornament svg={…} still />. Same cleaning as design/phase18/tools/export-to-app.mjs (which is read-only for this
 * phase and copies only its own list): drops <style>, <title>, comments, xmlns, width / height and var() fallbacks,
 * and refuses any hex colour.
 *
 *   node design/phase28/tools/export-art.mjs            write the files (WP8, WP9 and WP11 each run it for their spot)
 *   node design/phase28/tools/export-art.mjs --check    exit 1 if a written file differs from the kit (WP13)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const kit = join(root, 'design/phase28/assets');
const out = join(root, 'src/components/ornaments/art');
const check = process.argv.includes('--check');
const only = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));

/** [kit path under assets/, name in the app, owning work order] */
const ART = [
  ['artwork/empty-second-pass.svg', 'empty-second-pass', 'WP9'],
  ['artwork/spot-lookup-history.svg', 'spot-lookup-history', 'WP11'],
  ['artwork/spot-color-meanings.svg', 'spot-color-meanings', 'WP8'],
];

const dropFallbacks = (text) => text.replace(/var\((--[\w-]+)\s*,\s*(?:[^()]|\([^()]*\))*\)/g, 'var($1)');
const clean = (svg) => dropFallbacks(svg)
  .replace(/<style>[\s\S]*?<\/style>/g, '')
  .replace(/<title>[\s\S]*?<\/title>/g, '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<svg\b([^>]*)>/, (_, attributes) => `<svg${attributes.replace(/\s+xmlns="[^"]*"/, '').replace(/\s+(width|height)="[^"]*"/g, '')}>`)
  .split('\n').map((line) => line.trimEnd()).filter((line) => line.trim()).join('\n') + '\n';

let differs = 0;
mkdirSync(out, { recursive: true });
for (const [source, name, owner] of ART) {
  if (only.length && !only.includes(name)) continue;
  const svg = clean(readFileSync(join(kit, source), 'utf8'));
  if (/#[0-9a-f]{3,8}\b/i.test(svg.replace(/url\(#[^)]*\)|href="#[^"]*"/g, ''))) throw new Error(`${source} still has a hex colour`);
  const target = join(out, `${name}.svg`);
  if (check) {
    const same = existsSync(target) && readFileSync(target, 'utf8') === svg;
    if (!same) { differs += 1; console.error(`${name}.svg (${owner}) ${existsSync(target) ? 'differs from the kit' : 'is missing'}`); }
  } else {
    writeFileSync(target, svg);
    console.log(`wrote src/components/ornaments/art/${name}.svg (${owner})`);
  }
}
if (check) { console.log(differs ? `${differs} drawing(s) out of step` : 'All Phase 28 drawings match the kit'); process.exit(differs ? 1 : 0); }
