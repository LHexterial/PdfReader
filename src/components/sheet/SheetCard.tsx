import { useSyncExternalStore } from 'react';
import { dock } from '../../core/notebook/layout';
import { book } from '../../core/notebook/storage';
import { active, visible } from '../../core/notebook/model';
import { pageIdOf } from '../../core/sheet/model';
import { useI18n } from '../../i18n';
import { sheetSession } from '../../store/sheetSession';
import { StudySheet } from '../icons/sheet';
import { sheetLabels } from './labels';

export const changesToCheck = (labels: { check: string; checks: string }, n: number) =>
  n === 1 ? labels.check : labels.checks.replace('{n}', String(n));

/** A sheet in the conversation that wrote it: its title, how far it has got and the way to it. Its text isn't repeated. */
export function SheetCard({ documentId, id, onOpen, onKept }: {
  documentId: string; id: string; onOpen: () => void; onKept: (pageId: string) => void;
}) {
  const { locale } = useI18n();
  const labels = sheetLabels[locale];
  const session = sheetSession(documentId);
  const { sheet: front, others, writing, held, kept } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const shown = useSyncExternalStore(dock.subscribe, () => !!dock.getSnapshot().sheets?.includes(documentId));
  const covered = useSyncExternalStore(book.subscribe, () => !!book.getSnapshot().pageId);
  const page = useSyncExternalStore(book.subscribe, () => book.getSnapshot().pages.find(p => p.id === pageIdOf(id) && active(p)));
  const inFront = front?.id === id;
  const sheet = inFront ? front : others.find(other => other.id === id);
  if (page && (!sheet || kept === page.id)) return <button type="button" className="sheet-card" onClick={() => onKept(page.id)}>
    <StudySheet aria-hidden="true" />
    <span><strong dir="auto">{page.title || labels.name}</strong><small>{labels.kept}</small></span>
    <b>{labels.show}</b>
  </button>;
  // Expired, or removed by the reader.
  if (!sheet) return null;
  const count = visible(sheet).length;
  const state = inFront && writing ? labels.writing : inFront && held.length ? changesToCheck(labels, held.length) : sheet.unfinished ? labels.unfinished
    : count === 1 ? labels.block : labels.blocks.replace('{n}', String(count));
  return <button type="button" className="sheet-card" onClick={async () => { if (await session.show(id)) onOpen(); }}>
    <StudySheet aria-hidden="true" />
    <span><strong dir="auto">{sheet.title || labels.name}</strong><small>{state}</small></span>
    {!(inFront && shown && !covered) && <b>{labels.open}</b>}
  </button>;
}
