#!/usr/bin/env node
// Phase 28 test paper (brief §9). Writes a deterministic 16-page, two-column report:
//   node design/phase28/tools/make-paper.mjs /tmp/lexipdf-phase28
// - page labels i–iv then 1–12 (a /PageLabels number tree), printed as folios;
// - an abstract, numbered headings to depth 3 (an inferable outline, no /Outlines);
// - Figures 1 and 3, Table 1 and display equations (1) and (5);
// - sentences with e.g., i.e., et al., Fig. 3, Dr., approx., a quoted ending and a hyphenated line break;
// - one Chinese paragraph ending in 。！？。 (STSong-Light, not embedded, read through pdf.js's CMaps);
// - a 40-entry reference list.
// tests/fixtures/paper28.ts holds the text model of pages 3, 4 and 9 as plain data; regenerate it (WP0 notes) if
// the prose of those pages changes. Never commit the PDF.
// Started from design/phase24/tools/make-paper.mjs (copied, not imported: design/phase24 is read-only).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts, beginText, endText, moveText, rgb, setFontAndSize,
  showText,
} from 'pdf-lib';

const dir = process.argv[2] ?? '/tmp/lexipdf-phase28';
const FILE = 'slow-reading-at-scale.pdf';
const FIXED_DATE = new Date('2026-12-20T00:00:00Z');

const doc = await PDFDocument.create({ updateMetadata: false });
doc.setTitle('Slow Reading at Scale: Margins, Marks and Second Passes');
doc.setAuthor('Mary Somerville; Charles Babbage; Émilie du Châtelet');
doc.setSubject('LexiPDF Phase 28 test paper');
doc.setCreator('design/phase28/tools/make-paper.mjs');
doc.setProducer('pdf-lib');
doc.setCreationDate(FIXED_DATE);
doc.setModificationDate(FIXED_DATE);

const serif = await doc.embedFont(StandardFonts.TimesRoman);
const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
const boldItalic = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
const symbol = await doc.embedFont(StandardFonts.Symbol);

// Write each Times font's /Widths (WinAnsi 32–255) from the same metrics pdf-lib wraps and justifies with. Without
// them pdf.js measures with its own standard-font metrics, and justified lines end up to 1.3 pt apart.
const winAnsi = new TextDecoder('windows-1252');
const timesFonts = [serif, bold, italic, boldItalic];

// (pdf-lib writes a font dictionary when the font is embedded, so `writeWidths` embeds each first)
async function writeWidths() {
  for (const font of timesFonts) {
    await font.embed();
    const widths = [];
    for (let code = 32; code <= 255; code++) {
      const char = winAnsi.decode(new Uint8Array([code]));
      let width = 0;
      try { width = font.widthOfTextAtSize(char, 1000); } catch { width = 0; }
      widths.push(Math.round(width * 1000) / 1000);
    }
    const dict = doc.context.lookup(font.ref);
    dict.set(PDFName.of('FirstChar'), doc.context.obj(32));
    dict.set(PDFName.of('LastChar'), doc.context.obj(255));
    dict.set(PDFName.of('Widths'), doc.context.obj(widths));
  }
}

// Chinese: a non-embedded Adobe-GB1 CID font, text written as UTF-16BE through the UniGB-UTF16-H CMap.
const cjkDescriptor = doc.context.register(doc.context.obj({
  Type: 'FontDescriptor', FontName: 'STSong-Light', Flags: 6, FontBBox: [-25, -254, 1000, 880], ItalicAngle: 0,
  Ascent: 880, Descent: -120, CapHeight: 880, StemV: 93,
}));
const cjkCidFont = doc.context.register(doc.context.obj({
  Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'STSong-Light', FontDescriptor: cjkDescriptor, DW: 1000,
  CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('GB1'), Supplement: 4 },
}));
const cjkFont = doc.context.register(doc.context.obj({
  Type: 'Font', Subtype: 'Type0', BaseFont: 'STSong-Light', Encoding: 'UniGB-UTF16-H', DescendantFonts: [cjkCidFont],
}));

