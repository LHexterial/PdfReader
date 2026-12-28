import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useI18n } from '../../i18n';
import { chatLabels } from './labels';

const SPAN = 30 * 60_000;

/** Full control is on: what it covers, when it ends, and one way out. The line below shortens as the time runs down. */
export function FullControlBand({ until, stop }: { until: number; stop: () => void }) {
  const { locale } = useI18n();
  const copy = chatLabels[locale];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.min(1, (until - now) / SPAN));
  return <div className="chat-band" data-full="" style={{ '--left': left } as CSSProperties}>
    <span className="chat-band-text"><strong>{copy.fullControl}</strong>
      <small>{copy.until.replace('{time}', new Date(until).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }))}</small></span>
    <button className="button chat-quiet" type="button" onClick={stop}>{copy.downgrade}</button>
  </div>;
}
