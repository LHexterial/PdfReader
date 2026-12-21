import type { PageTextLayout } from '../../src/core/pdf/extractParagraphs';
import type { PageTextModel } from '../../src/types';

/*
 * Phase 28 test paper as plain data (brief §9, work order WP0 step 7), so tests need no PDF.
 *
 * Source: design/phase28/tools/make-paper.mjs ("Slow Reading at Scale", 16 pages, labels i–iv then 1–12).
 * `models` and `layouts` are pages 3, 4 and 9 exactly as the app reads them: captured from `extractPageLayout`
 * (pdf.js, with the app's CMaps) and `splitSentences`, coordinates normalized to the page and rounded to 6 places.
 * Paragraphs keep the extractor's order (by top edge, so the two columns interleave). Tokens are left empty: no
 * Phase 28 consumer reads them; call `tokenize(text, sentences)` from src/core/text/tokens.ts if a test needs them.
 *
 * `sentences` are the 60 hand-labelled sentences for WP3's acceptance (brief R6): each was written as a whole
 * sentence when the paper was authored, then located in the extracted paragraph text. Two things in the Chinese
 * paragraph come from the app's own text cleaning, not from the paper: full-width ，！？ read as , ! ?, and each line
 * join inside a sentence reads as a space ("阅读 顺序"). The labels follow the extracted text.
 *
 * To regenerate after changing the paper's prose: run make-paper.mjs, load the PDF with pdf.js in Node, run
 * `extractPageLayout` and `splitSentences` on pages 3, 4 and 9, and rewrite this file (WP0 notes, "Fixture").
 * tests/phase28Paper.test.ts checks the labels against the models and the models against today's splitter.
 */

export const PAPER28_FILE = 'slow-reading-at-scale.pdf';
export const PAPER28_PAGE_COUNT = 16;
/** The physical pages `models` and `layouts` hold, in that order. */
export const PAPER28_MODEL_PAGES = [3, 4, 9] as const;
export type Paper28ModelPage = (typeof PAPER28_MODEL_PAGES)[number];

type Rect = readonly [x: number, y: number, width: number, height: number];
type Paragraph = readonly [index: number, rect: Rect, text: string, sentences: readonly (readonly [start: number, end: number])[]];
/** `flags`: 1 noise, 2 mathLike. */
type Line = readonly [rect: Rect, baseline: number, fontHeight: number, fontName: string, flags: number, text: string];
type Gutter = readonly [left: number, right: number, top: number, bottom: number];

const box = ([x, y, width, height]: Rect) => ({ x, y, width, height });

function page(pageNumber: number, lineHeight: number, gutters: readonly Gutter[], paragraphs: readonly Paragraph[],
  lines: readonly Line[]): { model: PageTextModel; layout: PageTextLayout } {
  return {
    model: {
      pageNumber,
      paragraphs: paragraphs.map(([index, rect, text, sentences]) => ({
        index, text, rect: box(rect), sentences: sentences.map(([start, end]) => ({ start, end })), tokens: [],
      })),
    },
    layout: {
      lineHeight,
      columnGutters: gutters.map(([left, right, top, bottom]) => ({ left, right, top, bottom })),
      paragraphs: paragraphs.map(([index, rect, text]) => ({ pageNumber, index, text, rect: box(rect) })),
      visualLines: lines.map(([rect, baseline, fontHeight, fontName, flags, text]) => ({
        text, rect: box(rect), baseline, fontHeight, noise: (flags & 1) > 0, mathLike: (flags & 2) > 0, fontName,
      })),
    },
  };
}

