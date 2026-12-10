#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs } from 'node:util';

const themes = { light: 'Paper', sepia: 'Sepia', dark: 'Dark' };
const states = {
  welcome: 'Welcome desk',
  'reader-default': 'Reader · default panels',
  'more-menu': 'More menu',
  palette: 'Command palette',
  'settings-general': 'Settings › General',
  'settings-reading': 'Settings › Reading',
  'inspector-notes-empty': 'Inspector › Notes empty',
  'focus-mode': 'Focus mode',
};
const viewports = [[1440, 900], [1280, 800]];
const dateFolder = /^\d{4}-\d{2}-\d{2}$/;

export function buildSnapshotMatrix() {
  function entry(state, theme, [width, height], locale = 'en', motion = 'system') {
    const id = [state, `${width}x${height}`, theme, locale, motion].join('--');
    return { id, file: `${id}.png`, state, theme, width, height, locale, motion };
  }
  return [
    ...Object.keys(states).flatMap((state) => viewports.flatMap((viewport) =>
      Object.keys(themes).map((theme) => entry(state, theme, viewport)))),
    ...viewports.map((viewport) => entry('reader-default', 'light', viewport, 'zh-CN')),
    ...viewports.map((viewport) => entry('reader-default', 'light', viewport, 'en', 'reduced')),
  ];
}

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

const viewportOf = ({ width, height }) => `${width}×${height}`;
const groupBy = (entries, key) => Map.groupBy(entries, key);
const urlPath = (path) => path.split('/').map(encodeURIComponent).join('/');

