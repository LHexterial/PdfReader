import { degrees, PDFDocument, PDFHexString, rgb, StandardFonts } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
/** Test fixture: a four-page illustrated essay with an embedded outline, generated with pdf-lib. */
export const SAMPLE_TITLE = 'The Architecture of Modern Document Intelligence';

interface OutlineItem { id: string; title: string; pageNumber: number; items: OutlineItem[] }

const chapters = [
  {
    title: 'A document is a system',
    deck: 'Structure, signals, and the work of interpretation.',
    paragraphs: [
      'A document is more than the sum of its words. It is a system of relationships between language, typography, and spatial arrangement. A heading tells us what follows. A marginal note offers a different level of authority. A table compresses a pattern that a paragraph would take a page to describe.',
      'Document intelligence begins by preserving those relationships. If a system extracts every glyph but loses reading order, it has captured the surface and discarded the argument. The work of interpretation starts with the page itself.',
    ],
    note: 'Reading order is an inference, not a property of the file.',
  },
  {
    title: 'From pixels to structure',
    deck: 'Reconstructing the evidence on the page.',
    paragraphs: [
      'A page can be represented as a set of positioned glyphs or as a raster image. In both cases, a useful reading model separates the geometry of the page from the semantics of its content. Optical character recognition estimates the characters, while layout analysis determines how regions relate.',
      'Whitespace often carries more information than a border. A consistent gutter suggests two distinct columns, while a sudden change in line height can mark a new section. These signals are provisional. A robust pipeline combines them with typographic and linguistic evidence before selecting a reading order.',
      'The distinction matters when the document contains footnotes, equations, or parallel translations. A shallow parser may interleave those elements with the main text. A structural representation can retain alternative paths, allowing the reader to follow the argument and consult the evidence independently.',
    ],
    note: 'Geometry describes where something is. Structure describes what belongs together.',
  },
  {
    title: 'Retrieval and context',
    deck: 'Finding evidence without losing where it came from.',
    paragraphs: [
      'Retrieval starts with a question and returns candidate evidence. Lexical search works well when the vocabulary is stable. Semantic retrieval can recover relevant passages even when authors use different terms. A hybrid system preserves the strengths of both approaches and makes weaknesses easier to diagnose.',
      'Granularity determines what a reader sees. A sentence may contain the precise answer but omit the caveat in the next paragraph. A chapter may retain the necessary context but bury the useful detail. The appropriate unit of retrieval depends on the shape of the question and the structure of the document.',
      'Provenance ties a result to its source. A stable page reference and a short contextual excerpt let a reader validate an interpretation directly. This feedback loop improves trust and makes it possible to compare conflicting evidence across a collection.',
    ],
    note: 'A useful result gives the reader a clear path back to the document.',
  },
  {
    title: 'A reader in the loop',
    deck: 'Designing for judgment, attention, and revision.',
    paragraphs: [
      'The most useful reading tools preserve the reader\'s ability to decide what matters. They reduce the cost of navigation, keep supporting evidence close, and leave enough space for reflection. A system that anticipates every intention can obscure the question the reader actually brought to the page.',
      'Evaluation should begin with observable behavior. Can a reader return to a passage after adjusting the zoom? Does a search result take them to the correct instance? Does a changed layout preserve the relationship between source and interpretation? Small failures at these boundaries accumulate quickly.',
      'Document intelligence is therefore as much about interaction as it is about computation. A careful design keeps the page stable, makes uncertainty legible, and treats every summary or annotation as part of an ongoing conversation with the source.',
    ],
    note: 'The document remains the shared point of reference.',
  },
];

export const SAMPLE_OUTLINE: OutlineItem[] = chapters.map(({ title }, index) => ({
  id: `sample-${index + 1}`,
  title,
  pageNumber: index + 1,
  items: [],
}));

const ink = rgb(0.13, 0.14, 0.17);
const muted = rgb(0.32, 0.32, 0.37);
const accent = rgb(0.31, 0.27, 0.75);
const rule = rgb(0.83, 0.81, 0.87);

function drawParagraph(page: PDFPage, text: string, font: PDFFont, y: number) {
  const size = 13;
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > 447) {
      page.drawText(line, { x: 62, y, font, size, color: ink });
      y -= 20;
      line = word;
    } else {
      line = next;
    }
  }
  page.drawText(line, { x: 62, y, font, size, color: ink });
  return y - 34;
}

