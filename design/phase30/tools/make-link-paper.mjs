// Forty pages with one mark of every kind on page 1, a stack of highlights on page 2 (their count is the argument) and one far away.
// The marks are nearly clear in the file itself, so only the app's own ink shows.
// node make-link-paper.mjs out.pdf [highlights]
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const { PDFDocument, StandardFonts, PDFString } = createRequire(new URL('../../../package.json', import.meta.url))('pdf-lib');
const [out, many = '6'] = process.argv.slice(2);
const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.TimesRoman); const ctx = doc.context;
const pages = Array.from({ length: 40 }, (_, n) => {
  const p = doc.addPage([595, 842]);
  for (let y = 770; y > 70; y -= 14) p.drawText(`Line ${y} of page ${n + 1}: the reader keeps a place on the page while it changes`, { x: 54, y, size: 11, font });
  return p;
});
const mark = (page, Subtype, y, more) => pages[page - 1].node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype, F: 4, CA: .01, C: [1, .8, .2],
  Rect: [54, y, 300, y + 12], ...(Subtype !== 'Square' && Subtype !== 'Text' && { QuadPoints: [54, y + 12, 300, y + 12, 54, y, 300, y] }), Contents: PDFString.of(`${Subtype} on page ${page} at ${y}`), ...more })));
mark(1, 'Highlight', 740); mark(1, 'Underline', 698); mark(1, 'StrikeOut', 656); mark(1, 'Square', 580, { Rect: [54, 580, 300, 630] }); mark(1, 'Text', 530, { Rect: [400, 530, 420, 550] });
for (let i = 0; i < +many; i++) mark(2 + Math.floor(i / 24), 'Highlight', 740 - (i % 24) * 28);
mark(36, 'Highlight', 400);
await writeFile(out, await doc.save());
