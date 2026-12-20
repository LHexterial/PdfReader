// node scripts/reading-fixtures.mjs /tmp/reading-fixtures
import { PDFDocument } from 'pdf-lib';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const directory = process.argv[2];
await mkdir(directory, {recursive:true});
for (const kind of [100, 1000, 1500, 'mixed', 'vector', 'raster']) {
  const doc = await PDFDocument.create();
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  const font = await doc.embedFont('Helvetica');
  const count = typeof kind === 'number' ? kind : 50;
  for (let i=0; i<count; i++) {
    const page = doc.addPage(kind === 'mixed' && i%2 ? [842,595] : [595,842]);
    if (kind === 'vector') {
      for (let j=0; j<1800; j++) page.drawCircle({x:20+j%40*14,y:30+Math.floor(j/40)*16,size:3});
    }
    if (kind === 'raster') {
      const pixels = new Uint8Array(1190*1684).fill(252);
      for (let y=100; y<1580; y+=36) {
        for (let x=100; x<1060; x+=20) {
          for (let k=0; k<18; k++) pixels.fill(30, (y+k)*1190+x, (y+k)*1190+x+1+(x*y+k+i)%15);
        }
      }
      const image = doc.context.flateStream(pixels, {Type:'XObject',Subtype:'Image', Width:1190,
        Height:1684, ColorSpace:'DeviceGray', BitsPerComponent:8});
      page.node.setXObject(doc.context.obj('Scan'), doc.context.register(image));
      page.node.addContentStream(doc.context.register(doc.context.stream('q 595 0 0 842 0 0 cm /Scan Do Q\n')));
    }
    page.drawText(String(i+1), {x:24,y:24,font});
  }
  await writeFile(join(directory,kind+'.pdf'),await doc.save());
}