export function renderReviewHtml(entries, { title = 'Phase 19 · Visual snapshots', previous } = {}) {
  const html = escapeHtml;
  const previousFiles = new Set(previous?.files);
  const options = (values, label) => [...new Set(values)].map((value) =>
    `<option value="${html(value)}">${html(label(value))}</option>`).join('');
  const image = (label, url, description, { width, height }) => `<figure>
    <figcaption>${html(label)}</figcaption>
    ${url ? `<a href="${html(url)}"><img src="${html(url)}" alt="${html(description)}" width="${html(width)}" height="${html(height)}" loading="lazy"></a>`
      : '<p class="missing">No matching image in previous set.</p>'}
  </figure>`;
  const card = (entry) => {
    const { file, theme, state, locale, motion } = entry;
    const name = [themes[theme] ?? theme, locale, motion === 'reduced' && 'Reduced motion'].filter(Boolean).join(' · ');
    const description = `${states[state] ?? state} · ${viewportOf(entry)} · ${name}`;
    const fileUrl = encodeURIComponent(file);
    return `<article data-snapshot data-state="${html(state)}" data-viewport="${html(viewportOf(entry))}" data-theme="${html(theme)}">
    <h4>${html(name)}</h4><div class="images">
    ${previous ? image(`Previous · ${previous.label}`,
      previousFiles.has(file) ? `./${urlPath(previous.path)}/${fileUrl}` : null, `Previous · ${description}`, entry) : ''}
    ${image('Current', `./${fileUrl}`, `Current · ${description}`, entry)}
    </div></article>`;
  };
  const groups = [...groupBy(entries, ({ state }) => state)].map(([state, shots]) => `<section data-state-group>
    <h2>${html(states[state] ?? state)}</h2>
    ${[...groupBy(shots, viewportOf)].map(([viewport, sizedShots]) => `<section data-viewport-group>
      <h3>${html(viewport)}</h3><div class="cards ${previous ? 'comparison' : ''}">${sizedShots.map(card).join('')}</div>
    </section>`).join('')}
  </section>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title>
<style>
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
[hidden] { display: none !important; }
body { margin: 0 auto; max-width: 90rem; padding: 1.5rem; }
h1, h2, h3, h4 { line-height: 1.2; }
h1, h2 { font-family: Georgia, serif; font-weight: 500; }
h3, h4 { font-size: 1rem; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1.25rem; margin-block: 1.5rem; }
select { margin-inline-start: .4rem; font: inherit; }
[data-state-group] { border-top: 1px solid GrayText; padding-block: .5rem 1.5rem; }
.cards, .images { display: grid; gap: 1rem; }
.cards:not(.comparison) { grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr)); }
.comparison .images { grid-template-columns: repeat(2, minmax(0, 1fr)); }
article { border: 1px solid GrayText; border-radius: .5rem; padding: .75rem; min-width: 0; }
h4 { margin: 0 0 .5rem; }
figure { margin: 0; min-width: 0; }
figcaption { font-size: .875rem; margin-bottom: .4rem; }
img { display: block; width: 100%; height: auto; background: Canvas; }
.missing { color: GrayText; }
</style>
</head>
<body>
<header>
<h1>${html(title)}</h1>
${previous ? `<p>Comparing with ${html(previous.label)}. Open either image for its full resolution.</p>`
    : '<p>First snapshot set. Open an image for its full resolution.</p>'}
<div class="filters">
<label>State <select data-filter="state"><option value="">All states</option>${options(entries.map((e) => e.state), (v) => states[v] ?? v)}</select></label>
<label>Viewport <select data-filter="viewport"><option value="">All viewports</option>${options(entries.map(viewportOf), (v) => v)}</select></label>
<label>Theme <select data-filter="theme"><option value="">All themes</option>${options(entries.map((e) => e.theme), (v) => themes[v] ?? v)}</select></label>
<output id="count" aria-live="polite">${entries.length} snapshots</output>
</div>
</header>
<main>${groups}</main>
<script>
const filters = [...document.querySelectorAll('[data-filter]')];
const snapshots = [...document.querySelectorAll('[data-snapshot]')];
const groups = [...document.querySelectorAll('[data-viewport-group], [data-state-group]')];
function update() {
  let shown = 0;
  for (const card of snapshots) {
    card.hidden = !filters.every((filter) => !filter.value || card.dataset[filter.dataset.filter] === filter.value);
    if (!card.hidden) shown++;
  }
  for (const group of groups) group.hidden = !group.querySelector('[data-snapshot]:not([hidden])');
  document.getElementById('count').textContent = shown + (shown === 1 ? ' snapshot' : ' snapshots');
}
for (const filter of filters) filter.addEventListener('change', update);
update();
</script>
</body>
</html>
`;
}

// WebSocket events and command replies share one connection. Match replies by id.
export function createBidiClient(socket, timeout = 20_000) {
  let id = 0;
  let closed = false;
  const pending = new Map();
  function finish(id, error, value) {
    const command = pending.get(id);
    if (!command) return;
    pending.delete(id);
    clearTimeout(command.timer);
    if (error) command.reject(error);
    else command.resolve(value);
  }
  function disconnect(error) {
    closed = true;
    for (const id of pending.keys()) {
      finish(id, new Error(`${pending.get(id).method}: ${error.message}`));
    }
  }
  socket.addEventListener('message', ({ data }) => {
    let reply;
    try {
      reply = JSON.parse(data);
    } catch {
      disconnect(new Error('Invalid WebDriver BiDi message'));
      return;
    }
    const command = pending.get(reply?.id);
    if (!command) return;
    if (reply.type === 'success') finish(reply.id, null, reply.result);
    else finish(reply.id, new Error(`${command.method}: ${reply.error ?? 'unexpected reply'}: ${reply.message ?? ''}`));
  });
  socket.addEventListener('close', () => disconnect(new Error('WebDriver BiDi socket closed')));
  socket.addEventListener('error', () => disconnect(new Error('WebDriver BiDi socket failed')));
  return {
    send(method, params = {}) {
      if (closed) return Promise.reject(new Error(`${method}: WebDriver BiDi socket closed`));
      const commandId = ++id;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(commandId, new Error(`${method}: timed out`)), timeout);
        pending.set(commandId, { method, resolve, reject, timer });
        try {
          socket.send(JSON.stringify({ id: commandId, method, params }));
        } catch (error) {
          finish(commandId, error);
        }
      });
    },
  };
}

