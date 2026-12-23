// Run with Node's TypeScript stripping. The fixture owns all text and geometry.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, PDFString, PDFName, PDFHexString, StandardFonts,
  beginText, setFontAndSize, moveText, showText, endText } from 'pdf-lib';
import { library29, pageSize } from '../../../tests/fixtures/library29.ts';

function chineseFont(doc) {
  const cjkDescriptor = doc.context.register(doc.context.obj({
    Type: 'FontDescriptor', FontName: 'STSong-Light', Flags: 6, FontBBox: [-25, -254, 1000, 880], ItalicAngle: 0,
    Ascent: 880, Descent: -120, CapHeight: 880, StemV: 93,
  }));
  const cjkCidFont = doc.context.register(doc.context.obj({
    Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'STSong-Light', FontDescriptor: cjkDescriptor, DW: 1000,
    CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('GB1'), Supplement: 4 },
  }));
  return doc.context.register(doc.context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'STSong-Light', Encoding: 'UniGB-UTF16-H', DescendantFonts: [cjkCidFont],
  }));
}

const out = process.argv[2] ?? '/tmp/lexipdf-phase29';
await mkdir(out, { recursive: true });
const { width, height } = pageSize;
for (const paper of library29) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(paper.title);
  doc.setAuthor(paper.author);
  doc.setCreationDate(new Date(Date.UTC(paper.year, 0, 1)));
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  for (const lines of [paper.first, paper.lines]) {
    if (!lines.length) continue;
    const page = doc.addPage([width, height]);
    for (const line of lines) {
      const size = line.height * height;
      const x = line.left * width;
      const y = height - line.top * height - size;
      if (/\p{Script=Han}/u.test(line.text)) {
        page.node.setFontDictionary(PDFName.of('FCJK'), chineseFont(doc));
        const hex = Buffer.from(line.text, 'utf16le').swap16().toString('hex');
        page.pushOperators(beginText(), setFontAndSize('FCJK', size), moveText(x, y),
          showText(PDFHexString.of(hex)), endText());
      } else {
        page.drawText(line.text, { x, y, size, font: size > 15 ? bold : font });
      }
    }
  }
  await writeFile(join(out, paper.id + '.pdf'), await doc.save());
}
