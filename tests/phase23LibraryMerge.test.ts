import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { mergeCollections, mergeLibraryMeta } from '../src/core/library/mergeLibrary';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { collectionsStorage, readerStorage } from '../src/core/storage/db';

const doc = { id: 'd', name: 'A', size: 1, numPages: 2, lastPage: 1, lastOpenedAt: 1 };
const item = { id: 'c_1234567890', name: 'Book', createdAt: 0, updatedAt: 1, order: 0 };

it('merges independent clocks and first dates in both directions without leaking local flags', () => {
  const a = { ...doc, pinned: true, pinnedAt: 3, keepCached: true, collections: [], collectionsUpdatedAt: 6, finishedAt: 0, addedAt: 9 };
  const b = { ...doc, pinned: false, pinnedAt: 5, collections: [item.id], collectionsUpdatedAt: 4, finishedAt: 4, addedAt: 2 };
  for (const [left, right] of [[a, b], [b, a]]) {
    expect(mergeLibraryMeta(left, left, right)).toStrictEqual({
      ...doc, pinned: false, pinnedAt: 5, collections: [], collectionsUpdatedAt: 6, finishedAt: 0, addedAt: 2,
    });
  }
  expect(mergeLibraryMeta(doc, a, doc)).toMatchObject({ finishedAt: 0, addedAt: 9, pinned: true });
  expect(a.keepCached).toBe(true);
});

it('resolves renames and removals before expiring tombstones strictly past 90 days', () => {
  const rename = { ...item, name: 'New', updatedAt: 2 };
  const gone = { ...item, removedAt: 3 };
  const limit = 90 * 86400000 + 3;
  expect(mergeCollections([rename], [item], limit)).toEqual([rename]);
  expect(mergeCollections([rename], [gone], limit)).toEqual([gone]);
  expect(mergeCollections([gone], [rename], limit + 1)).toEqual([]);
  expect(mergeCollections([gone], [{ ...rename, updatedAt: 4 }], limit)).toEqual([{ ...rename, updatedAt: 4 }]);
});

it.each(['merge', 'replace'] as const)('round trips live and deleted collections in %s mode', async mode => {
  const gone = { ...item, id: 'c_0123456789', removedAt: Date.now() };
  const extra = { ...item, id: 'c_9999999999', name: 'Extra' };
  const both = { [item.id]: item, [gone.id]: gone };
  await collectionsStorage.put(both);
  await readerStorage.saveDocument({ ...doc, keepCached: true, pinned: true, pinnedAt: 5 }, new Uint8Array(1));
  const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
  expect(backup.data.documents[0]).not.toHaveProperty('keepCached');
  await collectionsStorage.put({ [extra.id]: extra });
  await readerStorage.saveDocument({ ...doc, lastOpenedAt: 8, keepCached: false, pinned: false, pinnedAt: 4 }, new Uint8Array(1));
  await restoreWorkspaceBackup(backup, mode);
  expect(await collectionsStorage.get()).toEqual(mode === 'merge' ? { ...both, [extra.id]: extra } : both);
  expect(await readerStorage.getDocument(doc.id)).toMatchObject({ keepCached: false, pinned: true });
});

it('does not revive a stale backup when the local deletion expires during restore', async () => {
  const backup = await createWorkspaceBackup();
  backup.data.collections = [item];
  await collectionsStorage.put({ [item.id]: { ...item, removedAt: 5 } });
  await restoreWorkspaceBackup(backup, 'merge');
  expect(await collectionsStorage.get()).toEqual({});
});
