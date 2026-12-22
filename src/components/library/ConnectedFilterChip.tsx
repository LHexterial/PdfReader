import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { libraryConnectionFilter } from '../../store/libraryConnectionFilter';

export function ConnectedFilterChip({ title }: { title: string }) {
  const { t } = useI18n();
  return <button type="button" className="chip-button library-connection-filter" onClick={libraryConnectionFilter.clear}
    data-tip={t('links.clearFilter')}>
    <span>{t('links.filterChip', { title })}</span><X aria-hidden="true" />
  </button>;
}
