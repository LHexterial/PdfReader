// node timing.mjs <baseUrl> <cpuRate>  — click the wordmark both ways, log ms from the pointerdown to each shift.
// Needs playwright-core@1.49.1 and @sparticuz/chromium@131.0.1 installed beside it (not project dependencies).
import { chromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
const [base, rate = '1'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args.filter((a) => a !== '--single-process') });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(base); await page.waitForTimeout(1500);
await page.evaluate(() => {
  window.__s = []; window.__t = 0;
  addEventListener('pointerdown', (e) => { window.__t = e.timeStamp; }, true);
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__s.push({ v: +e.value.toFixed(6), input: e.hadRecentInput, after: Math.round(e.startTime - window.__t), src: e.sources.map((s) => s.node?.className?.split?.(' ')[0]).join(' ') }))).observe({ type: 'layout-shift' });
  const mk = (t) => { let o = '%PDF-1.4\n'; const offs = []; const add = (s) => { offs.push(o.length); o += s; };
    add('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n'); add('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n');
    add('3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\n');
    const x = o.length; o += `xref\n0 4\n0000000000 65535 f \n${offs.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    return new File([o], `${t}.pdf`, { type: 'application/pdf' }); };
  const dt = new DataTransfer(); dt.items.add(mk('Alpha'));
  const el = document.querySelector('.app-shell');
  for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
});
await page.waitForTimeout(4000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +rate });
for (let i = 0; i < 3; i++) for (const dir of ['reader -> desk', 'desk -> reader']) {
  await page.evaluate(() => { window.__s.length = 0; });
  await page.locator('.wordmark').click();
  await page.waitForTimeout(3000);
  console.log(`cpu x${rate} ${dir}:`, JSON.stringify(await page.evaluate(() => window.__s)));
}
await browser.close();
