import type { MessageKey } from '../../i18n';
import type { ReadingSession, ResolvedLocale } from '../../types';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export interface SessionStat {
  id: 'minutes' | 'pages' | 'words' | 'notes';
  /** The localized number. */
  value: string;
  /** The unit alone, e.g. "minutes" or "个生词". */
  unit: string;
  /** Number and unit together. */
  text: string;
}

const statKeys = {
  minutes: ['session.minutesOne', 'session.minutesOther'],
  pages: ['session.pagesOne', 'session.pagesOther'],
  words: ['session.wordsOne', 'session.wordsOther'],
  notes: ['session.notesOne', 'session.notesOther'],
} as const satisfies Record<SessionStat['id'], readonly [MessageKey, MessageKey]>;

export function sessionMinutes(session: Pick<ReadingSession, 'activeSeconds'>) {
  return Math.max(1, Math.round(session.activeSeconds / 60));
}

/** Duration, pages, saved words and annotations, with localized numbers and plural forms. */
export function sessionStats(session: ReadingSession, locale: ResolvedLocale, t: Translate): SessionStat[] {
  const numbers = new Intl.NumberFormat(locale);
  const plurals = new Intl.PluralRules(locale);
  const counts: Record<SessionStat['id'], number> = {
    minutes: sessionMinutes(session),
    pages: session.pagesVisited,
    words: session.wordsSaved.length,
    notes: session.annotationsCreated,
  };
  return (Object.keys(statKeys) as SessionStat['id'][]).map((id) => {
    const count = counts[id];
    const key = statKeys[id][plurals.select(count) === 'one' ? 0 : 1];
    const value = numbers.format(count);
    return { id, value, unit: t(key, { count: '' }).trim(), text: t(key, { count: value }) };
  });
}

export function sessionDate(session: Pick<ReadingSession, 'endedAt'>, locale: ResolvedLocale) {
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' }).format(session.endedAt);
}
