/** Phase 20 · O1: whether the word-review deck is open. The deck itself loads lazily (ReviewDeck.tsx). */
const listeners = new Set<() => void>();
let open = false;

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeReviewDeck(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getReviewDeckOpen() {
  return open;
}

export function openReviewDeck() {
  if (open) return;
  open = true;
  emit();
}

export function closeReviewDeck() {
  if (!open) return;
  open = false;
  emit();
}