export async function evaluate(bidi, context, expression) {
  const response = await bidi.send('script.evaluate', {
    target: { context }, expression, awaitPromise: true, resultOwnership: 'none',
  });
  if (response.type === 'exception') throw new Error(`Page script: ${response.exceptionDetails.text}`);
  return response.result.value;
}

const mimeTypes = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.json': 'application/json',
};

async function serveDist(dist) {
  if (!statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('dist/index.html is missing. Run npm run build or pass --url.');
  }
  const server = createServer((request, response) => {
    let file;
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      file = resolve(dist, `.${pathname === '/' ? '/index.html' : pathname}`);
      const info = file.startsWith(resolve(dist) + sep) && statSync(file, { throwIfNoEntry: false });
      if (!info?.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': mimeTypes[extname(file)] ?? 'application/octet-stream',
        'Content-Length': info.size,
      });
    } catch {
      response.writeHead(400).end();
      return;
    }
    const stream = createReadStream(file);
    stream.on('error', () => response.destroy());
    response.on('close', () => stream.destroy());
    stream.pipe(response);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  }).catch((error) => {
    throw new Error(`Unable to bind the dist server on 127.0.0.1: ${error.code ?? ''} ${error.message}`, { cause: error });
  });
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

function firefoxEndpoint(child) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => finish(new Error(`Firefox BiDi did not start. ${output.trim()}`)), 15_000);
    const read = (chunk) => {
      output = (output + chunk).slice(-4000);
      const match = output.match(/WebDriver BiDi listening on (ws:\/\/127\.0\.0\.1:\d+)\s/);
      if (match) finish(null, `${match[1]}/session`);
    };
    const exit = (code, signal) => finish(new Error(`Firefox exited (${code ?? signal}). ${output.trim()}`));
    function finish(error, url) {
      clearTimeout(timer);
      child.off('exit', exit);
      child.stdout.off('data', read);
      child.stderr.off('data', read);
      if (error) reject(error);
      else resolve(url);
    }
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('error', finish);
    child.once('exit', exit);
  });
}

function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('Timed out connecting to the Firefox BiDi WebSocket'));
    }, 5_000);
    socket.addEventListener('open', () => {
      clearTimeout(timer);
      resolve(socket);
    }, { once: true });
    socket.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('Could not connect to the Firefox BiDi WebSocket'));
    }, { once: true });
  });
}

async function stopFirefox(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => {
    const force = setTimeout(() => child.kill('SIGKILL'), 3_000);
    child.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
    child.kill();
  });
}

function capturePage(bidi, context) {
  const run = (fn, ...args) => evaluate(bidi, context, `(${fn})(${args.map((value) => JSON.stringify(value)).join(',')})`);
  async function until(check, ...args) {
    const expires = Date.now() + 15_000;
    do {
      const result = await run(check, ...args);
      if (result) return;
      await delay(80);
    } while (Date.now() < expires);
    throw new Error(`Timed out waiting for ${args.filter(Boolean).join(' ')}`);
  }
  return {
    run,
    until,
    visible: (selector) => until((selector) =>
      [...document.querySelectorAll(selector)].some((element) => element.getClientRects().length > 0), selector),
    click: (selector, label) => until((selector, label) => {
      const button = [...document.querySelectorAll(selector)].find((element) =>
        element.getClientRects().length && !element.disabled
        && (!label || element.getAttribute('aria-label') === label || element.textContent.trim() === label));
      if (!button) return false;
      button.click();
      return true;
    }, selector, label),
    settle: () => run(async () => {
      await document.fonts.ready;
      const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await nextPaint();
      const finite = document.getAnimations().filter((animation) =>
        animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.race([Promise.allSettled(finite.map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, 1200))]);
      await nextPaint();
      return true;
    }),
  };
}

const paintedPage = '.pdf-page[data-page-number="1"] .pdf-canvas-stage[data-painted="true"]';
const moreTrigger = '.more-menu .popover-trigger';
const moreCommand = '.more-menu-panel button';

