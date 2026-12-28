import type { PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect, PageParagraph } from '../../types';
import { sha256 } from '../../utils/sha256';
import { cleanPdfText, isEquationNumber } from '../text/cleanPdfText';

interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface TextRun extends Bounds {
  text: string;
  baseline: number;
  height: number;
  order: number;
  characters: number;
  mathLike: boolean;
  fontName?: string;
}

interface Line extends Bounds {
  text: string;
  proseText: string;
  baseline: number;
  height: number;
  noise: boolean;
  mathLike: boolean;
  fontName?: string;
}

interface Row {
  runs: TextRun[];
  scripts: Set<TextRun>;
  coreBaseline: number;
  coreHeight: number;
  coreTop: number;
  coreBottom: number;
  characters: number;
}

function joinRuns(text: string, left: TextRun, right: TextRun) {
  const gap = right.left - left.right;
  return text + (gap > Math.max(left.height, right.height) * .14
    && !/\s$/u.test(text) && !/^\s/u.test(right.text) ? ' ' : '') + right.text;
}

function bounds(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
  };
}

function isNoise(text: string) {
  const cleaned = cleanPdfText(text);
  return isEquationNumber(cleaned) || /^[\s\p{P}]*\d+(?:[.,]\d+)*[\s\p{P}]*$/u.test(cleaned)
    || (!/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u.test(cleaned)
      && (cleaned.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2);
}

export function paragraphHash(text: string) {
  return sha256(new TextEncoder().encode(text));
}

const hydratedHashes = new WeakMap<PageParagraph, { text: string; hash: string }>();

export function getParagraphHash(paragraph: PageParagraph) {
  const cached = hydratedHashes.get(paragraph);
  return cached?.text === paragraph.text ? cached.hash : paragraphHash(paragraph.text);
}

function median(values: number[]) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function bodyFontHeight(runs: readonly TextRun[]) {
  const sorted = [...runs].sort((a, b) => a.height - b.height);
  const middle = sorted.reduce((sum, run) => sum + run.characters, 0) / 2;
  let cumulative = 0;
  for (const [index, run] of sorted.entries()) {
    cumulative += run.characters;
    if (cumulative > middle) return run.height;
    if (cumulative === middle) return (run.height + sorted[index + 1].height) / 2;
  }
  return median(runs.map(({ height }) => height)) ?? 0;
}

const MATH_SYMBOL = /[=+−×÷±≤≥≠≈∞∑∫∂∇√∈∉⊂⊆∪∩→↔∀∃α-ωΑ-Ω]/u;
const HANGING_MARKER = /^\s*(?:\[\d+\]|\(\d+\)|\d+[.)]|[•●▪◦–—-])\s+/u;

/** Cluster the body and detached small runs separately so scripts never shift body metrics. */
function clusterRows(runs: readonly TextRun[]): Row[] {
  const rows: Row[] = [];
  for (const run of [...runs].sort((a, b) => a.baseline - b.baseline || b.height - a.height || a.left - b.left || a.order - b.order)) {
    let closest: Row | undefined;
    let distance = Infinity;
    for (const row of rows) {
      const shift = Math.abs(run.baseline - row.coreBaseline);
      const overlap = Math.min(run.bottom, row.coreBottom) - Math.max(run.top, row.coreTop);
      if (shift < distance && (shift <= Math.max(row.coreHeight, run.height) * .45
        || overlap >= Math.min(run.bottom - run.top, row.coreBottom - row.coreTop) * .55)) {
        closest = row;
        distance = shift;
      }
    }
    if (!closest) {
      rows.push({
        runs: [run], scripts: new Set(), coreBaseline: run.baseline, coreHeight: run.height,
        coreTop: run.top, coreBottom: run.bottom, characters: run.characters,
      });
      continue;
    }
    const total = closest.characters + run.characters;
    const weight = run.characters / total;
    closest.coreBaseline += (run.baseline - closest.coreBaseline) * weight;
    closest.coreHeight += (run.height - closest.coreHeight) * weight;
    closest.coreTop += (run.top - closest.coreTop) * weight;
    closest.coreBottom += (run.bottom - closest.coreBottom) * weight;
    closest.characters = total;
    closest.runs.push(run);
  }
  return rows;
}

