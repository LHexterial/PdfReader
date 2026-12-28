import type { Anchor } from '../../core/notebook/model';
import { readerStorage } from '../../core/storage/db';
import { isMobileViewport } from '../../platform/runtime';
import { useReaderActions } from '../../store/useReaderStore';

/** Follows a page reference, opening its paper first when another one is in front. `leave` uncovers the page on a phone. */
export function useJump(leave: () => void, missing: () => void) {
  const reader = useReaderActions();
  return async ({ page, rect, documentId }: Anchor) => {
    if (reader.getOpenedDocument()?.docMeta.id === documentId) reader.goToPage(page, rect, true);
    else {
      const meta = await readerStorage.getDocument(documentId);
      if (!meta || !await reader.openRecent(meta, { page, rect })) return missing();
    }
    if (!isMobileViewport()) return;
    leave();
    reader.setPreferences({ rightInspectorOpen: false });
  };
}
