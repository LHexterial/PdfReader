import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useModalToastLayer, usePresence } from '../../utils/presence';
import { IconButton } from './controls';
import drawnCheck from '../ornaments/art/check.svg?raw';
import { Ornament } from '../ornaments/Ornament';

export function ToastPortal({ children, host }: { children: ReactNode; host?: Element }) {
  const target = useModalToastLayer() ?? host;
  return target ? createPortal(children, target) : children;
}

export function ToastHost() {
  const history = useOptionalHistoryActions();
  const { toast: current, busy } = useHistoryStore();
  const { t } = useI18n();
  const modalLayer = useModalToastLayer();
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

  const visible = Boolean(toast);
  useLayoutEffect(() => {
    const node = presence.ref.current;
    if (!node || !visible) return;
    return () => {
      if (hovered.current || node.contains(document.activeElement)) history?.resumeToast();
      hovered.current = false;
    };
  }, [history, modalLayer, presence.ref, visible]);

  const description = toast?.actionDescription;
  const host = <div className={toast ? "history-toast-host float-rise" : "history-toast-host"} ref={presence.ref} data-visible={visible}
    data-placeholder={toast?.key.startsWith('placeholder.') || undefined}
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
    {toast && <span className="toast-status-icon" aria-hidden="true"><Ornament key={toast.id} svg={drawnCheck} name="check" {...toast.art} /></span>}
    <div className="history-toast-status" role="status">
      {toast && <span key={toast.id}>{t(toast.key, {
        ...toast.params,
        ...(description ? { action: t(description.key, description.params) } : {}),
      })}</span>}
    </div>
    {toast && <>
      {toast.action && <>
        <button key={`action-${toast.id}`} type="button" className="text-button toast-undo" disabled={busy}
          onClick={toast.action.onAction}>{t(toast.action.labelKey)}</button>
        <span className="toast-timer" key={toast.id} aria-hidden="true" />
      </>}
      <IconButton key={toast.id} label={t('app.dismissMessage')} onClick={history?.dismissToast}><X /></IconButton>
    </>}
  </div>;
  return modalLayer ? createPortal(host, modalLayer) : host;
}
