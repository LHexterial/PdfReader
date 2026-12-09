import { keepsLineEndHyphen } from './cleanPdfText';

/**
 * Phase 15 · clean copy. Turns the lines of a PDF text selection into the text a reader expects to paste: hard line
 * breaks joined, words broken by the typesetter rejoined, one blank line between paragraphs, running heads and page
 * numbers dropped when the selection crosses pages, and display math kept line by line.
 */

export interface CopyLine {
  text: string;
  /** Physical page number. */
  page: number;
  /** Top, left and font height as fractions of the unrotated page. */
  top: number;
  left: number;
  height: number;
  /** Index of the cached layout paragraph holding the line, when the page layout is known. */
  paragraph?: number;
  /** The layout marks the line as display math. */
  math?: boolean;
  /** The layout marks the line as a running head, footer or page number. */
  noise?: boolean;
  /** The source already knows a paragraph starts here (a blank line in plain text, for example). */
  breakBefore?: boolean;
}

export interface CleanCopy {
  text: string;
  html: string;
}

const LIGATURES: Record<string, string> = {
  '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'st', '\ufb06': 'st',
};
const CJK = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]';
const CJK_END = new RegExp(CJK + '$', 'u');
const CJK_START = new RegExp('^' + CJK, 'u');
const CJK_PUNCTUATION = '[（）［］｛｝〈〉《》「」『』【】〔〕〖〗〘〙〚〛。，、；：？！％“”‘’—…]';
const CJK_PUNCTUATION_END = new RegExp(CJK_PUNCTUATION + '$', 'u');
const CJK_PUNCTUATION_START = new RegExp('^' + CJK_PUNCTUATION, 'u');
const SENTENCE_END = /[.!?:;。！？：；]["'”’)\]]*$/;
const MATH_SYMBOLS = /[=<>≤≥≈≠±×÷+−∗·∑∏∫∂∇√∞∈∉⊂⊆∪∩∀∃→←↔⇒⇔^_|]/gu;
/** Lines this close to the page top or bottom are candidates for running heads and footers. */
const BAND = 0.08;

function tidyLine(text: string) {
  return text.replace(/[\ufb00-\ufb06]/g, (ligature) => LIGATURES[ligature])
    .replace(/[‐‑]/g, '-').replace(/[^\S\n]+/g, ' ').trim();
}

/** Display math without layout help: short, symbol-dense and with few running words. */
export function looksLikeMath(text: string) {
  const compact = text.replace(/\s/g, '');
  if (compact.length < 3) return false;
  const symbols = compact.match(MATH_SYMBOLS)?.length ?? 0;
  const words = text.match(/\p{L}{4,}/gu)?.length ?? 0;
  return symbols >= 2 && symbols / compact.length > 0.12 && words <= 2;
}

function isPageNumber(text: string) {
  return /^(?:[-–—]\s*)?(?:\d{1,4}|[ivxlcdm]{1,7})(?:\s*[-–—])?$/i.test(text)
    || /^(?:page|p\.)\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(text);
}

export function bandKey(text: string) {
  return text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
}

/** Identifies the page band that can contain running furniture. */
export function copyLineBand(top: number, height: number) {
  return top < BAND ? 'top' : top + height > 1 - BAND ? 'bottom' : undefined;
}

/** Drops running heads, footers and page numbers, but only from a selection that crosses pages. */
function dropPageFurniture(lines: CopyLine[]) {
  const pages = new Set(lines.map(({ page }) => page));
  if (pages.size < 2) return lines;
  const keyPages = new Map<string, Set<number>>();
  for (const line of lines) {
    const band = copyLineBand(line.top, line.height);
    if (!band) continue;
    const key = band + bandKey(line.text);
    if (!keyPages.has(key)) keyPages.set(key, new Set());
    keyPages.get(key)!.add(line.page);
  }
  return lines.filter((line) => {
    const band = copyLineBand(line.top, line.height);
    return !band || !(line.noise || isPageNumber(line.text) || (keyPages.get(band + bandKey(line.text))?.size ?? 0) > 1);
  });
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/** Typical distance between consecutive lines of one paragraph, from the selection itself. */
function linePitch(lines: CopyLine[]) {
  const gaps: number[] = [];
  for (let index = 1; index < lines.length; index++) {
    const previous = lines[index - 1];
    const line = lines[index];
    const gap = line.top - previous.top;
    if (line.page === previous.page && gap > 0 && gap < Math.max(line.height, previous.height) * 3) gaps.push(gap);
  }
  return median(gaps);
}

function crossesColumnOrPage(previous: CopyLine, line: CopyLine, blockLeft: number) {
  const height = Math.max(line.height, previous.height);
  return line.page !== previous.page || (line.left - blockLeft > 0.2 && line.top <= previous.top + height * 0.5)
    || (Math.abs(line.left - blockLeft) > 0.2 && line.top < previous.top - height * 0.5);
}

function startsParagraph(previous: CopyLine, line: CopyLine, blockLeft: number, pitch: number, across: boolean) {
  if (line.breakBefore) return true;
  const ended = SENTENCE_END.test(previous.text);
  // Text flowing into the next column or page usually carries on mid-sentence.
  if (across) return ended;
  if (line.paragraph !== undefined && previous.paragraph !== undefined) return line.paragraph !== previous.paragraph;
  const gap = line.top - previous.top;
  if (pitch > 0 && gap > pitch * 1.6) return true;
  const smaller = Math.min(line.height, previous.height);
  if (smaller > 0 && Math.abs(line.height - previous.height) > smaller * 0.35) return true;
  return ended && line.left - blockLeft > Math.max(line.height, previous.height) * 0.8;
}

/** Joins the next line of a paragraph onto the text so far. */
function joinLine(text: string, next: string) {
  if (!text) return next;
  if (text.endsWith('\u00ad')) return text.slice(0, -1) + next;
  if (/\p{N}-$/u.test(text) && /^[\p{L}\p{N}]/u.test(next)
    || /[\p{L}\p{N}]-$/u.test(text) && /^\p{N}/u.test(next)) return text + next;
  const hyphen = /(-?)(\p{L}+)-$/u.exec(text);
  const following = /^\p{L}+/u.exec(next);
  if (hyphen && following) {
    const [, chain, prefix] = hyphen;
    const suffix = following[0];
    const keep = chain || /^\p{L}$/u.test(prefix) || /^\p{Lu}\p{Ll}/u.test(suffix) || keepsLineEndHyphen(prefix, suffix);
    return text.slice(0, -1) + (keep ? '-' : '') + next;
  }
  if (CJK_PUNCTUATION_END.test(text) || CJK_PUNCTUATION_START.test(next)
    || (CJK_END.test(text) && CJK_START.test(next))) return text + next;
  return text + ' ' + next;
}

interface Block {
  text: string;
  math: boolean;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
}

/** Lines of a selection, in reading order, to clean paste text and matching HTML paragraphs. */
export function cleanCopiedText(input: readonly CopyLine[]): CleanCopy {
  const lines = dropPageFurniture(input.map((line) => ({ ...line, text: tidyLine(line.text) }))
    .filter(({ text }) => text));
  const pitch = linePitch(lines);
  const blocks: Block[] = [];
  let blockLeft = 0;
  let previous: CopyLine | undefined;
  for (const line of lines) {
    const math = line.math ?? looksLikeMath(line.text);
    const current = blocks.at(-1);
    const across = Boolean(previous && crossesColumnOrPage(previous, line, blockLeft));
    if (current && previous && math && current.math && !line.breakBefore && line.page === previous.page) {
      current.text += '\n' + line.text;
    } else if (!current || !previous || math || current.math || startsParagraph(previous, line, blockLeft, pitch, across)) {
      blocks.push({ text: line.text, math });
      blockLeft = line.left;
    } else {
      current.text = joinLine(current.text, line.text);
      blockLeft = across ? line.left : Math.min(blockLeft, line.left);
    }
    previous = line;
  }
  for (const block of blocks) block.text = block.text.replace(/\u00ad/g, '');
  return {
    text: blocks.map(({ text }) => text).join('\n\n'),
    html: blocks.map(({ text, math }) => math
      ? `<pre>${escapeHtml(text)}</pre>`
      : `<p>${escapeHtml(text)}</p>`).join(''),
  };
}

/**
 * Lines from plain text that already marks lines with "\n" and paragraphs with a blank line, as the selection
 * reader does. Geometry is synthetic, so only the text rules apply.
 */
export function linesFromText(text: string, page = 1): CopyLine[] {
  const lines: CopyLine[] = [];
  let breakBefore = false;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) {
      breakBefore = lines.length > 0;
      continue;
    }
    lines.push({ text: raw, page, top: 0.5, left: 0.1, height: 0.01, breakBefore });
    breakBefore = false;
  }
  return lines;
}
