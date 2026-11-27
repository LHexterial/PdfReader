import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { bookmarkStorage } from '../core/storage/db';
import type { BookmarkRecord } from '../types';
import { createExternalState } from './externalState';
import { createId } from '../utils/id';

interface BookmarkState {
  documentId?: string;
  bookmarks: BookmarkRecord[];
  ready: boolean;
  error?: string;
}

export function createBookmarkStore() {
  const external = createExternalState<BookmarkState>({
    bookmarks: [],
    ready: false,
  });
  const { getSnapshot, patch, enqueue } = external;
  let revision = 0;

  async function write(documentId: string, job: () => Promise<void>) {
    try {
      await enqueue(job);
      if (getSnapshot().documentId === documentId && getSnapshot().error) {
        patch({ error: undefined });
      }
      return true;
    } catch {
      if (getSnapshot().documentId === documentId) {
        patch({ error: 'Could not save bookmarks.' });
      }
      return false;
    }
  }

  function sortBookmarks(list: BookmarkRecord[]) {
    return [...list].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  }

  return {
    subscribe: external.subscribe,
    getSnapshot,
    async openDocument(documentId?: string) {
      if (documentId === getSnapshot().documentId) return;
      const request = ++revision;
      patch({ documentId, bookmarks: [], ready: false, error: undefined });
      if (!documentId) return;
      try {
        const bookmarks = await enqueue(() => bookmarkStorage.list(documentId));
        if (request === revision) patch({ bookmarks: sortBookmarks(bookmarks), ready: true });
      } catch {
        if (request === revision) patch({ error: 'Could not save bookmarks.', ready: true });
      }
    },
    async reload() {
      const documentId = getSnapshot().documentId;
      if (!documentId) return;
      const request = revision;
      try {
        const bookmarks = await enqueue(() => bookmarkStorage.list(documentId));
        if (request === revision) patch({ bookmarks: sortBookmarks(bookmarks), ready: true, error: undefined });
      } catch {
        if (request === revision) patch({ error: 'Could not save bookmarks.' });
      }
    },
    hasPage(pageNumber: number) {
      return getSnapshot().bookmarks.some((b) => b.pageNumber === pageNumber);
    },
    async togglePage(documentId: string, pageNumber: number, defaultTitle: string) {
      const existing = getSnapshot().bookmarks.find((b) => b.documentId === documentId && b.pageNumber === pageNumber);
      if (existing) {
        await write(documentId, async () => {
          await bookmarkStorage.remove(existing.id);
          if (getSnapshot().documentId === documentId) {
            patch({ bookmarks: getSnapshot().bookmarks.filter((b) => b.id !== existing.id) });
          }
        });
        return undefined;
      }
      const now = Date.now();
      const record: BookmarkRecord = {
        id: createId(),
        documentId,
        pageNumber,
        title: defaultTitle.trim() || `Page ${pageNumber}`,
        createdAt: now,
        updatedAt: now,
      };
      const ok = await write(documentId, async () => {
        await bookmarkStorage.save(record);
        if (getSnapshot().documentId === documentId) {
          patch({ bookmarks: sortBookmarks([...getSnapshot().bookmarks, record]) });
        }
      });
      return ok ? record : undefined;
    },
    rename(record: BookmarkRecord, title: string) {
      const trimmed = title.trim();
      if (!trimmed) return Promise.resolve(false);
      return write(record.documentId, async () => {
        const updated = await bookmarkStorage.updateTitle(record.id, trimmed);
        if (updated && getSnapshot().documentId === record.documentId) {
          patch({
            bookmarks: sortBookmarks(getSnapshot().bookmarks.map((b) => (b.id === updated.id ? updated : b))),
          });
        }
      });
    },
    remove(record: BookmarkRecord) {
      return write(record.documentId, async () => {
        await bookmarkStorage.remove(record.id);
        if (getSnapshot().documentId === record.documentId) {
          patch({ bookmarks: getSnapshot().bookmarks.filter((b) => b.id !== record.id) });
        }
      });
    },
  };
}

const BookmarkContext = createContext(createBookmarkStore());

export function BookmarkProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createBookmarkStore);
  return <BookmarkContext.Provider value={store}>{children}</BookmarkContext.Provider>;
}

export function useBookmarkActions() {
  return useContext(BookmarkContext);
}

export function useBookmarkStore() {
  const { subscribe, getSnapshot } = useBookmarkActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
