import { useMemo } from 'react';
import { flushSync } from 'react-dom';
import { openLibrary } from '../../store/libraryView';
import { closePeek } from '../../store/usePeekStore';
import { replacementPane } from '../../store/openBeside';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { findLeaf } from '../../store/windowTree';
import type { PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';

export const paperName = (meta: PdfDocumentMeta, found: string | undefined) =>
  (isCitationRecord(meta.citation) && meta.citation.title) || found || meta.name.replace(/\.pdf$/i, '');

/** The name of the document that *Open beside* would replace, when every pane is taken. */
export function useReplacedPane(paneId: string) {
  const { getFocusOrder } = useReaderActions();
  return useReaderSelector(({ state }) => {
    const pane = replacementPane({ ...state, activeWindowId: paneId }, getFocusOrder());
    return pane && state.tabs.find(({ tabId }) => tabId === pane.tabId)?.docMeta.name;
  });
}

/** What a desk row or mark can do with its paper. All of it starts from the pane that shows the reference. */
export function useDeskPaper(paneId: string) {
  const { focusWindow, getReaderState, openBeside, openRecent } = useReaderActions();
  return useMemo(() => {
    const here = () => {
      closePeek();
      const { activeWindowId, windowTree } = getReaderState();
      // Opening reads the active pane from the store, so the focus has to be there first.
      if (activeWindowId !== paneId && findLeaf(windowTree, paneId)) flushSync(() => focusWindow(paneId));
    };
    return {
      open(meta: PdfDocumentMeta) {
        here();
        void openRecent(meta);
      },
      openBeside(meta: PdfDocumentMeta) {
        here();
        // The reader store has already said why a document didn't open.
        void openBeside(meta.id).catch(() => undefined);
      },
      showInLibrary(meta: PdfDocumentMeta) {
        closePeek();
        openLibrary({ reveal: meta.id });
        window.dispatchEvent(new CustomEvent('lexipdf:open-desk'));
      },
    };
  }, [paneId, focusWindow, getReaderState, openBeside, openRecent]);
}
