/** Phase 20 · O1: whether the word-review deck is open. The deck itself loads lazily (ReviewDeck.tsx). */
const listeners = new Set<() => void>();
let open = false;
type ReviewDeckOptions = { mode: 'review' } | { mode: 'preview'; documentId: string; lemmas: string[] };
let current: ReviewDeckOptions = { mode: 'review' };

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

export function getReviewDeckOptions(): ReviewDeckOptions {
  return current;
}

// VocabPanel also passes this function directly to a button.
export function openReviewDeck(): void;
export function openReviewDeck(options?: ReviewDeckOptions): void;
export function openReviewDeck(options?: ReviewDeckOptions): void {
  if (open) return;
  current = options?.mode === 'preview' ? options : { mode: 'review' };
  open = true;
  emit();
}

export function closeReviewDeck() {
  if (!open) return;
  open = false;
  emit();
}
