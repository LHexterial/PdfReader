import type { InferredOutline, OutlineEdits, OutlineItem } from '../../types';
import type { LayoutLine, PageTextLayout } from './extractParagraphs';

/**
 * Phase 15 · a table of contents for PDFs without bookmarks, read from the page layout: numbered or larger,
 * bolder lines with room above them, checked as a sequence ("2.1" after "2") so numbered lists drop out.
 */

/** Bump when the rules change, so stored results are recomputed. */
export const INFER_OUTLINE_ALGORITHM = 1;
/** Documents longer than this are scanned only this far. */
export const INFER_OUTLINE_PAGE_LIMIT = 600;
const MAX_DEPTH = 3;
const BAND = 0.06;

export interface InferPage {
  pageNumber: number;
  layout: PageTextLayout;
}

interface Line extends LayoutLine {
  page: number;
  pitch: number;
}

interface Heading {
  title: string;
  page: number;
  top: number;
  depth: number;
  /** Section numbers, for sequence checks; letters count from 1001 and Roman numerals as plain numbers. */
  numbers?: number[];
  kind: 'arabic' | 'letter' | 'roman' | 'cjk' | 'none';
  size: number;
}

const SECTION_NAMES = new RegExp('^(?:abstract|introduction|background|related work|preliminaries|'
  + 'method(?:s|ology)?|approach|experiments?|experimental (?:setup|results)|evaluation|results|discussion|'
  + 'limitations|conclusions?|future work|references|bibliography|acknowledge?ments?|appendix|appendices)\\b', 'i');
const CJK_SECTION_NAMES = /^(?:摘\s*要|引\s*言|绪\s*论|前\s*言|相关工作|研究方法|方\s*法|实\s*验|结\s*果|讨\s*论|结\s*论|总\s*结|参考文献|致\s*谢|附\s*录)/;
const CAPTION = /^(?:fig(?:ure)?|table|tab|algorithm|listing|scheme|图|表|算法)\s*\.?\s*[\dA-Z]/i;
const CJK_NUMERALS = '〇一二三四五六七八九十百';

function cjkNumber(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let digit = 0;
  for (const character of text) {
    const value = CJK_NUMERALS.indexOf(character);
    if (value === 10 || value === 11) {
      total += (digit || 1) * (value === 10 ? 10 : 100);
      digit = 0;
    } else digit = value;
  }
  return total + digit;
}

function romanNumber(text: string) {
  const values: Record<string, number> = { I: 1, V: 5, X: 10 };
  let total = 0;
  for (let index = 0; index < text.length; index++) {
    const value = values[text[index]];
    total += value < (values[text[index + 1]] ?? 0) ? -value : value;
  }
  return total;
}

/** Section numbering at the start of a line, and the title after it. */
export function parseNumbering(text: string): { numbers: number[]; kind: Heading['kind']; rest: string } | undefined {
  let match = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(?=[\p{Lu}\p{Lo}])(.*)$/u.exec(text);
  if (match) return { numbers: match[1].split('.').map(Number), kind: 'arabic', rest: match[2] };
  // Roman before letters: "I." opens a section far more often than it marks appendix I.
  match = /^([IVX]{1,5})\.\s+(?=\p{Lu})(.*)$/u.exec(text);
  if (match) return { numbers: [romanNumber(match[1])], kind: 'roman', rest: match[2] };
  match = /^([A-Z])((?:\.\d{1,2}){0,3})(\.?)\s+(?=\p{Lu})(.*)$/u.exec(text);
  // A lone capital without a dot is too often an article ("A Simple Method").
  if (match && (match[2] || match[3])) {
    return { numbers: [1000 + match[1].charCodeAt(0) - 64, ...match[2].split('.').slice(1).map(Number)], kind: 'letter', rest: match[4] };
  }
  match = /^第\s*([〇一二三四五六七八九十百\d]+)\s*[章部]\s*(.*)$/u.exec(text);
  if (match) return { numbers: [cjkNumber(match[1])], kind: 'cjk', rest: match[2] };
  match = /^第\s*([〇一二三四五六七八九十百\d]+)\s*节\s*(.*)$/u.exec(text);
  if (match) return { numbers: [0, cjkNumber(match[1])], kind: 'cjk', rest: match[2] };
  match = /^([一二三四五六七八九十]+)\s*[、．.]\s*(.*)$/u.exec(text);
  if (match) return { numbers: [cjkNumber(match[1])], kind: 'cjk', rest: match[2] };
  return undefined;
}

