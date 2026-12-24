import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const { PDFDocument, StandardFonts, PDFName, PDFString, PDFNumber } = createRequire(new URL('../../../package.json', import.meta.url))('pdf-lib');

const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.TimesRoman), bold = await doc.embedFont(StandardFonts.TimesRomanBold); const ctx = doc.context;
const pages = [];
for (let n = 1; n <= 40; n++) { const p = doc.addPage([595, 842]); pages.push(p);
  if (n === 1) {
    p.drawText('How Readers Keep Their Place', { x: 120, y: 770, size: 20, font: bold });
    p.drawText('Ada Example and Ben Sample', { x: 200, y: 740, size: 12, font });
    p.drawText('Abstract', { x: 270, y: 700, size: 13, font: bold });
    for (let k = 0; k < 9; k++) p.drawText('We study how readers keep their place on a page while it changes, and what helps them most here.', { x: 80, y: 680 - k * 14, size: 10, font });
    p.drawText('1 Introduction', { x: 54, y: 530, size: 13, font: bold });
  }
  for (let y = n === 1 ? 510 : 770; y > 70; y -= 14) p.drawText(`Line ${y} of page ${n}: the reader keeps a place on the page while it changes`, { x: 54, y, size: 11, font });
}
const dest = (p) => ctx.obj([pages[p].ref, PDFName.of('XYZ'), null, null, null]);
const list = (nodes, parent) => { const refs = nodes.map(() => ctx.nextRef());
  nodes.forEach(({ title, page, kids = [] }, i) => { const under = kids.length ? list(kids, refs[i]) : [];
    ctx.assign(refs[i], ctx.obj({ Title: PDFString.of(title), Parent: parent, Dest: dest(page), ...(i ? { Prev: refs[i - 1] } : {}), ...(i < nodes.length - 1 ? { Next: refs[i + 1] } : {}),
      ...(under.length ? { First: under[0], Last: under.at(-1), Count: PDFNumber.of(under.length) } : {}) })); });
  return refs; };
const root = ctx.nextRef();
const top = list(Array.from({ length: 8 }, (_, c) => ({ title: `Chapter ${c + 1}`, page: c * 5, kids: Array.from({ length: 4 }, (_, k) => ({ title: `Section ${c + 1}.${k + 1}`, page: c * 5 + k + 1,
  kids: k ? [] : [1, 2].map((m) => ({ title: `Part ${c + 1}.1.${m}`, page: c * 5 + 1 })) })) })), root);
ctx.assign(root, ctx.obj({ Type: 'Outlines', First: top[0], Last: top.at(-1), Count: PDFNumber.of(8) })); doc.catalog.set(PDFName.of('Outlines'), root);
await writeFile(new URL('./s.pdf', import.meta.url), await doc.save());