const W = 612, H = 792, M = 54, G = 18, CW = (W - 2 * M - G) / 2, TOP = H - M, BOTTOM = 62;
// Both columns share one 13 pt baseline grid, as typeset papers do: every block's height is a whole number of lines,
// so the two columns' baselines line up and the extractor can see the gutter between them. A heading takes three
// lines, enough space after it to stay its own line group.
const BODY = 10, LEAD = 13, HEADING_LINES = 3, HEADING_BEFORE = LEAD;
// Paragraphs are set as in LaTeX: no space between them and a first-line indent, except after a heading. Nearly every
// row then holds text in both columns.
const PARINDENT = 12;
const onGrid = (height) => Math.ceil(height / LEAD) * LEAD;

// ── Content ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Blocks fill the left column, then the right; a block never splits across columns (so no paragraph crosses one).
// `|-` inside a word forces a hyphenated line break there.
const h1 = (text) => ({ kind: 'heading', font: bold, size: 12, text });
const h2 = (text) => ({ kind: 'heading', font: bold, size: 10.5, text });
const h3 = (text) => ({ kind: 'heading', font: boldItalic, size: 10, text });
const p = (text) => ({ kind: 'paragraph', text });
const zh = (text) => ({ kind: 'chinese', text });
const eq = (segments, number) => ({ kind: 'equation', segments, number });
const figure = (number, caption, bars) => ({ kind: 'figure', number, caption, bars });
const table = (caption, rows) => ({ kind: 'table', caption, rows });
const colBreak = { kind: 'column-break' };
const refs = (from, to) => ({ kind: 'references', from, to });