/** The reader states open the test fixture (a four-page essay with an outline) through the app's own file input. */
let fixturePdf;
async function fixtureBase64() {
  fixturePdf ??= import('../../../tests/fixtures/samplePdf.ts')
    .then(async ({ createSamplePdf, SAMPLE_TITLE }) => ({
      name: `${SAMPLE_TITLE}.pdf`, data: Buffer.from(await createSamplePdf()).toString('base64'),
    }));
  return fixturePdf;
}

async function capture(bidi, url, entry) {
  const { userContext } = await bidi.send('browser.createUserContext');
  try {
    const { context } = await bidi.send('browsingContext.create', { type: 'tab', userContext });
    const page = capturePage(bidi, context);
    await bidi.send('browsingContext.setViewport', {
      context, viewport: { width: entry.width, height: entry.height }, devicePixelRatio: 1,
    });
    await bidi.send('browsingContext.navigate', { context, url, wait: 'complete' });
    await page.visible('.welcome-scroll .first-steps-card');
    await page.visible('html[lang="en"] .app-shell');
    if (entry.theme !== 'light') {
      await page.click('.theme-menu .popover-trigger');
      await page.click(`.theme-menu-panel button:has(.theme-swatch.${entry.theme})`);
      // Close the menu again, or it stays open over every later state.
      await page.click('.theme-menu .popover-trigger');
      await page.until(() => ![...document.querySelectorAll('.theme-menu-panel')].some((panel) => panel.getClientRects().length));
    }
    await page.visible(`.app-shell[data-theme="${entry.theme}"]`);

    async function openSettings(category) {
      await page.click(moreTrigger);
      await page.click(moreCommand, 'Settings');
      if (category !== 'general') await page.click(`#settings-nav-${category}`);
      await page.visible(`#reader-settings[open] [data-pane="${category}"]`);
    }

    if (entry.locale === 'zh-CN' || entry.motion === 'reduced') {
      await openSettings('general');
      const buttons = '#reader-settings[open] .locale-segments button';
      if (entry.locale === 'zh-CN') await page.click(buttons, '中文');
      if (entry.motion === 'reduced') await page.click(buttons, 'Reduced');
      await page.click('#reader-settings[open] .settings-close');
      const motion = entry.motion === 'reduced' ? '[data-motion="reduced"]' : '';
      await page.visible(`html[lang="${entry.locale}"]${motion} .app-shell:not(:has(dialog[open]))`);
    }

    if (entry.state === 'welcome') {
      await page.visible('.first-steps-art :is(svg, kbd)');
    } else {
      const { name, data } = await fixtureBase64();
      await page.run((name, data) => {
        const input = document.querySelector('input[type="file"][accept*="pdf"]');
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name, { type: 'application/pdf' }));
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, name, data);
      await page.visible(paintedPage);
      await page.visible('#navigation-sidebar:not([hidden])');
      await page.visible('#reader-inspector:not([hidden])');
      switch (entry.state) {
        case 'reader-default':
          await page.visible('.translate-resting');
          await page.visible('.details-toggle[aria-expanded="false"]');
          break;
        case 'more-menu':
          await page.click(moreTrigger);
          await page.visible('.more-menu-panel .menu-fit-row');
          break;
        case 'palette':
          await page.click(moreTrigger);
          await page.click(moreCommand, 'Command palette');
          await page.visible('.command-palette[open] [role="option"]');
          break;
        case 'settings-general':
        case 'settings-reading':
          await openSettings(entry.state === 'settings-reading' ? 'reading' : 'general');
          break;
        case 'inspector-notes-empty':
          await page.click('#inspector-tab-annotations');
          await page.visible('#inspector-panel .illustrated-empty');
          break;
        case 'focus-mode':
          await bidi.send('input.performActions', { context, actions: [{
            id: 'keyboard', type: 'key', actions: [
              { type: 'keyDown', value: '\uE008' }, { type: 'keyDown', value: 'F' },
              { type: 'keyUp', value: 'F' }, { type: 'keyUp', value: '\uE008' },
            ],
          }] });
          await page.visible('.app-shell[data-focus-mode="true"]');
          break;
        default:
          throw new Error(`Unknown snapshot state: ${entry.state}`);
      }
    }

    await page.settle();
    const { data } = await bidi.send('browsingContext.captureScreenshot', { context, origin: 'viewport' });
    const png = Buffer.from(data, 'base64');
    if (png.length < 24 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a'
      || png.readUInt32BE(16) !== entry.width || png.readUInt32BE(20) !== entry.height) {
      throw new Error(`Expected a ${entry.width}×${entry.height} PNG`);
    }
    return png;
  } finally {
    await bidi.send('browser.removeUserContext', { userContext });
  }
}