function drawCoverFigure(page: PDFPage, font: PDFFont) {
  page.drawRectangle({ x: 64, y: 332, width: 484, height: 194, color: rgb(0.956, 0.95, 0.98) });
  for (let i = 0; i < 9; i++) {
    page.drawLine({
      start: { x: 82, y: 352 + i * 18 },
      end: { x: 530, y: 352 + i * 18 },
      thickness: 0.35,
      color: rule,
    });
  }
  const labels = ['01  SOURCE', '02  STRUCTURE', '03  CONTEXT'];
  for (let i = 0; i < labels.length; i++) {
    const x = 108 + i * 149;
    const y = 408 + (i % 2) * 19;
    if (i < 2) {
      page.drawLine({
        start: { x: x + 72, y: y + 41 },
        end: { x: x + 149, y: y + (i === 0 ? 67 : 19) },
        thickness: 0.7,
        color: accent,
      });
    }
    page.drawRectangle({
      x, y, width: 74, height: 83, rotate: degrees(i === 1 ? -5 : 5),
      borderColor: accent, borderWidth: 0.8, color: rgb(0.98, 0.974, 1),
    });
    for (let line = 0; line < 4; line++) {
      page.drawLine({
        start: { x: x + 12, y: y + 57 - line * 8 },
        end: { x: x + (line === 3 ? 43 : 58), y: y + 57 - line * 8 },
        thickness: 0.55, color: accent, opacity: 0.48,
      });
    }
    page.drawText(labels[i], { x, y: 370, font, size: 7.5, color: accent });
  }
}

export async function createSamplePdf(): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(SAMPLE_TITLE);
  doc.setAuthor('LexiPDF');
  doc.setLanguage('en');
  const epoch = new Date('2026-01-01T00:00:00Z');
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);
  const regular = await doc.embedFont(StandardFonts.TimesRoman);
  const heading = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  chapters.forEach((chapter, index) => {
    const page = doc.addPage([612, 792]);
    const number = String(index + 1).padStart(2, '0');
    page.drawText('L E X I P D F   /   R E A D E R   E D I T I O N', {
      x: 62, y: 736, font: bold, size: 8, color: accent,
    });
    page.drawLine({ start: { x: 62, y: 720 }, end: { x: 550, y: 720 }, color: rule, thickness: 0.8 });
    let y: number;
    if (index === 0) {
      page.drawText('The Architecture of Modern', { x: 62, y: 664, font: heading, size: 36, color: ink });
      page.drawText('Document Intelligence', { x: 62, y: 619, font: heading, size: 41, color: ink });
      page.drawText('A field guide to how machines make sense of pages.', {
        x: 64, y: 580, font: sans, size: 12, color: muted,
      });
      drawCoverFigure(page, sans);
      page.drawText(chapter.title, { x: 62, y: 295, font: heading, size: 24, color: ink });
      y = 265;
    } else {
      page.drawText(number, { x: 62, y: 652, font: sans, size: 35, color: accent });
      page.drawText(chapter.title, { x: 62, y: 590, font: heading, size: 42, color: ink });
      page.drawText(chapter.deck, { x: 63, y: 556, font: sans, size: 12, color: muted });
      y = 497;
    }

    for (const paragraph of chapter.paragraphs) y = drawParagraph(page, paragraph, regular, y);
    page.drawLine({ start: { x: 62, y: y - 6 }, end: { x: 92, y: y - 6 }, color: accent, thickness: 1 });
    page.drawText(chapter.note, { x: 62, y: y - 25, font: sans, size: 9, color: accent });
    page.drawLine({ start: { x: 62, y: 62 }, end: { x: 550, y: 62 }, color: rule, thickness: 0.8 });
    page.drawText('DOCUMENT INTELLIGENCE', { x: 62, y: 44, font: bold, size: 7.5, color: muted });
    page.drawText(number, { x: 537, y: 43, font: sans, size: 9, color: accent });
  });

  const { context } = doc;
  const rootRef = context.nextRef();
  const refs = chapters.map(() => context.nextRef());
  doc.catalog.set(context.obj('Outlines'), rootRef);
  context.assign(rootRef, context.obj({
    Type: 'Outlines', First: refs[0], Last: refs.at(-1), Count: refs.length,
  }));
  doc.getPages().forEach((page, index) => {
    context.assign(refs[index], context.obj({
      Title: PDFHexString.fromText(chapters[index].title),
      Parent: rootRef,
      Prev: refs[index - 1],
      Next: refs[index + 1],
      Dest: [page.ref, 'Fit'],
    }));
  });

  // Keep the bytes stable so the generated sample has one fingerprint across sessions.
  const bytes = await doc.save();
  return Uint8Array.from(bytes);
}
