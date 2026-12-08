import { useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { usePresence } from '../../utils/presence';
import { IconButton } from './controls';

export function ToastHost() {
  const history = useOptionalHistoryActions();
  const { toast: current, busy } = useHistoryStore();
  const { t } = useI18n();
  // The host stays mounted as the live region; only its content plays the exit animation.
  const presence = usePresence<HTMLDivElement>(Boolean(current));
  const last = useRef(current);
  if (current) last.current = current;
  const toast = current ?? (presence.closing ? last.current : undefined);
  const description = toast?.actionDescription;
  return <div className="history-toast-host" ref={presence.ref} data-visible={!!toast}
    data-presence={presence.closing ? 'closing' : undefined} inert={presence.closing || undefined}>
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
