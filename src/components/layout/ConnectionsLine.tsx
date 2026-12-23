import { useI18n } from '../../i18n';
import { openConnections } from '../../store/connectionsView';
import { OnDesk } from '../icons/desk';
import { useRelatedPapers } from '../library/relatedPapers';

/** The pointer or the focus on a count is notice enough to fetch the float. */
const expectFloat = () => { void import('../library/ConnectionsFloat').catch(() => undefined); };

/** Plan W3 · how many of the reader's papers this one cites, and how many cite it. Nothing when there are none. */
export function ConnectionsLine({ documentId }: { documentId: string }) {
  const { t, locale } = useI18n();
  const papers = useRelatedPapers(documentId);
  const sides = (['cites', 'citedBy'] as const).filter(side => papers[side].length);
  if (!sides.length) return null;
  return <p className="connections-line">
    <OnDesk aria-hidden="true" /><span>{t('links.aboutLead')}</span>
    {sides.map(side => <span key={side}><span aria-hidden="true">· </span>
      <button type="button" className="overview-link hit" aria-haspopup="dialog"
        onPointerEnter={expectFloat} onFocus={expectFloat}
        onClick={event => openConnections({ documentId, side, anchor: event.currentTarget })}>
        {t(side === 'cites' ? 'links.citesCount' : 'links.citedByCount', { count: papers[side].length.toLocaleString(locale) })}
      </button></span>)}
  </p>;
}
