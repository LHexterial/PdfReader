#!/usr/bin/env node
// Phase 30 WP0 test papers: node design/phase30/tools/make-papers.mjs <empty output dir>
//   paper.pdf  140 pages of dense two-column text (a real text layer on every page)
//   scan.pdf   140 pages, one full-page grey image each
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
const dir = process.argv[2];
await mkdir(dir, { recursive: true });
const PAGES = 140;
const words = ('the reader keeps a place on the page while the page itself changes size and every line that moves must be '
  + 'found again before reading can go on so a steady line matters more than a steady margin in long papers').split(' ');
const make = async () => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  return doc;
};
{
  const doc = await make();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  let word = 0;
  for (let n = 1; n <= PAGES; n++) {
    const page = doc.addPage([595, 842]);
    for (const x of [54, 306]) {
      for (let y = 770; y > 70; y -= 12.5) {
        let line = '';
        for (;;) {
          const next = `${line}${words[(word * 7 + n) % words.length]} `;
          if (font.widthOfTextAtSize(next, 9.5) > 236) break;
          line = next;
          word++;
        }
        page.drawText(line.trim(), { x, y, size: 9.5, font });
      }
    }
    page.drawText(String(n), { x: 292, y: 36, size: 9, font });
  }
  await writeFile(join(dir, 'paper.pdf'), await doc.save());
}
{
  const doc = await make();
  for (let n = 0; n < PAGES; n++) {
    const page = doc.addPage([595, 842]);
    const pixels = new Uint8Array(1190 * 1684).fill(250);
    for (let y = 100; y < 1580; y += 36) {
      for (let x = 100; x < 1060; x += 20) {
        for (let k = 0; k < 18; k++) pixels.fill(35, (y + k) * 1190 + x, (y + k) * 1190 + x + 1 + (x * y + k + n) % 15);
      }
    }
    const image = doc.context.flateStream(pixels, {
      Type: 'XObject', Subtype: 'Image', Width: 1190, Height: 1684, ColorSpace: 'DeviceGray', BitsPerComponent: 8,
    });
    page.node.setXObject(doc.context.obj('Scan'), doc.context.register(image));
    page.node.addContentStream(doc.context.register(doc.context.stream('q 595 0 0 842 0 0 cm /Scan Do Q\n')));
  }
  await writeFile(join(dir, 'scan.pdf'), await doc.save());
}
