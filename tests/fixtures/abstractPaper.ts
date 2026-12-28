import { PDFDocument, StandardFonts, setWordSpacing, type PDFFont } from 'pdf-lib';

/** A synthetic paper, justified like LaTeX output, in the layouts that journals use. */
export const abstractText = 'Reading tools are usually judged by comprehension measured straight after reading, which says little about what a reader keeps. '
  + 'In this paper, we introduce SlowRead, a simple framework that inserts short pauses at paragraph boundaries. '
  + 'Unlike prior \u201cspeed-first\u201d systems, it requires no special hardware and works with any document. '
  + 'Our main contribution is to show that a ten-second pause improves seven-day recall by 41.8% over a strong baseline. '
  + 'We also release an open benchmark of 1200 annotated passages for the study of long-term retention. '
  + 'The effect holds for fast and slow readers and does not depend on the length of the note. '
  + 'These findings suggest that friction, and not fluency, is what makes difficult material stay with a reader.';
export const contributions = [
  'Our main contribution is to show that a ten-second pause improves seven-day recall by 41.8% over a strong baseline.',
  'We also release an open benchmark of 1200 annotated passages for the study of long-term retention.',
];
const introduction = 'Reading systems have grown quickly, yet most of them reward speed. Readers skim, copy and move on. We ask what happens when a tool slows the reader down on purpose, and whether the effect is large enough to matter in practice for technical material. '
  + 'Earlier work measured comprehension at once. We argue that delayed recall is a better measure of understanding, because a reader who can rebuild an argument after a week has made it their own.';
const method = 'Participants were assigned at random to one of three groups. The first group read at a natural pace. The second group paused for ten seconds after each paragraph. The third group wrote one line after each section. '
  + 'Recall was tested twice, once after an hour and once after seven days. Two raters scored every answer without knowing the group. The scores were averaged and compared across all three groups with a mixed model.';

export async function abstractPaper({ gap = 0, label = 'heading' }: { gap?: number; label?: 'heading' | 'inline' | 'none' } = {}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const page = pdf.addPage([612, 792]);
  const width = gap ? (504 - gap) / 2 : 504;
  const put = (text: string, x: number, y: number, size: number, face: PDFFont = font, spacing = 0) => {
    page.pushOperators(setWordSpacing(spacing));
    page.drawText(text, { x, y, size, font: face });
    page.pushOperators(setWordSpacing(0));
  };
  let y = 0;
  let x = 54;
  const heading = (text: string) => { put(text, x, y -= 24, 13, bold); y -= 6; };
  const prose = (text: string) => {
    let line: string[] = [];
    const flush = (last: boolean) => {
      const words = line.join(' ');
      put(words, x, y -= 12, 10, font, last || line.length < 2 ? 0 : (width - font.widthOfTextAtSize(words, 10)) / (line.length - 1));
      line = [];
    };
    for (const word of text.split(' ')) {
      if (line.length && font.widthOfTextAtSize([...line, word].join(' '), 10) > width) flush(false);
      line.push(word);
    }
    flush(true);
  };
  put('Slow Reading and Recall in Practice', 150, 720, 18, bold);
  put('Mara Alder and Jonas Renn, Example University', 190, 696, 11);
  y = 670;
  if (label === 'heading') heading('Abstract');
  prose((label === 'inline' ? 'Abstract\u2014' : '') + abstractText);
  heading('1 Introduction');
  prose(introduction);
  // The second column starts higher, so its baselines never line up with the first.
  if (gap) { x = 54 + width + gap; y = 667; }
  heading('2 Method');
  prose(method);
  heading('3 Conclusion');
  prose('A small pause changes what a reader keeps. Tools for reading should make it easy to stop.');
  // One page would be read whole. A second makes the search choose.
  const next = pdf.addPage([612, 792]);
  for (let i = 0; i < 8; i++) {
    next.drawText('A closing remark about method number ' + (i + 1) + ' for this paper.', { x: 54, y: 700 - i * 40, size: 10, font });
  }
  return pdf.save();
}