async function previousSet(out, explicit, date) {
  const dir = explicit ? resolve(explicit) : await (async () => {
    const parent = dirname(out);
    const children = await readdir(parent, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const name of children.filter((child) => child.isDirectory() && dateFolder.test(child.name) && child.name < date)
      .map((child) => child.name).sort().reverse()) {
      if ((await readdir(join(parent, name))).some((file) => file.endsWith('.png'))) return join(parent, name);
    }
  })();
  if (!dir) return undefined;
  if (dir === out) throw new Error('--prev must differ from the output directory');
  return { label: basename(dir), path: relative(out, dir).split(sep).join('/'), files: await readdir(dir) };
}

function localDate() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

export async function runVisualSnapshots(args) {
  const { values } = parseArgs({ args, options: {
    'dry-run': { type: 'boolean' }, out: { type: 'string' }, prev: { type: 'string' },
    url: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node design/phase19/tools/visual-snapshots.mjs [--dry-run] [--out <dir>] [--prev <dir>] [--url <url>]');
    return;
  }
  const entries = buildSnapshotMatrix();
  if (values['dry-run']) {
    console.log(JSON.stringify(entries, null, 2));
    return;
  }
  if (typeof WebSocket !== 'function') throw new Error('This script requires Node 22+ with built-in WebSocket.');
  const date = localDate();
  const snapshotRoot = fileURLToPath(new URL('../snapshots/', import.meta.url));
  const out = resolve(values.out ?? join(snapshotRoot, date));
  const previous = await previousSet(out, values.prev, dateFolder.test(basename(out)) ? basename(out) : date);
  const suppliedUrl = values.url === undefined ? undefined : new URL(values.url);
  if (suppliedUrl && !['http:', 'https:'].includes(suppliedUrl.protocol)) {
    throw new Error('--url must use http: or https:');
  }
  const dist = fileURLToPath(new URL('../../../dist/', import.meta.url));
  const server = suppliedUrl ? undefined : await serveDist(dist);
  let profile;
  let child;
  let socket;
  try {
    profile = await mkdtemp(join(tmpdir(), 'lexipdf-bidi-'));
    // Make the system locale and motion defaults independent of the capture machine.
    await writeFile(join(profile, 'user.js'), 'user_pref("intl.accept_languages", "en-US,en");\nuser_pref("ui.prefersReducedMotion", 0);\n');
    child = spawn(process.env.FIREFOX ?? 'firefox', ['--headless', '--no-remote', '--remote-debugging-port=0', '-profile', profile],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    socket = await connect(await firefoxEndpoint(child));
    child.stdout.resume();
    child.stderr.resume();
    const bidi = createBidiClient(socket);
    await bidi.send('session.new', { capabilities: {} });

    const images = [];
    for (const entry of entries) {
      try {
        images.push(await capture(bidi, suppliedUrl?.href ?? server.url, entry));
        console.log(`[${images.length}/${entries.length}] ${entry.file}`);
      } catch (error) {
        throw new Error(`${entry.id}: ${error.message}`, { cause: error });
      }
    }
    await mkdir(out, { recursive: true });
    for (const [index, entry] of entries.entries()) await writeFile(join(out, entry.file), images[index]);
    await writeFile(join(out, 'index.html'), renderReviewHtml(entries, { title: `Phase 19 · ${basename(out)}`, previous }));
    console.log(`Review ${join(out, 'index.html')}`);
  } finally {
    socket?.close();
    server?.close();
    await stopFirefox(child);
    if (profile) await rm(profile, { recursive: true, force: true });
  }
}

if (import.meta.url.startsWith('file:') && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runVisualSnapshots(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