const pages = [
  page(3, 0.016414, [
    [0.486601, 0.514706, 0.084596, 0.376263],
  ], [
    [0, [0.514706, 0.068182, 0.397059, 0.078283], 'What does a second pass add? It turns scattered marks into a short list of places worth revisiting. A reader who walks that list in order sees the argument again, but only through the passages that mattered to them. The rest of the page stays dim until they choose to return to it.', [[0, 28], [29, 99], [100, 215], [216, 281]]],
    [1, [0.088235, 0.084596, 0.197137, 0.015152], 'How to read this report', [[0, 23]]],
    [2, [0.088235, 0.117424, 0.397467, 0.094697], 'This report is written for readers who return to the same paper more than once. Each section can be read on its own, and the margins carry most of the cross-references. Where a claim depends on an earlier result, we say so in the sentence that makes it. Nothing in the method requires special equipment, e.g. a second screen or a printed copy.', [[0, 79], [80, 168], [169, 253], [254, 343]]],
    [3, [0.514706, 0.150253, 0.397059, 0.078283], 'We use three terms throughout. A mark is any highlight, underline or note that a reader leaves on the page. A pass is one walk through a document, from the first page to the last or through a chosen subset. A unit is the stretch of text a gesture selects: a word, a sentence or a paragraph.', [[0, 30], [31, 107], [108, 206], [207, 290]]],
    [4, [0.088235, 0.215909, 0.397059, 0.078283], 'Readers differ in how they mark a text. Some underline nearly everything on a first pass, i.e. they mark to stay awake rather than to remember. Others write only a question mark beside a passage that puzzles them. Both habits are useful, but they serve different later tasks.', [[0, 39], [40, 143], [144, 213], [214, 275]]],
    [5, [0.514706, 0.232323, 0.397059, 0.078283], 'Numbers are reported with approx. 95% intervals unless stated otherwise. All page references use the printed folios, so a reference to page 4 means the page labelled 4, not the fourth page of the file. Dr. Somerville ran the reading sessions; Prof. Babbage built the tools.', [[0, 72], [73, 201], [202, 273]]],
    [6, [0.088235, 0.29798, 0.398366, 0.078283], 'Earlier studies of annotation by Hale et al. [7] and Okafor et al. [21] counted marks per page. Their counts were high on first reading and fell sharply after the second pass. We repeat that measurement with digital copies and find the same shape, shown in Fig. 3 on page 6.', [[0, 95], [96, 175], [176, 274]]],
    [7, [0.514706, 0.314394, 0.397059, 0.061869], 'Readers who start with the results can skip ahead without losing the thread. Each result is restated where it is used, so that a reader who arrives from the margin of another paper is never left without context.', [[0, 76], [77, 211]]],
    [8, [0.493868, 0.950758, 0.012265, 0.011364], 'iii', [[0, 3]]],
  ], [
    [[0.534314, 0.068182, 0.377451, 0.012626], 0.080808, 0.012626, 'g_d0_f1', 0, 'What does a second pass add? It turns scattered marks'],
    [[0.088235, 0.084596, 0.197137, 0.015152], 0.099747, 0.015152, 'g_d0_f2', 0, 'How to read this report'],
    [[0.514706, 0.084596, 0.397059, 0.012626], 0.097222, 0.012626, 'g_d0_f1', 0, 'into a short list of places worth revisiting. A reader who'],
    [[0.514706, 0.10101, 0.397059, 0.012626], 0.113636, 0.012626, 'g_d0_f1', 0, 'walks that list in order sees the argument again, but only'],
    [[0.088235, 0.117424, 0.397059, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'This report is written for readers who return to the same'],
    [[0.514706, 0.117424, 0.397059, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'through the passages that mattered to them. The rest of the'],
    [[0.088235, 0.133838, 0.397467, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'paper more than once. Each section can be read on its own,'],
    [[0.514706, 0.133838, 0.306814, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'page stays dim until they choose to return to it.'],
    [[0.088235, 0.150253, 0.397059, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'and the margins carry most of the cross-references. Where a'],
    [[0.534314, 0.150253, 0.377451, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'We use three terms throughout. A mark is any highlight,'],
    [[0.088235, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'claim depends on an earlier result, we say so in the sentence'],
    [[0.514706, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'underline or note that a reader leaves on the page. A pass is'],
    [[0.088235, 0.183081, 0.397059, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'that makes it. Nothing in the method requires special'],
    [[0.514706, 0.183081, 0.397059, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'one walk through a document, from the first page to the last'],
    [[0.088235, 0.199495, 0.326716, 0.012626], 0.212121, 0.012626, 'g_d0_f1', 0, 'equipment, e.g. a second screen or a printed copy.'],
    [[0.514706, 0.199495, 0.397059, 0.012626], 0.212121, 0.012626, 'g_d0_f1', 0, 'or through a chosen subset. A unit is the stretch of text a'],
    [[0.107843, 0.215909, 0.377451, 0.012626], 0.228535, 0.012626, 'g_d0_f1', 0, 'Readers differ in how they mark a text. Some underline'],
    [[0.514706, 0.215909, 0.326683, 0.012626], 0.228535, 0.012626, 'g_d0_f1', 0, 'gesture selects: a word, a sentence or a paragraph.'],
    [[0.088235, 0.232323, 0.397059, 0.012626], 0.244949, 0.012626, 'g_d0_f1', 0, 'nearly everything on a first pass, i.e. they mark to stay'],
    [[0.534314, 0.232323, 0.377451, 0.012626], 0.244949, 0.012626, 'g_d0_f1', 0, 'Numbers are reported with approx. 95% intervals unless'],
    [[0.088235, 0.248737, 0.397059, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'awake rather than to remember. Others write only a question'],
    [[0.514706, 0.248737, 0.397059, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'stated otherwise. All page references use the printed folios,'],
    [[0.088235, 0.265152, 0.397059, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'mark beside a passage that puzzles them. Both habits are'],
    [[0.514706, 0.265152, 0.397059, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'so a reference to page 4 means the page labelled 4, not the'],
    [[0.088235, 0.281566, 0.274085, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'useful, but they serve different later tasks.'],
    [[0.514706, 0.281566, 0.397059, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'fourth page of the file. Dr. Somerville ran the reading'],
    [[0.107843, 0.29798, 0.377451, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'Earlier studies of annotation by Hale et al. [7] and Okafor'],
    [[0.514706, 0.29798, 0.253725, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'sessions; Prof. Babbage built the tools.'],
    [[0.088235, 0.314394, 0.397059, 0.012626], 0.32702, 0.012626, 'g_d0_f1', 0, 'et al. [21] counted marks per page. Their counts were high'],
    [[0.534314, 0.314394, 0.377451, 0.012626], 0.32702, 0.012626, 'g_d0_f1', 0, 'Readers who start with the results can skip ahead without'],
    [[0.088235, 0.330808, 0.398366, 0.012626], 0.343434, 0.012626, 'g_d0_f1', 0, 'on first reading and fell sharply after the second pass. We'],
    [[0.514706, 0.330808, 0.397059, 0.012626], 0.343434, 0.012626, 'g_d0_f1', 0, 'losing the thread. Each result is restated where it is used, so'],
    [[0.088235, 0.347222, 0.397059, 0.012626], 0.359848, 0.012626, 'g_d0_f1', 0, 'repeat that measurement with digital copies and find the'],
    [[0.514706, 0.347222, 0.397059, 0.012626], 0.359848, 0.012626, 'g_d0_f1', 0, 'that a reader who arrives from the margin of another paper is'],
    [[0.088235, 0.363636, 0.256422, 0.012626], 0.376263, 0.012626, 'g_d0_f1', 0, 'same shape, shown in Fig. 3 on page 6.'],
    [[0.514706, 0.363636, 0.172451, 0.012626], 0.376263, 0.012626, 'g_d0_f1', 0, 'never left without context.'],
    [[0.493868, 0.950758, 0.012265, 0.011364], 0.962121, 0.011364, 'g_d0_f1', 0, 'iii'],
  ]),
  page(4, 0.016414, [
    [0.485948, 0.514706, 0.084596, 0.359848],
  ], [
    [0, [0.514706, 0.068182, 0.397059, 0.078283], 'Each figure and table is referred to by number. Figure 1 shows the margin of a single annotated page. Fig. 3 compares first and second passes across all readers, and Table 1 lists the papers they read. Equations are numbered on the right, e.g. Eq. (1) on page 4.', [[0, 47], [48, 101], [102, 201], [202, 262]]],
    [1, [0.088235, 0.084596, 0.148118, 0.015152], 'A note on the text', [[0, 18]]],
    [2, [0.088235, 0.117424, 0.397059, 0.078283], 'Long words are hyphenated at line ends, as in print, and the hyphen is not part of the word. The extraction pipeline must therefore rejoin a word such as representation when it is split across two lines. Spaces at line ends are restored in the same way.', [[0, 92], [93, 203], [204, 253]]],
    [3, [0.514706, 0.150253, 0.397059, 0.078283], 'Cross-references to pages use the printed folios throughout. The front matter is numbered in roman numerals and the main text from 1, so the page labelled 1 is the fifth page of the file. Readers who type a page number should therefore be offered both readings when they differ.', [[0, 60], [61, 187], [188, 278]]],
    [4, [0.088235, 0.199495, 0.397059, 0.078283], 'Sentences in this report sometimes end with a citation [12]. Others end inside quotation marks, as when a reader writes "check this later." A few end with a parenthetical remark (see the notes on page 7). The tools should treat each of these as one complete sentence.', [[0, 60], [61, 139], [140, 204], [205, 267]]],
    [5, [0.514706, 0.232323, 0.397059, 0.061869], 'Footnotes are avoided. Where a remark would interrupt the argument, it appears in parentheses instead, as in the sentence above about folios. Notes that readers wrote in their own copies are quoted only with their permission.', [[0, 22], [23, 141], [142, 225]]],
    [6, [0.088235, 0.281566, 0.397712, 0.078283], 'Decimal numbers such as 0.35 and 2.5 never end a sentence. Neither do section numbers like 3.2 or version strings like v1.2.0. A sentence may also run across several lines of a narrow column without any change to its meaning, as this one does on most screens and in print.', [[0, 58], [59, 126], [127, 272]]],
    [7, [0.514706, 0.29798, 0.397059, 0.061869], 'Quotations from those notes keep their spelling and punctuation. Where a note was written in shorthand, we expand it in square brackets, so that a reader can tell our words from theirs at a glance.', [[0, 64], [65, 197]]],
    [8, [0.494463, 0.950758, 0.011441, 0.011364], 'iv', [[0, 2]]],
  ], [
    [[0.534314, 0.068182, 0.377451, 0.012626], 0.080808, 0.012626, 'g_d0_f1', 0, 'Each figure and table is referred to by number. Figure 1'],
    [[0.088235, 0.084596, 0.148118, 0.015152], 0.099747, 0.015152, 'g_d0_f2', 0, 'A note on the text'],
    [[0.514706, 0.084596, 0.397059, 0.012626], 0.097222, 0.012626, 'g_d0_f1', 0, 'shows the margin of a single annotated page. Fig. 3'],
    [[0.514706, 0.10101, 0.397059, 0.012626], 0.113636, 0.012626, 'g_d0_f1', 0, 'compares first and second passes across all readers, and'],
    [[0.088235, 0.117424, 0.397059, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'Long words are hyphenated at line ends, as in print, and the'],
    [[0.514706, 0.117424, 0.397059, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'Table 1 lists the papers they read. Equations are numbered'],
    [[0.088235, 0.133838, 0.397059, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'hyphen is not part of the word. The extraction pipeline must'],
    [[0.514706, 0.133838, 0.228268, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'on the right, e.g. Eq. (1) on page 4.'],
    [[0.088235, 0.150253, 0.397059, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'therefore rejoin a word such as repre-'],
    [[0.534314, 0.150253, 0.377451, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'Cross-references to pages use the printed folios'],
    [[0.088235, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'sentation when it is split across two lines. Spaces at line'],
    [[0.514706, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'throughout. The front matter is numbered in roman'],
    [[0.088235, 0.183081, 0.224608, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'ends are restored in the same way.'],
    [[0.514706, 0.183081, 0.397059, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'numerals and the main text from 1, so the page labelled 1 is'],
    [[0.107843, 0.199495, 0.377451, 0.012626], 0.212121, 0.012626, 'g_d0_f1', 0, 'Sentences in this report sometimes end with a citation'],
    [[0.514706, 0.199495, 0.397059, 0.012626], 0.212121, 0.012626, 'g_d0_f1', 0, 'the fifth page of the file. Readers who type a page number'],
    [[0.088235, 0.215909, 0.397059, 0.012626], 0.228535, 0.012626, 'g_d0_f1', 0, '[12]. Others end inside quotation marks, as when a reader'],
    [[0.514706, 0.215909, 0.386144, 0.012626], 0.228535, 0.012626, 'g_d0_f1', 0, 'should therefore be offered both readings when they differ.'],
    [[0.088235, 0.232323, 0.397059, 0.012626], 0.244949, 0.012626, 'g_d0_f1', 0, 'writes “check this later.” A few end with a parenthetical'],
    [[0.534314, 0.232323, 0.377451, 0.012626], 0.244949, 0.012626, 'g_d0_f1', 0, 'Footnotes are avoided. Where a remark would interrupt'],
    [[0.088235, 0.248737, 0.397059, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'remark (see the notes on page 7). The tools should treat each'],
    [[0.514706, 0.248737, 0.397059, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'the argument, it appears in parentheses instead, as in the'],
    [[0.088235, 0.265152, 0.225065, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'of these as one complete sentence.'],
    [[0.514706, 0.265152, 0.397059, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'sentence above about folios. Notes that readers wrote in'],
    [[0.107843, 0.281566, 0.377451, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'Decimal numbers such as 0.35 and 2.5 never end a'],
    [[0.514706, 0.281566, 0.360801, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'their own copies are quoted only with their permission.'],
    [[0.088235, 0.29798, 0.397304, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'sentence. Neither do section numbers like 3.2 or version'],
    [[0.534314, 0.29798, 0.377451, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'Quotations from those notes keep their spelling and'],
    [[0.088235, 0.314394, 0.397712, 0.012626], 0.32702, 0.012626, 'g_d0_f1', 0, 'strings like v1.2.0. A sentence may also run across several'],
    [[0.514706, 0.314394, 0.397059, 0.012626], 0.32702, 0.012626, 'g_d0_f1', 0, 'punctuation. Where a note was written in shorthand, we'],
    [[0.088235, 0.330808, 0.397059, 0.012626], 0.343434, 0.012626, 'g_d0_f1', 0, 'lines of a narrow column without any change to its meaning,'],
    [[0.514706, 0.330808, 0.397059, 0.012626], 0.343434, 0.012626, 'g_d0_f1', 0, 'expand it in square brackets, so that a reader can tell our'],
    [[0.088235, 0.347222, 0.295, 0.012626], 0.359848, 0.012626, 'g_d0_f1', 0, 'as this one does on most screens and in print.'],
    [[0.514706, 0.347222, 0.194216, 0.012626], 0.359848, 0.012626, 'g_d0_f1', 0, 'words from theirs at a glance.'],
    [[0.494463, 0.950758, 0.011441, 0.011364], 0.962121, 0.011364, 'g_d0_f1', 0, 'iv'],
  ]),
  page(9, 0.016414, [
    [0.485948, 0.514706, 0.084596, 0.310606],
    [0.485294, 0.514706, 0.363636, 0.425505],
  ], [
    [0, [0.514706, 0.068182, 0.397386, 0.061869], 'Readers can also narrow a pass, keeping only the colours they care about. Someone who used amber for claims and sky for methods might walk only the claims first. The filter changes the plan but never the marks themselves.', [[0, 73], [74, 161], [162, 221]]],
    [1, [0.088235, 0.084596, 0.128213, 0.013258], '3.2 Second passes', [[0, 17]]],
    [2, [0.088235, 0.117424, 0.397712, 0.078283], 'A second pass visits only the passages a reader marked. The plan is a list of stops in reading order, one per mark. Within a page, stops follow the columns from top to bottom, left column first. Across pages, they follow the page order of the file.', [[0, 55], [56, 115], [116, 194], [195, 248]]],
    [3, [0.514706, 0.133838, 0.397059, 0.061869], 'The same rules hold for the rare papers in our corpus that are set in three columns. A three-column page is read column by column, exactly as a two-column page is, and its stops follow the same order.', [[0, 84], [85, 200]]],
    [4, [0.514706, 0.199495, 0.397304, 0.061869], 'A mark that spans a column break is split into two separate stops. A reader who highlighted the end of one column and the start of the next therefore visits both halves in order, without a jump back to the first.', [[0, 66], [67, 212]]],
    [5, [0.088235, 0.215909, 0.133448, 0.012626], '3.2.1 Reading order', [[0, 19]]],
    [6, [0.088235, 0.248737, 0.397059, 0.061869], 'Column order is not always obvious. A wide figure can span both columns, and a caption may sit between them. We sort stops by column, then by the top of their first line, and break ties by their left edge.', [[0, 35], [36, 108], [109, 205]]],
    [7, [0.514706, 0.265152, 0.397059, 0.061869], 'Several readers annotated papers written partly in Chinese. Sentence boundaries there are marked by full-width punctuation rather than by spaces. The paragraph below is taken from one of their copies.', [[0, 59], [60, 145], [146, 200]]],
    [8, [0.185212, 0.329545, 0.298448, 0.013889], 'order(m) = c(m) × H + y(m)', [[0, 26]]],
    [9, [0.514706, 0.330808, 0.375817, 0.045455], '第二遍阅读只看读者自己标出的段落。它按阅读 顺序排列,不会跳过任何一处标注!为什么不把整页 重读一遍?因为标注已经替读者做了选择。', [[0, 17], [17, 38], [38, 51], [51, 65]]],
    [10, [0.088235, 0.363636, 0.397059, 0.061869], 'Here c(m) is the column index of mark m, H is the page height and y(m) is the top of the mark. Because every term is known when the page is laid out, the plan costs only a sort. On our longest paper it took under 4 ms per page.', [[0, 94], [95, 177], [178, 227]]],
    [11, [0.514706, 0.380051, 0.397059, 0.078283], 'Selection treats each of these as one sentence, ending at the full stop, the exclamation mark or the question mark. A triple click anywhere in the second sentence therefore selects it alone, and a fourth click selects the whole paragraph.', [[0, 115], [116, 238]]],
    [12, [0.514706, 0.462121, 0.397386, 0.061869], 'Lines that mix the two scripts are handled in the same way: a sentence ends at whichever mark closes it, full width or not, and a Latin abbreviation inside it, e.g. a figure number, never ends it.', [[0, 196]]],
  ], [
    [[0.534314, 0.068182, 0.377451, 0.012626], 0.080808, 0.012626, 'g_d0_f1', 0, 'Readers can also narrow a pass, keeping only the colours'],
    [[0.088235, 0.084596, 0.128213, 0.013258], 0.097854, 0.013258, 'g_d0_f2', 0, '3.2 Second passes'],
    [[0.514706, 0.084596, 0.397059, 0.012626], 0.097222, 0.012626, 'g_d0_f1', 0, 'they care about. Someone who used amber for claims and'],
    [[0.514706, 0.10101, 0.397386, 0.012626], 0.113636, 0.012626, 'g_d0_f1', 0, 'sky for methods might walk only the claims first. The filter'],
    [[0.088235, 0.117424, 0.397059, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'A second pass visits only the passages a reader marked. The'],
    [[0.514706, 0.117424, 0.323105, 0.012626], 0.130051, 0.012626, 'g_d0_f1', 0, 'changes the plan but never the marks themselves.'],
    [[0.088235, 0.133838, 0.397712, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'plan is a list of stops in reading order, one per mark. Within'],
    [[0.534314, 0.133838, 0.377451, 0.012626], 0.146465, 0.012626, 'g_d0_f1', 0, 'The same rules hold for the rare papers in our corpus that'],
    [[0.088235, 0.150253, 0.397059, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'a page, stops follow the columns from top to bottom, left'],
    [[0.514706, 0.150253, 0.397059, 0.012626], 0.162879, 0.012626, 'g_d0_f1', 0, 'are set in three columns. A three-column page is read'],
    [[0.088235, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'column first. Across pages, they follow the page order of the'],
    [[0.514706, 0.166667, 0.397059, 0.012626], 0.179293, 0.012626, 'g_d0_f1', 0, 'column by column, exactly as a two-column page is, and its'],
    [[0.088235, 0.183081, 0.025866, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'file.'],
    [[0.514706, 0.183081, 0.184706, 0.012626], 0.195707, 0.012626, 'g_d0_f1', 0, 'stops follow the same order.'],
    [[0.534314, 0.199495, 0.377614, 0.012626], 0.212121, 0.012626, 'g_d0_f1', 0, 'A mark that spans a column break is split into two'],
    [[0.088235, 0.215909, 0.133448, 0.012626], 0.228535, 0.012626, 'g_d0_f4', 0, '3.2.1 Reading order'],
    [[0.514706, 0.215909, 0.397059, 0.012626], 0.228535, 0.012626, 'g_d0_f1', 0, 'separate stops. A reader who highlighted the end of one'],
    [[0.514706, 0.232323, 0.397304, 0.012626], 0.244949, 0.012626, 'g_d0_f1', 0, 'column and the start of the next therefore visits both halves'],
    [[0.088235, 0.248737, 0.397059, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'Column order is not always obvious. A wide figure can span'],
    [[0.514706, 0.248737, 0.268676, 0.012626], 0.261364, 0.012626, 'g_d0_f1', 0, 'in order, without a jump back to the first.'],
    [[0.088235, 0.265152, 0.397059, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'both columns, and a caption may sit between them. We sort'],
    [[0.534314, 0.265152, 0.377451, 0.012626], 0.277778, 0.012626, 'g_d0_f1', 0, 'Several readers annotated papers written partly in'],
    [[0.088235, 0.281566, 0.397059, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'stops by column, then by the top of their first line, and break'],
    [[0.514706, 0.281566, 0.397059, 0.012626], 0.294192, 0.012626, 'g_d0_f1', 0, 'Chinese. Sentence boundaries there are marked by'],
    [[0.088235, 0.29798, 0.142042, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'ties by their left edge.'],
    [[0.514706, 0.29798, 0.397059, 0.012626], 0.310606, 0.012626, 'g_d0_f1', 0, 'full-width punctuation rather than by spaces. The paragraph'],
    [[0.514706, 0.314394, 0.259575, 0.012626], 0.32702, 0.012626, 'g_d0_f1', 0, 'below is taken from one of their copies.'],
    [[0.185212, 0.329545, 0.298448, 0.013889], 0.343434, 0.013758, 'g_d0_f1', 2, 'order(m) = c(m) × H + y(m) (5)'],
    [[0.547386, 0.330808, 0.343137, 0.012626], 0.343434, 0.012626, 'g_d0_f6', 0, '第二遍阅读只看读者自己标出的段落。它按阅读'],
    [[0.514706, 0.347222, 0.375817, 0.012626], 0.359848, 0.012626, 'g_d0_f6', 0, '顺序排列，不会跳过任何一处标注！为什么不把整页'],
    [[0.107843, 0.363636, 0.377451, 0.012626], 0.376263, 0.012626, 'g_d0_f1', 0, 'Here c(m) is the column index of mark m, H is the page'],
    [[0.514706, 0.363636, 0.310458, 0.012626], 0.376263, 0.012626, 'g_d0_f6', 0, '重读一遍？因为标注已经替读者做了选择。'],
    [[0.088235, 0.380051, 0.397059, 0.012626], 0.392677, 0.012626, 'g_d0_f1', 0, 'height and y(m) is the top of the mark. Because every term'],
    [[0.534314, 0.380051, 0.377451, 0.012626], 0.392677, 0.012626, 'g_d0_f1', 0, 'Selection treats each of these as one sentence, ending at'],
    [[0.088235, 0.396465, 0.397059, 0.012626], 0.409091, 0.012626, 'g_d0_f1', 0, 'is known when the page is laid out, the plan costs only a'],
    [[0.514706, 0.396465, 0.397059, 0.012626], 0.409091, 0.012626, 'g_d0_f1', 0, 'the full stop, the exclamation mark or the question mark. A'],
    [[0.088235, 0.412879, 0.357157, 0.012626], 0.425505, 0.012626, 'g_d0_f1', 0, 'sort. On our longest paper it took under 4 ms per page.'],
    [[0.514706, 0.412879, 0.397059, 0.012626], 0.425505, 0.012626, 'g_d0_f1', 0, 'triple click anywhere in the second sentence therefore'],
    [[0.514706, 0.429293, 0.397059, 0.012626], 0.441919, 0.012626, 'g_d0_f1', 0, 'selects it alone, and a fourth click selects the whole'],
    [[0.514706, 0.445707, 0.069412, 0.012626], 0.458333, 0.012626, 'g_d0_f1', 0, 'paragraph.'],
    [[0.534314, 0.462121, 0.377451, 0.012626], 0.474747, 0.012626, 'g_d0_f1', 0, 'Lines that mix the two scripts are handled in the same'],
    [[0.514706, 0.478535, 0.397059, 0.012626], 0.491162, 0.012626, 'g_d0_f1', 0, 'way: a sentence ends at whichever mark closes it, full width'],
    [[0.514706, 0.494949, 0.397386, 0.012626], 0.507576, 0.012626, 'g_d0_f1', 0, 'or not, and a Latin abbreviation inside it, e.g. a figure'],
    [[0.514706, 0.511364, 0.14567, 0.012626], 0.52399, 0.012626, 'g_d0_f1', 0, 'number, never ends it.'],
    [[0.496324, 0.950758, 0.007353, 0.011364], 0.962121, 0.011364, 'g_d0_f1', 1, '5'],
  ]),
];

/** Text models of pages 3, 4 and 9 (PAPER28_MODEL_PAGES). */
export const models: PageTextModel[] = pages.map(({ model }) => model);
/** Layouts of pages 3, 4 and 9, with `visualLines` and `columnGutters`. */
export const layouts: PageTextLayout[] = pages.map(({ layout }) => layout);
export const modelFor = (pageNumber: Paper28ModelPage) => models[PAPER28_MODEL_PAGES.indexOf(pageNumber)];
export const layoutFor = (pageNumber: Paper28ModelPage) => layouts[PAPER28_MODEL_PAGES.indexOf(pageNumber)];

/** The page labels, from the paper's /PageLabels: i–iv, then 1–12. */
export const labels: readonly string[] = ['i', 'ii', 'iii', 'iv', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

export interface Paper28Heading { title: string; depth: 1 | 2 | 3; pageNumber: number }
/** Every heading, in document order: what `inferOutline` finds on the paper (it has no PDF outline). */
export const outline: readonly Paper28Heading[] = [
  { title: 'Abstract', depth: 1, pageNumber: 1 },
  { title: 'Preface', depth: 1, pageNumber: 2 },
  { title: 'How to read this report', depth: 1, pageNumber: 3 },
  { title: 'A note on the text', depth: 1, pageNumber: 4 },
  { title: '1 Introduction', depth: 1, pageNumber: 5 },
  { title: '1.1 Motivation', depth: 2, pageNumber: 5 },
  { title: '1.2 Contributions', depth: 2, pageNumber: 5 },
  { title: '2 Background', depth: 1, pageNumber: 6 },
  { title: '2.1 Marks in the margin', depth: 2, pageNumber: 6 },
  { title: '2.2 Rereading', depth: 2, pageNumber: 7 },
  { title: '2.2.1 Spacing effects', depth: 3, pageNumber: 7 },
  { title: '2.2.2 Interleaving', depth: 3, pageNumber: 7 },
  { title: '3 Method', depth: 1, pageNumber: 8 },
  { title: '3.1 Sentence units', depth: 2, pageNumber: 8 },
  { title: '3.2 Second passes', depth: 2, pageNumber: 9 },
  { title: '3.2.1 Reading order', depth: 3, pageNumber: 9 },
  { title: '4 Experiments', depth: 1, pageNumber: 10 },
  { title: '4.1 Readers and papers', depth: 2, pageNumber: 10 },
  { title: '4.2 Results', depth: 2, pageNumber: 11 },
  { title: '5 Discussion', depth: 1, pageNumber: 12 },
  { title: '5.1 Limitations', depth: 2, pageNumber: 12 },
  { title: '6 Conclusion', depth: 1, pageNumber: 13 },
  { title: 'Acknowledgements', depth: 1, pageNumber: 13 },
  { title: 'Data availability', depth: 1, pageNumber: 13 },
  { title: 'References', depth: 1, pageNumber: 14 },
  { title: 'A Notation', depth: 1, pageNumber: 16 },
  { title: 'B Reading sessions', depth: 1, pageNumber: 16 },
];

export type Paper28SentenceTag = 'abbreviation' | 'after-equation' | 'after-heading' | 'citation' | 'cjk' | 'colon'
  | 'column-top' | 'decimal' | 'hyphenation' | 'line-join-space' | 'multi-line' | 'paragraph-end' | 'parenthesis'
  | 'question' | 'quote' | 'short';
export interface Paper28Sentence {
  page: Paper28ModelPage;
  /** `TextParagraph.index` on that page. */
  paragraph: number;
  /** Offsets into the paragraph's `text`. */
  start: number;
  end: number;
  text: string;
  tags: readonly Paper28SentenceTag[];
}
/** The 60 hand-labelled sentences (WP3 accept 1). */
export const sentences: readonly Paper28Sentence[] = [
  { page: 3, paragraph: 0, start: 0, end: 28, text: 'What does a second pass add?', tags: ['question', 'column-top'] },
  { page: 3, paragraph: 0, start: 29, end: 99, text: 'It turns scattered marks into a short list of places worth revisiting.', tags: [] },
  { page: 3, paragraph: 0, start: 100, end: 215, text: 'A reader who walks that list in order sees the argument again, but only through the passages that mattered to them.', tags: [] },
  { page: 3, paragraph: 0, start: 216, end: 281, text: 'The rest of the page stays dim until they choose to return to it.', tags: ['paragraph-end'] },
  { page: 3, paragraph: 2, start: 0, end: 79, text: 'This report is written for readers who return to the same paper more than once.', tags: ['after-heading'] },
  { page: 3, paragraph: 2, start: 80, end: 168, text: 'Each section can be read on its own, and the margins carry most of the cross-references.', tags: [] },
  { page: 3, paragraph: 2, start: 169, end: 253, text: 'Where a claim depends on an earlier result, we say so in the sentence that makes it.', tags: [] },
  { page: 3, paragraph: 2, start: 254, end: 343, text: 'Nothing in the method requires special equipment, e.g. a second screen or a printed copy.', tags: ['abbreviation'] },
  { page: 3, paragraph: 3, start: 0, end: 30, text: 'We use three terms throughout.', tags: ['short'] },
  { page: 3, paragraph: 3, start: 31, end: 107, text: 'A mark is any highlight, underline or note that a reader leaves on the page.', tags: [] },
  { page: 3, paragraph: 3, start: 108, end: 206, text: 'A pass is one walk through a document, from the first page to the last or through a chosen subset.', tags: [] },
  { page: 3, paragraph: 3, start: 207, end: 290, text: 'A unit is the stretch of text a gesture selects: a word, a sentence or a paragraph.', tags: ['colon'] },
  { page: 3, paragraph: 4, start: 0, end: 39, text: 'Readers differ in how they mark a text.', tags: [] },
  { page: 3, paragraph: 4, start: 40, end: 143, text: 'Some underline nearly everything on a first pass, i.e. they mark to stay awake rather than to remember.', tags: ['abbreviation'] },
  { page: 3, paragraph: 4, start: 144, end: 213, text: 'Others write only a question mark beside a passage that puzzles them.', tags: [] },
  { page: 3, paragraph: 4, start: 214, end: 275, text: 'Both habits are useful, but they serve different later tasks.', tags: ['paragraph-end'] },
  { page: 3, paragraph: 5, start: 0, end: 72, text: 'Numbers are reported with approx. 95% intervals unless stated otherwise.', tags: ['abbreviation'] },
  { page: 3, paragraph: 5, start: 73, end: 201, text: 'All page references use the printed folios, so a reference to page 4 means the page labelled 4, not the fourth page of the file.', tags: [] },
  { page: 3, paragraph: 5, start: 202, end: 273, text: 'Dr. Somerville ran the reading sessions; Prof. Babbage built the tools.', tags: ['abbreviation'] },
  { page: 3, paragraph: 6, start: 0, end: 95, text: 'Earlier studies of annotation by Hale et al. [7] and Okafor et al. [21] counted marks per page.', tags: ['abbreviation', 'citation'] },
  { page: 3, paragraph: 6, start: 96, end: 175, text: 'Their counts were high on first reading and fell sharply after the second pass.', tags: [] },
  { page: 3, paragraph: 6, start: 176, end: 274, text: 'We repeat that measurement with digital copies and find the same shape, shown in Fig. 3 on page 6.', tags: ['abbreviation'] },
  { page: 3, paragraph: 7, start: 0, end: 76, text: 'Readers who start with the results can skip ahead without losing the thread.', tags: [] },
  { page: 3, paragraph: 7, start: 77, end: 211, text: 'Each result is restated where it is used, so that a reader who arrives from the margin of another paper is never left without context.', tags: ['paragraph-end'] },
  { page: 4, paragraph: 0, start: 0, end: 47, text: 'Each figure and table is referred to by number.', tags: ['column-top'] },
  { page: 4, paragraph: 0, start: 48, end: 101, text: 'Figure 1 shows the margin of a single annotated page.', tags: [] },
  { page: 4, paragraph: 0, start: 102, end: 201, text: 'Fig. 3 compares first and second passes across all readers, and Table 1 lists the papers they read.', tags: ['abbreviation'] },
  { page: 4, paragraph: 0, start: 202, end: 262, text: 'Equations are numbered on the right, e.g. Eq. (1) on page 4.', tags: ['abbreviation'] },
  { page: 4, paragraph: 2, start: 0, end: 92, text: 'Long words are hyphenated at line ends, as in print, and the hyphen is not part of the word.', tags: ['after-heading'] },
  { page: 4, paragraph: 2, start: 93, end: 203, text: 'The extraction pipeline must therefore rejoin a word such as representation when it is split across two lines.', tags: ['hyphenation'] },
  { page: 4, paragraph: 2, start: 204, end: 253, text: 'Spaces at line ends are restored in the same way.', tags: [] },
  { page: 4, paragraph: 3, start: 0, end: 60, text: 'Cross-references to pages use the printed folios throughout.', tags: [] },
  { page: 4, paragraph: 3, start: 61, end: 187, text: 'The front matter is numbered in roman numerals and the main text from 1, so the page labelled 1 is the fifth page of the file.', tags: [] },
  { page: 4, paragraph: 3, start: 188, end: 278, text: 'Readers who type a page number should therefore be offered both readings when they differ.', tags: [] },
  { page: 4, paragraph: 4, start: 0, end: 60, text: 'Sentences in this report sometimes end with a citation [12].', tags: ['citation'] },
  { page: 4, paragraph: 4, start: 61, end: 139, text: 'Others end inside quotation marks, as when a reader writes "check this later."', tags: ['quote'] },
  { page: 4, paragraph: 4, start: 140, end: 204, text: 'A few end with a parenthetical remark (see the notes on page 7).', tags: ['parenthesis'] },
  { page: 4, paragraph: 4, start: 205, end: 267, text: 'The tools should treat each of these as one complete sentence.', tags: [] },
  { page: 4, paragraph: 5, start: 0, end: 22, text: 'Footnotes are avoided.', tags: ['short'] },
  { page: 4, paragraph: 5, start: 23, end: 141, text: 'Where a remark would interrupt the argument, it appears in parentheses instead, as in the sentence above about folios.', tags: [] },
  { page: 4, paragraph: 5, start: 142, end: 225, text: 'Notes that readers wrote in their own copies are quoted only with their permission.', tags: [] },
  { page: 4, paragraph: 6, start: 0, end: 58, text: 'Decimal numbers such as 0.35 and 2.5 never end a sentence.', tags: ['decimal'] },
  { page: 4, paragraph: 6, start: 59, end: 126, text: 'Neither do section numbers like 3.2 or version strings like v1.2.0.', tags: ['decimal'] },
  { page: 4, paragraph: 6, start: 127, end: 272, text: 'A sentence may also run across several lines of a narrow column without any change to its meaning, as this one does on most screens and in print.', tags: ['multi-line'] },
  { page: 4, paragraph: 7, start: 0, end: 64, text: 'Quotations from those notes keep their spelling and punctuation.', tags: [] },
  { page: 4, paragraph: 7, start: 65, end: 197, text: 'Where a note was written in shorthand, we expand it in square brackets, so that a reader can tell our words from theirs at a glance.', tags: [] },
  { page: 9, paragraph: 0, start: 0, end: 73, text: 'Readers can also narrow a pass, keeping only the colours they care about.', tags: ['column-top'] },
  { page: 9, paragraph: 2, start: 0, end: 55, text: 'A second pass visits only the passages a reader marked.', tags: ['after-heading'] },
  { page: 9, paragraph: 2, start: 116, end: 194, text: 'Within a page, stops follow the columns from top to bottom, left column first.', tags: [] },
  { page: 9, paragraph: 3, start: 85, end: 200, text: 'A three-column page is read column by column, exactly as a two-column page is, and its stops follow the same order.', tags: [] },
  { page: 9, paragraph: 4, start: 67, end: 212, text: 'A reader who highlighted the end of one column and the start of the next therefore visits both halves in order, without a jump back to the first.', tags: ['multi-line'] },
  { page: 9, paragraph: 6, start: 0, end: 35, text: 'Column order is not always obvious.', tags: ['after-heading', 'short'] },
  { page: 9, paragraph: 10, start: 0, end: 94, text: 'Here c(m) is the column index of mark m, H is the page height and y(m) is the top of the mark.', tags: ['after-equation'] },
  { page: 9, paragraph: 10, start: 178, end: 227, text: 'On our longest paper it took under 4 ms per page.', tags: ['paragraph-end'] },
  { page: 9, paragraph: 9, start: 0, end: 17, text: '第二遍阅读只看读者自己标出的段落。', tags: ['cjk'] },
  { page: 9, paragraph: 9, start: 17, end: 38, text: '它按阅读 顺序排列,不会跳过任何一处标注!', tags: ['cjk', 'line-join-space'] },
  { page: 9, paragraph: 9, start: 38, end: 51, text: '为什么不把整页 重读一遍?', tags: ['cjk', 'question', 'line-join-space'] },
  { page: 9, paragraph: 9, start: 51, end: 65, text: '因为标注已经替读者做了选择。', tags: ['cjk', 'paragraph-end'] },
  { page: 9, paragraph: 11, start: 116, end: 238, text: 'A triple click anywhere in the second sentence therefore selects it alone, and a fourth click selects the whole paragraph.', tags: [] },
  { page: 9, paragraph: 12, start: 0, end: 196, text: 'Lines that mix the two scripts are handled in the same way: a sentence ends at whichever mark closes it, full width or not, and a Latin abbreviation inside it, e.g. a figure number, never ends it.', tags: ['abbreviation', 'colon'] },
];
