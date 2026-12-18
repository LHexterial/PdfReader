import { pageColumns } from '../../components/viewer/columnView';
import type { PlanSkim, SkimBlock, SkimOrder } from '../phase24Contracts';
import { TextSegmenter } from '../text/segmenter';
import { spanRects } from '../text/spanRects';
import { isCaptionParagraph } from './pageFigures';

export type { SkimBlock, SkimKind } from '../phase24Contracts';

const words = new TextSegmenter('en', { granularity: 'word' });

function shortFirst(text: string) {
  let count = 0;
  for (const word of words.segment(text)) if (word.isWordLike && ++count === 8) return false;
  return true;
}

export const skimOrder: SkimOrder = (blocks, layout) => {
  const columns = pageColumns(layout);
  const sorted = [...blocks].sort((a, b) => a.rects[0].y - b.rects[0].y);
  const result: SkimBlock[] = [];
  const right: SkimBlock[] = [];
  for (const block of sorted) {
    // A spanning block ends the current pair of columns.
    if (columns && block.rects.some(r => r.x < columns[0].right && r.x + r.width > columns[1].left)) {
      result.push(...right);
      right.length = 0;
    } else if (columns && block.rects[0].x >= (columns[0].right + columns[1].left) / 2) {
      right.push(block);
      continue;
    }
    result.push(block);
  }
  return result.concat(right).map((block, order) => ({ ...block, order }));
};

export const planSkim: PlanSkim = ({ model, layout, headingsTop, figures, abstract }) => {
  const { pageNumber } = model;
  const lines = layout.visualLines ?? [];
  const blocks: SkimBlock[] = [];
  const headings = new Set<typeof lines[number]>();
  headingsTop.forEach((top, i) => {
    let best;
    for (const line of lines) {
      if (line.noise || headings.has(line) || Math.abs(line.rect.y - top) > line.rect.height / 2) continue;
      if (!best || Math.abs(line.rect.y - top) < Math.abs(best.rect.y - top)) best = line;
    }
    if (!best) return;
    headings.add(best);
    blocks.push({ id: `${pageNumber}:heading:${i}`, kind: 'heading', pageNumber, rects: [best.rect], order: 0 });
  });
  for (const p of model.paragraphs) {
    if ('noise' in p && p.noise) continue;
    const kind = abstract?.pageNumber === pageNumber && abstract.paragraphs.includes(p.index) ? 'abstract'
      : isCaptionParagraph(p.text) ? 'caption' : 'first';
    let start = 0;
    let end = p.text.length;
    if (kind === 'first') {
      const [first, second] = p.sentences;
      if (!first) continue;
      start = first.start;
      end = second && shortFirst(p.text.slice(start, first.end)) ? second.end : first.end;
    }
    const rects = spanRects(p, start, end, lines);
    if (!rects.length || (rects.length === 1 && [...headings].some(h => h.rect.y === rects[0].y && h.rect.x === rects[0].x))) continue;
    blocks.push({ id: `${pageNumber}:${kind}:${p.index}`, kind, pageNumber, paragraph: p.index, rects, order: 0 });
  }
  figures.forEach((rect, i) => blocks.push({
    id: `${pageNumber}:figure:${i}`, kind: 'figure', pageNumber, rects: [rect], order: 0,
  }));
  return skimOrder(blocks, layout);
};