const pages = [
  // Pages marked `strict` (the fixture pages) keep to what the app's extractor reads reliably: headings only in the
  // left column, and a right column at least as long as the left. A row with text in the left column alone can end
  // the detected gutter, and the paragraphs below it would then merge across the columns.
  // i — title page (full width, drawn separately)
  { label: 'i', title: true, blocks: [] },
  // ii
  { label: 'ii', blocks: [
    h1('Preface'),
    p('This report began as a set of notes kept while building a reader for research papers. The notes grew into experiments, and the experiments into the sections that follow.'),
    p('We have kept the report short. Each section ends where its evidence ends, and the appendix holds the few definitions the main text leaves out.'),
    colBreak,
    p('The tools themselves are deliberately plain. They add no buttons a reader must learn before they can read, and they change nothing on the page that the reader did not ask for.'),
    p('Readers who want the results first may turn straight to Section 4, where they are reported. Readers who want to know how a sentence is found on a page should start with Section 3.1.'),
  ] },
  // iii — fixture page
  { label: 'iii', strict: true, blocks: [
    h1('How to read this report'),
    p('This report is written for readers who return to the same paper more than once. Each section can be read on its own, and the margins carry most of the cross-references. Where a claim depends on an earlier result, we say so in the sentence that makes it. Nothing in the method requires special equipment, e.g. a second screen or a printed copy.'),
    p('Readers differ in how they mark a text. Some underline nearly everything on a first pass, i.e. they mark to stay awake rather than to remember. Others write only a question mark beside a passage that puzzles them. Both habits are useful, but they serve different later tasks.'),
    p('Earlier studies of annotation by Hale et al. [7] and Okafor et al. [21] counted marks per page. Their counts were high on first reading and fell sharply after the second pass. We repeat that measurement with digital copies and find the same shape, shown in Fig. 3 on page 6.'),
    colBreak,
    p('What does a second pass add? It turns scattered marks into a short list of places worth revisiting. A reader who walks that list in order sees the argument again, but only through the passages that mattered to them. The rest of the page stays dim until they choose to return to it.'),
    p('We use three terms throughout. A mark is any highlight, underline or note that a reader leaves on the page. A pass is one walk through a document, from the first page to the last or through a chosen subset. A unit is the stretch of text a gesture selects: a word, a sentence or a paragraph.'),
    p('Numbers are reported with approx. 95% intervals unless stated otherwise. All page references use the printed folios, so a reference to page 4 means the page labelled 4, not the fourth page of the file. Dr. Somerville ran the reading sessions; Prof. Babbage built the tools.'),
    p('Readers who start with the results can skip ahead without losing the thread. Each result is restated where it is used, so that a reader who arrives from the margin of another paper is never left without context.'),
  ] },
  // iv — fixture page
  { label: 'iv', strict: true, blocks: [
    h1('A note on the text'),
    p('Long words are hyphenated at line ends, as in print, and the hyphen is not part of the word. The extraction pipeline must therefore rejoin a word such as repre|-sentation when it is split across two lines. Spaces at line ends are restored in the same way.'),
    p('Sentences in this report sometimes end with a citation [12]. Others end inside quotation marks, as when a reader writes “check this later.” A few end with a parenthetical remark (see the notes on page 7). The tools should treat each of these as one complete sentence.'),
    p('Decimal numbers such as 0.35 and 2.5 never end a sentence. Neither do section numbers like 3.2 or version strings like v1.2.0. A sentence may also run across several lines of a narrow column without any change to its meaning, as this one does on most screens and in print.'),
    colBreak,
    p('Each figure and table is referred to by number. Figure 1 shows the margin of a single annotated page. Fig. 3 compares first and second passes across all readers, and Table 1 lists the papers they read. Equations are numbered on the right, e.g. Eq. (1) on page 4.'),
    p('Cross-references to pages use the printed folios throughout. The front matter is numbered in roman numerals and the main text from 1, so the page labelled 1 is the fifth page of the file. Readers who type a page number should therefore be offered both readings when they differ.'),
    p('Footnotes are avoided. Where a remark would interrupt the argument, it appears in parentheses instead, as in the sentence above about folios. Notes that readers wrote in their own copies are quoted only with their permission.'),
    p('Quotations from those notes keep their spelling and punctuation. Where a note was written in shorthand, we expand it in square brackets, so that a reader can tell our words from theirs at a glance.'),
  ] },
  // 1
  { label: '1', blocks: [
    h1('1 Introduction'),
    p('Most readers of research papers read them more than once. The first reading finds the argument; later readings check it, borrow from it or teach it. Yet reading tools treat every visit as the first, and the marks a reader leaves are rarely used again [3].'),
    p('This report asks a narrow question. If a reader has already marked a paper, how should a tool help them return to it? We answer with three small gestures and one mode, each tested with readers who know the papers well.'),
    h2('1.1 Motivation'),
    p('A highlight is a promise to come back. Most such promises are broken, not because the passage stopped mattering, but because finding it again costs too much [9]. Lowering that cost is the aim of every tool described here.'),
    colBreak,
    p('Interviews with twenty-four readers gave the same picture. They remembered roughly where a passage was, rarely its page, and almost never its exact words. Navigation by place, not by search, was what they asked for.'),
    h2('1.2 Contributions'),
    p('We describe sentence and paragraph selection driven by the page’s own text model; a second pass through a reader’s marks in reading order; placeholders that keep up to three places in a document; and a page field that accepts printed labels, sections and figures.'),
    p('Section 2 reviews earlier work. Section 3 describes the method, Section 4 the experiments, and Section 5 their limits.'),
  ] },
  // 2
  { label: '2', blocks: [
    h1('2 Background'),
    p('Annotation has been studied for as long as books have had margins [14]. Readers underline to remember, to argue and to find their way back [1, 22]. Each of these uses leaves a different trace on the page.'),
    h2('2.1 Marks in the margin'),
    p('Marks cluster near the start of a paper and thin out towards its end [5]. Readers mark definitions densely and results sparingly. Figure 1 shows a typical page from our study, with its marks drawn as grey bars in the margin.'),
    figure(1, 'Figure 1: One annotated page. Bars in the margin show where each mark sits; darker bars carry a note.', [0.2, 0.5, 0.35, 0.8, 0.15, 0.6]),
    colBreak,
    p('The density of marks says little about their value. A single question mark beside a proof may matter more than a page of highlighting [17]. Tools that rank marks by count therefore rank them badly.'),
    p('Colour is the other signal readers use. Many keep a private code, such as one colour for claims and another for methods, but few write the code down [11].'),
  ] },
  // 3
  { label: '3', blocks: [
    h2('2.2 Rereading'),
    p('Rereading is not repetition. Readers who return to a paper read faster, skip more and stop at different places [8]. They also mark less, and what they do mark is more often a disagreement [26].'),
    h3('2.2.1 Spacing effects'),
    p('Returning after a delay improves recall more than rereading at once [4]. The benefit is largest when the second reading is selective, which suggests that a pass through one’s own marks is a good use of a short return [30].'),
    colBreak,
    h3('2.2.2 Interleaving'),
    p('Readers who alternate between two related papers remember the differences between them better [19]. A tool that keeps places in several documents makes such alternation cheaper, which is one reason placeholders exist.'),
    p('None of these studies changed the page itself. Every intervention we test also leaves the document untouched, and every mark stays the reader’s own.'),
  ] },
  // 4
  { label: '4', blocks: [
    h1('3 Method'),
    p('Each tool is built from data the reader already has: the page’s text, its layout, and the reader’s marks. No tool sends text anywhere or asks a model to interpret it.'),
    h2('3.1 Sentence units'),
    p('A triple click selects the sentence under the pointer, and a fourth click selects its paragraph. Units come from the page text model, which already stores every paragraph’s sentences as offsets [12]. A unit never crosses a column, because paragraphs never do.'),
    colBreak,
    p('Marks are weighted when a pass is planned. The weight of mark m combines its recency r(m) and its salience s(m):'),
    eq([[serif, 'w(m) = '], [symbol, 'α'], [serif, ' · r(m) + (1 '], [symbol, '−'], [serif, ' '], [symbol, 'α'], [serif, ') · s(m)']], '(1)'),
    p('where the mixing weight lies between 0 and 1. In the experiments below it is fixed at 0.5, and the weight only breaks ties between marks at the same position. Equations (2) to (4) are given in Appendix A.'),
  ] },
  // 5 — fixture page
  { label: '5', strict: true, blocks: [
    h2('3.2 Second passes'),
    p('A second pass visits only the passages a reader marked. The plan is a list of stops in reading order, one per mark. Within a page, stops follow the columns from top to bottom, left column first. Across pages, they follow the page order of the file.'),
    h3('3.2.1 Reading order'),
    p('Column order is not always obvious. A wide figure can span both columns, and a caption may sit between them. We sort stops by column, then by the top of their first line, and break ties by their left edge.'),
    eq([[serif, 'order(m) = c(m) × H + y(m)']], '(5)'),
    p('Here c(m) is the column index of mark m, H is the page height and y(m) is the top of the mark. Because every term is known when the page is laid out, the plan costs only a sort. On our longest paper it took under 4 ms per page.'),
    colBreak,
    p('Readers can also narrow a pass, keeping only the colours they care about. Someone who used amber for claims and sky for methods might walk only the claims first. The filter changes the plan but never the marks themselves.'),
    p('The same rules hold for the rare papers in our corpus that are set in three columns. A three-column page is read column by column, exactly as a two-column page is, and its stops follow the same order.'),
    p('A mark that spans a column break is split into two separate stops. A reader who highlighted the end of one column and the start of the next therefore visits both halves in order, without a jump back to the first.'),
    p('Several readers annotated papers written partly in Chinese. Sentence boundaries there are marked by full-width punctuation rather than by spaces. The paragraph below is taken from one of their copies.'),
    zh('第二遍阅读只看读者自己标出的段落。它按阅读顺序排列，不会跳过任何一处标注！为什么不把整页重读一遍？因为标注已经替读者做了选择。'),
    p('Selection treats each of these as one sentence, ending at the full stop, the exclamation mark or the question mark. A triple click anywhere in the second sentence therefore selects it alone, and a fourth click selects the whole paragraph.'),
    p('Lines that mix the two scripts are handled in the same way: a sentence ends at whichever mark closes it, full width or not, and a Latin abbreviation inside it, e.g. a figure number, never ends it.'),
  ] },
  // 6
  { label: '6', blocks: [
    h1('4 Experiments'),
    p('Twenty-four readers each read two papers from the list in Table 1, once with the tools and once without. Sessions were a week apart, and the order of conditions was balanced across readers.'),
    h2('4.1 Readers and papers'),
    p('Readers were graduate students and researchers who read at least three papers a week. Each chose papers in their own field, so that rereading was a natural task rather than an exercise.'),
    colBreak,
    figure(3, 'Figure 3: Marks per page on the first and second passes, for all twenty-four readers.', [0.9, 0.3, 0.75, 0.25, 0.8, 0.2, 0.7, 0.3]),
    p('On the first pass readers made a median of 6.5 marks per page; on the second, 2.1. Fig. 3 shows the drop for every reader.'),
  ] },
  // 7
  { label: '7', blocks: [
    h2('4.2 Results'),
    p('Readers with the tools found a remembered passage in a median of 9 s, against 31 s without them. The gap was widest for passages more than ten pages from the reader’s position.'),
    table('Table 1: Papers read in the study, with their lengths in pages.', [
      ['Field', 'Papers', 'Pages'], ['Biology', '6', '14'], ['Economics', '5', '31'], ['Physics', '7', '12'], ['Linguistics', '6', '22'],
    ]),
    colBreak,
    p('Second passes were used by twenty of the readers. Most walked their marks in order; four filtered by colour first. No reader turned the mode off mid-pass.'),
    p('Placeholders were used less than we expected. Readers dropped a median of 1.5 per session, usually before following a reference.'),
  ] },
  // 8
  { label: '8', blocks: [
    h1('5 Discussion'),
    p('The tools help most when a reader knows roughly where a passage is. They help least on a first reading, where there are no marks to return to and no places to keep.'),
    h2('5.1 Limitations'),
    p('Our readers were experienced and our papers well typeset. Scanned papers, which have no text layer, get none of the selection tools, and papers with unusual layouts may order their stops badly.'),
    colBreak,
    p('We did not study readers who mark on paper and read on screen. That mixed practice is common, and it deserves its own study [35].'),
  ] },
  // 9
  { label: '9', blocks: [
    h1('6 Conclusion'),
    p('Small gestures that understand reading can make a second visit to a paper faster and calmer. None of them needs a model, a server or a change to the document.'),
    p('We hope the tools described here make it easier to keep the promise a highlight makes.'),
    h1('Acknowledgements'),
    p('We thank the readers who lent us their marked copies. Their patience made the second half of this report possible. Any remaining errors are ours.'),
    colBreak,
    h1('Data availability'),
    p('The reading logs are kept on the readers’ own devices and were summarised there. Only the counts reported in Section 4 left those devices.'),
  ] },
  // 10, 11 — references, ten per column
  { label: '10', blocks: [{ ...h1('References'), grid: 11 }, refs(1, 10), colBreak, refs(11, 20)] },
  { label: '11', blocks: [refs(21, 30), colBreak, refs(31, 40)] },
  // 12 — appendix
  { label: '12', blocks: [
    h1('A Notation'),
    p('This appendix defines the two terms of Eq. (1). Recency r(m) falls linearly from 1 for the newest mark to 0 for the oldest, as given by Eq. (2). Salience s(m) is 1 for a mark with a note and 0.5 otherwise, as in Eq. (3), and Eq. (4) clips the weight to the unit interval.'),
    colBreak,
    h1('B Reading sessions'),
    p('Each session lasted forty minutes. Readers chose where to start, and the tools recorded only the positions of their marks, never the text they selected.'),
  ] },
];

