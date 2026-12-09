import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, X } from 'lucide-react';
import { EYE_REST_SECONDS } from '../../core/reading/session';
import { useI18n } from '../../i18n';
import { closeEyeRest } from '../../store/useReadingSessionStore';
import { IconButton } from '../layout/controls';
import './reading.css';
import { usePresenceClosing } from '../../utils/presence';

/**
 * The 20-20-20 reminder: a card with a 20-second countdown ring that fades out by itself. Any scroll, key or click
 * outside it ends the rest early. Announced politely; it never takes focus.
 */
export function EyeRestCard() {
  const { t } = useI18n();
  const card = useRef<HTMLElement>(null);
  const [left, setLeft] = useState(EYE_REST_SECONDS);
  const closing = usePresenceClosing();
  useLayoutEffect(() => {
    if (closing) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeEyeRest();
      }
    };
    window.addEventListener('keydown', onEscape, { capture: true, passive: false });
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [closing]);
  useEffect(() => {
    if (closing) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, EYE_REST_SECONDS - Math.floor((Date.now() - started) / 1000));
      setLeft(remaining);
      if (remaining === 0) closeEyeRest();
    }, 250);
    const onInput = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') return;
      if (event.target instanceof Node && card.current?.contains(event.target)) return;
      closeEyeRest();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    // Registered after this frame so the input that showed the card cannot close it.
    const arm = window.setTimeout(() => {
      for (const type of events) window.addEventListener(type, onInput, { capture: true, passive: true });
      window.addEventListener('scroll', onInput, { capture: true, passive: true });
    }, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(arm);
      for (const type of events) window.removeEventListener(type, onInput, true);
      window.removeEventListener('scroll', onInput, true);
    };
  }, [closing]);
  const progress = left / EYE_REST_SECONDS;
  return <section ref={card} className="eye-rest-card" role="status" aria-labelledby="eye-rest-title">
    <header>
      <span className="eye-rest-countdown" aria-hidden="true">
        <svg viewBox="0 0 44 44">
          <circle cx="22" cy="22" r="19" pathLength={100} className="eye-rest-countdown-track" />
          <circle cx="22" cy="22" r="19" pathLength={100} className="eye-rest-countdown-fill"
            style={{ strokeDashoffset: 100 - progress * 100 }} />
        </svg>
        <Eye />
      </span>
      <div className="eye-rest-text">
        <strong id="eye-rest-title">{t('eyeRest.title')}</strong>
        <span>{t('eyeRest.message')}</span>
        <span className="visually-hidden">{t('eyeRest.secondsLeft', { seconds: left })}</span>
      </div>
      <IconButton label={t('eyeRest.close')} onClick={() => closeEyeRest()}><X /></IconButton>
    </header>
    <footer>
      <button type="button" className="button secondary" onClick={() => closeEyeRest(true)}>{t('eyeRest.snooze')}</button>
    </footer>
  </section>;
}
