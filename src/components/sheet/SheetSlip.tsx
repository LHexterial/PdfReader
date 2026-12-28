import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { dock, setAside } from '../../core/notebook/layout';
import { book, showSheet } from '../../core/notebook/storage';
import { useI18n } from '../../i18n';
import { sheetSession } from '../../store/sheetSession';
import { useReaderActions } from '../../store/useReaderStore';
import { StudySheet } from '../icons/sheet';
import { sheetLabels } from './labels';
import './sheet.css';

/** The sheet put aside: a slip at the edge it left by. */
export function SheetSlip({ documentId }: { documentId: string }) {
  const { locale } = useI18n();
  const labels = sheetLabels[locale];
  const reader = useReaderActions();
  const session = sheetSession(documentId);
  const { sheet, writing } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { direction } = useSyncExternalStore(dock.subscribe, dock.getSnapshot);
  const ref = useRef<HTMLButtonElement>(null);
  const shown = !!session.current();

  useEffect(() => {
    void session.load().then(() => {
      // It expired, or another window kept or discarded it.
      if (!session.current()) setAside(documentId, false);
    });
  }, [session, documentId]);
  useLayoutEffect(() => {
    // Put aside just now, so the reader's place in the window goes with it. Not after a restart.
    if (!shown || book.getSnapshot().focusId !== documentId) return;
    book.patch({ focusId: undefined });
    ref.current?.focus({ preventScroll: true });
  }, [shown, documentId]);

  if (!sheet || !shown) return null;
  const title = sheet.title || labels.name;
  const label = labels.restore.replace('{title}', () => title);
  return <button type="button" className="sheet-slip" ref={ref} data-side={direction} data-writing={!!writing || undefined}
    aria-label={label} data-tip={label}
    onClick={() => showSheet(documentId, reader.getReaderState().activeWindowId ?? undefined)}>
    <StudySheet aria-hidden="true" /><span dir="auto">{title}</span>
  </button>;
}
