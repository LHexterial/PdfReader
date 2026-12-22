/** Phase 28 W11 · how a card leaves the stack: into the pile, onto the done side, or under a card that Undo brings back. */
export type CardExit = 'again' | 'done' | 'under';
/** How the current card came: up from the pile, or back from where its grade had sent it. */
export type CardEnter = 'pile' | 'undo' | 'undo-again';

interface StackCard { key: string; order: number }

/** Adds a leaving card. One that leaves again takes its new way out. */
export function leaveStack<T extends StackCard>(leaving: readonly T[], card: T): T[] {
  return [...leaving.filter(({ key }) => key !== card.key), card];
}

/**
 * The cards in document order. A card that returns while it is still leaving is one card, and none changes place:
 * moving an element would cut its motion short.
 */
export function layCards<T extends StackCard>(leaving: readonly T[], current: T): T[] {
  return [...leaving.filter(({ key }) => key !== current.key), current].sort((a, b) => a.order - b.order);
}
