import { cappedRecord } from '../links/record';
import type { PaperLinksRecord } from '../phase29Contracts';
import { getDatabase, subscribeDocumentRemoved } from './db';

const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };

export const paperLinksStorage = {
  /** Tells when a record is stored or deleted, or its document removed. */
  subscribe(listener: () => void) {
    listeners.add(listener);
    const removed = subscribeDocumentRemoved(listener);
    return () => {
      listeners.delete(listener);
      removed();
    };
  },
  async get(documentId: string) {
    return (await getDatabase()).get('paperLinks', documentId);
  },
  /** Several records in one transaction. */
  async getMany(documentIds: readonly string[]) {
    const { store } = (await getDatabase()).transaction('paperLinks');
    return Promise.all(documentIds.map(id => store.get(id)));
  },
  async list() {
    return (await getDatabase()).getAll('paperLinks');
  },
  async put(record: PaperLinksRecord) {
    const value = cappedRecord(record);
    const db = await getDatabase();
    // A worker may finish after removal. Check membership in the same transaction as the write.
    const tx = db.transaction(['documents', 'paperLinks'], 'readwrite');
    if (await tx.objectStore('documents').count(value.documentId)) {
      await tx.objectStore('paperLinks').put(value);
    }
    await tx.done;
    changed();
  },
  async delete(documentId: string) {
    await (await getDatabase()).delete('paperLinks', documentId);
    changed();
  },
};
