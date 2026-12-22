import type { RangeForUnit, UnitAt, UnitSpan } from '../phase28Contracts';
import type { NormalizedRect, TextParagraph, TextSpan } from '../../types';
import type { LayoutLine } from '../pdf/extractParagraphs';
import { normalizeSelectionRect } from '../../utils/selection';
import { spanRects } from './spanRects';

type Point = { x: number; y: number };
const onLine = (r: NormalizedRect, y: number) => y >= r.y && y <= r.y + r.height;
const contains = (r: NormalizedRect, p: Point) => onLine(r, p.y) && p.x >= r.x && p.x <= r.x + r.width;

export function textSpan(p: TextParagraph, part: TextSpan, lines: LayoutLine[]): UnitSpan | undefined {
  const { start, end } = part;
  const rects = spanRects(p, start, end, lines);
  if (rects.length) return { paragraph: p.index, start, end, rects };
}

// Display lines may have no prose paragraph, or contain an equation number omitted by the cleaner.
const equations = new WeakMap<UnitSpan, string>();

export const unitAt: UnitAt = (model, layout, point, unit) => {
  const lines = layout?.visualLines;
  if (!lines?.length) return;
  const p = model.paragraphs.find(item => contains(item.rect, point));
  const hit = lines.findIndex(l => l.mathLike && contains(l.rect, point));
  if (hit >= 0 && unit === 'sentence') {
    const adjacent = (line: LayoutLine | undefined, next: LayoutLine) => line?.mathLike &&
      Math.abs(line.rect.y - next.rect.y) <= 2 * (layout?.lineHeight || next.rect.height)
      && line.rect.x < next.rect.x + next.rect.width && next.rect.x < line.rect.x + line.rect.width;
    let first = hit, last = hit;
    while (adjacent(lines[first - 1], lines[first])) first--;
    while (adjacent(lines[last + 1], lines[last])) last++;
    const block = lines.slice(first, last + 1);
    const text = block.map(l => l.text).join('\n');
    const span = { paragraph: p?.index ?? -1, start: 0, end: text.length, rects: block.map(l => l.rect) };
    equations.set(span, text);
    return span;
  }
  if (!p) return;
  if (unit === 'paragraph') return textSpan(p, { start: 0, end: p.text.length }, lines);
  let nearest: UnitSpan | undefined;
  let distance = Infinity;
  for (const sentence of p.sentences) {
    const span = textSpan(p, sentence, lines);
    for (const r of span?.rects ?? []) {
      if (!onLine(r, point.y)) continue;
      const gap = Math.max(r.x - point.x, point.x - r.x - r.width, 0);
      if (!gap) return span;
      if (gap < distance) {
        nearest = span;
        distance = gap;
      }
    }
  }
  return nearest;
};

function fold(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\u00ad‐‑–—-]/g, '')
    .replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, '"');
}

// Map a compact UTF-16 offset back to the original glyph, including expanded ligatures.
function boundary(text: string, offset: number, end: boolean) {
  let i = 0;
  for (const char of text) {
    offset -= fold(char).length;
    if (offset < 0) return end ? i + char.length : i;
    i += char.length;
  }
  return i;
}

export const rangeForUnit: RangeForUnit = (layer, span, model) => {
  const p = model.paragraphs.find(p => p.index === span.paragraph);
  const target = fold(equations.get(span) ?? p?.text.slice(span.start, span.end) ?? '');
  if (!target || !span.rects.length) return;
  const bounds = layer.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const rotation = Number(layer.dataset.mainRotation) || 0;
  const walker = layer.ownerDocument.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  // Search in DOM order first. Only measure matching runs, never all 1,500 boxes on a page.
  const runs: { node: Text; offset: number }[] = [];
  let printed = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = fold((n as Text).data);
    if (!text) continue;
    runs.push({ node: n as Text, offset: printed.length });
    printed += text;
  }
  for (let from = printed.indexOf(target); from >= 0; from = printed.indexOf(target, from + 1)) {
    const to = from + target.length - 1;
    const first = runs.findLastIndex(r => r.offset <= from);
    const last = runs.findLastIndex(r => r.offset <= to);
    const range = layer.ownerDocument.createRange();
    const a = runs[first], b = runs[last];
    range.setStart(a.node, boundary(a.node.data, from - a.offset, false));
    range.setEnd(b.node, boundary(b.node.data, to - b.offset, true));
    // End runs can contain several sentences. Check the selected fragments, not the entire line.
    const boxes = Array.from(range.getClientRects());
    const visible = boxes.filter(r => r.width && r.height);
    if (visible.length && visible.every(box => {
      const r = normalizeSelectionRect(box, bounds, rotation);
      return span.rects.some(line => r.y + r.height / 2 >= line.y - .003 &&
        r.y + r.height / 2 <= line.y + line.height + .003 &&
        r.x < line.x + line.width + .01 && r.x + r.width > line.x - .01);
    })) return range;
  }
};
