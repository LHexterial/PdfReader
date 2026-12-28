import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { expiresAt, written, type Sheet } from '../../core/sheet/model';
import { recentSheets } from '../../core/sheet/storage';
import { readerStorage } from '../../core/storage/db';
import { showSheet } from '../../core/notebook/storage';
import { useI18n } from '../../i18n';
import { openSheets, sheetSession } from '../../store/sheetSession';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { IconButton } from '../layout/controls';
import { words } from '../notebook/labels';
import { useKeepFocus } from '../notebook/useKeepFocus';
import { sheetLabels } from './labels';

interface Row { sheet: Sheet; name: string }

/** Every sheet still kept, this paper's first. Opening one from another paper opens that paper too. */
export function RecentSheets({ documentId, current, onNotice, onDone }: {
  documentId: string; current?: string; onNotice: (text: string) => void; onDone: () => void;
}) {
  const { locale } = useI18n();
  const labels = sheetLabels[locale];
  const copy = words[locale];
  const reader = useReaderActions();
  const history = useOptionalHistoryActions();
  const [rows, setRows] = useState<Row[]>();
  const root = useRef<HTMLDivElement>(null);
  useKeepFocus(root);

  async function read() {
    const sheets = (await recentSheets(openSheets())).filter(written);
    const names = new Map(await Promise.all([...new Set(sheets.map(sheet => sheet.documentId))]
      .map(async id => [id, (await readerStorage.getDocument(id))?.name ?? ''] as const)));
    const ours = ({ sheet }: Row) => Number(sheet.documentId === documentId);
    setRows(sheets.map(sheet => ({ sheet, name: names.get(sheet.documentId)! })).sort((a, b) => ours(b) - ours(a)));
  }
  useEffect(() => { void read().catch(() => { setRows([]); onNotice(copy.missing); }); }, [documentId]);

  async function open({ id, documentId: paper }: Sheet) {
    if (paper !== documentId) {
      const meta = await readerStorage.getDocument(paper);
      if (!meta || !await reader.openRecent(meta)) return onNotice(copy.missing);
    }
    // Another one is being written on that paper, or this one has gone since.
    if (!await sheetSession(paper).show(id)) return onNotice(sheetSession(paper).getSnapshot().writing ? copy.retry : copy.missing);
    onDone();
    if (paper !== documentId) showSheet(paper, reader.getReaderState().activeWindowId ?? undefined);
  }
  async function discard(sheet: Sheet) {
    const session = sheetSession(sheet.documentId);
    try {
      if (!await session.discard(sheet.id)) return onNotice(copy.retry);
    } catch { return onNotice(copy.failed); }
    await read();
    history?.showToast({ key: 'sheet.discarded', action: { labelKey: 'history.undoAction', onAction() {
      history.dismissToast();
      session.restore(sheet);
      void read();
      // The message it was pressed in has gone.
      root.current?.focus({ preventScroll: true });
    } } });
  }

  const day = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' });
  return <div className="nb-contents sheet-recent" role="group" aria-label={labels.recent} tabIndex={-1} ref={root}>
    <h3>{labels.recent}</h3>
    {rows && !rows.length && <p className="nb-none">{labels.none}</p>}
    <ul>{rows?.map(({ sheet, name }) => <li key={sheet.id}>
      <button type="button" className="nb-row" aria-current={sheet.id === current || undefined} onClick={() => void open(sheet)}>
        <span dir="auto">{sheet.title || labels.name}</span>
        <small>{sheet.documentId !== documentId && <span dir="auto">{name}</span>}{labels.until.replace('{date}', day.format(expiresAt(sheet)))}</small>
      </button>
      <IconButton label={labels.discard} onClick={() => void discard(sheet)}><Trash2 /></IconButton>
    </li>)}</ul>
  </div>;
}
