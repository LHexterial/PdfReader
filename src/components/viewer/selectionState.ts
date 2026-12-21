import type { SelectionUnit } from '../../core/phase28Contracts';

// Keep the original hit across keyboard steps. A native selection replacing the Range loses the tag.
interface ActiveUnit {
  unit: SelectionUnit;
  point: { x: number; y: number };
  range: Range;
  page: number;
}

export const selected = new WeakMap<Range, ActiveUnit>();

export function currentUnit(range: Range) {
  const state = selected.get(range);
  const old = state?.range;
  if (old && old.startContainer === range.startContainer && old.startOffset === range.startOffset
    && old.endContainer === range.endContainer && old.endOffset === range.endOffset) return state;
}

export function selectionUnit(page: number) {
  const selection = document.getSelection();
  const state = selection?.rangeCount && currentUnit(selection.getRangeAt(0));
  if (state && state.page === page) return state.unit;
}
