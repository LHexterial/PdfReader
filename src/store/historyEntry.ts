import type { HistoryActions } from './useHistoryStore';

// Undoing one named change on its own. Only the assistant needs it, so it loads with the assistant.

export const hasEntry = (history: HistoryActions, documentId: string, subject: string) =>
  !!history.stacksOf(documentId)?.undo.some(entry => entry.subject === subject);

/**
 * Leaves everything recorded before and after the change alone. `run` may replace the entry's own undo.
 * Resolves false when the change is no longer there, and rejects when it could not be undone.
 */
export async function undoEntry(history: HistoryActions, documentId: string, subject: string, run?: () => Promise<void>) {
  const stacks = history.stacksOf(documentId);
  let found = false;
  if (stacks) await history.enqueue(async () => {
    const index = stacks.undo.findLastIndex(entry => entry.subject === subject);
    if (history.stacksOf(documentId) !== stacks || index < 0) return;
    const [entry] = stacks.undo.splice(index, 1);
    const { recorded } = stacks;
    history.refresh(undefined, true);
    try {
      await (run ?? entry.undo)();
      found = true;
      if (stacks.recorded === recorded) stacks.redo.push(entry);
    } catch (error) {
      stacks.undo.splice(index, 0, entry);
      throw error;
    } finally {
      history.refresh(undefined, false);
    }
  });
  return found;
}
