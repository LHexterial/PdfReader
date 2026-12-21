import { useEffect, useRef, useState } from 'react';
import { Check, ImageDown, X } from 'lucide-react';
import { sessionDate, sessionStats } from '../../core/reading/sessionFormat';
import { useI18n } from '../../i18n';
import { dismissSessionEndCard, selectGoalProgress } from '../../store/useReadingSessionStore';
import type { ReadingSession, ReadingTheme } from '../../types';
import { shareOrDownloadFile } from '../../utils/download';
import { IconButton } from '../layout/controls';
import seal from '../ornaments/art/seal-press.svg?raw';
import banner from '../ornaments/art/banner-unfurl.svg?raw';
import quoteMark from '../ornaments/art/quote-mark.svg?raw';
import bookplateCorner from '../ornaments/art/corner-bookplate.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { setSessionSeal } from './sessionSeal';
import '../ornaments/ornaments.css';
import './reading.css';
import { usePresenceClosing } from '../../utils/presence';

const MAX_WORD_CHIPS = 5;
const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

// The inner rules run from x=34 to x=126 on a 160-wide master.
const LABEL_WIDTH = 200 * (126 - 34) / 160;

function GoalBanner() {
  const { t } = useI18n();
  const label = useRef<HTMLSpanElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    void document.fonts?.ready.then(() => {
      if (label.current && label.current.getBoundingClientRect().width > LABEL_WIDTH) setFallback(true);
    });
  }, []);

  if (fallback) return <><Check aria-hidden="true" />{t('session.goalReached')}</>;
  return <>
    <span className="visually-hidden">{t('session.goalReached')}</span>
    <span className="session-goal-banner" aria-hidden="true">
      <Ornament name="banner-unfurl" svg={banner} />
      <span ref={label}>{t('session.goalBanner')}</span>
    </span>
  </>;
}

/** A quiet summary of a reading session of five minutes or more. Loaded on demand. */
export function SessionEndCard({ session, theme, onOpenWord }: {
  session: ReadingSession;
  theme: ReadingTheme;
  /** Opens the word in the vocabulary book; omitted when no document is open to show it in. */
  onOpenWord?: (word: string) => void;
}) {
  const { locale, t } = useI18n();
  const [{ goal, progress, reached }] = useState(() => selectGoalProgress());
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'shared' | 'failed'>('idle');
  const card = useRef<HTMLElement>(null);
  // While this card shows the finish seal, the document's own ending hides its seal (one seal per view, §4.5).
  useEffect(() => {
    if (!session.finishedDocument) return;
    setSessionSeal(session.documentId);
    return () => setSessionSeal(undefined);
  }, [session.documentId, session.finishedDocument]);
  const stats = sessionStats(session, locale, t);
  const words = session.wordsSaved.slice(0, MAX_WORD_CHIPS);
  const done = goal.kind === 'minutes' ? Math.floor(progress.seconds / 60) : progress.pages;

  const closing = usePresenceClosing();
  useEffect(() => {
    // A card that is fading out leaves Escape to whatever is underneath.
    if (closing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissSessionEndCard();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [closing]);

  async function saveImage() {
    setStatus('saving');
    try {
      const { renderSessionImage } = await import('../../core/reading/sessionImage');
      const blob = await renderSessionImage(session, { theme, locale, goalReached: reached });
      const stamp = new Date(session.endedAt).toISOString().slice(0, 10);
      const result = await shareOrDownloadFile(`lexipdf-reading-${stamp}.png`, blob, 'image/png');
      setStatus(result === 'cancelled' ? 'idle' : result === 'shared' ? 'shared' : 'saved');
    } catch {
      setStatus('failed');
    }
  }

  const message = status === 'saving' ? t('session.savingImage') : status === 'saved' ? t('session.imageSaved')
    : status === 'shared' ? t('session.imageShared') : status === 'failed' ? t('session.imageFailed') : '';

  return <section ref={card} className="session-end-card scroll-area" aria-labelledby="session-end-title" data-theme-card={theme}>
    {/* O7 · an occasion card framed like a bookplate, with a deckle bottom edge. */}
    {CORNERS.map((corner) => <Ornament key={corner} svg={bookplateCorner} name="corner-bookplate" className="bookplate-corner"
      data-c={corner} />)}
    <span className="session-deckle" aria-hidden="true" />
    <header>
      <div>
        <h2 id="session-end-title">{session.documentName || t('session.untitled')}</h2>
        <p className="session-end-date">{sessionDate(session, locale)}
          {session.finishedDocument && <span className="visually-hidden"> · {t('welcome.finished')}</span>}
        </p>
      </div>
      {session.finishedDocument && <Ornament name="seal-press" svg={seal} />}
      <IconButton className="hit" label={t('session.done')} onClick={dismissSessionEndCard}><X /></IconButton>
    </header>
    <p className="session-end-stats" role="status" aria-label={t('session.ariaLabel')}>
      {stats.map((stat, index) => <span key={stat.id}>{index > 0 && <i aria-hidden="true"> · </i>}{stat.text}</span>)}
    </p>
    {session.firstHighlightText && <figure className="session-end-quote">
      <Ornament name="quote-mark" svg={quoteMark} still />
      <figcaption>{t('session.firstHighlight')}</figcaption>
      <blockquote>{session.firstHighlightText}</blockquote>
    </figure>}
    {words.length > 0 && <div className="session-end-words" role="group" aria-label={t('session.savedWords')}>
      {words.map((word) => onOpenWord ? <button key={word} type="button" data-tip={t('session.openWord', { word })}
        aria-label={t('session.openWord', { word })} onClick={() => onOpenWord(word)}>{word}</button>
        : <span key={word}>{word}</span>)}
    </div>}
    {goal.kind !== 'off' && <p className="session-end-goal" data-reached={reached || undefined}>
      {reached ? <GoalBanner /> : t(goal.kind === 'minutes' ? 'session.goalMinutes' : 'session.goalPages', {
        done: Math.min(done, goal.target), target: goal.target,
      })}
    </p>}
    <footer>
      {message && <span className="session-end-message" role="status">{message}</span>}
      <button type="button" className="button secondary" disabled={status === 'saving'} onClick={() => void saveImage()}>
        <ImageDown aria-hidden="true" />{t('session.saveImage')}
      </button>
      <button type="button" className="button primary" onClick={dismissSessionEndCard}>{t('session.done')}</button>
    </footer>
  </section>;
}
