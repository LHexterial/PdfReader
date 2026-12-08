import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { bookmarkStorage } from '../core/storage/db';
import type { LocalizedMessage } from '../i18n';
import type { BookmarkRecord } from '../types';
import { createExternalState } from './externalState';
import { createId } from '../utils/id';
import { useOptionalHistoryActions } from './useHistoryStore';
import type { HistoryActions } from './useHistoryStore';
import { haptic } from '../utils/haptics';

export interface BookmarkToggleEvent {
  documentId: string;
  pageNumber: number;
  kind: 'added' | 'removed';
  sequence: number;
}

interface BookmarkState {
  documentId?: string;
  bookmarks: BookmarkRecord[];
  /** Per-document bookmark lists so inactive split-screen panes still render their static corner ribbons. */
  bookmarksByDoc: Readonly<Record<string, readonly BookmarkRecord[]>>;
  ready: boolean;
  error?: LocalizedMessage;
  /** Emitted only on explicit user bookmark add/remove actions (never on load, sync reload, or undo/redo). */
  lastEvent?: BookmarkToggleEvent;
}

export function createBookmarkStore(history?: HistoryActions) {
  const external = createExternalState<BookmarkState>({
    bookmarks: [],
    bookmarksByDoc: {},
    ready: false,
  });
  const { getSnapshot, patch, enqueue } = external;
  let revision = 0;
  let eventSequence = 0;
  const loadingDocs = new Set<string>();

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

  function patchDocBookmarks(documentId: string, list: BookmarkRecord[], extra?: Partial<BookmarkState>) {
    const sorted = sortBookmarks(list);
    const snapshot = getSnapshot();
    patch({
      bookmarksByDoc: { ...snapshot.bookmarksByDoc, [documentId]: sorted },
      ...(snapshot.documentId === documentId ? { bookmarks: sorted } : {}),
      ...extra,
    });
  }

  function upsertBookmark(record: BookmarkRecord, event?: 'added') {
    const snapshot = getSnapshot();
    const existing = snapshot.bookmarksByDoc[record.documentId]
      ?? (snapshot.documentId === record.documentId ? snapshot.bookmarks : []);
    const next = [...existing.filter(({ id }) => id !== record.id), record];
    patchDocBookmarks(
      record.documentId,
      next,
      event ? { lastEvent: { documentId: record.documentId, pageNumber: record.pageNumber, kind: event, sequence: ++eventSequence } } : undefined,
    );
  }

  async function restoreRecord(record: BookmarkRecord) {
    const saved = await bookmarkStorage.save({ ...record, updatedAt: Math.max(Date.now(), record.updatedAt + 1) });
    upsertBookmark(saved);
  }

  async function removeById(record: BookmarkRecord, event?: 'removed') {
    await bookmarkStorage.remove(record.id);
    const snapshot = getSnapshot();
    const existing = snapshot.bookmarksByDoc[record.documentId]
      ?? (snapshot.documentId === record.documentId ? snapshot.bookmarks : []);
    const next = existing.filter(({ id }) => id !== record.id);
    patchDocBookmarks(
      record.documentId,
      next,
      event ? { lastEvent: { documentId: record.documentId, pageNumber: record.pageNumber, kind: event, sequence: ++eventSequence } } : undefined,
    );
  }

  type Recorder = ReturnType<HistoryActions['captureRecord']>;
  async function deleteBookmark(record: BookmarkRecord, recordHistory?: Recorder, emitEvent = false) {
    await removeById(record, emitEvent ? 'removed' : undefined);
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
      const cached = documentId ? getSnapshot().bookmarksByDoc[documentId] : undefined;
      patch({ documentId, bookmarks: cached ? [...cached] : [], ready: false, error: undefined });
      if (!documentId) return;
      try {
        const bookmarks = await enqueue(() => bookmarkStorage.list(documentId));
        const sorted = sortBookmarks(bookmarks);
        const snapshot = getSnapshot();
        const nextByDoc = { ...snapshot.bookmarksByDoc, [documentId]: sorted };
        if (request === revision) patch({ bookmarks: sorted, bookmarksByDoc: nextByDoc, ready: true });
        else patch({ bookmarksByDoc: nextByDoc });
      } catch {
        if (request === revision) patch({ error: { key: 'bookmarks.saveError' }, ready: true });
      }
    },
    ensureDocument(documentId: string) {
      if (!documentId || Object.hasOwn(getSnapshot().bookmarksByDoc, documentId) || loadingDocs.has(documentId)) return;
      loadingDocs.add(documentId);
      void enqueue(() => bookmarkStorage.list(documentId)).then((bookmarks) => {
        const sorted = sortBookmarks(bookmarks);
        const snapshot = getSnapshot();
        patch({
          bookmarksByDoc: { ...snapshot.bookmarksByDoc, [documentId]: sorted },
          ...(snapshot.documentId === documentId ? { bookmarks: sorted } : {}),
        });
      }).catch(() => undefined).finally(() => {
        loadingDocs.delete(documentId);
      });
    },
    async reload() {
      const snapshot = getSnapshot();
      const docIds = new Set(Object.keys(snapshot.bookmarksByDoc));
      if (snapshot.documentId) docIds.add(snapshot.documentId);
      if (!docIds.size) return;
      const request = revision;
      try {
        const entries = await enqueue(() => Promise.all(
          [...docIds].map(async (id) => [id, sortBookmarks(await bookmarkStorage.list(id))] as const),
        ));
        const current = getSnapshot();
        const nextByDoc: Record<string, readonly BookmarkRecord[]> = { ...current.bookmarksByDoc };
        for (const [id, list] of entries) nextByDoc[id] = list;
        if (request === revision && current.documentId) {
          patch({
            bookmarks: [...(nextByDoc[current.documentId] ?? [])],
            bookmarksByDoc: nextByDoc,
            ready: true,
            error: undefined,
          });
        } else {
          patch({ bookmarksByDoc: nextByDoc });
        }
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
          await deleteBookmark(existing, recordHistory, true);
          return;
        }
        const now = Date.now();
        const record = await bookmarkStorage.save({
          id: createId(), documentId, pageNumber, title: defaultTitle.trim() || `Page ${pageNumber}`,
          createdAt: now, updatedAt: now,
        });
        upsertBookmark(record, 'added');
        saved = record;
        haptic('light');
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
        if (saved) await deleteBookmark(saved, recordHistory, true);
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
