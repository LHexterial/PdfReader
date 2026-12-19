import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync, mkdirSync } from 'node:fs';
const dir = process.argv[2] ?? '/tmp/lexipdf-phase24';
mkdirSync(dir, { recursive: true });
const doc = await PDFDocument.create();
doc.setTitle('Attention Over Long Inputs');
doc.setAuthor('Ada Lovelace; Alan Turing; Grace Hopper');
const serif = await doc.embedFont(StandardFonts.TimesRoman);
const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
const W = 612, H = 792, M = 54, G = 18, CW = (W - 2 * M - G) / 2;
const body = [
  'We study attention over long inputs and show that a simple windowed scheme matches full attention [3].',
  'Earlier work relied on recurrence [1, 2] or convolution [5–7], which limits the context a model can use.',
  'Figure 1 shows the windowed layout, and Table 1 compares its cost with the alternatives.',
  'Our method keeps memory linear in the input length, as Figure 2 illustrates for several window sizes.',
  'Label smoothing of 0.1 is used throughout, following [4]; calibration improves as reported in [8].',
];
const wrap = (text, font, size, width) => {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) { const next = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(next, size) > width) { lines.push(line); line = w; } else line = next; }
  if (line) lines.push(line); return lines;
};
let figure = 0, table = 0;
for (let p = 1; p <= 8; p++) {
  const page = doc.addPage([W, H]);
  let y = H - M;
  if (p === 1) {
    page.drawText('Attention Over Long Inputs', { x: M, y: y - 20, size: 20, font: bold }); y -= 44;
    page.drawText('Ada Lovelace   Alan Turing   Grace Hopper', { x: M, y, size: 11, font: serif }); y -= 14;
    page.drawText('Analytical Engines Lab · arXiv:2401.01234v2', { x: M, y, size: 9, font: serif }); y -= 30;
    page.drawText('Abstract', { x: M, y, size: 12, font: bold }); y -= 16;
    for (const l of wrap('We show that windowed attention reaches the accuracy of full attention on long inputs while keeping memory linear. On three benchmarks it matches the strongest baselines and is four times faster. The method needs no extra parameters and works with existing training recipes. We release code and checkpoints so others can reproduce every number in this paper.', serif, 10, W - 2 * M)) { page.drawText(l, { x: M, y, size: 10, font: serif }); y -= 13; }
    y -= 12;
  }
  for (let c = 0; c < 2; c++) {
    const x = M + c * (CW + G); let cy = y;
    const heading = p === 8 && c === 1 ? 'References' : `${p}.${c + 1} Section ${p}${c ? ' continued' : ''}`;
    page.drawText(heading, { x, y: cy, size: 12, font: bold }); cy -= 18;
    if (heading === 'References') {
      for (let r = 1; r <= 12; r++) for (const [i, l] of wrap(`[${r}] A. Author${r} and B. Writer. A study of topic ${r}. In Proceedings of the Conference on Things, 20${10 + r}. doi:10.1234/things.${r}`, serif, 8.5, CW - 10).entries()) { page.drawText(l, { x: x + (i ? 10 : 0), y: cy, size: 8.5, font: serif }); cy -= 11; }
      continue;
    }
    for (let k = 0; k < 5; k++) {
      if (k === 2 && (p === 2 || p === 4) && c === 0) {
        page.drawRectangle({ x, y: cy - 110, width: CW, height: 100, borderColor: rgb(0.2, 0.2, 0.2), borderWidth: 1, color: rgb(0.85, 0.9, 0.95) });
        cy -= 122; figure++;
        for (const l of wrap(`Figure ${figure}: Windowed attention with window size ${figure * 64}. Each query sees its neighbours.`, serif, 9, CW)) { page.drawText(l, { x, y: cy, size: 9, font: serif }); cy -= 11; }
        cy -= 8; continue;
      }
      if (k === 2 && p === 5 && c === 1) {
        table++;
        page.drawText(`Table ${table}: Cost per token for each method.`, { x, y: cy, size: 9, font: serif }); cy -= 14;
        for (let r = 0; r < 4; r++) { page.drawLine({ start: { x, y: cy }, end: { x: x + CW, y: cy }, thickness: 0.6 }); page.drawText(['Method  Memory  Time', 'Full    n^2     1.0', 'Window  n       0.25', 'Ours    n       0.24'][r], { x: x + 4, y: cy - 10, size: 9, font: serif }); cy -= 14; }
        cy -= 8; continue;
      }
      for (const l of wrap(body[(p + c + k) % body.length] + ' ' + body[(p + k) % body.length], serif, 10, CW)) { page.drawText(l, { x, y: cy, size: 10, font: serif }); cy -= 13; }
      cy -= 7;
    }
  }
}
writeFileSync(dir + '/attention-over-long-inputs.pdf', await doc.save());
console.log('wrote', dir + '/attention-over-long-inputs.pdf');
