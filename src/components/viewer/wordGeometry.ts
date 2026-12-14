import { indexText } from '../../core/pdf/search';
import { denormalizeRect } from '../../core/pdf/zoom';
import type { WordMark } from '../../core/vocab/wordMarks';
import type { NormalizedRect, PageTextModel, TextParagraph } from '../../types';
import type { SavedGlossSeen } from '../../store/wordMarkSources';

export type LocatedMark = WordMark & { rects: NormalizedRect[]; span?: HTMLElement; seen?: SavedGlossSeen };

// Layout infers spaces and joins line-end hyphenation. Keep source offsets
// alongside a compact comparison string, including NFKC expansions.
function compact(text: string) {
  return text.replace(/[\s\u00ad‐‑–—-]/g, '').replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, '"');
}

function lines(range: Range, page: DOMRect, rotation: number) {
  const result: NormalizedRect[] = [];
  for (const box of range.getClientRects()) {
    if (!box.width || !box.height) continue;
    // Undo rotation first so overlap is always measured along the line normal.
    const rect = denormalizeRect({ x: (box.left - page.left) / page.width, y: (box.top - page.top) / page.height,
      width: box.width / page.width, height: box.height / page.height }, -rotation);
    const last = result.at(-1);
    const bottom = rect.y + rect.height;
    if (last && Math.min(last.y + last.height, bottom) - Math.max(last.y, rect.y) >= Math.min(last.height, rect.height) / 2) {
      const x = Math.min(last.x, rect.x);
      const y = Math.min(last.y, rect.y);
      last.width = Math.max(last.x + last.width, rect.x + rect.width) - x;
      last.height = Math.max(last.y + last.height, bottom) - y;
      last.x = x;
      last.y = y;
    } else result.push(rect);
  }
  return result;
}

// Search can replace a span's text children with <mark> elements between
// measurements. Resolve offsets against the current children of the same span.
function endpoint(span: HTMLElement, offset: number, end: boolean): [Text, number] | undefined {
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (offset < node.length || (end && offset === node.length)) return [node, offset];
    offset -= node.length;
  }
}

export function wordGeometry(model: PageTextModel, page: HTMLElement, textDivs: readonly HTMLElement[], rotation: number) {
  const runs = textDivs.map(div => ({ str: div.textContent ?? '' }));
  const { text, ranges } = indexText(runs);
  const source = compact(text);
  const offsets = ranges.filter((_, i) => compact(text[i]));
  const paragraphs = new Map<number, { start: number; paragraph: TextParagraph }>();
  let cursor = 0;
  for (const paragraph of model.paragraphs) {
    const needle = compact(paragraph.text);
    let start = source.indexOf(needle, cursor);
    if (start < 0) start = source.indexOf(needle);
    if (start >= 0) cursor = start + needle.length;
    paragraphs.set(paragraph.index, { start, paragraph });
  }

  const spotSpans = new WeakMap<NormalizedRect, HTMLElement>();
  const measured = new Map<string, NormalizedRect[]>();
  return (marks: WordMark[], documentId: string): LocatedMark[] => {
    const box = page.getBoundingClientRect();
    const result: LocatedMark[] = [];
    if (!box.width || !box.height) return result;
    for (const mark of marks) {
      if (mark.spot) {
        const rect = mark.entry!.rects![0];
        const display = denormalizeRect(rect, rotation);
        const x = box.left + (display.x + display.width / 2) * box.width;
        const y = box.top + (display.y + display.height / 2) * box.height;
        const span = spotSpans.get(rect) ?? textDivs.find(div => {
          const bounds = div.getBoundingClientRect();
          return bounds.left <= x && x <= bounds.right && bounds.top <= y && y <= bounds.bottom;
        });
        if (span) spotSpans.set(rect, span);
        result.push({ ...mark, rects: [rect], span });
        continue;
      }
      const location = paragraphs.get(mark.paragraph);
      if (!location) continue;
      const { paragraph, start } = location;
      const first = paragraph.tokens[mark.token];
      const last = paragraph.tokens[mark.token + (mark.length ?? 1) - 1];
      const sentence = paragraph.sentences[first.sentence];
      // Math or reordered columns can interrupt a paragraph. Accept an
      // unambiguous sentence in that case, never a bare substring of a word.
      const context = paragraph.text.slice(sentence.start, sentence.end);
      const base = start >= 0 ? start : source.indexOf(compact(context));
      if (base < 0 || (start < 0 && base !== source.lastIndexOf(compact(context)))) continue;
      const from = base + compact(paragraph.text.slice(start >= 0 ? 0 : sentence.start, first.start)).length;
      const to = from + compact(paragraph.text.slice(first.start, last.end)).length;
      const a = offsets[from], b = offsets[to - 1];
      if (!a || !b) continue;
      // Whitespace was removed for matching. Reject hits inside a longer
      // word in the same PDF.js span, even when the paragraph is one word.
      if (/\p{L}/u.test(runs[a.run].str[a.from - 1] ?? '') ||
        /\p{L}/u.test(runs[b.run].str[b.to] ?? '')) continue;
      const key = from + ':' + to;
      let rects = measured.get(key);
      if (!rects) {
        if (measured.size >= 30) continue;
        const left = endpoint(textDivs[a.run], a.from, false);
        const right = endpoint(textDivs[b.run], b.to, true);
        if (!left || !right) continue;
        const range = document.createRange();
        range.setStart(...left);
        range.setEnd(...right);
        rects = lines(range, box, rotation);
        measured.set(key, rects);
      }
      if (!rects.length) continue;
      const seen = mark.kind === 'saved' ? { documentId, pageNumber: model.pageNumber, normalized: mark.key,
        sentence: context, wordStart: first.start - sentence.start, wordLength: first.end - first.start, rects } : undefined;
      result.push({ ...mark, rects, span: textDivs[a.run], seen });
    }
    return result;
  };
}
