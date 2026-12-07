import type { PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect, PageParagraph } from '../../types';
import { sha256 } from '../../utils/sha256';
import { cleanPdfText } from '../text/cleanPdfText';

interface Line {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  baseline: number;
  height: number;
}

function joinRuns(left: Line, right: Line) {
  const gap = right.left - left.right;
  return left.text + (gap > Math.max(left.height, right.height) * .14
    && !/\s$/u.test(left.text) && !/^\s/u.test(right.text) ? ' ' : '') + right.text;
}

function bounds(a: Line, b: Line) {
  return {
    left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
  };
}

function isNoise(text: string) {
  const cleaned = cleanPdfText(text);
  return /^[\s\p{P}]*\d+[\s\p{P}]*$/u.test(cleaned)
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

export interface LayoutParagraph {
  pageNumber: number;
  index: number;
  text: string;
  rect: NormalizedRect;
}

export interface PageTextLayout {
  paragraphs: LayoutParagraph[];
  /** Median baseline-to-baseline distance as a fraction of the unrotated page height. */
  lineHeight?: number;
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
  const lines: Line[] = [];
  let line: Line | undefined;

  for (const item of items) {
    if (!('str' in item)) continue;
    const [a, b, c, d, x, y] = item.transform;
    const origin = point(x, y);
    const advance = Math.hypot(a, b) || 1;
    const rise = Math.hypot(c, d) || 1;
    const width = Math.abs(item.width);
    const height = Math.abs(item.height) || rise;
    const dx = width * (a || b ? a / advance : 1);
    const dy = width * b / advance;
    const ux = height * c / rise;
    const uy = height * (c || d ? d / rise : 1);
    const corners = [origin, point(x + dx, y + dy), point(x + ux, y + uy), point(x + dx + ux, y + dy + uy)];
    const xs = corners.map(([px]) => px);
    const ys = corners.map(([, py]) => py);
    const run = {
      text: item.str,
      left: Math.min(...xs), right: Math.max(...xs),
      top: Math.min(...ys), bottom: Math.max(...ys),
      baseline: origin[1], height: height * viewport.userUnit,
    };
    if (item.str) {
      if (line && Math.abs(run.baseline - line.baseline) <= Math.max(line.height, run.height) * .45
        && run.left >= line.left - run.height
        && run.left - line.right <= Math.max(line.height, run.height) * 2.5) {
        Object.assign(line, bounds(line, run), { text: joinRuns(line, run) });
      } else if (item.str.trim()) {
        line = run;
        lines.push(line);
      }
    }
    if (item.hasEOL) line = undefined;
  }

  const groups: { lines: Line[]; box: Line; last: number }[] = [];
  const pitches: number[] = [];
  for (const [index, next] of lines.entries()) {
    if (isNoise(next.text)) continue;
    // A PDF can alternate columns in its text stream. Follow the latest line in
    // the same horizontal band while keeping the blocks in their original order.
    let group: (typeof groups)[number] | undefined;
    for (const candidate of groups) {
      const previous = lines[candidate.last];
      if ((!group || candidate.last > group.last) && next.left < previous.right && previous.left < next.right) {
        group = candidate;
      }
    }
    const previous = group ? lines[group.last] : undefined;
    if (group && previous) {
      const height = Math.max(previous.height, next.height);
      const spacing = next.baseline - previous.baseline;
      const indent = Math.abs(next.left - previous.left);
      const firstLineOutdent = group.lines.length === 1 && next.left < previous.left
        && indent <= height * 3 && !/[.!?。！？:]$/.test(previous.text.trim());
      if (spacing > height * .25 && spacing <= height * 1.45
        && (indent <= height * .85 || firstLineOutdent)) {
        group.lines.push(next);
        pitches.push(spacing);
        group.last = index;
        Object.assign(group.box, bounds(group.box, next));
        continue;
      }
    }
    groups.push({ lines: [next], box: { ...next }, last: index });
  }

  const clamp = (fraction: number) => Math.max(0, Math.min(1, fraction));
  const paragraphs = groups.flatMap(({ lines: group, box }) => {
    const text = cleanPdfText(group.map((entry) => entry.text).join('\n'));
    const x = clamp(box.left / viewport.width);
    const y = clamp(box.top / viewport.height);
    const width = clamp(box.right / viewport.width) - x;
    const height = clamp(box.bottom / viewport.height) - y;
    return text && width > 0 && height > 0 ? [{ text, rect: { x, y, width, height } }] : [];
  });
  const pitch = median(pitches) ?? (lines.length ? median(lines.map(({ height }) => height))! * 1.2 : undefined);
  return {
    paragraphs: paragraphs.map((paragraph, index) => ({ ...paragraph, pageNumber, index })),
    lineHeight: pitch && viewport.height > 0 ? Math.min(0.2, pitch / viewport.height) : undefined,
  };
}
