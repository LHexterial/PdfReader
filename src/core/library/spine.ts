import type { AnnotationColor } from '../../types';
import type { CardColors, PaperStock, StockOf } from '../phase29Contracts';
import { annotationColorOptions } from '../pdf/annotationStyles';

const STOCKS: readonly PaperStock[] = ['ivory', 'cream', 'buff', 'stone'];
export const SPINE_GAP = 4;

/** R4 · FNV-1a of the id, so a book keeps its paper across sorts, devices and locales. The paper means nothing. */
export const stockOf: StockOf = id => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return STOCKS[(hash >>> 0) % 4];
};

export const spineWidth = (pages: number) =>
  Math.round(Math.min(44, Math.max(28, 14 + 2.4 * Math.sqrt(pages))) / 4) * 4;

/** Past 40 pages, where the drawn thumbnail gains its third sheet. */
export const spineHeight = (pages: number) => pages > 40 ? 176 : 152;

export interface Flag { color: AnnotationColor; step: 1 | 2 | 3 }
/** R3 · up to three highlight colours, most used first. */
export function flagSteps(colors: CardColors): Flag[] {
  return annotationColorOptions.filter(color => colors[color])
    .sort((a, b) => colors[b]! - colors[a]!).slice(0, 3)
    .map(color => ({ color, step: colors[color]! >= 20 ? 3 : colors[color]! >= 5 ? 2 : 1 }));
}

/** The index of each shelf's first book. A shelf always holds at least one. */
export function shelfRows(pages: readonly number[], width: number): number[] {
  const starts: number[] = [];
  let used = Infinity;
  pages.forEach((count, i) => {
    const book = spineWidth(count) + SPINE_GAP;
    if (used + book > width + SPINE_GAP) {
      starts.push(i);
      used = 0;
    }
    used += book;
  });
  return starts;
}

/** Where a key moves the focus, or undefined when the shelf doesn't use it. */
export function shelfMove(pages: readonly number[], starts: readonly number[], from: number, key: string, ctrl = false) {
  const last = pages.length - 1;
  if (last < 0 || (ctrl && key !== 'Home' && key !== 'End')) return;
  const index = Math.max(0, from);
  let row = starts.length - 1;
  while (row > 0 && starts[row] > index) row--;
  const end = (r: number) => (starts[r + 1] ?? last + 1) - 1;
  switch (key) {
    case 'ArrowLeft': return Math.max(starts[row], index - 1);
    case 'ArrowRight': return Math.min(end(row), index + 1);
    case 'Home': return ctrl ? 0 : starts[row];
    case 'End': return ctrl ? last : end(row);
    case 'ArrowUp': case 'ArrowDown': {
      const target = row + (key === 'ArrowUp' ? -1 : 1);
      if (!(target in starts)) return index;
      const centres = (r: number) => {
        let x = 0;
        return pages.slice(starts[r], end(r) + 1).map(count => {
          const width = spineWidth(count);
          x += width + SPINE_GAP;
          return x - SPINE_GAP - width / 2;
        });
      };
      const x = centres(row)[index - starts[row]];
      const distance = centres(target).map(centre => Math.abs(centre - x));
      return starts[target] + distance.indexOf(Math.min(...distance));
    }
  }
}
