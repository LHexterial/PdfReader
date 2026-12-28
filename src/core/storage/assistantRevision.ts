import { editableBlock, type RevisionTarget } from '../assistant/revision';
import { active, revise, visible } from '../notebook/model';
import { book, flushNotebook } from '../notebook/storage';
import { getDatabase, isAnnotationRecord } from './db';
import { pruneTombstones } from './tombstones';

export class RevisionConflict extends Error {}
function check(condition: unknown): asserts condition {
  if (!condition) throw new RevisionConflict();
}

export function prepareRevision(id: string, target: RevisionTarget, replacement: string, live: () => boolean) {
  const { documentId, notebook, text } = target;
  check(text.trim() && replacement.trim() && replacement !== text && replacement.length <= 16000);
  let version = target.updatedAt;
  let revision = 0;
  let originalAI: boolean | undefined;
  return async (mode: 'apply' | 'undo' | 'redo') => {
    const undo = mode === 'undo';
    const expected = undo ? replacement : text;
    const next = undo ? text : replacement;
    if (notebook) await flushNotebook();
    const db = await getDatabase();
    const tx = db.transaction(['documents', 'annotations', 'notebookPages', 'assistantProposals', 'settings'], 'readwrite');
    try {
      const receipts = tx.objectStore('assistantProposals');
      const receipt = await receipts.get(id);
      check(await tx.objectStore('documents').getKey(documentId));
      check(mode === 'apply' ? !revision && !receipt : revision && receipt?.documentId === documentId
        && receipt.revision === revision && (revision % 2 === 1) === undo);
      let stamp: number;
      if (notebook) {
        const pages = tx.objectStore('notebookPages');
        const page = await pages.get(notebook.pageId);
        check(page && active(page) && page.documentId === notebook.documentId && (!page.documentId || page.documentId === documentId));
        const items = visible(page);
        const block = items.find(b => b.id === target.id);
        check(block && editableBlock(block) && block.kind === notebook.kind && block.updatedAt === version && block.text === expected);
        if (!revision) originalAI = block.assistantAdded;
        const updated = revise(page, items.map(b => b === block ? { ...b, text: next, assistantAdded: undo ? originalAI : true } : b));
        stamp = updated.updatedAt;
        await pages.put(updated);
        // A keystroke may have arrived after the initial flush.
        const local = book.getSnapshot().pages.find(p => p.id === page.id);
        if (local) check(active(local) && local.blocks.some(b => b.id === target.id && !b.deleted && b.updatedAt === version && b.text === expected));
      } else {
        const annotations = tx.objectStore('annotations');
        const note = await annotations.get(target.id);
        const deleted = pruneTombstones(await tx.objectStore('settings').get('tombstones'));
        check(isAnnotationRecord(note) && note.documentId === documentId && note.id === target.id
          && !deleted.annotations[target.id] && note.updatedAt === version && note.comment === expected);
        if (!revision) originalAI = note.assistantAdded;
        stamp = Math.max(Date.now(), version + 1);
        await annotations.put({ ...note, comment: next, updatedAt: stamp, assistantAdded: undo ? originalAI : true }, target.id);
      }
      if (!revision) {
        check(live());
        await receipts.add({ id, documentId, itemIds: [target.id], revision: 1, appliedAt: Date.now() });
      } else {
        check(receipt);
        await receipts.put({ ...receipt, revision: revision + 1 });
      }
      await tx.done;
      version = stamp;
      revision++;
    } catch (error) {
      try { tx.abort(); } catch { /* Already aborted. */ }
      await tx.done.catch(() => {});
      throw error;
    }
  };
}
