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

  // Walk backwards above focus so each note sees its lower neighbour's final position.
  for (let i = focus - 1; i >= 0; i--) {
    move(i, Math.min(notes[i].anchorY, placed[i + 1].y - gap - notes[i].height));
  }

  let head = focus;
  let expanding = false;
  for (let i = focus + 1; i < notes.length; i++) {
    const { anchorY, height } = notes[i];
    const prev = placed[head];
    const extra = prev?.stackCount ? controlHeight : 0;
    const y = prev ? Math.max(anchorY, prev.y + notes[head].height + extra + gap) : anchorY;
    if (prev && (y - anchorY > maxDisplacement || y + height > bottom)) {
      expanding ||= !!expanded?.has(prev.id);
      if (!expanding) {
        stack(i, head);
        continue;
      }
    } else {
      expanding = false;
    }
    move(i, y);
    head = i;
  }
  return placed;
};
