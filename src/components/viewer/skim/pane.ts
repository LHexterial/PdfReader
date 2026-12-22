/** What skim and second pass both read from their pane. */

/**
 * geometry.ts's reading line (38%). Importing it here would split geometry.ts into a shared chunk that the first
 * load preloads; tests/phase24Skim.test.tsx checks the two stay equal.
 */
export const READING_LINE_RATIO = 0.38;
/** A step's own smooth scroll may still be running when the next key arrives. */
export const STEP_SETTLE_MS = 900;
export const SKIP_CLICK = 'a, button, input, textarea, select, label, summary, [contenteditable], [role="button"], .annotation-marker, .margin-region';

export function isEditableTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable], button, a[href], [role="button"], [role="slider"], summary, label'));
}

/** The page box in the pane's scroll coordinates. */
export function pageBox(node: HTMLElement, pageNumber: number) {
  const element = node.querySelector<HTMLElement>(`.pdf-page[data-page-number="${pageNumber}"]`);
  if (!element) return;
  const frame = node.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left - frame.left + node.scrollLeft, top: rect.top - frame.top + node.scrollTop,
    width: rect.width, height: rect.height,
  };
}

/** The reading line as a page and a fraction down it. */
export function readingPosition(node: HTMLElement, pageCount: number, line = node.scrollTop + node.clientHeight * READING_LINE_RATIO) {
  let found = { page: 1, y: 0 };
  for (let page = 1; page <= pageCount; page++) {
    const box = pageBox(node, page);
    if (!box) continue;
    if (box.top > line) break;
    found = { page, y: box.height ? Math.min(1, (line - box.top) / box.height) : 0 };
  }
  return found;
}