const byLeft = (a: TextRun, b: TextRun) => a.left - b.left || a.baseline - b.baseline || a.order - b.order;

// A default LaTeX column gap is just under the usual minimum. A gap that narrow needs a long run of rows as proof.
function detectColumnGutters(rows: readonly Row[], width: number, bodyHeight: number): Bounds[] {
  const wide = findGutters(rows, width, bodyHeight, width * .018);
  if (wide.length) return extendGutters(wide, rows);
  const narrow = findGutters(rows, width, bodyHeight, width * .0125);
  // Headings split the run, so segments on the same strip count together.
  return extendGutters(narrow.filter((gutter) => narrow.reduce((sum, other) =>
    Math.abs(other.left - gutter.left) < 1 && Math.abs(other.right - gutter.right) < 1 ? sum + other.paired : sum, 0) >= 8), rows);
}

/** Punctuation may hang a few points into the gutter. A full-width row with a wide word space there reaches further. */
function clearsGutter({ left, right }: Bounds, before: number, after: number) {
  const hang = (right - left) * .3;
  return before <= left + hang && after >= right - hang;
}

/** A heading or a short row interrupts the evidence for a gutter, not the gutter. It runs on until a row crosses it. */
function extendGutters(gutters: readonly Bounds[], rows: readonly Row[]) {
  const ordered = [...rows].sort((a, b) => a.coreBaseline - b.coreBaseline);
  const result: Bounds[] = [];
  for (const gutter of gutters) {
    const { left, right } = gutter;
    const crosses = (row: Row) => !clearsGutter(gutter, Math.max(...row.runs.map((run) => run.left < (left + right) / 2 ? run.right : -Infinity)),
      Math.min(...row.runs.map((run) => run.left < (left + right) / 2 ? Infinity : run.left)));
    let { top, bottom } = gutter;
    for (const row of ordered.filter((row) => row.coreBaseline < gutter.top).reverse()) {
      if (crosses(row)) break;
      top = row.coreTop;
    }
    for (const row of ordered.filter((row) => row.coreBaseline > gutter.bottom)) {
      if (crosses(row)) break;
      bottom = row.coreBottom;
    }
    const previous = result.at(-1);
    if (previous && top <= previous.bottom && left < previous.right && right > previous.left) {
      previous.left = Math.max(previous.left, left);
      previous.right = Math.min(previous.right, right);
      previous.bottom = Math.max(previous.bottom, bottom);
    } else result.push({ left, right, top, bottom });
  }
  return result;
}

function findGutters(rows: readonly Row[], width: number, bodyHeight: number, minimum: number) {
  const gutters: (Bounds & { paired: number })[] = [];
  let span: Bounds | undefined;
  let paired = 0;
  let last = -Infinity;
  const finish = () => {
    if (span && paired >= 3) gutters.push({ ...span, paired });
    span = undefined;
    paired = 0;
  };
  for (const row of rows) {
    // Use prose on both sides as evidence. A lone equation tag or a column of
    // short table values should not establish a page column.
    const runs = [...row.runs].sort(byLeft);
    const prose = (side: TextRun[]) => side.some(({ text, mathLike }) => !isNoise(text)
      && (mathLike ? /\p{L}{2,}.*\p{L}{2,}/u.test(text) : /\p{L}/u.test(text)))
      && (side.length === 1 || side.some((run) => run.right - run.left >= width * .12)
        || side.every((run, index) => index === 0 || run.left - side[index - 1].right <= row.coreHeight * 3.5));
    let gap: { left: number; right: number } | undefined;
    let edge = runs[0].right;
    for (let index = 1; index < runs.length; index++) {
      const left = Math.max(edge, width * .4);
      const right = Math.min(runs[index].left, width * .6);
      if (right - left >= minimum && (!gap || right - left > gap.right - gap.left)
        && prose(runs.slice(0, index)) && prose(runs.slice(index))) gap = { left, right };
      edge = Math.max(edge, runs[index].right);
    }
    if (row.coreBaseline - last > bodyHeight * 2.2) finish();
    if (span && !gap) {
      const { left, right } = span;
      if (runs.some((run) => run.left < right && run.right > left)) finish();
    }
    if (gap) {
      const left = Math.max(gap.left, span?.left ?? gap.left);
      const right = Math.min(gap.right, span?.right ?? gap.right);
      if (right - left < minimum) finish();
      span = span ? { ...span, left, right, bottom: row.coreBottom }
        : { ...gap, top: row.coreTop, bottom: row.coreBottom };
      paired++;
    }
    last = row.coreBaseline;
  }
  finish();
  return gutters;
}

