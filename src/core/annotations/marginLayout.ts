import type { LayoutMarginNotes, MarginPlacement } from '../phase24Contracts';

export type { MarginInput, MarginPlacement } from '../phase24Contracts';

const controlHeight = 20;

export const layoutMarginNotes: LayoutMarginNotes = (items, opts) => {
  const { gap, maxDisplacement, expanded, focusId } = opts;
  const bottom = opts.pageHeight - opts.bottomReserve;
  const notes = [...items].sort((a, b) => a.anchorY - b.anchorY || a.createdAt - b.createdAt);
  const placed: MarginPlacement[] = notes.map(({ id, anchorY }) => ({ id, y: anchorY, displaced: false }));
  const focus = notes.findIndex(note => note.id === focusId);
  const move = (i: number, y: number) => {
    placed[i].y = y;
    placed[i].displaced = y !== notes[i].anchorY;
  };
  const stack = (i: number, head: number) => {
    placed[head].stackCount = (placed[head].stackCount ?? 0) + 1;
    placed[i].stackedInto = placed[head].id;
    move(i, placed[head].y);
  };

  if (!notes.length) return [];
  // A first or focused note has no fallback head. Keep its control clear of the folio too.
  const first = Math.max(0, focus);
  const lastTop = (i: number) => bottom - notes[i].height - (i + 1 < notes.length ? controlHeight : 0);
  move(first, Math.max(0, Math.min(notes[first].anchorY, lastTop(first))));

  // Above focus, defer overflow until the nearest earlier head has been placed.
  // If no such head fits, the focus itself carries the remaining count.
  const packAbove = () => {
    const pending: number[] = [];
    let next = first;
    for (let i = first - 1; i >= 0; i--) {
      const { anchorY, height } = notes[i];
      const y = Math.min(anchorY, placed[next].y - gap - height - (pending.length ? controlHeight : 0));
      if (y < 0 || (anchorY - y > maxDisplacement && !expanded?.has(notes[first].id))) {
        pending.push(i);
        continue;
      }
      move(i, y);
      for (const child of pending) stack(child, i);
      pending.length = 0;
      next = i;
    }
    return pending;
  };
  let pending = packAbove();
  const limit = Math.max(0, bottom - notes[first].height - controlHeight);
  if (pending.length && placed[first].y > limit) {
    // Repaginate once if a control is needed below a bottom-anchored focus.
    move(first, limit);
    for (let i = 0; i < first; i++) {
      delete placed[i].stackedInto;
      delete placed[i].stackCount;
    }
    pending = packAbove();
  }
  for (const child of pending) stack(child, first);

  let head = first;
  let expanding = false;
  for (let i = first + 1; i < notes.length; i++) {
    const { anchorY } = notes[i];
    const prev = placed[head];
    const end = prev.y + notes[head].height + gap;
    let y = Math.max(anchorY, end + (prev.stackCount ? controlHeight : 0));
    if (y - anchorY > maxDisplacement && !expanding && expanded?.has(prev.id)) {
      expanding = true;
      y = Math.max(anchorY, end + controlHeight);
    }
    if (y > lastTop(i) || (!expanding && y - anchorY > maxDisplacement)) {
      stack(i, head);
      continue;
    }
    if (y - anchorY <= maxDisplacement) expanding = false;
    move(i, y);
    head = i;
  }
  return placed;
};
