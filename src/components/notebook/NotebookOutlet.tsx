import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { book, loadNotebookIndex, showPage } from '../../core/notebook/storage';
import { active } from '../../core/notebook/model';
import { dock, readDock, saveDock } from '../../core/notebook/layout';
import type { ReaderTab } from '../../store/readerState';
import { listLeaves, type WindowNode } from '../../store/windowTree';

const NotebookPane = lazy(() => import('./NotebookPane'));
const currentPage = () => book.getSnapshot().pageId;

// PDF window ids are allocated afresh on restart. For two views of one PDF, restore the same occurrence.
export function useNotebookHost(tree: WindowNode | null, tabs: ReaderTab[], activeId: string | null) {
  const pageId = useSyncExternalStore(book.subscribe, currentPage);
  const { host, direction, ratio } = useSyncExternalStore(dock.subscribe, dock.getSnapshot);
  const leaves = listLeaves(tree);
  const current = leaves.find(l => l.id === (pageId && host || activeId)) ?? leaves.find(l => l.id === activeId);
  const doc = tabs.find(t => t.tabId === current?.tabId)?.documentId;
  const ordinal = leaves.filter(l => l.tabId === current?.tabId).findIndex(l => l.id === current?.id);
  const hostId = current?.id;

  useEffect(() => {
    if (!tree || pageId) return;
    const saved = readDock();
    if (!saved) return;
    const target = tabs.find(t => t.documentId === saved.documentId);
    const matches = listLeaves(tree).filter(l => l.tabId === target?.tabId);
    const pane = matches[saved.ordinal] ?? matches[0];
    if (!pane) return;
    let disposed = false;
    void loadNotebookIndex().then(() => {
      if (disposed || book.getSnapshot().pageId || readDock()?.pageId !== saved.pageId) return;
      if (!book.getSnapshot().pages.some(p => p.id === saved.pageId && active(p))) {
        if (!book.getSnapshot().error) saveDock();
        return;
      }
      dock.patch({ host: pane.id, direction: saved.direction, ratio: saved.ratio });
      showPage(saved.pageId);
    });
    return () => { disposed = true; };
  }, [tree, tabs, pageId]);

  useEffect(() => {
    if (!pageId || !doc || !hostId || ordinal < 0) return;
    if (host !== hostId) dock.patch({ host: hostId });
    saveDock({ pageId, documentId: doc, ordinal, direction, ratio });
  }, [pageId, doc, ordinal, direction, ratio, host, hostId]);

  return pageId ? hostId : undefined;
}

export function NotebookOutlet() {
  const id = useSyncExternalStore(book.subscribe, currentPage);
  return id ? <Suspense fallback={null}><NotebookPane key={id} id={id} /></Suspense> : null;
}
