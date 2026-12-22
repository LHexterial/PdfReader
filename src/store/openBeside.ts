import { flushSync } from 'react-dom';
import { resolveLocation } from '../core/commands/location';
import { getPageLabels } from '../core/pdf/pageLabels';
import type { OpenBesideOptions } from '../core/phase29Contracts';
import { bookmarkStorage, readerStorage } from '../core/storage/db';
import { placeholdersView } from './placeholdersView';
import type { ReaderState } from './readerState';
import type { ReaderStoreValue } from './useReaderStore';
import { findLeaf, listLeaves, MAX_WINDOWS } from './windowTree';

type Actions = Pick<ReaderStoreValue, 'openRecent' | 'switchTab' | 'focusWindow' | 'splitWindow' | 'goToPage'>;

export function replacementPane(state: ReaderState, recent: readonly string[]) {
  const leaves = listLeaves(state.windowTree);
  if (leaves.length < MAX_WINDOWS) return;
  return leaves.filter(leaf => leaf.id !== state.activeWindowId)
    .sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id))[0];
}

export async function openBeside(
  state: { current: ReaderState }, recent: { current: string[] }, actions: Actions,
  documentId: string, options?: OpenBesideOptions,
): Promise<{ paneId: string; replaced?: string }> {
  const tab = state.current.tabs.find(item => item.documentId === documentId);
  const meta = tab?.docMeta ?? await readerStorage.getDocument(documentId);
  if (!meta) throw new Error('Missing document');
  let replaced: string | undefined;
  let paneId: string | null = null;
  // Wait for the existing open path to finish file I/O (including passwords) before changing the tree.
  const commit = async (activate: () => void, signal?: AbortSignal) => {
    const current = state.current;
    if (signal?.aborted || !current.activeWindowId || current.deskOpen) return;
    const other = replacementPane(current, recent.current);
    if (other) {
      replaced = other.id;
      const title = current.tabs.find(item => item.tabId === other.tabId)?.docMeta.name;
      if (title) options?.replaceHint?.(title);
    }
    flushSync(() => {
      if (other) actions.focusWindow(other.id);
      else actions.splitWindow('vertical');
      activate();
    });
    paneId = state.current.activeWindowId;
  };
  const ok = tab ? await actions.switchTab(tab.tabId, commit) : await actions.openRecent(meta, undefined, commit);
  const { opened, currentPage } = state.current;
  if (!ok || !paneId || !opened || opened.docMeta.id !== documentId) throw new Error('Could not open beside');
  if (options?.location) {
    const { pdfDoc, instance, outline } = opened;
    const [labels, bookmarks] = await Promise.all([
      typeof pdfDoc.getPageLabels === 'function' ? getPageLabels(pdfDoc) : null, bookmarkStorage.list(documentId),
    ]);
    const [hit] = await resolveLocation(options.location, {
      numPages: pdfDoc.numPages, currentPage, labels: labels ?? undefined, outline, bookmarks,
      placeholders: placeholdersView.list(documentId), locale: document.documentElement.lang,
      references: async () => (await import('../core/pdf/referenceIndex')).getReferenceIndex(pdfDoc, instance),
    });
    const leaf = findLeaf(state.current.windowTree, paneId);
    if (hit && leaf && state.current.tabs.some(t => t.tabId === leaf.tabId && t.runtime?.instance === instance)) {
      const rect = hit.top === undefined ? undefined : { x: .08, y: hit.top, width: .84, height: .02 };
      actions.goToPage(hit.page, rect, true, true, paneId);
    }
  }
  return { paneId, ...(replaced ? { replaced } : {}) };
}
