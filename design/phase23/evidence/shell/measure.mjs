// node measure.mjs <baseUrl> <label> <width> <height> <touch:0|1> <shotDir> [themeIndex 0 Paper | 1 Sepia | 2 Dark]
// Needs playwright-core@1.49.1 and @sparticuz/chromium@131.0.1 installed beside it (not project dependencies).
import { chromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';

const [base, label, w, h, touch, shotDir, themeIndex = '0'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args.filter((a) => a !== '--single-process') });
const context = await browser.newContext({
  viewport: { width: +w, height: +h }, deviceScaleFactor: 2, hasTouch: touch === '1', isMobile: touch === '1',
});
const page = await context.newPage();
const install = () => page.evaluate(() => {
  window.__shifts = [];
  const d = (n) => !n ? 'null' : (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/)[0] : n.nodeName);
  const r = (q) => [q.x, q.y, q.width, q.height].map((v) => Math.round(v)).join(',');
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__shifts.push({
    value: +e.value.toFixed(6), hadRecentInput: e.hadRecentInput, sources: e.sources.map((s) => `${d(s.node)} ${r(s.previousRect)} -> ${r(s.currentRect)}`),
  }))).observe({ type: 'layout-shift', buffered: true });
  window.__end = () => {
    const q = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().x) : null; };
    return { end: q('.top-bar-end'), theme: q('.theme-menu button'), more: q('.more-menu button') };
  };
});
const take = () => page.evaluate(() => window.__shifts.splice(0));
const endPos = () => page.evaluate(() => window.__end());
const isReader = () => page.evaluate(() => Boolean(document.querySelector('.top-bar-center')));
const settle = (ms = 1500) => page.waitForTimeout(ms);
const log = [];
const rec = (step, input, entries, extra) => log.push({ step, input, entries, ...extra });

await page.goto(base);
await page.waitForSelector('.app-shell');
await install();
await settle(1000);
// Pick the reading theme through the real menu, so the preference persists across the reload.
await page.getByRole('button', { name: 'Reading theme' }).click();
await settle(400);
await page.locator('.theme-options button').nth(+themeIndex).click();
await page.keyboard.press('Escape');
await settle(800);
const theme = await page.evaluate(() => document.querySelector('.app-shell').dataset.theme);
await take();
const deskEmpty = await endPos();
await page.evaluate(() => {
  const mk = (title) => {
    const objs = []; const kids = []; let next = 3; const fontId = next++;
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[fontId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    for (let i = 0; i < 3; i++) {
      const pid = next++, cid = next++;
      const s = `BT /F1 24 Tf 72 720 Td (${title} page ${i + 1}) Tj ET`;
      objs[cid] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
      objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${cid} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
      kids.push(`${pid} 0 R`);
    }
    objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count 3 >>`;
    let o = '%PDF-1.4\n'; const offs = [];
    for (let j = 1; j < next; j++) { offs[j] = o.length; o += `${j} 0 obj\n${objs[j]}\nendobj\n`; }
    const x = o.length;
    o += `xref\n0 ${next}\n0000000000 65535 f \n`;
    for (let k = 1; k < next; k++) o += `${String(offs[k]).padStart(10, '0')} 00000 n \n`;
    o += `trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    return new File([o], `${title}.pdf`, { type: 'application/pdf' });
  };
  const dt = new DataTransfer();
  ['Alpha', 'Beta paper', 'Gamma notes'].forEach((t) => dt.items.add(mk(t)));
  const el = document.querySelector('.app-shell');
  for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
});
await settle(4000);
rec('empty desk -> reader (file drop on .app-shell)', 'none', await take(), { endDesk: deskEmpty, endReader: await endPos() });

await page.reload();
await page.waitForSelector('.app-shell');
await install();
await settle(3500);
rec('reload, reader restored', 'none', await take(), { themeAfterReload: await page.evaluate(() => document.querySelector('.app-shell').dataset.theme) });

const tabs = page.locator('.document-tab-trigger');
await take();
for (const n of [1, 2, 0]) { await tabs.nth(n).evaluate((b) => b.click()); await settle(1000); }
rec('document switch x3', 'none (synthetic click)', await take());
for (const n of [1, 2, 0]) { await tabs.nth(n).click(); await settle(1000); }
rec('document switch x3', 'mouse click', await take());

const toggleBy = async (how) => {
  // The wordmark is hidden in the reader below 860px; the tab bar's desk button works at every width.
  const reader = await isReader();
  const wordmarkVisible = await page.locator('.wordmark').isVisible();
  const target = reader && !wordmarkVisible ? page.getByRole('button', { name: 'Reading desk' }) : page.locator('.wordmark');
  if (how === 'mouse click') await target.click();
  else if (how.startsWith('Enter')) { await target.focus(); await page.keyboard.press('Enter'); }
  else await target.evaluate((b) => b.click());
  await settle();
};
const views = {};
for (const how of ['none (synthetic click)', 'mouse click', 'Enter on focused control']) {
  await take();
  const before = await endPos();
  await toggleBy(how);
  const desk = await endPos();
  rec('reader -> desk', how, await take(), { endReader: before, endDesk: desk, nowReader: await isReader() });
  if (shotDir && how === 'mouse click') {
    await page.mouse.move(+w / 2, +h - 40);
    await settle(400);
    views.desk = `${shotDir}/${label}-desk.png`;
    await page.screenshot({ path: views.desk, clip: { x: 0, y: 0, width: +w, height: 110 } });
  }
  await toggleBy(how);
  rec('desk -> reader', how, await take(), { endReader: await endPos(), nowReader: await isReader() });
  if (shotDir && how === 'mouse click') {
    await page.mouse.move(+w / 2, +h - 40);
    await settle(400);
    views.reader = `${shotDir}/${label}-reader.png`;
    await page.screenshot({ path: views.reader, clip: { x: 0, y: 0, width: +w, height: 110 } });
  }
}
// Cold open from the desk's recent list.
await page.locator('.document-tab').nth(2).hover();
await page.locator('.document-tab-close').nth(2).click({ force: true });
await settle(1200);
await toggleBy('mouse click');
await take();
await page.getByRole('button', { name: /Resume Gamma notes/ }).first().click();
await settle(3000);
rec('desk -> reader (recent row, cold open)', 'mouse click', await take(), { nowReader: await isReader() });

console.log(JSON.stringify({ label, theme, viewport: `${w}x${h}`, touch: touch === '1', log, views }, null, 1));
await browser.close();
