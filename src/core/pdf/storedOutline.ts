import type { InferredOutline, OutlineEdits, OutlineItem } from '../../types';

/** Bump when the rules change, so stored results are recomputed. */
export const INFER_OUTLINE_ALGORITHM = 2;
/** Documents longer than this are scanned only this far. */
export const INFER_OUTLINE_PAGE_LIMIT = 600;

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
