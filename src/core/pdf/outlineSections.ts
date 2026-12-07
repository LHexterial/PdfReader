import type { OutlineItem } from '../../types';

export interface SectionBoundary {
  id: string;
  title: string;
  /** First page of the section. */
  pageNumber: number;
  /** Outline depth, 0 for top-level entries. */
  depth: number;
  /** Last page before the next section at the same or a shallower depth (or the final page). */
  endPage: number;
}

/**
 * Flattens the outline into page-ordered sections no deeper than `maxDepth`.
 * Entries without a page are skipped; when several sections start on the same page at the same depth, the last wins.
 */
export function flattenSections(outline: readonly OutlineItem[], numPages: number, maxDepth: number): SectionBoundary[] {
  const collected: Array<Omit<SectionBoundary, 'endPage'> & { order: number }> = [];
  let order = 0;
  const visit = (items: readonly OutlineItem[], depth: number) => {
    for (const item of items) {
      if (item.pageNumber !== null && item.pageNumber >= 1 && item.pageNumber <= numPages && item.title.trim()) {
        collected.push({ id: item.id, title: item.title.trim(), pageNumber: item.pageNumber, depth, order: order++ });
      }
      if (depth < maxDepth && item.items.length) visit(item.items, depth + 1);
    }
  };
  if (maxDepth >= 0 && numPages > 0) visit(outline, 0);
  collected.sort((a, b) => a.pageNumber - b.pageNumber || a.depth - b.depth || a.order - b.order);

  // Duplicates share a page and depth, so they are adjacent after sorting; keep the last one listed.
  const deduped = collected.filter((section, index) => {
    const next = collected[index + 1];
    return !next || next.pageNumber !== section.pageNumber || next.depth !== section.depth;
  });

  return deduped.map(({ order: _order, ...section }, index) => {
    let endPage = numPages;
    for (let next = index + 1; next < deduped.length; next++) {
      if (deduped[next].depth <= section.depth && deduped[next].pageNumber > section.pageNumber) {
        endPage = deduped[next].pageNumber - 1;
        break;
      }
    }
    return { ...section, endPage };
  });
}

/** Returns both the innermost containing section and its array index via binary search (O(log N)). */
export function sectionEntryAt(
  sections: readonly SectionBoundary[], page: number, maxDepth = Number.POSITIVE_INFINITY,
): { section: SectionBoundary; index: number } | undefined {
  if (!sections.length) return undefined;
  // Binary search for the rightmost entry with pageNumber <= page.
  let low = 0;
  let high = sections.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sections[mid].pageNumber <= page) low = mid + 1;
    else high = mid;
  }
  for (let index = low - 1; index >= 0; index--) {
    const section = sections[index];
    if (section.depth <= maxDepth && section.endPage >= page) return { section, index };
    // Every section before a top-level entry ended before that entry started, so none can contain `page`.
    if (section.depth === 0 && section.endPage < page) break;
  }
  return undefined;
}

/** The innermost section (no deeper than `maxDepth`, when given) containing `page`. */
export function sectionAt(
  sections: readonly SectionBoundary[], page: number, maxDepth = Number.POSITIVE_INFINITY,
): SectionBoundary | undefined {
  return sectionEntryAt(sections, page, maxDepth)?.section;
}
