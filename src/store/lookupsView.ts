import { useEffect, useState } from 'react';
import type { LookupRecord } from '../core/phase28Contracts';
import { lookupHistory } from '../core/storage/lookupHistory';
import type { HistoryActions } from './useHistoryStore';

/** Phase 28 W6 · the lookup history as views read it, newest first; undefined until storage has answered. */
export function useRecentLookups(): readonly LookupRecord[] | undefined {
  const [records, setRecords] = useState(lookupHistory.peek);
  useEffect(() => {
    let live = true;
    const show = (next: readonly LookupRecord[]) => { if (live) setRecords(next); };
    const unsubscribe = lookupHistory.subscribe(show);
    lookupHistory.list().then(show, () => show([]));
    // Another tab may have cleared it. Read again on return, not on a timer.
    const refresh = () => { if (document.visibilityState === 'visible') lookupHistory.refresh().catch(() => {}); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      live = false;
      unsubscribe();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return records;
}

function undo(history: HistoryActions | undefined, key: 'lookups.removed' | 'lookups.cleared', records: readonly LookupRecord[]) {
  history?.showToast({ key, action: {
    labelKey: 'history.undo',
    onAction() {
      void lookupHistory.restore(records, 'merge');
      history.dismissToast();
    },
  } });
}

export async function removeLookup(history: HistoryActions | undefined, record: LookupRecord) {
  await lookupHistory.remove(record.id);
  undo(history, 'lookups.removed', [record]);
}

export async function clearLookups(history: HistoryActions | undefined) {
  const records = await lookupHistory.list();
  if (!records.length) return;
  await lookupHistory.clear();
  undo(history, 'lookups.cleared', records);
}

/** The palette row asks for the list; whichever view shows it next, soon, takes the focus. */
let focusAsked = -Infinity;
export function requestLookupsFocus() {
  focusAsked = Date.now();
}
export function takeLookupsFocus() {
  const wanted = Date.now() - focusAsked < 2000;
  focusAsked = -Infinity;
  return wanted;
}
