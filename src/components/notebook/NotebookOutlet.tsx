import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { book, loadNotebookIndex, showPage } from '../../core/notebook/storage';
import { active } from '../../core/notebook/model';
import { dock, readDock, saveDock } from '../../core/notebook/layout';
import type { ReaderTab } from '../../store/readerState';
import { listLeaves, type WindowNode } from '../../store/windowTree';

const DockPane = lazy(() => import('./DockPane'));
const currentPage = () => book.getSnapshot().pageId;

// PDF window ids are allocated afresh on restart. For two views of one PDF, restore the same occurrence.
export function useNotebookHost(tree: WindowNode | null, tabs: ReaderTab[], activeId: string | null) {
  const pageId = useSyncExternalStore(book.subscribe, currentPage);
  const { host, direction, ratio, sheets } = useSyncExternalStore(dock.subscribe, dock.getSnapshot);
  const open = pageId || sheets?.length;
  const leaves = listLeaves(tree);
  const current = leaves.find(l => l.id === (open && host || activeId)) ?? leaves.find(l => l.id === activeId);
  const doc = tabs.find(t => t.tabId === current?.tabId)?.documentId;
  const ordinal = leaves.filter(l => l.tabId === current?.tabId).findIndex(l => l.id === current?.id);
  const hostId = current?.id;
  const shown = !!(pageId || doc && sheets?.includes(doc));

  useEffect(() => {
    if (!tree || open) return;
    const saved = readDock();
    if (!saved) return;
    const target = tabs.find(t => t.documentId === saved.documentId);
    const matches = listLeaves(tree).filter(l => l.tabId === target?.tabId);
    const pane = matches[saved.ordinal] ?? matches[0];
    if (!pane) return;
    const { pageId, documentId, direction, ratio } = saved;
    if (!pageId) return dock.patch({ host: pane.id, direction, ratio, sheets: [documentId] });
    let disposed = false;
    void loadNotebookIndex().then(() => {
      if (disposed || book.getSnapshot().pageId || readDock()?.pageId !== pageId) return;
      if (!book.getSnapshot().pages.some(p => p.id === pageId && active(p))) {
        if (!book.getSnapshot().error) saveDock();
        return;
      }
      dock.patch({ host: pane.id, direction, ratio });
      showPage(pageId);
    });
    return () => { disposed = true; };
  }, [tree, tabs, open]);

  useEffect(() => {
    if (!shown || !doc || !hostId || ordinal < 0) return;
    if (host !== hostId) dock.patch({ host: hostId });
    saveDock({ pageId, documentId: doc, ordinal, direction, ratio });
  }, [shown, pageId, doc, ordinal, direction, ratio, host, hostId]);

  return shown ? hostId : undefined;
}

/** The dock beside one paper: a notebook page, or the paper's study sheet. `docks` in the one pane that may have it. */
export function NotebookOutlet({ documentId, docks = true }: { documentId: string; docks?: boolean }) {
  const pageId = useSyncExternalStore(book.subscribe, currentPage);
  const sheet = useSyncExternalStore(dock.subscribe, () => !!dock.getSnapshot().sheets?.includes(documentId));
  const aside = useSyncExternalStore(dock.subscribe, () => dock.getSnapshot().aside.includes(documentId));
  const open = docks && !!(pageId || sheet);
  return open || aside
    ? <Suspense fallback={null}><DockPane pageId={pageId} documentId={documentId} open={open} /></Suspense> : null;
}
