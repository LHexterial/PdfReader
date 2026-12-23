import { use, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import type { JSX } from 'react';
import type { HistoryActions } from '../../store/useHistoryStore';
import { onCacheSkipped, onKeptEvicted, readerStorage } from '../../core/storage/db';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';

// History is already loaded by App. Keep its dependencies out of the entry preload map for DeskRuntime.
const historyHook = import('../../store/useHistoryStore').then(module => module.useOptionalHistoryActions);

// The palette unmounts before its picker returns. Keep the hand-off on the idle desk host.
interface DeskHost extends Pick<ReturnType<typeof useReaderActions>, 'openRecent' | 'openFiles' | 'patchDocumentMeta'> {
  history: HistoryActions | undefined;
  showMismatch(mismatch: JSX.Element | null): void;
}
export let deskHost: DeskHost | undefined;
const notified = new Set<string>();
const waiting = new Set<(host?: DeskHost) => void>();

// App's idle fallback can mount the host three seconds after a fast search.
export function waitForDeskHost() {
  return new Promise<DeskHost | undefined>(resolve => {
    if (deskHost) return resolve(deskHost);
    const finish = (host?: DeskHost) => {
      window.clearTimeout(timeout);
      waiting.delete(finish);
      resolve(host);
    };
    const timeout = window.setTimeout(finish, 5000);
    waiting.add(finish);
  });
}

export function CacheNotices(): JSX.Element | null {
  const { openRecent, openFiles, patchDocumentMeta } = useReaderActions();
  const recents = useReaderSelector(reader => reader.recents);
  const useOptionalHistoryActions = use(historyHook);
  const history = useOptionalHistoryActions();
  const [mismatch, showMismatch] = useState<JSX.Element | null>(null);

  useLayoutEffect(() => {
    deskHost = { openRecent, openFiles, patchDocumentMeta, history, showMismatch };
    for (const finish of waiting) finish(deskHost);
    return () => { deskHost = undefined; };
  }, [openRecent, openFiles, patchDocumentMeta, history]);

  const notify = useEffectEvent(async (id: string, key: 'library.keptEvicted' | 'library.notCached') => {
    const meta = recents.find(doc => doc.id === id) ?? await readerStorage.getDocument(id).catch(() => undefined);
    if (meta) history?.showToast({ key, params: { name: meta.name } });
  });
  useEffect(() => onKeptEvicted(ids => {
    for (const id of new Set(ids)) void notify(id, 'library.keptEvicted');
  }), []);
  useEffect(() => onCacheSkipped(ids => {
    for (const id of ids) {
      if (notified.has(id)) continue;
      notified.add(id);
      void notify(id, 'library.notCached');
    }
  }), []);

  return mismatch;
}
