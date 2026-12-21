import type { LeavingAnnotation, RecolouredAnnotation } from '../core/phase28Contracts';
import type { AnnotationRecord } from '../types';

/**
 * Phase 28 W10 · the ghost rules. The annotation store hands every change to the open document's marks to
 * `trackGhosts`, which keeps a deleted mark (popover, Notes panel, Undo of a create, sync tombstone) and the previous
 * colour of a recoloured one in the snapshot for {@link GHOST_ANNOTATION_MS}. Visual only: never written anywhere.
 */
export const GHOST_ANNOTATION_MS = 320;
/** Plan §6 · at most this many leaving rects per page; past it a deleted mark just goes. */
export const GHOST_RECTS_PER_PAGE = 200;

export interface GhostState {
  /** Deleted marks, drawn lifting off. */
  leavingAnnotations: readonly LeavingAnnotation[];
  /** Marks whose colour just changed, with the colour they fade from. */
  recolouredAnnotations: readonly RecolouredAnnotation[];
}
export interface GhostHost {
  getSnapshot(): GhostState;
  patch(change: Partial<GhostState>): void;
}

function expire(host: GhostHost, live: () => boolean) {
  if (!live()) return;
  const now = Date.now();
  const { leavingAnnotations, recolouredAnnotations } = host.getSnapshot();
  const leaving = leavingAnnotations.filter(({ at }) => now - at < GHOST_ANNOTATION_MS);
  const recoloured = recolouredAnnotations.filter(({ at }) => now - at < GHOST_ANNOTATION_MS);
  if (leaving.length !== leavingAnnotations.length || recoloured.length !== recolouredAnnotations.length) {
    host.patch({ leavingAnnotations: leaving, recolouredAnnotations: recoloured });
  }
}

/**
 * Compares the marks before and after a change made at `at`, and keeps what left and what changed colour. `live`
 * is false once the store is disposed.
 */
export function trackGhosts(
  host: GhostHost, before: readonly AnnotationRecord[], after: readonly AnnotationRecord[], at: number, live: () => boolean,
) {
  if (!live()) return;
  const next = new Map(after.map((record) => [record.id, record]));
  const left = before.filter(({ id }) => !next.has(id));
  const recoloured = before.flatMap(({ id, color }) => {
    const record = next.get(id);
    return record && record.color !== color ? [{ id, previous: color, at }] : [];
  });
  if (!left.length && !recoloured.length) return;
  const { leavingAnnotations, recolouredAnnotations } = host.getSnapshot();
  const kept = leavingAnnotations.filter(({ record }) => !left.some(({ id }) => id === record.id));
  const rects = new Map<number, number>();
  for (const { record } of kept) rects.set(record.pageNumber, (rects.get(record.pageNumber) ?? 0) + record.rects.length);
  const leaving = left.filter(({ pageNumber, rects: marks }) => {
    const count = (rects.get(pageNumber) ?? 0) + marks.length;
    if (count > GHOST_RECTS_PER_PAGE) return false;
    rects.set(pageNumber, count);
    return true;
  });
  host.patch({
    leavingAnnotations: [...kept, ...leaving.map((record) => ({ record, at }))],
    recolouredAnnotations: [...recolouredAnnotations.filter(({ id }) => !recoloured.some((item) => item.id === id)), ...recoloured],
  });
  setTimeout(() => expire(host, live), Math.max(0, at + GHOST_ANNOTATION_MS - Date.now()));
}