function isSectionName(text: string) {
  const words = text.split(/\s+/).length;
  return (SECTION_NAMES.test(text) && words <= 6) || (CJK_SECTION_NAMES.test(text) && [...text].length <= 12);
}

function weightedMedian(values: { value: number; weight: number }[]) {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const half = sorted.reduce((sum, { weight }) => sum + weight, 0) / 2;
  let total = 0;
  for (const { value, weight } of sorted) {
    total += weight;
    if (total >= half) return value;
  }
  return 0;
}

/** Text that repeats at the same height on three or more pages is a running head or footer. */
function repeatedKeys(lines: readonly Line[]) {
  const pages = new Map<string, Set<number>>();
  for (const line of lines) {
    const key = `${Math.round(line.rect.y * 50)}:${line.text.toLowerCase().replace(/\d+/g, '#')}`;
    if (!pages.has(key)) pages.set(key, new Set());
    pages.get(key)!.add(line.page);
  }
  return new Set([...pages].filter(([, set]) => set.size >= 3).map(([key]) => key));
}

function shortEnough(text: string) {
  const cjk = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  if (cjk > text.length / 2) return [...text].length <= 30;
  return text.split(/\s+/).length <= 12;
}

/** Whether the lines above leave room for a heading: no line, or a gap of 1.2 line pitches or more. */
function roomAbove(line: Line, previous: Line | undefined) {
  if (!previous) return true;
  return line.baseline - previous.baseline >= line.pitch * 1.2;
}

/** The nearest line above on the same page that overlaps horizontally (the same column). */
function lineAbove(line: Line, pageLines: readonly Line[]) {
  let best: Line | undefined;
  for (const other of pageLines) {
    if (other === line || other.baseline >= line.baseline - 1e-6) continue;
    const overlap = Math.min(other.rect.x + other.rect.width, line.rect.x + line.rect.width) - Math.max(other.rect.x, line.rect.x);
    if (overlap <= 0) continue;
    if (!best || other.baseline > best.baseline) best = other;
  }
  return best;
}

/** Keeps numbered headings that form a plausible sequence; a stray "7." in body text drops out. */
function checkSequence(headings: Heading[]) {
  const path: number[] = [];
  const kept: Heading[] = [];
  let romanSections = false;
  for (const heading of headings) {
    if (!heading.numbers) {
      kept.push(heading);
      continue;
    }
    let numbers = heading.numbers;
    if (heading.kind === 'roman') romanSections = true;
    // IEEE style: "I. INTRODUCTION" then "A. Background" — letters are subsections of the Roman section.
    if (heading.kind === 'letter' && romanSections && numbers.length === 1 && path.length) {
      numbers = [path[0], numbers[0] - 1000];
    }
    // "第二节" under "第一章" counts from the chapter on the path.
    if (heading.kind === 'cjk' && numbers[0] === 0) numbers = [path[0] ?? 1, numbers[1]];
    const depth = numbers.length - 1;
    const parentMatches = numbers.slice(0, depth).every((value, index) => path[index] === value);
    const previous = path[depth];
    const value = numbers[depth];
    const first = previous === undefined && (value <= 2 || (value > 1000 && value <= 1002) || (depth > 0 && value <= 2));
    const next = previous !== undefined && value > previous && value <= previous + 2;
    if (depth >= MAX_DEPTH || !parentMatches || !(first || next)) continue;
    path.length = depth;
    path.push(value);
    kept.push({ ...heading, numbers, depth });
  }
  return kept;
}

function itemId(heading: Heading) {
  return `inferred-${heading.page}-${Math.round(heading.top * 1000)}`;
}

function nest(headings: readonly Heading[]): OutlineItem[] {
  const root: OutlineItem[] = [];
  const stack: { depth: number; item: OutlineItem }[] = [];
  for (const heading of headings) {
    const item: OutlineItem = {
      id: itemId(heading), title: heading.title, pageNumber: heading.page, items: [], top: heading.top, source: 'inferred',
    };
    while (stack.length && stack.at(-1)!.depth >= heading.depth) stack.pop();
    (stack.at(-1)?.item.items ?? root).push(item);
    stack.push({ depth: heading.depth, item });
  }
  return root;
}

