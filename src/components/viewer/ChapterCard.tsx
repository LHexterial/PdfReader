import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { flattenSections, sectionAt } from '../../core/pdf/outlineSections';
import { DURATION } from '../../utils/motionTokens';
import { useI18n } from '../../i18n';
import type { OutlineItem } from '../../types';

/** A section must stay current this long before its card appears, so fast scrolling shows only where it stops. */
export const CHAPTER_CARD_SETTLE_MS = 400;
/** How long a card stays fully visible before fading out. */
export const CHAPTER_CARD_VISIBLE_MS = 1600;

interface ChapterCardProps {
  outline: readonly OutlineItem[];
  numPages: number;
  currentPage: number;
  /** Changes on every explicit navigation; jumping somewhere on purpose does not announce the chapter. */
  navigationSequence: number;
  /** Identifies the document runtime so reopening or switching documents starts fresh. */
  instance: number;
  /** 0 hides cards, 1 announces top-level sections, 2 also announces their children. */
  depth: 0 | 1 | 2;
}

export const ChapterCard = memo(function ChapterCard({
  outline, numPages, currentPage, navigationSequence, instance, depth,
}: ChapterCardProps) {
  const { t } = useI18n();
  const sections = useMemo(() => depth ? flattenSections(outline, numPages, depth - 1) : [],
    [outline, numPages, depth]);
  const section = sectionAt(sections, currentPage);
  const sectionId = section?.id;
  const seen = useRef<{ instance: number; sequence: number; page: number; outline: readonly OutlineItem[]; pendingId?: string; announcedId?: string } | null>(null);
  const [card, setCard] = useState<{ id: string; title: string; key: number; leaving: boolean } | null>(null);
  const showTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const previous = seen.current;
    // Opening a document, switching documents and deliberate jumps record the section silently and dismiss any stale card.
    if (!previous || previous.instance !== instance || previous.sequence !== navigationSequence) {
      window.clearTimeout(showTimer.current);
      showTimer.current = undefined;
      seen.current = { instance, sequence: navigationSequence, page: currentPage, outline, announcedId: sectionId };
      setCard(null);
      return;
    }
    const outlineChanged = previous.outline !== outline;
    previous.outline = outline;
    if (previous.page === currentPage) {
      window.clearTimeout(showTimer.current);
      showTimer.current = undefined;
      previous.pendingId = undefined;
      previous.announcedId = sectionId;
      setCard(null);
      return;
    }
    previous.page = currentPage;
    if (!outlineChanged && showTimer.current !== undefined && previous.pendingId === sectionId) return;
    window.clearTimeout(showTimer.current);
    showTimer.current = undefined;
    previous.pendingId = sectionId;
    if (previous.announcedId === sectionId) return;
    if (!section) {
      // Settling in front matter / unindexed pages clears announcedId so re-entering a chapter announces again.
      showTimer.current = window.setTimeout(() => {
        showTimer.current = undefined;
        previous.announcedId = undefined;
      }, CHAPTER_CARD_SETTLE_MS);
      return;
    }
    const { id, title } = section;
    showTimer.current = window.setTimeout(() => {
      showTimer.current = undefined;
      previous.announcedId = id;
      setCard((current) => ({ id, title, key: (current?.key ?? 0) + 1, leaving: false }));
    }, CHAPTER_CARD_SETTLE_MS);
  }, [instance, navigationSequence, currentPage, outline, sectionId, section]);

  useEffect(() => () => window.clearTimeout(showTimer.current), []);

  useEffect(() => {
    if (!card) return;
    const timer = window.setTimeout(() => {
      if (card.leaving) setCard((current) => current?.key === card.key ? null : current);
      else setCard((current) => current?.key === card.key ? { ...current, leaving: true } : current);
    }, card.leaving ? DURATION[3] : CHAPTER_CARD_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [card]);

  useEffect(() => {
    if (!depth) setCard(null);
  }, [depth]);

  return <div className="chapter-card-anchor">
    <div className="chapter-card-status" aria-live="polite">
      {card && <span role="status" className="visually-hidden">{t('progress.enteredChapter', { title: card.title })}</span>}
    </div>
    {card && <div className="chapter-card" key={card.key} data-leaving={card.leaving || undefined} aria-hidden="true">
      <span className="chapter-card-rule" />
      <span className="chapter-card-title">{card.title}</span>
      <span className="chapter-card-rule" />
    </div>}
  </div>;
});
