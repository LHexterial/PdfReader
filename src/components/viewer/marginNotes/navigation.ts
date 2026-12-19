import type { ReaderState } from '../../../store/readerState';
import type { AnnotationRecord } from '../../../types';
import { denormalizeRect } from '../../../core/pdf/annotationCoords';
import { prefersReducedMotion } from '../../../utils/motion';
import { getActiveReader } from '../../../utils/readerDom';
import { READING_LINE_RATIO } from '../geometry';

export function step(notes: readonly AnnotationRecord[], direction: 1 | -1, state: ReaderState) {
  const pane = getActiveReader();
  if (!pane) return false;
  const bounds = pane.getBoundingClientRect();
  const focus = document.activeElement?.closest<HTMLElement>('[data-margin-id]')?.dataset.marginId;
  const pages = new Map(Array.from(pane.querySelectorAll<HTMLElement>('[data-page-number]'))
    .map(page => [Number(page.dataset.pageNumber), page]));
  const entries = notes.flatMap(note => {
    const page = pages.get(note.pageNumber);
    if (!page?.closest('.page-row')?.hasAttribute('data-marginalia') || !note.rects[0] ||
      (!note.comment.trim() && note.kind !== 'note')) return [];
    const rotation = Number(page.querySelector<HTMLElement>('.annotation-layer')?.dataset.rotation ??
      (state.opened?.pages[note.pageNumber - 1]?.rotation ?? 0) + state.preferences.rotation);
    return [{ page, note, y: denormalizeRect(note.rects[0], rotation).y }];
  }).sort((a, b) => a.note.pageNumber - b.note.pageNumber || a.y - b.y || a.note.createdAt - b.note.createdAt);
  if (direction === -1) entries.reverse();
  const index = entries.findIndex(entry => entry.note.id === focus);
  const target = index >= 0 ? entries[index + 1] : entries.find(({ page }) => {
    const rect = page.getBoundingClientRect();
    return direction > 0 ? rect.bottom >= bounds.top : rect.top <= bounds.bottom;
  });
  if (!target) return false;
  const rect = target.page.getBoundingClientRect();
  const anchor = rect.top + rect.height * target.y;
  const slot = target.page.parentElement!;
  const reveal = () => {
    const region = slot.querySelector('.margin-region');
    if (!region) return false;
    region.dispatchEvent(new CustomEvent('margin-focus', { detail: target.note.id }));
    return true;
  };
  if (!reveal()) {
    const observer = new MutationObserver(() => { if (reveal()) observer.disconnect(); });
    observer.observe(slot, { childList: true, subtree: true });
    window.setTimeout(() => observer.disconnect(), 1500);
  }
  if (anchor < bounds.top || anchor > bounds.bottom) pane.scrollTo({
    top: pane.scrollTop + anchor - bounds.top - bounds.height * READING_LINE_RATIO,
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  });
  return true;
}
