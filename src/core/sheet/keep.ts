import { active, mergePages, revise, visible } from '../notebook/model';
import { editPage, flushNotebook, notebookFor, refreshNotebook } from '../notebook/storage';
import { getDatabase } from '../storage/db';
import { toNotebookBlock, toNotebookPage, type Sheet, type SheetBlock } from './model';
import { flushSheets, mergeSheets, removeSheet } from './storage';

/**
 * Makes a notebook page of a sheet. The page is written and read back before the sheet goes, so a failure at any point
 * leaves the sheet as it was, and trying again finds the same page.
 */
export async function keepSheet(sheet: Sheet) {
  await flushSheets();
  const db = await getDatabase();
  const saved = await db.get('studySheets', sheet.id);
  let page = toNotebookPage(saved ? mergeSheets(saved, sheet) : sheet);
  const tx = db.transaction('notebookPages', 'readwrite');
  const prior = await tx.store.get(page.id);
  if (prior && !active(prior)) {
    // Kept before and deleted there since. This is a new page to the reader.
    const now = Math.max(Date.now(), prior.deletedAt! + 1);
    page = { ...page, updatedAt: now, titleAt: now, blocks: page.blocks.map(b => ({ ...b, updatedAt: now })) };
  }
  await tx.store.put(mergePages(prior ? [prior] : [], [page])[0]);
  await tx.done;
  const written = await db.get('notebookPages', page.id);
  const ids = new Set(written?.blocks.map(b => b.id));
  if (!written || page.blocks.some(b => !ids.has(b.id))) throw new Error('The page was not saved');
  // From here on the page is safe. A sheet that can't be removed only stays listed until it expires.
  await removeSheet(sheet.id).catch(() => {});
  await refreshNotebook().catch(() => {});
  return page.id;
}

/** Copies one block to the paper's own page. Its id goes with it, so a second try finds the first. */
export async function keepBlock(documentId: string, block: SheetBlock, title: string) {
  const page = await notebookFor(documentId, title);
  const items = visible(page);
  if (!items.some(b => b.id === block.id)) editPage(revise(page, [...items, toNotebookBlock(block, documentId)]));
  await flushNotebook();
}