/** Headings from page layouts in page order. Returns an empty list when fewer than two headings are found. */
export function inferOutline(pages: readonly InferPage[]): OutlineItem[] {
  const lines: Line[] = [];
  for (const { pageNumber, layout } of pages) {
    for (const line of layout.visualLines ?? []) {
      lines.push({ ...line, text: line.text.replace(/\s+/g, ' ').trim(), page: pageNumber, pitch: 0 });
    }
  }
  const body = lines.filter(({ noise, mathLike }) => !noise && !mathLike);
  if (!body.length) return [];
  const bodySize = weightedMedian(body.map((line) => ({ value: line.fontHeight, weight: line.text.length })));
  const fontWeights = new Map<string, number>();
  for (const line of body) if (line.fontName) fontWeights.set(line.fontName, (fontWeights.get(line.fontName) ?? 0) + line.text.length);
  const bodyFont = [...fontWeights].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const line of lines) {
    line.pitch = pages.find(({ pageNumber }) => pageNumber === line.page)?.layout.lineHeight ?? bodySize * 1.2;
  }
  const repeated = repeatedKeys(lines);
  const firstPage = pages[0]?.pageNumber;
  const firstPageLines = lines.filter(({ page }) => page === firstPage);
  const titleSize = Math.max(0, ...firstPageLines.map(({ fontHeight }) => fontHeight));
  const byPage = new Map<number, Line[]>();
  for (const line of lines) {
    if (!byPage.has(line.page)) byPage.set(line.page, []);
    byPage.get(line.page)!.push(line);
  }

  const candidates: Heading[] = [];
  for (const line of lines) {
    const { text, rect, page, fontHeight } = line;
    if (line.noise || line.mathLike || !text || !/\p{L}/u.test(text)) continue;
    if (rect.y < BAND || rect.y + rect.height > 1 - BAND) continue;
    if (repeated.has(`${Math.round(rect.y * 50)}:${text.toLowerCase().replace(/\d+/g, '#')}`)) continue;
    // The paper's title: the largest type on the first page.
    if (page === firstPage && titleSize >= bodySize * 1.3 && fontHeight >= titleSize * 0.92) continue;
    if (CAPTION.test(text) || !shortEnough(text) || /[.,;:，。；：、]$/.test(text)) continue;
    if (!roomAbove(line, lineAbove(line, byPage.get(page) ?? []))) continue;
    const numbering = parseNumbering(text);
    const named = isSectionName(numbering?.rest ?? text);
    const big = fontHeight >= bodySize * 1.15;
    const bold = Boolean(line.fontName && bodyFont && line.fontName !== bodyFont);
    const accepted = numbering
      ? numbering.rest.length > 0 && (big || bold || named || numbering.kind === 'cjk')
      : named || big;
    if (!accepted) continue;
    candidates.push({
      title: text, page, top: rect.y, size: fontHeight, depth: numbering ? numbering.numbers.length - 1 : 0,
      numbers: numbering?.numbers, kind: numbering?.kind ?? 'none',
    });
  }

  // A heading style is used more than once; a single large line (a pull quote, a logo) is not one.
  const sizeOnly = candidates.filter(({ kind, title }) => kind === 'none' && !isSectionName(title));
  const recurring = sizeOnly.filter((heading) =>
    sizeOnly.some((other) => other !== heading && Math.abs(other.size - heading.size) <= heading.size * 0.05));
  const headings = checkSequence(candidates.filter((heading) => heading.kind !== 'none'
    || isSectionName(heading.title) || recurring.includes(heading)));

  // Unnumbered headings: depth by size, largest first, beside any numbered top level.
  const numbered = headings.some(({ numbers }) => numbers);
  const sizes = [...new Set(headings.filter(({ numbers }) => !numbers).map(({ size }) => Math.round(size * 2000)))]
    .sort((a, b) => b - a);
  for (const heading of headings) {
    if (heading.numbers) continue;
    heading.depth = numbered || isSectionName(heading.title) ? 0
      : Math.min(sizes.indexOf(Math.round(heading.size * 2000)), MAX_DEPTH - 1);
  }
  return headings.length >= 2 ? nest(headings) : [];
}

/** The outline with the reader's renames and removals applied; removing an item removes its children. */
export function applyOutlineEdits(items: readonly OutlineItem[], edits?: OutlineEdits): OutlineItem[] {
  if (!edits) return [...items];
  const removed = new Set(edits.removed ?? []);
  return items.filter(({ id }) => !removed.has(id)).map((item) => ({
    ...item,
    title: edits.renamed?.[item.id] ?? item.title,
    items: applyOutlineEdits(item.items, edits),
  }));
}

/** The outline to show for a stored record, or undefined when it is stale, hidden or empty. */
export function storedInferredOutline(record: InferredOutline | undefined) {
  if (!record || record.algorithm !== INFER_OUTLINE_ALGORITHM || record.hidden) return undefined;
  return applyOutlineEdits(record.items, record.edits);
}
