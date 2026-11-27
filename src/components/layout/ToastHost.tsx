import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { IconButton } from './controls';

export function ToastHost() {
  const history = useOptionalHistoryActions();
  const { toast, busy } = useHistoryStore();
  const { t } = useI18n();
  const description = toast?.actionDescription;
  return <div className="history-toast-host" data-visible={!!toast}>
    <div className="history-toast-status" role="status">
      {toast && <span key={toast.id}>{t(toast.key, {
        ...toast.params,
        ...(description ? { action: t(description.key, description.params) } : {}),
      })}</span>}
    </div>
    {toast && <>
      {toast.action && <button type="button" className="button secondary" disabled={busy}
        onClick={toast.action.onAction}>{t(toast.action.labelKey)}</button>}
      <IconButton label={t('app.dismissMessage')} onClick={history?.dismissToast}><X /></IconButton>
    </>}
  </div>;
}
