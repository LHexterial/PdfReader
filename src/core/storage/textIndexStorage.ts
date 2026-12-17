import type { IDBPTransaction } from 'idb';
import type { TextIndexRecord } from '../../types';
import { getDatabase, type LexiDatabase } from './db';

function indexBytes(record: TextIndexRecord) {
  return record.postings.byteLength + record.texts.size + record.vocabulary.reduce((s, w) => s + w.length * 2, 0);
}

async function indexSizes(tx: IDBPTransaction<LexiDatabase, ['textIndex'], 'readonly' | 'readwrite'>, except?: string) {
  const sizes = { count: 0, bytes: 0, partial: [] as string[] };
  for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
    if (cursor.key === except) continue;
    sizes.count++;
    sizes.bytes += indexBytes(cursor.value);
    if (cursor.value.partial) sizes.partial.push(cursor.key);
  }
  return sizes;
}

export const textIndexStorage = {
  async get(documentId: string) {
    return (await getDatabase()).get('textIndex', documentId);
  },
  async put(record: TextIndexRecord) {
    const bytes = indexBytes(record);
    if (bytes > 2 * 1024 * 1024) throw new RangeError('text-index-cap');
    // Check and write in one transaction so competing tabs cannot oversubscribe the cap.
    const tx = (await getDatabase()).transaction('textIndex', 'readwrite');
    const used = await indexSizes(tx, record.documentId);
    if (used.bytes + bytes > 64 * 1024 * 1024) throw new RangeError('text-index-cap');
    await Promise.all([tx.store.put(record), tx.done]);
  },
  async delete(documentId: string) {
    await (await getDatabase()).delete('textIndex', documentId);
  },
  async clear() {
    await (await getDatabase()).clear('textIndex');
  },
  async sizes() {
    return indexSizes((await getDatabase()).transaction('textIndex'));
  },
  async ids() {
    return (await getDatabase()).getAllKeys('textIndex');
  },
};
