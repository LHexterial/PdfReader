// Pictures of the review board, and a list of what is wrong on it.
//   electron43 design/phase34/tools/shots.cjs <out-dir> [scene,scene…]     THEMES=light,sepia,dark LANG_UI=en,zh-CN WIDTH=900 MEDIA=reduce|forced ACT=read|play (a value being read; the motion slowed 4x and caught halfway)
// Serves the repository on this machine only. Checks: page errors, text wider than its box, text under 12px, controls under 32px or without a name,
// contrast of text on its paper, and that dragging a slider keeps the axis, the elements and every other plate.
const { app, BrowserWindow } = require('electron');
const { createServer } = require('node:http');
const { createReadStream, mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
const { join, resolve, extname, sep } = require('node:path');
const { tmpdir } = require('node:os');
const [out, only] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const { THEMES = 'light,sepia,dark', LANG_UI = 'en,zh-CN', WIDTH = '900', MEDIA = '', ACT = '' } = process.env;
app.setPath('userData', mkdtempSync(join(tmpdir(), 'plates-')));
app.disableHardwareAcceleration();
const root = resolve(__dirname, '../../..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const file = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  createReadStream(file).on('error', () => res.writeHead(404).end()).once('open', () => res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })).pipe(res);
});
async function look() {
  const bad = [], c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const lum = v => v.slice(0, 3).map(n => (n /= 255) <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((s, n, i) => s + n * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const ground = el => { for (let e = el; e; e = e.parentElement) { const v = rgb(getComputedStyle(e).backgroundColor); if (v[3] === 255) return v; } return [255, 255, 255, 255]; };
  for (const el of document.querySelectorAll('.plate *')) {
    if (el.closest('.visually-hidden, defs, [data-idle]') || !el.checkVisibility()) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()), s = getComputedStyle(el), svg = el instanceof SVGElement, name = (el.className.baseVal ?? el.className) + ' ' + el.textContent.trim().slice(0, 30);
    if (own && !['STYLE', 'TITLE'].includes(el.tagName.toUpperCase())) {
      const r = ratio(rgb(svg ? s.fill : s.color), ground(el)), px = parseFloat(s.fontSize) * (svg ? el.getScreenCTM().a : 1);
      if (r < 4.5) bad.push(`contrast ${r.toFixed(2)}: ${name}`);
      if (px < 11.8) bad.push(`text ${px.toFixed(1)}px: ${name}`);
      if (!svg && el.scrollWidth > el.clientWidth + 1 && s.overflowX === 'visible' && s.display !== 'inline') bad.push('too wide: ' + name);
      if (svg && !el.closest('pattern')) { const b = el.getBoundingClientRect(), p = el.closest('svg').getBoundingClientRect(); if (b.left < p.left - 2 || b.right > p.right + 2) bad.push('off the paper: ' + name); }
    }
    if (el.matches('button, input:not(.plate-probe)')) { const b = el.getBoundingClientRect(); if (Math.min(b.width, b.height) < 31.5 && !el.matches('.page-cite')) bad.push(`small control ${b.width | 0}×${b.height | 0}: ${name}`); if (!el.textContent.trim() && !el.ariaLabel && !el.labels?.length) bad.push('no name: ' + name); }
    if (el.matches('.plate-line, .plate-bar, .plate-dot')) { const r = ratio(rgb(el.matches('.plate-bar') ? s.stroke : el.matches('[data-on-line]') ? s.fill : s.stroke), ground(el)); if (r < 3) bad.push(`mark contrast ${r.toFixed(2)}: ${name}`); }
  }
  for (const svg of document.querySelectorAll('.plate-art')) {
    const t = [...svg.querySelectorAll('text')].map(e => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width);
    t.forEach(([e, a], i) => t.slice(i + 1).forEach(([f, b]) => { if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 3 && b.top < a.bottom - 3) bad.push(`overlap: “${e.textContent}” “${f.textContent}”`); }));
  }
  const p = document.querySelector('#function .plate');
  if (p) {
    const line = p.querySelector('[data-part="treated"] .plate-line'), before = line.getAttribute('d'), axis = p.querySelector('.plate-art text').textContent, input = p.querySelector('[data-param="n"]'), height = p.offsetHeight;
    input.value = 50; input.dispatchEvent(new Event('input'));
    if (line.getAttribute('d') === before || !line.isConnected) bad.push('slider: the line did not move in place');
    if (p.querySelector('.plate-art text').textContent !== axis) bad.push('slider: the axis moved');
    if (p.querySelector('[data-tool="reset"]').hasAttribute('data-idle')) bad.push('slider: reset is not offered');
    const probe = p.querySelector('.plate-probe'); probe.value = 120; probe.dispatchEvent(new Event('input'));
    if (!/^.+ [\d−.]+: .+ · /.test(probe.getAttribute('aria-valuetext'))) bad.push('reading: ' + probe.getAttribute('aria-valuetext'));
    if (p.offsetHeight !== height) bad.push('reading: the plate changed height');
    probe.dispatchEvent(new Event('blur'));
    p.querySelector('[data-tool="reset"]').click(); await new Promise(done => setTimeout(done, 500));
    if (line.getAttribute('d') !== before) bad.push('reset: not back where it was');
  }
  return [...new Set(bad)];
}
const later = ms => new Promise(done => setTimeout(done, ms));
setTimeout(() => { console.log('Took over 45 s. Stopped.'); app.exit(2); }, 45_000);
app.whenReady().then(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  mkdirSync(out, { recursive: true });
  let failed = false, errors = [];
  // One window for every round: a second offscreen window never paints here.
  const win = new BrowserWindow({ width: +WIDTH + 56, height: 1000, show: false, useContentSize: true, webPreferences: { offscreen: true } }), dbg = win.webContents.debugger;
  win.webContents.on('console-message', e => { if (e.level === 'error') errors.push(e.message); });
  dbg.attach();
  for (const lang of LANG_UI.split(',')) for (const theme of THEMES.split(',')) {
    errors = [];
    await win.loadURL(`http://127.0.0.1:${server.address().port}/design/phase34/mockups/index.html?theme=${theme}&locale=${lang}`);
    if (MEDIA) await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [MEDIA === 'forced' ? { name: 'forced-colors', value: 'active' } : { name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (let i = 0; i < 200 && !await win.webContents.executeJavaScript('"ready" in document.documentElement.dataset'); i++) await later(50);
    await dbg.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
    await later(600);
    const bad = [...errors, ...MEDIA === 'forced' ? [] : await win.webContents.executeJavaScript(`(${look})()`)];
    console.log(`${lang} ${theme}: ${bad.length ? '\n  ' + bad.join('\n  ') : 'ok'}`); failed ||= bad.length > 0;
    const boxes = await win.webContents.executeJavaScript('(document.querySelector(".board-head").style.position="static",scrollTo(0,0),[...document.querySelectorAll(".scene")].map(s=>{const b=s.querySelector(".frames").getBoundingClientRect();return[s.id,b.x,b.y+scrollY,b.width,b.height]}))');
    if (ACT === 'read') await win.webContents.executeJavaScript('document.querySelectorAll(".plate-probe").forEach(e=>{e.value=Math.round(e.max*.62);e.dispatchEvent(new Event("input"))})');
    for (const [id, x, y, width, height] of boxes) {
      if (only && !only.split(',').includes(id)) continue;
      if (ACT === 'play') { await win.webContents.executeJavaScript(`document.documentElement.dataset.slow='';document.querySelector('#${id} .scene-actions button')?.click()`); await later(1300); }
      const { data } = await dbg.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x, y, width, height, scale: 1 } });
      writeFileSync(join(out, [id, theme, lang, MEDIA, ACT].filter(Boolean).join('--') + '.png'), Buffer.from(data, 'base64'));
    }
  }
  app.exit(failed ? 1 : 0);
});
app.on('window-all-closed', () => {});
