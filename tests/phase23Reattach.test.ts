import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { reattachFile } from '../src/core/library/reattach';
import { readerStorage } from '../src/core/storage/db';
import { sha256 } from '../src/utils/sha256';

const bytes = new Uint8Array([1, 2, 3]);
const meta = { id: await sha256(bytes), name: 'a.pdf', lastPage: 3, numPages: 5, size: 3, lastOpenedAt: 10,
  pinned: true, pinnedAt: 1, addedAt: 1, collections: ['c_0123456789'], keepCached: true, lastAnchor: { page: 3, y: 0.2 } };

it('reattaches matching bytes without changing the saved position, native flags or library fields', async () => {
  await readerStorage.mergeDocuments([{ ...meta, importedPdfAnnotIds: ['native'] }]);
  expect(await readerStorage.getDocumentBytes(meta.id)).toBeUndefined();
  expect(await reattachFile(meta, new Blob([bytes]))).toBe('reattached');
  expect(await readerStorage.getDocumentBytes(meta.id)).toEqual(bytes);
  expect(await readerStorage.getDocument(meta.id)).toMatchObject({ ...meta, importedPdfAnnotIds: ['native'] });
});

it('does not write either store for different bytes', async () => {
  const saveDocument = vi.fn(readerStorage.saveDocument);
  const before = await readerStorage.getDocument(meta.id);
  const cached = await readerStorage.getDocumentBytes(meta.id);
  expect(await reattachFile({ ...meta, name: 'changed' }, new Blob(['other']), { saveDocument })).toBe('different');
  expect(saveDocument).not.toHaveBeenCalled();
  expect(await readerStorage.getDocument(meta.id)).toEqual(before);
  expect(await readerStorage.getDocumentBytes(meta.id)).toEqual(cached);
});

it('reports unreadable files and storage failures', async () => {
  const unreadable = new Blob();
  vi.spyOn(unreadable, 'arrayBuffer').mockRejectedValue(new Error());
  expect(await reattachFile(meta, unreadable)).toBe('error');
  expect(await reattachFile(meta, new Blob([bytes]), { saveDocument: async () => { throw new Error(); } })).toBe('error');
});
