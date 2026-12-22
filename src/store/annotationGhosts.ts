import type { LeavingAnnotation, RecolouredAnnotation } from '../core/phase28Contracts';
import type { AnnotationRecord } from '../types';
import { prefersReducedMotion } from '../utils/motion';

/**
 * Phase 28 W10 · the ghost rules. The annotation store hands every change to the open document's marks to
 * `trackGhosts`, which keeps a deleted mark (popover, Notes panel, Undo of a create, sync tombstone) and the previous
 * colour of a recoloured one in the snapshot for {@link GHOST_ANNOTATION_MS}. Visual only: never written anywhere.
 */
export const GHOST_ANNOTATION_MS = 320;
/** Plan §6 · at most this many leaving rects per page. Past it a single deleted mark just goes. */
export const GHOST_RECTS_PER_PAGE = 200;

export interface GhostState {
  /** Deleted marks, drawn lifting off. */
  leavingAnnotations: readonly LeavingAnnotation[];
  /** Marks whose colour just changed, with each colour they fade from (several after quick changes). */
  recolouredAnnotations: readonly RecolouredAnnotation[];
}
export interface GhostHost {
  getSnapshot(): GhostState;
  patch(change: Partial<GhostState>): void;
}

/** Marks deleted together that are too many to lift one by one (more than the cap on one page) fade as a group. */
export function groupedBatches(leaving: readonly LeavingAnnotation[], pageNumber: number): ReadonlySet<number> {
  const rects = new Map<number, number>();
  for (const { record, at } of leaving) {
    if (record.pageNumber === pageNumber) rects.set(at, (rects.get(at) ?? 0) + record.rects.length);
  }
  return new Set([...rects].flatMap(([at, count]) => count > GHOST_RECTS_PER_PAGE ? [at] : []));
}

const inkMoves = () => document.documentElement.dataset.delights !== 'off' && !prefersReducedMotion();

/** Keeps the marks that still fit on their page beside the ones already there. */
function withinCap(marks: readonly AnnotationRecord[], there: Iterable<AnnotationRecord>) {
  const rects = new Map<number, number>();
  const add = ({ pageNumber, rects: { length } }: AnnotationRecord) => {
    const count = (rects.get(pageNumber) ?? 0) + length;
    if (count > GHOST_RECTS_PER_PAGE) return false;
    rects.set(pageNumber, count);
    return true;
  };
  for (const mark of there) add(mark);
  return marks.filter(add);
}

/**
 * Compares the marks before and after a change made at `at`, and keeps what left and what changed colour. A mark that
 * came back, or took an earlier colour again, loses that ghost at once. `live` is false once the store is disposed.
 */
export function trackGhosts(
  host: GhostHost, before: readonly AnnotationRecord[], after: readonly AnnotationRecord[], at: number, live: () => boolean,
) {
  if (!live()) return;
  const next = new Map(after.map((record) => [record.id, record]));
  const { leavingAnnotations, recolouredAnnotations } = host.getSnapshot();
  const still = leavingAnnotations.filter(({ record }) => !next.has(record.id));
  const fading = recolouredAnnotations.filter(({ id, previous }) => next.has(id) && next.get(id)!.color !== previous);

  const moves = inkMoves();
  const left = moves ? before.filter(({ id }) => !next.has(id) && !still.some(({ record }) => record.id === id)) : [];
  const batch = left.map((record) => ({ record, at }));
  const grouped = new Set(left.flatMap(({ pageNumber }) => groupedBatches(batch, pageNumber).size ? [pageNumber] : []));
  const single = new Set(withinCap(left.filter(({ pageNumber }) => !grouped.has(pageNumber)), still.map(({ record }) => record)));
  const leaving = batch.filter(({ record }) => grouped.has(record.pageNumber) || single.has(record));

  const changed = moves ? before.filter(({ id, color }) => next.has(id) && next.get(id)!.color !== color) : [];
  const recoloured = withinCap(changed, new Set(fading.map(({ id }) => next.get(id)!)))
    .map(({ id, color }) => ({ id, previous: color, at }));
  const older = fading.filter(({ id, previous }) => !recoloured.some((item) => item.id === id && item.previous === previous));

  if (!leaving.length && !recoloured.length
    && still.length === leavingAnnotations.length && older.length === recolouredAnnotations.length) return;
  host.patch({ leavingAnnotations: [...still, ...leaving], recolouredAnnotations: [...older, ...recoloured] });
  if (!leaving.length && !recoloured.length) return;
  // By entry, not by clock: a timer may fire a millisecond early, and a ghost it missed would stay for good.
  const added = new Set<object>([...leaving, ...recoloured]);
  setTimeout(() => {
    if (!live()) return;
    const now = host.getSnapshot();
    const change = {
      leavingAnnotations: now.leavingAnnotations.filter((item) => !added.has(item)),
      recolouredAnnotations: now.recolouredAnnotations.filter((item) => !added.has(item)),
    };
    if (change.leavingAnnotations.length !== now.leavingAnnotations.length
      || change.recolouredAnnotations.length !== now.recolouredAnnotations.length) host.patch(change);
  }, Math.max(0, at + GHOST_ANNOTATION_MS - Date.now()));
}
