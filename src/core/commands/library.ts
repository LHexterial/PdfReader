import { waitForDeskHost } from '../../components/library/CacheNotices';
import { openLibrary } from '../../store/libraryView';
import { assign, liveCollections } from '../library/collections';
import { collectionsStorage, readerStorage } from '../storage/db';
import { CommandError } from './types';
import type { Command } from './types';

export const listCollections: Command = {
  async run() {
    return liveCollections(await collectionsStorage.get());
  },
};

/** `assign_collection` · adds documents to a collection. Either every document changes or none does. */
export const assignCollection: Command = {
  async run(args) {
    if (args === undefined) return;
    const { documents, collection } = args as { documents?: unknown; collection?: unknown };
    if (!Array.isArray(documents) || !documents.length || !documents.every(id => typeof id === 'string')) {
      throw new CommandError('invalid', 'documents');
    }
    const live = new Set(liveCollections(await collectionsStorage.get()).map(item => item.id));
    if (typeof collection !== 'string' || !live.has(collection)) throw new CommandError('not-found', 'collection');
    const changes = await Promise.all([...new Set<string>(documents)].map(async id => {
      const meta = await readerStorage.getDocument(id);
      if (!meta) throw new CommandError('not-found', id);
      const result = assign(meta, collection, true, live);
      if (!result.ok) throw new CommandError('invalid', result.error);
      return { id, collections: result.collections };
    }));
    // The reader store owns the open Library's cards, so the write goes through it.
    const host = await waitForDeskHost();
    if (!host) throw new CommandError('aborted', 'desk');
    const collectionsUpdatedAt = Date.now();
    for (const { id, collections } of changes) host.patchDocumentMeta(id, { collections, collectionsUpdatedAt });
    return { collection, documents: changes.map(change => change.id) };
  },
};

/** `show_shelf` · a reader with a document open goes to the desk first, as for the calendar. */
export const showShelf: Command = {
  async run() {
    openLibrary({ shelf: true });
    window.dispatchEvent(new CustomEvent('lexipdf:open-desk'));
  },
};