// 40 fictional references. [7] and [21] are the "et al." citations on page iii.
const surnames = ['Hale', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Adeyemi', 'Kowalski', 'Ferreira', 'Novak', 'Iyer',
  'Brennan', 'Castillo', 'Duarte', 'Eriksen', 'Fischer', 'Grant', 'Haddad', 'Ivanova', 'Jensen', 'Kerr'];
const topics = ['marginal annotation', 'rereading academic papers', 'selection gestures', 'spaced review', 'reading order in two-column layouts',
  'colour coding in study notes', 'navigation by place', 'text extraction from PDF', 'sentence boundary detection', 'interleaved reading'];
const venues = ['Journal of Reading Studies', 'Proceedings of the Conference on Documents', 'Annals of Information Design', 'Transactions on Text'];
function reference(n) {
  const first = n === 7 ? 'Hale' : n === 21 ? 'Okafor' : surnames[(n * 7) % surnames.length];
  const second = surnames[(n * 3 + 5) % surnames.length];
  const third = surnames[(n * 11 + 2) % surnames.length];
  const initials = (k) => `${String.fromCharCode(65 + ((n + k) * 5) % 26)}.`;
  const authors = n % 3 === 1 && n !== 7 && n !== 21 ? `${initials(0)} ${first} and ${initials(1)} ${second}` : `${initials(0)} ${first}, ${initials(1)} ${second} and ${initials(2)} ${third}`;
  return `[${n}] ${authors}. A study of ${topics[n % topics.length]}. ${venues[n % venues.length]}, ${1 + n % 9}(${1 + n % 4}):${10 + n * 3}–${18 + n * 3}, ${1990 + (n * 7) % 35}. doi:10.5555/rs.${1000 + n}`;
}

