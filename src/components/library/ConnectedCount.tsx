import { ArrowLeftRight } from 'lucide-react';
import { connectionCounts, useConnectionGraph } from '../../core/links/useConnections';
import { useI18n } from '../../i18n';

/** Plan W3 · how many papers here a card's paper is connected to. It sits in the card's counts line, which keeps its height. */
export function ConnectedCount({ documentId, separated }: { documentId: string; separated: boolean }) {
  const { t, locale } = useI18n();
  const { cites, citedBy } = connectionCounts(useConnectionGraph(), documentId);
  if (!cites && !citedBy) return null;
  const tip = t('links.countTip', { cites, citedBy });
  return <>{separated && ' · '}<span className="connected-count" data-tip={tip}>
    <ArrowLeftRight aria-hidden="true" /><span aria-hidden="true">{(cites + citedBy).toLocaleString(locale)}</span>
    <span className="visually-hidden">{tip}</span>
  </span></>;
}
