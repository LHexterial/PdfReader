import type { InferredOutline, OutlineEdits, OutlineItem } from '../../types';
import { isCaptionParagraph } from './pageFigures';
import type { LayoutLine, PageTextLayout } from './extractParagraphs';

/**
 * Phase 15 · a table of contents for PDFs without bookmarks, read from the page layout: numbered or larger,
 * bolder lines with room above them, checked as a sequence ("2.1" after "2") so numbered lists drop out.
 */

/** Bump when the rules change, so stored results are recomputed. */
export const INFER_OUTLINE_ALGORITHM = 2;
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
  left: number;
  named: boolean;
  dotless?: boolean;
  explicitAppendix?: boolean;
  depth: number;
  /** Section numbers, for sequence checks; letters count from 1001 and Roman numerals as plain numbers. */
  numbers?: number[];
  kind: 'arabic' | 'letter' | 'roman' | 'cjk' | 'none';
  size: number;
}

const SECTION_NAMES = new RegExp('^(?:abstract|introduction|background|related work|preliminaries|'
  + 'method(?:s|ology)?|approach|experiments?|experimental (?:setup|results)|evaluation|results|discussion|'
  + 'limitations|conclusions?(?: and future work)?|future work|references|bibliography|acknowledge?ments?|appendix|appendices|algorithms|figures|tables|tabular data|listings|schemes)$', 'i');
const CJK_SECTION_NAMES = /^(?:摘\s*要|引\s*言|绪\s*论|前\s*言|相关工作|研究方法|方\s*法|实\s*验|结\s*果|讨\s*论|结\s*论|总\s*结|参考文献|致\s*谢|附\s*录)$/;
const CJK_NUMERALS = '〇一二三四五六七八九十百零';
const END_MATTER = /^(?:references|bibliography|appendix|appendices|参考文献|附\s*录)$/i;