function attachScripts(rows: readonly Row[], scripts: readonly TextRun[]) {
  const attach = (run: TextRun) => {
    const center = (run.top + run.bottom) / 2;
    let closest: Row | undefined;
    let distance = Infinity;
    for (const row of rows) {
      const padding = row.coreHeight * .78;
      const shift = Math.abs(center - (row.coreTop + row.coreBottom) / 2);
      if (center < row.coreTop - padding || center > row.coreBottom + padding || shift >= distance) continue;
      if (row.runs.some((other) => Math.max(run.left - other.right, other.left - run.right) <= row.coreHeight * 1.5)) {
        closest = row;
        distance = shift;
      }
    }
    if (!closest) return false;
    closest.runs.push(run);
    closest.scripts.add(run);
    return true;
  };
  let detached = [...scripts].sort(byLeft);
  while (detached.length) {
    // A limit can be within reach of a script that was attached later in the pass.
    const remaining = detached.filter((run) => !attach(run));
    if (remaining.length === detached.length) break;
    detached = remaining;
  }
  return detached;
}

function splitRow(row: Row, gutters: readonly Bounds[]): Line[] {
  const runs = [...row.runs].sort(byLeft);
  const gutter = gutters.find(({ top, bottom }) => row.coreBaseline >= top && row.coreBaseline <= bottom);
  const lines: Line[] = [];
  let box: Bounds = runs[0];
  let text = runs[0].text;
  let tagOffset: number | undefined;
  const looksMathLike = (run: TextRun, index: number) => run.mathLike || row.scripts.has(run)
    || (/^\s*\p{L}\s*$/u.test(run.text) && [runs[index - 1], runs[index + 1]].some((neighbor) =>
      neighbor?.mathLike && Math.max(run.left - neighbor.right, neighbor.left - run.right) <= row.coreHeight * 5));
  let mathLike = looksMathLike(runs[0], 0);
  // Characters per font in the segment; the line takes the font that sets most of it.
  let fonts = new Map<string, number>();
  let segmentStart = 0;
  const countFont = (run: TextRun) => {
    if (run.fontName) fonts.set(run.fontName, (fonts.get(run.fontName) ?? 0) + run.characters);
  };
  countFont(runs[0]);
  const finish = (end: number) => {
    const { left, right, top, bottom } = box;
    const segment = runs.slice(segmentStart, end);
    const core = segment.filter((run) => !row.scripts.has(run));
    let characters = 0;
    let height = 0;
    let baseline = 0;
    for (const run of core.length ? core : segment) {
      characters += run.characters;
      height += run.height * run.characters;
      baseline += run.baseline * run.characters;
    }
    let fontName: string | undefined;
    for (const [name, count] of fonts) if (!fontName || count > fonts.get(fontName)!) fontName = name;
    lines.push({
      left, right, top, bottom, text: text.trim(), proseText: text.slice(0, tagOffset).trim(),
      baseline: characters ? baseline / characters : row.coreBaseline,
      height: characters ? height / characters : row.coreHeight, noise: isNoise(text), mathLike, fontName,
    });
  };
  for (let index = 1; index < runs.length; index++) {
    const previous = runs[index - 1];
    const next = runs[index];
    const nextMath = looksMathLike(next, index);
    const gap = next.left - box.right;
    const crossesGutter = gutter && clearsGutter(gutter, box.right, next.left);
    if (crossesGutter || gap > Math.max(previous.height, next.height, row.coreHeight)
      * (looksMathLike(previous, index - 1) || nextMath ? 5 : 3.5)) {
      finish(index);
      segmentStart = index;
      box = next;
      text = next.text;
      tagOffset = undefined;
      mathLike = nextMath;
      fonts = new Map();
      countFont(next);
    } else {
      // A detached tag can sit within the math join distance on a narrow column.
      // Keep it in the visual segment and leave it out of the semantic text.
      const trailingTag = gap > row.coreHeight * 1.5
        && !row.scripts.has(next) && isEquationNumber(next.text);
      tagOffset = trailingTag ? text.length : undefined;
      text = joinRuns(text, previous, next);
      box = bounds(box, next);
      mathLike ||= nextMath;
      countFont(next);
    }
  }
  finish(runs.length);
  return lines;
}

