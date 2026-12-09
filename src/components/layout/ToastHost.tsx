import { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { usePresence } from '../../utils/presence';
import { IconButton } from './controls';
import drawnCheck from '../ornaments/art/check.svg?raw';
import { Ornament } from '../ornaments/Ornament';

export function ToastHost() {
  const history = useOptionalHistoryActions();
  const { toast: current, busy } = useHistoryStore();
  const { t } = useI18n();
  // The host stays mounted as the live region; only its content plays the exit animation.
  const presence = usePresence<HTMLDivElement>(Boolean(current));
  const last = useRef(current);
  const hovered = useRef(false);
  if (current) last.current = current;
  const toast = current ?? (presence.closing ? last.current : undefined);
  useLayoutEffect(() => {
    if (!toast) hovered.current = false;
    if (current && (hovered.current || presence.ref.current?.contains(document.activeElement))) history?.pauseToast();
  }, [current, history, presence.ref, toast]);

  const description = toast?.actionDescription;
  return <div className={toast ? "history-toast-host float-rise" : "history-toast-host"} ref={presence.ref} data-visible={!!toast}
    data-presence={presence.closing ? 'closing' : undefined} inert={presence.closing || undefined}
    onMouseEnter={() => {
      hovered.current = true;
      history?.pauseToast();
    }}
    onMouseLeave={(event) => {
      hovered.current = false;
      if (!event.currentTarget.contains(document.activeElement)) history?.resumeToast();
    }}
    onFocus={history?.pauseToast} onBlur={(event) => {
      if (!hovered.current && !event.currentTarget.contains(event.relatedTarget)) history?.resumeToast();
    }}>
    {/* O10 · the check draws itself once per toast. */}
    {toast && <span className="toast-status-icon" aria-hidden="true"><Ornament key={toast.id} svg={drawnCheck} name="check" /></span>}
    <div className="history-toast-status" role="status">
      {toast && <span key={toast.id}>{t(toast.key, {
        ...toast.params,
        ...(description ? { action: t(description.key, description.params) } : {}),
      })}</span>}
    </div>
    {toast && <>
      {toast.action && <>
        <button type="button" className="text-button toast-undo" disabled={busy}
          onClick={toast.action.onAction}>{t(toast.action.labelKey)}</button>
        <span className="toast-timer" key={toast.id} aria-hidden="true" />
      </>}
      <IconButton label={t('app.dismissMessage')} onClick={history?.dismissToast}><X /></IconButton>
    </>}
  </div>;
}
