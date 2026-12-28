import type { Batch, BatchItem } from '../assistant/batch';
import { preview } from '../assistant/proposal';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationRecord, BookmarkRecord } from '../../types';
import { active, block, newPage, removePage, revise, visible, type Block } from '../notebook/model';
import { flushNotebook } from '../notebook/storage';
import { getDatabase, isAnnotationRecord, isBookmarkRecord } from './db';
import { pruneTombstones } from './tombstones';

function check(value: unknown): asserts value {
  if (!value) throw new Error('Stale or invalid assistant batch');
}

export async function prepareBatch(batch: Batch, selected: ReadonlySet<string>, title: string,
  current: () => OpenDocument | null, automatic?: AbortSignal) {
  const { documentId, instance, id } = batch;
  const doc = current();
  check(doc && doc.instance === instance && doc.docMeta.id === documentId);
  const numPages = doc.pdfDoc.numPages;
  const items = batch.items.filter((item): item is BatchItem => !!item && selected.has(item.id));
  check(items.length && items.length === selected.size);
  let annotations: AnnotationRecord[] = [];
  let bookmarks: BookmarkRecord[] = [];
  let blocks: Block[] = [];
  const createdAt = Date.now();
  for (const item of items) {
    const { source, mark, kind, text } = item;
    const pageNumber = source.page;
    check(Number.isInteger(pageNumber) && pageNumber > 0 && pageNumber <= doc.pdfDoc.numPages);
    const common = { id: item.id, documentId, pageNumber, createdAt, updatedAt: createdAt, assistantAdded: true };
    if (mark) {
      const draft = mark.draft;
      const verified = await preview(doc, source, draft.quote, draft.comment, draft.color);
      check(verified && JSON.stringify(verified.draft) === JSON.stringify(draft));
    }
    if (kind === 'annotation') {
      check(mark && mark.draft.comment === text);
      const record = { ...mark.draft, ...common };
      check(isAnnotationRecord(record));
      annotations.push(record);
    } else if (kind === 'bookmark') {
      const record = { ...common, title: text };
      check(isBookmarkRecord(record) && text.trim());
      bookmarks.push(record);
    } else {
      check(kind !== 'quote' || mark?.draft.quote === text);
      blocks.push({ ...block({ kind, text, assistantAdded: true, anchors: [{ documentId, name: doc.docMeta.name,
        page: pageNumber, rect: mark?.draft.rects[0] ?? source.rect, rotation: source.rotation }] }), id: item.id });
    }
  }

  if (automatic) check(annotations.length === items.length && annotations.length <= 20
    && annotations.every(a => a.kind === 'highlight' && !a.comment));
  let revision = 0;
  let timestamp = createdAt;
  let createdPage = false;
  let pageStamp = 0;
  // With `keepEdited`, whatever the reader has changed since stays, and leaves the batch for good.
  async function write(mode: 'apply' | 'undo' | 'redo', keepEdited = false) {
    await flushNotebook();
    const db = await getDatabase();
    const tx = db.transaction(['documents', 'annotations', 'bookmarks', 'notebookPages', 'settings', 'assistantProposals'], 'readwrite');
    const cancel = () => { try { tx.abort(); } catch { /* already committed */ } };
    if (automatic && mode === 'apply') automatic.addEventListener('abort', cancel);
    const undo = mode === 'undo';
    const now = Math.max(Date.now(), timestamp + 1);
    let kept = 0;
    try {
      const receipts = tx.objectStore('assistantProposals');
      const receipt = await receipts.get(id);
      const meta = await tx.objectStore('documents').get(documentId);
      check(meta && meta.numPages === numPages);
      check(mode === 'apply' ? !receipt && revision === 0 : revision > 0 && receipt?.revision === revision
        && receipt.documentId === documentId && (revision % 2 === 1) === undo);
      const settings = tx.objectStore('settings');
      const deleted = pruneTombstones(await settings.get('tombstones'));
      const marks = tx.objectStore('annotations');
      const ribbons = tx.objectStore('bookmarks');
      const gone = new Set<string>();
      if (undo && keepEdited) {
        const release = (id: string, exists: unknown, untouched: unknown) => {
          if (exists && untouched) return;
          gone.add(id);
          if (exists) kept++;
        };
        for (const { id } of annotations) {
          const prior = await marks.get(id);
          release(id, prior, prior?.updatedAt === timestamp);
        }
        for (const { id } of bookmarks) {
          const prior = await ribbons.get(id);
          release(id, prior, prior?.updatedAt === timestamp);
        }
        const page = blocks.length ? await tx.objectStore('notebookPages').get(newPage(title, documentId).id) : undefined;
        for (const { id } of blocks) {
          const prior = page && active(page) ? page.blocks.find(b => b.id === id && !b.deleted) : undefined;
          release(id, prior, prior?.updatedAt === pageStamp);
        }
        annotations = annotations.filter(a => !gone.has(a.id));
        bookmarks = bookmarks.filter(b => !gone.has(b.id));
        blocks = blocks.filter(b => !gone.has(b.id));
        if (!annotations.length && !bookmarks.length && !blocks.length) {
          await tx.done;
          return { undone: 0, kept };
        }
      }
      if (automatic && mode === 'apply') {
        const existing = await marks.index('byDocumentId').getAll(documentId);
        check(!existing.some(saved => annotations.some(next => saved.kind === 'highlight'
          && saved.pageNumber === next.pageNumber && saved.quote === next.quote
          && JSON.stringify(saved.rects) === JSON.stringify(next.rects))));
      }
      if (bookmarks.length && !undo) {
        const existing = await ribbons.index('byDocumentId').getAll(documentId);
        check(!existing.some(b => bookmarks.some(item => item.pageNumber === b.pageNumber)));
      }
      for (const record of [...annotations, ...bookmarks]) {
        const annotation = 'kind' in record;
        const group = annotation ? deleted.annotations : deleted.bookmarks;
        const store = annotation ? marks : ribbons;
        const prior = await store.get(record.id);
        if (undo) {
          check(prior && prior.documentId === documentId && prior.updatedAt === timestamp && !group[record.id]);
          await store.delete(record.id);
          group[record.id] = now;
        } else {
          check(!prior && group[record.id] === (mode === 'redo' ? timestamp : undefined));
          delete group[record.id];
          if (annotation) await marks.add({ ...record, updatedAt: now }, record.id);
          else await ribbons.add({ ...record, updatedAt: now }, record.id);
        }
      }
      let nextStamp = pageStamp;
      if (blocks.length) {
        const pages = tx.objectStore('notebookPages');
        const fresh = newPage(title, documentId);
        const saved = await pages.get(fresh.id);
        check(!saved || saved.documentId === documentId);
        if (mode === 'apply') createdPage = !saved || !active(saved);
        else check(saved && (active(saved) || (createdPage && !undo && saved.updatedAt === pageStamp)));
        const page = saved && active(saved) ? saved : { ...fresh, deletedAt: saved?.deletedAt,
          titleAt: Math.max(fresh.titleAt, (saved?.updatedAt ?? 0) + 1),
          updatedAt: Math.max(fresh.updatedAt, (saved?.updatedAt ?? 0) + 1) };
        const before = visible(page);
        for (const entry of blocks) {
          const prior = page.blocks.find(b => b.id === entry.id);
          if (undo) check(prior && !prior.deleted && prior.updatedAt === pageStamp);
          else if (mode === 'redo' && saved && active(saved)) check(prior?.deleted && prior.updatedAt === pageStamp);
          else check(!prior);
        }
        const rest = before.filter(b => !blocks.some(entry => entry.id === b.id));
        const next = undo && createdPage && !rest.length && page.title === title ? removePage(page)
          : revise(page, undo ? rest : [...before, ...blocks]);
        nextStamp = next.updatedAt;
        await pages.put(next);
      }
      if (annotations.length || bookmarks.length) await settings.put(deleted, 'tombstones');
      if (mode === 'apply') {
        automatic?.throwIfAborted();
        const live = current();
        check(live?.instance === instance && live.docMeta.id === documentId);
        await receipts.add({ id, documentId, itemIds: items.map(i => i.id), revision: 1, appliedAt: now,
          ...(automatic ? { autoHighlights: true } : {}) });
        if (automatic) {
          automatic.throwIfAborted();
          check(current()?.instance === instance);
        }
      } else {
        check(receipt);
        await receipts.put({ ...receipt, revision: revision + 1 });
      }
      await tx.done;
      revision++;
      timestamp = now;
      pageStamp = nextStamp;
      return { undone: annotations.length + bookmarks.length + blocks.length, kept };
    } catch (error) {
      try { tx.abort(); } catch { /* IndexedDB already aborted the transaction. */ }
      await tx.done.catch(() => {});
      throw error;
    } finally {
      automatic?.removeEventListener('abort', cancel);
    }
  }
  return write;
}

