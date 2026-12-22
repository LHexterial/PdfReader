import { useEffect, useRef } from 'react';
import { onKeptEvicted, readerStorage, subscribeDocumentRemoved } from '../../core/storage/db';
import { useLibraryRoute } from '../../store/libraryView';
import { shallowEqual, useReaderSelector } from '../../store/useReaderStore';

type Indexer = ReturnType<typeof import('../../core/search/textIndexer').getTextIndexer>;

export function IndexerRuntime(): null {
  const indexer = useRef<Indexer | undefined>(undefined);
  const { open: libraryOpen } = useLibraryRoute();
  const { enabled, ready, deskOpen, id, pdfDoc, instance, recents, cached } = useReaderSelector(
    ({ state, recents, cachedRecentIds }) => ({
      enabled: state.preferences.indexFullText !== false, ready: state.preferencesReady,
      deskOpen: state.deskOpen || !state.opened, id: state.opened?.docMeta.id,
      pdfDoc: state.opened?.pdfDoc, instance: state.opened?.instance, recents, cached: cachedRecentIds,
    }), shallowEqual);

  useEffect(() => {
    const removed = subscribeDocumentRemoved(id => indexer.current?.removed([id]));
    const evicted = onKeptEvicted(ids => indexer.current?.removed(ids));
    return () => {
      removed();
      evicted();
      indexer.current?.setEnabled(false);
    };
  }, []);

  useEffect(() => {
    const opened = id && pdfDoc && instance !== undefined ? { id, pdfDoc, instance } : undefined;
    const reading = !!opened && !deskOpen;
    if (!ready || (!enabled && !reading)) {
      indexer.current?.setEnabled(false);
      return;
    }
    let live = true;
    void (enabled ? readerStorage.listCachedDocumentIds() : Promise.resolve([])).then(async ids => {
      if (!live) return;
      if (!ids.length && !reading) {
        indexer.current?.setEnabled(false);
        return;
      }
      const { getTextIndexer } = await import('../../core/search/textIndexer');
      if (!live) return;
      const current = indexer.current = getTextIndexer();
      current.update({ opened, deskOpen, libraryOpen });
      current.setEnabled(enabled, !enabled && reading);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [ready, enabled, deskOpen, id, pdfDoc, instance, recents, cached, libraryOpen]);
  return null;
}
