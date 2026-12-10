import { lazy, Suspense, useSyncExternalStore } from 'react';
import { Presence } from '../../utils/presence';
import { closeReviewDeck, getReviewDeckOpen, subscribeReviewDeck } from './reviewDeckState';

const ReviewDeck = lazy(() => import('./ReviewDeck'));

/** Phase 20 · O1: owns the word-review deck, loaded the first time it opens. */
export function ReviewHost() {
  const open = useSyncExternalStore(subscribeReviewDeck, getReviewDeckOpen, () => false);
  return <Presence show={open}>
    <Suspense fallback={null}><ReviewDeck onClose={closeReviewDeck} /></Suspense>
  </Presence>;
}
