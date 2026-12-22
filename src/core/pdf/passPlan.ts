import type { PDFDocumentProxy } from 'pdfjs-dist';
import { pageColumns } from '../../components/viewer/columnView';
import type { PassStop, PlanAnnotationPass } from '../phase28Contracts';
import { scanPageLayout } from './paragraphCache';

type Columns = NonNullable<ReturnType<Parameters<PlanAnnotationPass>[0]['columnsOf']>>;

/** Top to bottom, and left to right among marks on one line, whose tops differ by a hair. */
function byLine(stops: readonly PassStop[]) {
  const sorted = [...stops].sort((a, b) => a.rects[0].y - b.rects[0].y);
  const lines: PassStop[][] = [];
  for (const stop of sorted) {
    const line = lines.at(-1);
    const first = line?.[0].rects[0];
    const { y, height } = stop.rects[0];
    if (first && y - first.y < Math.min(first.height, height) / 2) line!.push(stop);
    else lines.push([stop]);
  }
  return lines.flatMap(line => line.sort((a, b) => a.rects[0].x - b.rects[0].x));
}

/** Down each column in turn. A mark across the columns, or above or below them, ends the columns before it. */
function readingOrder(stops: readonly PassStop[], columns: Columns | undefined) {
  const lines = byLine(stops);
  if (!columns || columns.length < 2) return lines;
  const top = Math.min(...columns.map(column => column.top ?? 0));
  const bottom = Math.max(...columns.map(column => column.bottom ?? 1));
  const result: PassStop[] = [];
  let pending: PassStop[][] = columns.map(() => []);
  for (const stop of lines) {
    const { x, y, width, height } = stop.rects[0];
    const middle = y + height / 2;
    const across = stop.rects.some(rect => columns.some((column, i) =>
      i > 0 && rect.x < columns[i - 1].right && rect.x + rect.width > column.left));
    if (across || middle < top || middle > bottom) {
      result.push(...pending.flat(), stop);
      pending = columns.map(() => []);
      continue;
    }
    const next = columns.findIndex((column, i) => i > 0 && x + width / 2 < (columns[i - 1].right + column.left) / 2);
    pending[next < 0 ? columns.length - 1 : next - 1].push(stop);
  }
  return result.concat(...pending);
}

/** Phase 28 W4 · the reader's marks as stops, in reading order across columns and pages. */
export const planAnnotationPass: PlanAnnotationPass = ({ annotations, colors, columnsOf }) => {
  const pages = new Map<number, PassStop[]>();
  for (const { id, pageNumber, rects, color, comment } of annotations) {
    if (!rects.length || (colors && !colors.includes(color))) continue;
    const stop: PassStop = { id, annotationId: id, pageNumber, rects, color, order: 0, ...(comment?.trim() ? { comment } : {}) };
    const page = pages.get(pageNumber);
    if (page) page.push(stop);
    else pages.set(pageNumber, [stop]);
  }
  return [...pages].sort(([a], [b]) => a - b)
    .flatMap(([page, stops]) => stops.length > 1 ? readingOrder(stops, columnsOf(page)) : stops)
    .map((stop, order) => ({ ...stop, order }));
};

/** A page's columns, read beside the layout cache, so a pass over many pages never evicts the ones being read. */
export async function loadPassColumns(doc: PDFDocumentProxy, docInstance: number, page: number) {
  return pageColumns(await scanPageLayout(doc, docInstance, page).catch(() => undefined));
}