function cjkNumber(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let digit = 0;
  for (const character of text) {
    const value = character === '零' ? 0 : CJK_NUMERALS.indexOf(character);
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

interface Numbering {
  numbers: number[];
  kind: Heading['kind'];
  rest: string;
  explicitAppendix?: boolean;
  dotless?: boolean;
}

function letterNumbering(letter: string, suffix: string, rest: string): Numbering {
  return { numbers: [1001 + letter.charCodeAt(0) - 65, ...suffix.split('.').slice(1).map(Number)], kind: 'letter', rest };
}

/** Section numbering at the start of a line, and the title after it. */
export function parseNumbering(text: string): Numbering | undefined {
  let match = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([\p{L}\p{N}].*)$/u.exec(text);
  if (match) return { numbers: match[1].split('.').map(Number), kind: 'arabic', rest: match[2] };
  match = /^Appendix\s+([A-Z])((?:\.\d{1,2}){0,3})(?:[.:]?\s+(.*))?$/u.exec(text);
  if (match) return { ...letterNumbering(match[1], match[2], match[3] || text), explicitAppendix: true };
  // Roman before letters: "I." opens a section far more often than it marks appendix I.
  match = /^([IVX]{1,5})\.\s+(\p{Lu}.*)$/u.exec(text);
  if (match) return { numbers: [romanNumber(match[1])], kind: 'roman', rest: match[2] };
  match = /^([A-Z])((?:\.\d{1,2}){0,3})(\.?)\s+([\p{L}\p{N}].*)$/u.exec(text);
  if (match && (match[2] || match[3])) return letterNumbering(match[1], match[2], match[4]);
  match = new RegExp(`^第\\s*([${CJK_NUMERALS}0-9]+)\\s*(章|部分|部|节)\\s*(.*)$`, 'u').exec(text);
  if (match) {
    const number = cjkNumber(match[1]);
    if (number > 0) return { numbers: match[2] === '节' ? [0, number] : [number], kind: 'cjk', rest: match[3] };
  }
  match = /^([一二三四五六七八九十]+)\s*[、．.]\s*(.*)$/u.exec(text);
  if (match) return { numbers: [cjkNumber(match[1])], kind: 'cjk', rest: match[2] };
  return undefined;
}

function isSectionName(text: string) {
  return SECTION_NAMES.test(text) || CJK_SECTION_NAMES.test(text);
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
function roomAbove(line: Line, previous: Line | undefined, pitch: number) {
  if (!previous) return true;
  return line.baseline - previous.baseline >= pitch * 1.2;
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
  let afterEndMatter = false;
  let hasNumbered = false;
  for (const heading of headings) {
    if (!heading.numbers) {
      if (END_MATTER.test(heading.title)) {
        afterEndMatter = true;
        path.length = 0;
      }
      kept.push(heading);
      continue;
    }
    if (heading.dotless && !hasNumbered && !afterEndMatter) continue;
    let numbers = heading.numbers;
    const letter = heading.kind === 'letter';
    // In IEEE papers letters are subsections until the appendices begin.
    if (letter && romanSections && !afterEndMatter && !heading.explicitAppendix && path[0] < 1000) {
      numbers = [path[0], numbers[0] - 1000, ...numbers.slice(1)];
    }
    if (heading.kind === 'cjk' && numbers.length === 2 && numbers[0] === 0) numbers = [path[0] ?? 1, numbers[1]];
    const depth = numbers.length - 1;
    const startsAppendix = numbers[0] >= 1001 && numbers[0] <= 1002 && (path[0] ?? 0) < 1000;
    let displayDepth = depth;
    if (heading.explicitAppendix && startsAppendix && depth > 0) {
      path.length = 0;
      path.push(numbers[0]);
      // Some PDFs label their first appendix heading "Appendix A.1" without a separate "Appendix A".
      if (depth === 1 && !kept.some((item) => item.numbers?.[0] === numbers[0])) displayDepth = 0;
    }
    const parentMatches = numbers.slice(0, depth).every((value, index) => path[index] === value);
    const previous = path[depth];
    const value = numbers[depth];
    const first = previous === undefined && (value <= 2 || (value >= 1001 && value <= 1002));
    const next = previous !== undefined && value > previous && value <= previous + 2;
    if (depth >= MAX_DEPTH || value <= 0 || !parentMatches || !(first || next || (depth === 0 && startsAppendix))) continue;
    path.length = depth;
    path.push(value);
    if (heading.kind === 'roman') romanSections = true;
    hasNumbered = true;
    kept.push({ ...heading, numbers, depth: displayDepth });
  }
  return kept;
}

function nest(headings: readonly Heading[]): OutlineItem[] {
  const root: OutlineItem[] = [];
  const stack: { depth: number; item: OutlineItem }[] = [];
  const ids = new Set<string>();
  for (const heading of headings) {
    const base = `inferred-${heading.page}-${Math.round(heading.top * 1000)}`;
    let id = base;
    for (let index = 0; ids.has(id); index++) id = `${base}-${Math.round(heading.left * 1000)}-${index}`;
    ids.add(id);
    const item: OutlineItem = {
      id, title: heading.title, pageNumber: heading.page, items: [], top: heading.top, source: 'inferred',
    };
    while (stack.length && stack.at(-1)!.depth >= heading.depth) stack.pop();
    (stack.at(-1)?.item.items ?? root).push(item);
    stack.push({ depth: heading.depth, item });
  }
  return root;
}

/** Full-width lines divide the page into bands, with columns read left-to-right in each band. */
function readingOrder(lines: Line[], gutters: PageTextLayout['columnGutters']) {
  const sorted = [...lines].sort((a, b) => a.baseline - b.baseline || a.rect.x - b.rect.x);
  if (!gutters?.length) return sorted;
  const left = Math.max(...gutters.map((gutter) => gutter.left));
  const right = Math.min(...gutters.map((gutter) => gutter.right));
  if (right <= left) return sorted;
  const middle = (left + right) / 2;
  const ordered: Line[] = [];
  let first: Line[] = [];
  let second: Line[] = [];
  for (const line of sorted) {
    const { x, width } = line.rect;
    if (x < left && x + width > right) {
      ordered.push(...first, ...second, line);
      first = [];
      second = [];
    } else (x + width / 2 < middle ? first : second).push(line);
  }
  return [...ordered, ...first, ...second];
}

function isBody(line: LayoutLine) {
  return !line.noise && !line.mathLike && line.rect.y >= BAND && line.rect.y + line.rect.height <= 1 - BAND;
}

function dominantFont(lines: readonly Line[]) {
  const weights = new Map<string, number>();
  for (const { fontName, text } of lines) if (fontName) weights.set(fontName, (weights.get(fontName) ?? 0) + text.length);
  return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Headings from page layouts in page order. Returns an empty list when fewer than two headings are found. */
export function inferOutline(pages: readonly InferPage[]): OutlineItem[] {
  const byPage = pages.map(({ pageNumber, layout }) => ({
    gutters: layout.columnGutters,
    lines: (layout.visualLines ?? []).map((line) => ({
      ...line, text: line.text.replace(/\s+/g, ' ').trim(), page: pageNumber, pitch: layout.lineHeight ?? 0,
    })),
  }));
  const lines = byPage.flatMap((page) => page.lines);
  const body = lines.filter(isBody);
  if (!body.length) return [];
  const bodySize = weightedMedian(body.map((line) => ({ value: line.fontHeight, weight: line.text.length })));
  const documentFont = dominantFont(body);
  const repeated = repeatedKeys(lines);
  const firstPage = pages[0]?.pageNumber;
  const titleSize = Math.max(0, ...(byPage[0]?.lines.filter(isBody).map(({ fontHeight }) => fontHeight) ?? []));

  const candidates: Heading[] = [];
  for (const { lines: pageLines, gutters } of byPage) {
    const pageBody = pageLines.filter(isBody);
    const bodyFont = (pageBody.length >= 3 ? dominantFont(pageBody) : undefined) ?? documentFont;
    for (const line of readingOrder(pageLines, gutters)) {
      const { text, rect, page, fontHeight } = line;
      if (!isBody(line) || !/\p{L}/u.test(text)) continue;
      if (repeated.has(`${Math.round(rect.y * 50)}:${text.toLowerCase().replace(/\d+/g, '#')}`)) continue;
      // The paper's title: the largest type on the first page.
      if (page === firstPage && titleSize >= bodySize * 1.3 && fontHeight >= titleSize * 0.92
        && !isSectionName(text) && !parseNumbering(text)) continue;
      if (isCaptionParagraph(text) || !shortEnough(text) || /[.,;:，。；：、]$/.test(text)) continue;
      const pitch = line.pitch || bodySize * 1.2;
      if (!roomAbove(line, lineAbove(line, pageLines), pitch)) continue;
      const big = fontHeight >= bodySize * 1.15;
      const bold = Boolean(line.fontName && bodyFont && line.fontName !== bodyFont);
      let numbering = parseNumbering(text);
      if (!numbering && page > 1 && (big || bold)) {
        const dotless = /^([A-Z])\s+([\p{Lu}\p{Lo}].*)$/u.exec(text);
        if (dotless) numbering = { ...letterNumbering(dotless[1], '', dotless[2]), dotless: true };
      }
      const named = isSectionName(numbering?.rest ?? text);
      const accepted = numbering ? numbering.rest.length > 0 && (big || bold || named || numbering.explicitAppendix
        || numbering.kind === 'cjk') : named || big;
      if (!accepted) continue;
      if (named && !big && !bold && !numbering && pageLines.some((other) =>
        other.baseline > line.baseline && other.baseline - line.baseline <= pitch * 1.15
        && Math.abs(other.rect.x - rect.x) < 0.012 && isBody(other)
        && other.fontHeight < bodySize * 1.15 && other.fontName === bodyFont
        && !isSectionName(other.text) && !parseNumbering(other.text))) continue;
      candidates.push({
        title: text, page, top: rect.y, left: rect.x, size: fontHeight, depth: 0, named,
        numbers: numbering?.numbers, kind: numbering?.kind ?? 'none',
        dotless: numbering?.dotless, explicitAppendix: numbering?.explicitAppendix,
      });
    }
  }

  // A heading style is used more than once; a single large line (a pull quote, a logo) is not one.
  const sizeOnly = candidates.filter(({ kind, named }) => kind === 'none' && !named);
  const recurring = sizeOnly.filter((heading) =>
    sizeOnly.some((other) => other !== heading && Math.abs(other.size - heading.size) <= heading.size * 0.05));
  const headings = checkSequence(candidates.filter((heading) => heading.kind !== 'none'
    || heading.named || recurring.includes(heading)));

  // Unnumbered headings: depth by size, largest first, beside any numbered top level.
  const numbered = headings.some(({ numbers }) => numbers);
  const sizes = [...new Set(headings.filter(({ numbers }) => !numbers).map(({ size }) => Math.round(size * 2000)))]
    .sort((a, b) => b - a);
  for (const heading of headings) {
    if (heading.numbers) continue;
    heading.depth = numbered || heading.named ? 0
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
    title: edits.renamed && Object.hasOwn(edits.renamed, item.id) ? edits.renamed[item.id] : item.title,
    items: applyOutlineEdits(item.items, edits),
  }));
}

/** The outline to show for a stored record, or undefined when it is stale, hidden or empty. */
export function storedInferredOutline(record: InferredOutline | undefined) {
  if (!record || record.algorithm !== INFER_OUTLINE_ALGORITHM || record.hidden) return undefined;
  return applyOutlineEdits(record.items, record.edits);
}