function sameHorizontalBand(a: Bounds, b: Bounds, gutters: readonly Bounds[]) {
  const side = (box: Bounds, gutter: Bounds) => box.right <= gutter.left ? -1 : box.left >= gutter.right ? 1 : 0;
  return a.left < b.right && b.left < a.right && !gutters.some((gutter) =>
    Math.min(a.top, b.top) < gutter.bottom && Math.max(a.bottom, b.bottom) > gutter.top
      && side(a, gutter) !== side(b, gutter));
}

export interface LayoutParagraph {
  pageNumber: number;
  index: number;
  text: string;
  rect: NormalizedRect;
}

export interface LayoutLine {
  text: string;
  rect: NormalizedRect;
  /** Dominant body baseline as a fraction of the unrotated page height. */
  baseline: number;
  /** Dominant body font height as a fraction of the unrotated page height. */
  fontHeight: number;
  /** A segment retained for the lamp but omitted from bilingual paragraphs. */
  noise: boolean;
  /** Contains math symbols or attached scripts. */
  mathLike: boolean;
  /** PDF.js font id setting most of the line; a heading set in bold differs from the body font. */
  fontName?: string;
}

export interface PageTextLayout {
  paragraphs: LayoutParagraph[];
  /** Median baseline-to-baseline distance as a fraction of the unrotated page height. */
  lineHeight?: number;
  visualLines?: LayoutLine[];
  columnGutters?: Bounds[];
}

export async function extractPageParagraphs(page: PDFPageProxy, pageNumber: number): Promise<PageParagraph[]> {
  const { paragraphs } = await extractPageLayout(page, pageNumber);
  return hydratePageParagraphs(paragraphs, pageNumber);
}

export async function hydratePageParagraphs(
  paragraphs: readonly LayoutParagraph[], pageNumber: number,
): Promise<PageParagraph[]> {
  const hashes = await Promise.all(paragraphs.map(({ text }) => paragraphHash(text)));
  const duplicates = new Map<string, number>();
  return paragraphs.map((paragraph, index) => {
    const hash = hashes[index];
    const occurrence = duplicates.get(hash) ?? 0;
    duplicates.set(hash, occurrence + 1);
    const hydrated = { ...paragraph, id: `${pageNumber}:${hash}:${occurrence}`, pageNumber };
    hydratedHashes.set(hydrated, { text: paragraph.text, hash });
    return hydrated;
  });
}

