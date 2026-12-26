import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { readingLog } from '../../core/library/libraryModel';
import { useI18n } from '../../i18n';
import { isMobileViewport, subscribeRuntimeViewport } from '../../platform/runtime';
import type { ReadingSession } from '../../types';
import { usePresenceClosing } from '../../utils/presence';
import { ReadingLog as ReadingLogIcon } from '../icons/library';

export function durationLabel(seconds: number, t: ReturnType<typeof useI18n>['t']) {
  if (seconds < 60) return t('library.durationUnderMinute');
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? t('library.durationMinutes', { minutes })
    : t('library.durationHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

type Anchor = { anchor: HTMLElement; onClose(): void };

// The menu, its replacement log and the sort choices share positioning and dismissal.
export function LibraryFloat({ anchor, onClose, titleId, label, className = 'reading-log', children }: Anchor & {
  titleId?: string; label?: string; /** Of a dialog; a menu has its own. */ className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const sheet = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const closing = usePresenceClosing();
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const panel = ref.current!;
    // React can restore the previously focused item after cleanup while the exit keeps it mounted.
    if (closing) {
      if (panel.contains(document.activeElement)) anchor.focus({ preventScroll: true });
      return;
    }
    const position = () => {
      if (sheet) return;
      const box = anchor.getBoundingClientRect();
      const left = titleId || anchor.matches('.library-card') ? box.right - panel.offsetWidth : box.left;
      panel.style.left = Math.max(8, Math.min(left, innerWidth - panel.offsetWidth - 8)) + 'px';
      const below = box.bottom + 8;
      const above = below + panel.offsetHeight > innerHeight;
      panel.dataset.placement = above ? 'above' : 'below';
      panel.style.top = Math.max(8, above ? box.top - panel.offsetHeight - 8 : below) + 'px';
    };
    position();
    (panel.querySelector<HTMLElement>('[role^="menuitem"], [data-autofocus]') ?? panel).focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!panel.contains(e.target as Node) && !anchor.contains(e.target as Node)) close.current();
    };
    const focusOut = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && !panel.contains(event.relatedTarget)) close.current();
    };
    const scroller = anchor.closest('.welcome-scroll');
    const dismiss = () => close.current();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(panel);
    panel.addEventListener('focusout', focusOut);
    scroller?.addEventListener('scroll', dismiss);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', position);
    return () => {
      // Restoring focus during Strict Mode effect replay must not dismiss the new menu.
      panel.removeEventListener('focusout', focusOut);
      observer?.disconnect();
      scroller?.removeEventListener('scroll', dismiss);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', position);
      if (panel.contains(document.activeElement) || document.activeElement === document.body) anchor.focus({ preventScroll: true });
    };
  }, [anchor, sheet, closing, titleId]);

  return <div ref={ref} tabIndex={-1} role={titleId ? 'dialog' : 'menu'}
    className={titleId ? className + ' popover library-float float-rise' : 'popover-panel library-float float-rise'}
    aria-labelledby={titleId} aria-label={label} data-sheet={sheet || undefined}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!titleId && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const items = Array.from(e.currentTarget.querySelectorAll('button'));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? -1 : index + (e.key === 'ArrowDown' ? 1 : -1);
        items[(next + items.length) % items.length]?.focus();
      }
    }}>{children}</div>;
}

export function ReadingLog({ sessions, documentId, onAllReading, ...props }: Anchor & {
  sessions: readonly ReadingSession[]; documentId: string; onAllReading?(): void;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const [showAll, setShowAll] = useState(false);
  const entries = readingLog(sessions, documentId);
  const date = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  return <LibraryFloat {...props} titleId={titleId}>
    <h3 id={titleId}><ReadingLogIcon aria-hidden="true" />{t('library.log.title')}</h3>
    {!entries.length ? <p className="reading-log-empty">{t('library.log.empty')}</p>
      : <ol className="reading-log-rows scroll-area" tabIndex={0} data-state="entering">
        {(showAll ? entries : entries.slice(0, 20)).map(({ startedAt, activeSeconds, pages }, i) =>
          <li key={i}><time>{date.format(startedAt)}</time><span>{time.format(startedAt)}</span>
            <span>{durationLabel(activeSeconds, t)}</span>
            <span>{t(pages === 1 ? 'library.log.pagesOne' : 'library.log.pages', { count: pages })}</span></li>)}
      </ol>}
    {entries.length > 20 && !showAll && <button type="button" className="text-button" onClick={e => {
      (e.currentTarget.previousElementSibling as HTMLElement).focus();
      setShowAll(true);
    }}>{t('library.log.showAll', { count: entries.length })}</button>}
    <p className="reading-log-note">{t('library.log.note')}
      {onAllReading && <button type="button" className="text-button" onClick={onAllReading}>{t('calendar.allReading')}</button>}</p>
  </LibraryFloat>;
}
