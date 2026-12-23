import { memo } from 'react';
import type { CSSProperties, DragEvent, MouseEvent, SyntheticEvent } from 'react';
import { Check } from 'lucide-react';
import { flagSteps, spineHeight, spineWidth, stockOf } from '../../core/library/spine';
import { annotationColors } from '../../core/pdf/annotationStyles';
import { shortAuthor } from '../../core/text/quote';
import { useI18n } from '../../i18n';
import type { LibraryCardModel, PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';
import { LibraryCardDrop } from './LibraryCardDrop';

type Translate = ReturnType<typeof useI18n>['t'];
/** What the shelf looks up for a book. */
export type SpineFacts = { year?: number; collections: string; connections?: string };
const rgb = (color: keyof typeof annotationColors) => annotationColors[color].rgb.map(channel => Math.round(channel * 255)).join(' ');
// One formatter for the shelf: toLocaleString builds its own each time, a third of the first render at 500 books.
let numbers: Intl.NumberFormat | undefined;
let numbersFor = '';
function format(value: number, locale: string) {
  if (!numbers || numbersFor !== locale) {
    numbers = new Intl.NumberFormat(locale);
    numbersFor = locale;
  }
  return numbers.format(value);
}
/** The file's name, as its card and the Name sort have it. */
export const spineTitle = (meta: PdfDocumentMeta) => meta.name.replace(/\.pdf$/i, '');

/** What a spine has no room for: its tooltip, and the rest of its accessible name. */
export function spineFacts(card: LibraryCardModel, { year, collections, connections }: SpineFacts, locale: string, t: Translate) {
  const { meta } = card;
  const citation = isCitationRecord(meta.citation) ? meta.citation : undefined;
  // Family names only: the last word, except in Chinese.
  const authors = shortAuthor(citation?.authors.map(name =>
    /\p{Script=Han}/u.test(name) ? name : name.trim().split(/\s+/).at(-1)).join('; '), locale);
  const highlights = Object.values(card.colors).reduce((sum, count) => sum + count, 0);
  return {
    title: citation?.title || spineTitle(meta),
    byline: [authors, year].filter(Boolean).join(' · '),
    progress: [
      !card.cached ? t('library.notHere') : card.finished ? t('welcome.finished') : t('shelf.tipProgress', {
        page: format(meta.lastPage, locale), total: format(meta.numPages, locale),
        percent: Math.round(card.progress * 100) + '%',
      }), collections].filter(Boolean).join(' · '),
    highlights: highlights ? t(highlights === 1 ? 'shelf.highlightsOne' : 'shelf.highlights',
      { count: format(highlights, locale) }) : '',
    connections,
  };
}

type Props = SpineFacts & {
  card: LibraryCardModel; index: number;
  active: boolean; selected: boolean; dragging: boolean; menuOpen: boolean;
  onFocus(id: string): void; onActivate(e: MouseEvent, card: LibraryCardModel): void;
  onMenu(anchor: HTMLElement, card: LibraryCardModel): void;
  onDragStart(e: DragEvent, id: string): void; onDragEnd(): void;
  onReattached(meta: PdfDocumentMeta): void;
  onTip(e: SyntheticEvent<HTMLElement>, card: LibraryCardModel): void; onTipEnd(): void;
};

/** Plan W5 · a Library card turned edge-on. Every part of it is drawn in shelf.css. */
export const Spine = memo(function Spine({ card, index, year, collections, connections, active, selected, dragging, menuOpen,
  onFocus, onActivate, onMenu, onDragStart, onDragEnd, onReattached, onTip, onTipEnd }: Props) {
  const { t, locale } = useI18n();
  const { meta, cached, finished } = card;
  const width = spineWidth(meta.numPages);
  const stock = stockOf(meta.id);
  const flags = flagSteps(card.colors);
  const name = spineTitle(meta);
  const facts = spineFacts(card, { year, collections, connections }, locale, t);
  return <div className="spine" role="gridcell" id={'lib-' + meta.id} tabIndex={active ? 0 : -1}
    aria-label={[meta.pinned ? t('library.pinnedAria', { name }) : name, facts.byline, facts.progress, facts.highlights, facts.connections]
      .filter(Boolean).join(' · ')}
    aria-selected={selected} aria-haspopup="menu" aria-expanded={menuOpen}
    data-stock={stock === 'ivory' ? undefined : stock} data-two-line={width >= 40 || undefined}
    data-ghost={!cached || undefined} data-finished={finished || undefined} data-dragging={dragging || undefined}
    style={{ '--w': width + 'px', '--h': spineHeight(meta.numPages) + 'px', '--i': index,
      '--progress': card.progress } as CSSProperties}
    draggable onDragStart={e => onDragStart(e, meta.id)} onDragEnd={onDragEnd}
    onPointerEnter={e => { if (e.pointerType !== 'touch' && !e.buttons) onTip(e, card); }} onPointerLeave={onTipEnd}
    onFocus={e => { onFocus(meta.id); if (e.currentTarget.matches(':focus-visible')) onTip(e, card); }} onBlur={onTipEnd}
    onContextMenu={e => { e.preventDefault(); onMenu(e.currentTarget, card); }}
    onClick={e => onActivate(e, card)}>
    {!!flags.length && <span className="spine-flags">{flags.map(({ color, step }) =>
      <i key={color} data-step={step} style={{ '--annotation-rgb': rgb(color) } as CSSProperties} />)}</span>}
    <span className="spine-body"><span className="spine-title">{name}</span>
      {cached && !finished && <i className="spine-gauge" />}</span>
    <span className="spine-plate">{meta.pinned && <i className="spine-pin" />}
      <span className="spine-year" data-pages={!year || undefined}>{year ?? t('shelf.pages', { count: format(meta.numPages, locale) })}</span>
      {finished && <Check className="spine-finished" aria-hidden="true" />}</span>
    {!cached && <LibraryCardDrop meta={meta} onReattached={onReattached} />}
  </div>;
});