// Only generated IDs and the write timestamp are needed to reverse an addition.
// Never restore a grant from this receipt.
export async function autoHighlightHistory(documentId: string) {
  const db = await getDatabase();
  return (await db.getAllFromIndex('assistantProposals', 'byDocumentId', documentId))
    .filter(r => r.autoHighlights && r.revision === 1 && r.itemIds?.length)
    .sort((a, b) => b.appliedAt - a.appliedAt);
}

export async function undoAutoHighlights(documentId: string, id: string) {
  const db = await getDatabase();
  const tx = db.transaction(['assistantProposals', 'annotations', 'settings'], 'readwrite');
  try {
    const receipts = tx.objectStore('assistantProposals');
    const receipt = await receipts.get(id);
    check(receipt?.autoHighlights && receipt.documentId === documentId && receipt.revision === 1 && receipt.itemIds?.length);
    const marks = tx.objectStore('annotations');
    const settings = tx.objectStore('settings');
    const deleted = pruneTombstones(await settings.get('tombstones'));
    const conflicts: string[] = [];
    for (const key of receipt.itemIds) {
      const mark = await marks.get(key);
      if (!mark) continue;
      if (mark.documentId !== documentId || mark.updatedAt !== receipt.appliedAt
        || !mark.assistantAdded || mark.kind !== 'highlight' || mark.comment) {
        conflicts.push(key);
        continue;
      }
      await marks.delete(key);
      deleted.annotations[key] = Math.max(Date.now(), receipt.appliedAt + 1);
    }
    await settings.put(deleted, 'tombstones');
    await receipts.put({ ...receipt, revision: 2 });
    await tx.done;
    return conflicts.length;
  } catch (error) {
    try { tx.abort(); } catch { /* already closed */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
