import { useDeskReference, usePaperTitles, type ReferencePlace } from '../../core/links/deskReference';
import { readingProgress } from '../../core/library/progress';
import type { Connection } from '../../core/phase29Contracts';
import { useI18n } from '../../i18n';
import { replacementPane } from '../../store/openBeside';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { OnDesk } from '../icons/desk';
import { MiddleEllipsisText } from '../layout/MiddleEllipsisText';
import { paperName, useDeskPaper } from './deskPaper';
import '../layout/cite.css';

// Lucide's check and columns. Imported here, each would become a chunk of its own that every start loads.
const icon = (path: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
  strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
const check = icon('M20 6 9 17l-5-5');
const columns = icon('M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM12 3v18');

type Props = {
  documentId: string; subject: ReferencePlace; paneId: string;
  /** The entry has no number, so there is no ledger above to sit in. */
  alone?: boolean;
};

/** Plan W2 · the previewed reference is a paper you have. Nothing shows until that is certain. */
export function DeskRow({ alone, ...props }: Props) {
  const connection = useDeskReference(props.documentId, props.subject);
  if (!connection) return null;
  const row = <Row connection={connection} paneId={props.paneId} />;
  return alone ? <div className="ledger">{row}</div> : row;
}

function Row({ connection: { to, confidence }, paneId }: { connection: Connection; paneId: string }) {
  const { t, locale } = useI18n();
  const meta = useReaderSelector(store => store.recents.find(({ id }) => id === to));
  const here = useReaderSelector(store => store.cachedRecentIds.has(to));
  const { getFocusOrder } = useReaderActions();
  const replaced = useReaderSelector(({ state }) => {
    const pane = replacementPane({ ...state, activeWindowId: paneId }, getFocusOrder());
    return pane && state.tabs.find(({ tabId }) => tabId === pane.tabId)?.docMeta.name;
  });
  const paper = useDeskPaper(paneId);
  const titleOf = usePaperTitles([to]);
  if (!meta) return null;
  const { finished } = readingProgress(meta);
  return <section className="desk-row" aria-label={t('links.onDesk')}>
    <OnDesk className="ic" aria-hidden="true" />
    <span className="label">{t('links.onDesk')}</span>
    <MiddleEllipsisText className="title" name={paperName(meta, titleOf(to))} />
    <span className="meta">
      {!here ? t('links.notHere') : finished ? <>{check}{t('links.finished')}</> : t('links.progress', {
        page: meta.lastPage.toLocaleString(locale), total: meta.numPages.toLocaleString(locale),
      })}
      {confidence === 'title' && <> · <i>{t('links.matchedByTitle')}</i></>}
    </span>
    <span className="actions">
      {here ? <>
        <button type="button" data-tip={t('links.open')} data-tip-keys="Shift + Enter" aria-keyshortcuts="Shift+Enter"
          onClick={() => paper.open(meta)}>{t('links.open')}</button>
        <button type="button" data-tip={replaced ? t('links.openBesideReplaces', { title: replaced }) : t('links.openBeside')}
          data-tip-keys="Alt + Enter" aria-keyshortcuts="Alt+Enter" onClick={() => paper.openBeside(meta)}>{columns}{t('links.openBeside')}</button>
      </> : <button type="button" onClick={() => paper.showInLibrary(meta)}>{t('links.showInLibrary')}</button>}
    </span>
  </section>;
}