export async function extractPageLayout(page: PDFPageProxy, pageNumber: number): Promise<PageTextLayout> {
  const { items } = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1, rotation: 0 });
  const point = (x: number, y: number) => viewport.convertToViewportPoint(x, y);
  const runs: TextRun[] = [];

  for (const [order, item] of items.entries()) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [a, b, c, d, x, y] = item.transform;
    const rise = Math.hypot(c, d);
    const width = Math.abs(item.width);
    const height = Math.abs(item.height) || rise;
    if (!(width > 0 && height > 0)) continue;
    const origin = point(x, y);
    const advance = Math.hypot(a, b) || 1;
    const dx = width * (a || b ? a / advance : 1);
    const dy = width * b / advance;
    const ux = rise ? height * c / rise : 0;
    const uy = rise ? height * d / rise : height;
    const upper = point(x + ux, y + uy);
    const corners = [origin, point(x + dx, y + dy), upper, point(x + dx + ux, y + dy + uy)];
    const xs = corners.map(([px]) => px);
    const ys = corners.map(([, py]) => py);
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    if (!(right > left && bottom > top)) continue;
    runs.push({
      text: item.str,
      left, right, top, bottom, baseline: origin[1], height: Math.hypot(upper[0] - origin[0], upper[1] - origin[1]), order,
      characters: [...item.str.trim()].length, mathLike: MATH_SYMBOL.test(item.str),
      fontName: item.fontName || undefined,
    });
  }

  const bodyHeight = bodyFontHeight(runs);
  const rows = clusterRows(runs.filter(({ height }) => height >= bodyHeight * .76));
  const gutters = detectColumnGutters(rows, viewport.width, bodyHeight);
  const detached = attachScripts(rows, runs.filter(({ height }) => height < bodyHeight * .76));
  const lines = [...rows, ...clusterRows(detached)]
    .sort((a, b) => a.coreBaseline - b.coreBaseline)
    .flatMap((row) => splitRow(row, gutters));
  const prose = lines.filter(({ noise, text, proseText }) => !noise && (text === proseText || !isNoise(proseText)));
  const pitches: number[] = [];
  for (const [index, next] of prose.entries()) {
    for (let i = index - 1; i >= 0; i--) {
      const previous = prose[i];
      const spacing = next.baseline - previous.baseline;
      if (spacing > bodyHeight * 2.2) break;
      if (spacing > 0 && sameHorizontalBand(next, previous, gutters)) {
        pitches.push(spacing);
        break;
      }
    }
  }
  const pagePitch = median(pitches);
  const groups: { lines: Line[]; box: Bounds; last: number; bodyLeft: number }[] = [];
  for (const [index, next] of prose.entries()) {
    // Follow the most recent group in this column, including a short last line.
    let group: (typeof groups)[number] | undefined;
    for (const candidate of groups) {
      if ((!group || candidate.last > group.last) && sameHorizontalBand(next, candidate.box, gutters)) {
        group = candidate;
      }
    }
    const previous = group?.lines.at(-1);
    if (group && previous) {
      const height = Math.max(previous.height, next.height);
      const spacing = next.baseline - previous.baseline;
      const indent = next.left - previous.left;
      const firstLine = group.lines.length === 1;
      const firstLineOutdent = firstLine && indent < 0
        && -indent <= height * 3 && !/[.!?。！？:]$/.test(previous.proseText);
      const hangingIndent = firstLine && indent > 0 && indent <= height * 3.5 && HANGING_MARKER.test(previous.proseText);
      const centeredHeading = Math.min(previous.height, next.height) >= bodyHeight * 1.15
        && Math.abs(previous.height - next.height) <= height * .15
        && Math.abs(next.left + next.right - previous.left - previous.right) <= height * 2.4;
      if (spacing > height * .2 && spacing <= Math.max(height * 1.65, (pagePitch ?? height * 1.2) * 1.38)
        && (Math.abs(next.left - group.bodyLeft) <= height * .85 || firstLineOutdent || hangingIndent || centeredHeading)) {
        group.lines.push(next);
        group.last = index;
        group.box = bounds(group.box, next);
        if (firstLineOutdent || hangingIndent) group.bodyLeft = next.left;
        continue;
      }
    }
    groups.push({ lines: [next], box: next, last: index, bodyLeft: next.left });
  }

  const clamp = (fraction: number) => Math.max(0, Math.min(1, fraction));
  const normalizedBounds = ({ left, right, top, bottom }: Bounds) => ({
    left: clamp(left / viewport.width), right: clamp(right / viewport.width),
    top: clamp(top / viewport.height), bottom: clamp(bottom / viewport.height),
  });
  const normalizedRect = (box: Bounds) => {
    const { left, right, top, bottom } = normalizedBounds(box);
    return { x: left, y: top, width: right - left, height: bottom - top };
  };
  const paragraphs = groups.flatMap(({ lines: group, box }) => {
    const text = cleanPdfText(group.map((entry) => entry.proseText).join('\n'));
    const rect = normalizedRect(box);
    return text && rect.width > 0 && rect.height > 0 ? [{ text, rect }] : [];
  });
  const pitch = pagePitch ?? bodyHeight * 1.2;
  return {
    paragraphs: paragraphs.map((paragraph, index) => ({ ...paragraph, pageNumber, index })),
    lineHeight: pitch && viewport.height > 0 ? Math.min(0.2, pitch / viewport.height) : undefined,
    visualLines: lines.map(({ text, baseline, height, noise, mathLike, fontName, proseText: _prose, ...box }) => ({
      text, rect: normalizedRect(box), baseline: clamp(baseline / viewport.height),
      fontHeight: height / viewport.height, noise, mathLike, ...(fontName ? { fontName } : {}),
    })),
    columnGutters: gutters.map(normalizedBounds),
  };
}
