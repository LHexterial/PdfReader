import { dock, dockWidth } from '../../core/notebook/layout';
import { book } from '../../core/notebook/storage';
import { isMobileViewport } from '../../platform/runtime';
import { getActiveReader, getSelectionReader } from '../../utils/readerDom';
import { isEditable } from '../../utils/shortcuts';

/** The PDF keeps at least this much beside a sheet that opens by itself. */
export const PDF_ROOM = 480;

// A press or a drag under way. A native drag cancels its pointer, so the two are told apart.
const held = new Set<'press' | 'drag'>();
const listen = (types: string[], change: () => void) => {
  for (const type of types) window.addEventListener(type, change, { capture: true, passive: true });
};
listen(['pointerdown'], () => held.add('press'));
listen(['pointerup', 'pointercancel', 'blur'], () => held.delete('press'));
listen(['dragstart'], () => held.add('drag'));
listen(['dragend', 'drop'], () => held.delete('drag'));

/**
 * Whether a sheet may open without the reader pressing anything (plans/32-37 §2). It never moves the page under a hand,
 * a selection or a line being typed, never takes the dock from something else, and never leaves the PDF too narrow.
 */
export function mayOpen() {
  // The dock is taken: by this sheet, which needs nothing, or by a notebook page or another paper's sheet.
  if (isMobileViewport() || book.getSnapshot().pageId || document.querySelector('.notebook:not([data-leaving])')) return false;
  if (document.querySelector('.app-shell[data-focus-mode]') || held.size) return false;
  const field = document.activeElement;
  if (isEditable(field) && !field?.closest('.chat-composer')) return false;
  if (window.getSelection()?.isCollapsed === false && getSelectionReader()) return false;
  const reader = getActiveReader();
  const width = reader?.offsetWidth ?? 0;
  // A single paper also keeps a gap (`--space-4`) to the dock. Split windows share an edge with it.
  const gap = reader?.parentElement?.matches('.workspace') ? 16 : 0;
  const { direction, ratio } = dock.getSnapshot();
  return (direction === 'vertical' ? width - dockWidth(width, ratio) - gap : width) >= PDF_ROOM;
}
