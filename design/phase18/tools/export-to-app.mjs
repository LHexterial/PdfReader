#!/usr/bin/env node
/*
 * Phase 18 · copies the kit's art that the app uses into src/components/ornaments/, ready to inline.
 *
 *   node design/phase18/tools/export-to-app.mjs
 *
 * For each SVG it drops what only the standalone files need: the embedded <style> (the app has the same vocabulary
 * in src/styles/motion.css), <title>, comments, xmlns and the fixed width / height (CSS sizes the art), and the
 * fallback after each var() (inline art takes its colours from the container's variables, never from hex), and
 * renames --illus-* to --ornament-*.
 * It also writes the shared and per-consumer motif stylesheets. Rerun after changing the kit.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const kit = join(root, 'design/phase18');
const out = join(root, 'src/components/ornaments');

/** [kit path under assets/, name in the app, optional export options] */
const ART = [
  ['animated/anim-rule-unfurl.svg', 'rule-unfurl'],
  ['animated/anim-leaves-unfurl.svg', 'leaves-unfurl'],
  ['animated/anim-sheet-draw.svg', 'sheet-draw'],
  ['animated/anim-drop-target.svg', 'drop-target'],
  ['animated/anim-check.svg', 'check'],
  ['animated/anim-medallion.svg', 'medallion'],
  ['animated/anim-key-border.svg', 'key-border'],
  ['animated/loop-writing.svg', 'loop-writing'],
  ['animated/loop-sync.svg', 'loop-sync'],
  ['ornaments/corner-bookplate.svg', 'corner-bookplate'],
  ['ornaments/crop-marks.svg', 'crop-marks'],
  ['artwork/spot-vocabulary.svg', 'spot-vocabulary'],
  ['artwork/spot-parallel.svg', 'spot-parallel'],
  ['ornaments/page-mark.svg', 'page-mark'],
  ['animated/anim-desk-hero.svg', 'desk-hero'],
  ['artwork/hero-night-reading.svg', 'hero-night'],
  ['artwork/empty-recents.svg', 'empty-recents'],
  ['artwork/onboard-read.svg', 'onboard-read'],
  ['artwork/onboard-learn.svg', 'onboard-learn'],
  ['artwork/onboard-annotate.svg', 'onboard-annotate'],
  ['artwork/spot-lamp.svg', 'spot-lamp'],
  ['artwork/spot-ruler.svg', 'spot-ruler'],
  ['artwork/spot-autoscroll.svg', 'spot-autoscroll'],
  ['artwork/spot-focus.svg', 'spot-focus'],
  ['animated/anim-ribbon-drop.svg', 'ribbon-drop'],
  ['animated/anim-vine-grow.svg', 'vine-grow'],
  ['animated/anim-seal-press.svg', 'seal-press'],
  ['animated/anim-banner-unfurl.svg', 'banner-unfurl'],
  ['ornaments/quote-mark.svg', 'quote-mark'],
  ['artwork/spot-eye-rest.svg', 'spot-eye-rest'],
  ['artwork/spot-hourglass.svg', 'spot-hourglass'],
  ['animated/anim-finished.svg', 'finished'],
  ['artwork/spot-backup.svg', 'spot-backup'],
  ['artwork/spot-sync.svg', 'spot-sync'],
  ['artwork/spot-local.svg', 'spot-local'],
  ['animated/anim-papers-settle.svg', 'papers-settle'],
  ['animated/anim-search-sweep.svg', 'search-sweep'],
  ['animated/anim-split-open.svg', 'split-open'],
  ['artwork/spot-torn.svg', 'spot-torn'],
  ['ornaments/dinkus.svg', 'dinkus'],
  ['ornaments/pilcrow.svg', 'pilcrow'],
  ['ornaments/margin-bracket.svg', 'margin-bracket', { stretch: true }],
  ['ornaments/spine-label.svg', 'spine-label'],
  ['ornaments/corner-flourish.svg', 'corner-flourish'],
  ['patterns/bookcloth.svg', 'tile-bookcloth', { canvasMask: true }],
  ['patterns/vine-trail.svg', 'tile-vine-trail', { canvasMask: true }],
];

/** The original shared tiles and the tiles loaded only by a single consumer. */
const MOTIFS = ['endpaper-lattice', 'hatch', 'leader-dots', 'laid-paper', 'deckle-edge', 'vine-trail'];
const LAZY_MOTIFS = ['type-lines', 'dot-grid', 'halftone-fade', 'ruled-lines'];

/** var(--name, fallback) → var(--name); the fallback may hold one level of parentheses, as in rgb(…). */
const dropFallbacks = (text) => text.replace(/var\((--[\w-]+)\s*,\s*(?:[^()]|\([^()]*\))*\)/g, 'var($1)');

function clean(svg, { stretch = false, canvasMask = false } = {}) {
  // The app keeps ornament colours apart from the Phase 17 empty-state illustrations (--illus-*), which only lazy
  // chunks may carry; the drawn check and key border are part of the shell.
  const cleaned = dropFallbacks(svg).replace(/--illus-(paper|accent|shadow)\b/g, '--ornament-$1')
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg\b([^>]*)>/, (_, attributes) => {
      const root = attributes.replace(/\s+xmlns="[^"]*"/, '').replace(/\s+(width|height)="[^"]*"/g, '');
      return `<svg${root}${stretch ? ' preserveAspectRatio="none"' : ''}>`;
    })
    .split('\n').map((line) => line.trimEnd()).filter((line) => line.trim()).join('\n') + '\n';
  return canvasMask ? cleaned.replace(/\b(fill|stroke)="#000"/g, '$1="currentColor"') : cleaned;
}

mkdirSync(join(out, 'art'), { recursive: true });
for (const [source, name, options] of ART) {
  const svg = clean(readFileSync(join(kit, 'assets', source), 'utf8'), options);
  if (/#[0-9a-f]{3,8}\b/i.test(svg.replace(/url\(#[^)]*\)|href="#[^"]*"/g, ''))) throw new Error(`${source} still has a hex colour`);
  writeFileSync(join(out, 'art', `${name}.svg`), svg);
}

const tokens = readFileSync(join(kit, 'tokens/motifs.next.css'), 'utf8');
function writeMotifs(file, names) {
  const lines = names.map((name) => {
    const match = tokens.match(new RegExp(`^\\s*(--motif-${name}: url\\("[^"]+"\\);)`, 'm'));
    if (!match) throw new Error(`motifs.next.css has no --motif-${name}`);
    return `  ${match[1]}`;
  });
  writeFileSync(join(out, file), `/*
 * Phase 18 · motif tiles (style guide §9.7). Generated by design/phase18/tools/export-to-app.mjs from the kit;
 * do not edit by hand. Alpha masks: paint a layer with --motif-ink or --motif-ink-strong and cut the tile out of it.
 * Only lazy chunks import this file, so the tiles never weigh on the entry CSS.
 */
:root {
${lines.join('\n')}
}
`);
}

writeMotifs('motifs.css', MOTIFS);
mkdirSync(join(out, 'motifs'), { recursive: true });
for (const name of LAZY_MOTIFS) writeMotifs(`motifs/${name}.css`, [name]);
console.log(`Exported ${ART.length} drawings and ${MOTIFS.length + LAZY_MOTIFS.length} motif tiles to ${out}`);