// ── Drawing ───────────────────────────────────────────────────────────────────────────────────────────────────────
function wrap(text, font, size, width, firstIndent = 0) {
  const lines = [];
  let line = '';
  const fits = (candidate) => font.widthOfTextAtSize(candidate, size) <= width - (lines.length ? 0 : firstIndent);
  for (const word of text.split(' ')) {
    const forced = word.indexOf('|-');
    if (forced >= 0) {
      const head = `${word.slice(0, forced)}-`;
      const tail = word.slice(forced + 2);
      if (line && !fits(`${line} ${head}`)) { lines.push(line); line = ''; }
      lines.push(line ? `${line} ${head}` : head);
      line = tail;
      continue;
    }
    const next = line ? `${line} ${word}` : word;
    if (line && !fits(next)) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const NO_LINE_START = '，。！？；：、”）';
function wrapChinese(text, perLine, firstIndent = 0) {
  const chars = [...text];
  const lines = [];
  for (let i = 0; i < chars.length;) {
    let end = Math.min(i + perLine - (lines.length ? 0 : firstIndent), chars.length);
    if (end < chars.length && NO_LINE_START.includes(chars[end])) end++;
    lines.push(chars.slice(i, end).join(''));
    i = end;
  }
  return lines;
}

function utf16Hex(text) {
  let hex = '';
  for (const char of text) hex += char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  return hex;
}

// Body lines are justified, as typeset papers are: every line but a paragraph's last ends exactly at the column's
// right edge. Each word is placed by its own x, with the last word set flush right, so pdf.js measures the same edge
// for every line (word spacing through Tw comes out up to 1.15 pt long there). The extractor finds column gutters
// from that shared edge.
function drawJustified(page, lines, x, y, { font = serif, size = BODY, lead = LEAD, width = CW, indent = 0, firstIndent = 0 } = {}) {
  lines.forEach((line, index) => {
    const offset = index ? indent : firstIndent;
    const words = line.split(' ');
    if (index === lines.length - 1 || words.length < 2) {
      page.drawText(line, { x: x + offset, y: y - size, size, font });
    } else {
      const sizes = words.map((word) => font.widthOfTextAtSize(word, size));
      const gap = (width - offset - sizes.reduce((sum, w) => sum + w, 0)) / (words.length - 1);
      let left = x + offset;
      words.forEach((word, i) => {
        const at = i === words.length - 1 ? x + width - sizes[i] : left;
        page.drawText(word, { x: at, y: y - size, size, font });
        left += sizes[i] + gap;
      });
    }
    y -= lead;
  });
  return y;
}

function blockHeight(block) {
  switch (block.kind) {
    case 'heading': return HEADING_LINES * (block.grid ?? LEAD);
    case 'paragraph': return wrap(block.text, serif, BODY, CW, block.indent).length * LEAD;
    case 'chinese': return wrapChinese(block.text, Math.floor(CW / BODY) - 1, 2).length * LEAD;
    case 'equation': return 3 * LEAD;
    case 'figure': return onGrid(128 + wrap(block.caption, serif, 9, CW).length * 11 + 10);
    case 'table': return onGrid(16 + block.rows.length * 14 + 12);
    default: return 0;
  }
}

function drawBlock(page, block, x, y) {
  switch (block.kind) {
    case 'heading': {
      page.drawText(block.text, { x, y: y - (block.grid ?? HEADING_BEFORE) - block.size, size: block.size, font: block.font });
      return y - blockHeight(block);
    }
    case 'paragraph': {
      return drawJustified(page, wrap(block.text, serif, BODY, CW, block.indent), x, y, { firstIndent: block.indent });
    }
    case 'chinese': {
      page.node.setFontDictionary(PDFName.of('FCJK'), cjkFont);
      for (const [index, line] of wrapChinese(block.text, Math.floor(CW / BODY) - 1, 2).entries()) {
        page.pushOperators(beginText(), setFontAndSize('FCJK', BODY), moveText(x + (index ? 0 : 2 * BODY), y - BODY),
          showText(PDFHexString.of(utf16Hex(line))), endText());
        y -= LEAD;
      }
      return y;
    }
    case 'equation': {
      const size = 11;
      const width = block.segments.reduce((sum, [font, text]) => sum + font.widthOfTextAtSize(text, size), 0);
      let cx = x + (CW - width) / 2;
      const baseline = y - 23;
      for (const [font, text] of block.segments) {
        page.drawText(text, { x: cx, y: baseline, size, font });
        cx += font.widthOfTextAtSize(text, size);
      }
      // The number sits 1 pt inside the column edge, so the equation row never reaches the gutter (see `strict`).
      page.drawText(block.number, { x: x + CW - 1 - serif.widthOfTextAtSize(block.number, BODY), y: baseline, size: BODY, font: serif });
      return y - blockHeight(block);
    }
    case 'figure': {
      const start = y;
      const top = y - 6;
      page.drawRectangle({ x, y: top - 116, width: CW, height: 116, borderColor: rgb(0.35, 0.35, 0.35), borderWidth: 0.8, color: rgb(0.95, 0.95, 0.93) });
      const bar = (CW - 40) / block.bars.length;
      block.bars.forEach((value, index) => page.drawRectangle({
        x: x + 20 + index * bar + 4, y: top - 106, width: bar - 8, height: 90 * value, color: rgb(0.55, 0.55, 0.52),
      }));
      y = top - 128;
      for (const line of wrap(block.caption, serif, 9, CW)) { page.drawText(line, { x, y: y - 9, size: 9, font: serif }); y -= 11; }
      return start - blockHeight(block);
    }
    case 'table': {
      const start = y;
      page.drawText(block.caption, { x, y: y - 9, size: 9, font: serif });
      y -= 16;
      const columns = [0, 110, 170];
      for (const [index, row] of block.rows.entries()) {
        if (index < 2) page.drawLine({ start: { x, y }, end: { x: x + CW, y }, thickness: 0.6 });
        row.forEach((cell, column) => page.drawText(cell, { x: x + 4 + columns[column], y: y - 10, size: 9, font: index ? serif : bold }));
        y -= 14;
      }
      page.drawLine({ start: { x, y }, end: { x: x + CW, y }, thickness: 0.6 });
      return start - blockHeight(block);
    }
    default: throw new Error(`unknown block ${block.kind}`);
  }
}

function referencesHeight(from, to) {
  let height = 0;
  for (let n = from; n <= to; n++) height += wrap(reference(n), serif, 8.5, CW - 10).length * 11;
  return height;
}

function drawReferences(page, x, y, from, to) {
  for (let n = from; n <= to; n++) {
    y = drawJustified(page, wrap(reference(n), serif, 8.5, CW - 10), x, y, { size: 8.5, lead: 11, indent: 10 });
  }
  return y;
}

for (const spec of pages) {
  const page = doc.addPage([W, H]);
  page.drawText(spec.label, { x: W / 2 - serif.widthOfTextAtSize(spec.label, 9) / 2, y: 30, size: 9, font: serif });
  if (spec.title) {
    let y = TOP;
    page.drawText('Slow Reading at Scale', { x: M, y: y - 22, size: 22, font: bold }); y -= 34;
    page.drawText('Margins, Marks and Second Passes', { x: M, y: y - 14, size: 14, font: italic }); y -= 36;
    page.drawText('Mary Somerville   Charles Babbage   Émilie du Châtelet', { x: M, y: y - 11, size: 11, font: serif }); y -= 16;
    page.drawText('Society for Careful Readers · Technical Report 28 · 2026', { x: M, y: y - 9, size: 9, font: serif }); y -= 40;
    page.drawText('Abstract', { x: M, y: y - 12, size: 12, font: bold }); y -= 26;
    for (const line of wrap('Readers return to the papers they care about, yet their tools treat every visit as the first. We describe four small aids for the return: selecting a sentence or paragraph with more clicks, a second pass that walks a reader’s own marks in reading order, placeholders that keep up to three places, and a page field that understands printed labels, sections and figures. In a study with twenty-four readers, finding a remembered passage took a median of 9 s with the aids and 31 s without them. None of the aids changes the document or sends its text anywhere.', serif, BODY, W - 2 * M)) {
      page.drawText(line, { x: M, y: y - BODY, size: BODY, font: serif }); y -= LEAD;
    }
    y -= 10;
    page.drawText('Keywords: annotation, rereading, selection, navigation', { x: M, y: y - 9, size: 9, font: italic });
    continue;
  }
  let column = 0;
  let y = TOP;
  let previous;
  const bottoms = [TOP, TOP];
  for (const listed of spec.blocks) {
    const block = listed.kind === 'paragraph'
      ? { ...listed, indent: previous && previous.kind !== 'heading' ? PARINDENT : 0 } : listed;
    if (listed.kind !== 'column-break') previous = listed;
    if (block.kind === 'column-break') {
      if (column === 1) throw new Error(`page ${spec.label}: a third column`);
      column = 1; y = TOP; continue;
    }
    const x = M + column * (CW + G);
    if (block.kind === 'references') {
      if (y - referencesHeight(block.from, block.to) < BOTTOM) throw new Error(`page ${spec.label}: references ${block.from}–${block.to} do not fit`);
      y = drawReferences(page, x, y, block.from, block.to);
      continue;
    }
    if (y - blockHeight(block) < BOTTOM) throw new Error(`page ${spec.label}: "${block.text ?? block.kind}" does not fit in column ${column + 1}`);
    if (spec.strict && column === 1 && block.kind === 'heading') throw new Error(`page ${spec.label}: a heading in the right column`);
    // An indented first line that ends a sentence reads to the extractor as a paragraph of its own.
    const first = block.kind === 'paragraph' && block.indent ? wrap(block.text, serif, BODY, CW, block.indent)[0]
      : block.kind === 'chinese' ? wrapChinese(block.text, Math.floor(CW / BODY) - 1, 2)[0] : undefined;
    if (first && /[.!?。！？:]$/.test(first)) throw new Error(`page ${spec.label}: the first line of "${block.text.slice(0, 40)}…" ends a sentence`);
    y = drawBlock(page, block, x, y);
    bottoms[column] = y;
  }
  if (spec.strict && bottoms[1] > bottoms[0]) throw new Error(`page ${spec.label}: the right column is shorter than the left`);
}
if (doc.getPageCount() !== 16) throw new Error(`expected 16 pages, wrote ${doc.getPageCount()}`);

// Page labels: i–iv, then 1–12.
doc.catalog.set(PDFName.of('PageLabels'), doc.context.obj({ Nums: [0, { S: 'r' }, 4, { S: 'D' }] }));

mkdirSync(dir, { recursive: true });
const out = join(dir, FILE);
await writeWidths();
writeFileSync(out, await doc.save({ useObjectStreams: false }));
console.log('wrote', out);
