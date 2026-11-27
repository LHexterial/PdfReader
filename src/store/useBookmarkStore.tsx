import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { bookmarkStorage } from '../core/storage/db';
import type { LocalizedMessage } from '../i18n';
import type { BookmarkRecord } from '../types';
import { createExternalState } from './externalState';
import { createId } from '../utils/id';
import { useOptionalHistoryActions } from './useHistoryStore';
import type { HistoryActions } from './useHistoryStore';

interface BookmarkState {
  documentId?: string;
  bookmarks: BookmarkRecord[];
  ready: boolean;
  error?: LocalizedMessage;
}

export function createBookmarkStore(history?: HistoryActions) {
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
        patch({ error: { key: 'bookmarks.saveError' } });
      }
      return false;
    }
  }

  function sortBookmarks(list: BookmarkRecord[]) {
    return [...list].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  }

  function upsertBookmark(record: BookmarkRecord) {
    if (getSnapshot().documentId === record.documentId) {
      patch({ bookmarks: sortBookmarks([...getSnapshot().bookmarks.filter(({ id }) => id !== record.id), record]) });
    }
  }

  async function restoreRecord(record: BookmarkRecord) {
    const saved = await bookmarkStorage.save({ ...record, updatedAt: Math.max(Date.now(), record.updatedAt + 1) });
    upsertBookmark(saved);
  }

  async function removeById(record: BookmarkRecord) {
    await bookmarkStorage.remove(record.id);
    if (getSnapshot().documentId === record.documentId) {
      patch({ bookmarks: getSnapshot().bookmarks.filter(({ id }) => id !== record.id) });
    }
  }

  type Recorder = ReturnType<HistoryActions['captureRecord']>;
  async function deleteBookmark(record: BookmarkRecord, recordHistory?: Recorder) {
    await removeById(record);
    recordHistory?.({
      labelKey: 'history.actionDeleteBookmark',
      undo: () => enqueue(() => restoreRecord(record)),
      redo: () => enqueue(() => removeById(record)),
    }, { toast: { key: 'history.deletedBookmark', undoable: true } });
  }

  async function applyTitle(id: string, title: string) {
    const updated = await bookmarkStorage.updateTitle(id, title);
    if (!updated) throw new Error('Bookmark is missing.');
    upsertBookmark(updated);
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
        if (request === revision) patch({ error: { key: 'bookmarks.saveError' }, ready: true });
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
        if (request === revision) patch({ error: { key: 'bookmarks.saveError' } });
      }
    },
    hasPage(pageNumber: number) {
      return getSnapshot().bookmarks.some((b) => b.pageNumber === pageNumber);
    },
    async togglePage(documentId: string, pageNumber: number, defaultTitle: string) {
      const recordHistory = history?.captureRecord(documentId);
      let saved: BookmarkRecord | undefined;
      const ok = await write(documentId, async () => {
        const existing = (await bookmarkStorage.list(documentId)).find((b) => b.pageNumber === pageNumber);
        if (existing) {
          await deleteBookmark(existing, recordHistory);
          return;
        }
        const now = Date.now();
        const record = await bookmarkStorage.save({
          id: createId(), documentId, pageNumber, title: defaultTitle.trim() || `Page ${pageNumber}`,
          createdAt: now, updatedAt: now,
        });
        upsertBookmark(record);
        saved = record;
        recordHistory?.({
          labelKey: 'history.actionAddBookmark',
          undo: () => enqueue(() => removeById(record)),
          redo: () => enqueue(() => restoreRecord(record)),
        });
      });
      return ok ? saved : undefined;
    },
    rename(record: BookmarkRecord, title: string) {
      const trimmed = title.trim();
      if (!trimmed) return Promise.resolve(false);
      const recordHistory = history?.captureRecord(record.documentId);
      return write(record.documentId, async () => {
        const previous = await bookmarkStorage.get(record.id);
        if (!previous || previous.title === trimmed) return;
        await applyTitle(record.id, trimmed);
        recordHistory?.({
          labelKey: 'history.actionRenameBookmark',
          undo: () => enqueue(() => applyTitle(record.id, previous.title)),
          redo: () => enqueue(() => applyTitle(record.id, trimmed)),
        });
      });
    },
    remove(record: BookmarkRecord) {
      const recordHistory = history?.captureRecord(record.documentId);
      return write(record.documentId, async () => {
        const saved = await bookmarkStorage.get(record.id);
        if (saved) await deleteBookmark(saved, recordHistory);
      });
    },
  };
}

const BookmarkContext = createContext(createBookmarkStore());

export function BookmarkProvider({ children }: { children: ReactNode }) {
  const history = useOptionalHistoryActions();
  const [store] = useState(() => createBookmarkStore(history));
  return <BookmarkContext.Provider value={store}>{children}</BookmarkContext.Provider>;
}

export function useBookmarkActions() {
  return useContext(BookmarkContext);
}

export function useBookmarkStore() {
  const { subscribe, getSnapshot } = useBookmarkActions();
  return useSyncExternalStore(subscribe, getSnapshot);
}
