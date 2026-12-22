import type { PassStop } from '../../../core/phase28Contracts';
import { createExternalState } from '../../../store/externalState';
import type { AnnotationRecord } from '../../../types';

/** What the running pass shows. Only one pane passes at a time (R16), so there is one. */
export interface PassPlan {
  /** In reading order, in the colours the reader chose. */
  stops: readonly PassStop[];
  pages: ReadonlyMap<number, readonly PassStop[]>;
  /** Marks with a marker on the page: every sticky note, whatever the filter, and the stops with a comment. */
  markers: ReadonlyMap<number, readonly AnnotationRecord[]>;
  /** How many stops lie behind the pass while it stands on none. */
  behind: number;
  /** The reader has taken a step. The mark a pass begins on was on screen already, so it isn't read out. */
  walked: boolean;
}

const state = createExternalState<{ plan: PassPlan | null }>({ plan: null });
export const subscribePassPlan = state.subscribe;
export const getPassPlan = () => state.getSnapshot().plan;
export const setPassPlan = (plan: PassPlan | null) => state.patch({ plan });
