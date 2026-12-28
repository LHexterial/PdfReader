// Run from the repository root after npm run build. ELECTRON may point to a local Electron binary.
import { execFileSync } from 'node:child_process';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const shell = new JSDOM(readFileSync('dist/index.html', 'utf8')).window.document;
const paths = new Set([...shell.querySelectorAll('script[src],link[rel~="modulepreload"],link[rel~="preload"]')]
  .map(node => new URL(node.src || node.href, 'https://localhost/').pathname)
  .filter(path => path.endsWith('.js')));
if (paths.size < 2) throw Error('Missing first-load scripts');
const scripts = [...paths].map(path => ({ path, bytes: statSync(join('dist', path)).size }));
const firstLoad = scripts.filter(({ path }) => !/\/(en|message)-[\w-]{8}\.js$/.test(path))
  .reduce((sum, file) => sum + file.bytes, 0);
// Count actual top-level memoized view executions only in this disposable build.
const countBlocks = {
  name: 'count-answer-blocks', enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/translation/StudyResult.tsx')) return;
    const marker = 'return renderBlock(block);';
    if (!source.includes(marker)) throw Error('Update the AnswerBlock probe');
    return source.replace(marker, 'window.renderedBlocks++; ' + marker);
  },
};
const temp = mkdtempSync(join(tmpdir(), 'lexi-wp1-'));
try {
  const outDir = join(temp, 'bundle');
  await build({ configFile: false, base: './', publicDir: false, logLevel: 'error', plugins: [countBlocks, react()],
    build: { outDir, cssCodeSplit: false, rollupOptions: { input: resolve('design/phase32/tools/baseline.jsx'),
      output: { entryFileNames: 'entry.js' } } } });
  const css = readdirSync(join(outDir, 'assets')).find(file => file.endsWith('.css'));
  const html = join(outDir, 'index.html');
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./assets/${css}">
    <div id="root" class="ai-chat" style="width:500px"></div><script type="module" src="./entry.js"></script>`);
  const output = execFileSync(process.env.ELECTRON || 'electron43', ['design/phase32/tools/baseline.cjs'],
    { encoding: 'utf8', timeout: 120000, env: { ...process.env, HOME: temp, XDG_CONFIG_HOME: temp,
      XDG_CACHE_HOME: temp, BENCH_FILE: html } });
  console.log(JSON.stringify({ cpu: cpus()[0].model, firstLoad, scripts, ...JSON.parse(output) }, null, 2));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
