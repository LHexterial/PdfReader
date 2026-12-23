import { ConnectedCount } from './ConnectedCount';
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, MouseEvent } from 'react';
import { openCite } from '../../store/citeView';
import { isCitationRecord } from '../../types/citation';
import { Check, Ellipsis, Quote } from 'lucide-react';
import { rowSnippet } from '../../core/search/query';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { useI18n } from '../../i18n';
import type { DeskResult, LibraryCardModel, PdfDocumentMeta } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { DURATION, exitDuration } from '../../utils/motionTokens';
import { useConnections } from '../../core/links/useConnections';
import { Cites } from '../icons/desk';
import { KeepOnDevice } from '../icons/library';
import { MiddleEllipsisText } from '../layout/MiddleEllipsisText';
import { lastOpenedLabel } from '../layout/WelcomeScreen';
import { Ornament } from '../ornaments/Ornament';
import pin from '../ornaments/art/pin-lozenge.svg?raw';
import { LibraryCardDrop } from './LibraryCardDrop';
import { durationLabel } from './ReadingLog';

function Snippet({ hit, grid }: { hit: DeskResult; grid: boolean }) {
  // A grid column can be narrower than the default 24-character lead.
  const { snippet, marks } = rowSnippet(hit.snippet, hit.marks, grid ? 0 : undefined);
  let cursor = 0;
  const parts = marks.map(([start, end]) => {
    const plain = snippet.slice(cursor, start);
    cursor = end;
    return <Fragment key={start}>{plain}<mark>{snippet.slice(start, end)}</mark></Fragment>;
  });
  return <span className="library-card-snippet">{parts}{snippet.slice(cursor)}</span>;
}

function Pin({ pinned }: { pinned: boolean }) {
  const previous = useRef(pinned);
  const reduced = useReducedMotion();
  const [state, setState] = useState<'setting' | 'leaving'>();
  useLayoutEffect(() => {
    if (previous.current === pinned || reduced) setState(undefined);
    else setState(pinned ? 'setting' : 'leaving');
    previous.current = pinned;
  }, [pinned, reduced]);
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(undefined), state === 'setting' ? DURATION[3] : exitDuration(2));
    return () => clearTimeout(timer);
  }, [state]);
  return pinned || state === 'leaving' ? <Ornament svg={pin} name="pin-lozenge" className="library-pin"
    data-state={state} onAnimationEnd={() => setState(undefined)} /> : null;
}

type Props = {
  card: LibraryCardModel; hit?: DeskResult; active: boolean; selected: boolean; dragging: boolean;
  menuOpen: boolean; resolved: ReturnType<typeof resolveVocabulary>; index: number; total: number;
  view: 'list' | 'grid'; columns: number; leaving?: boolean; onFocus(id: string): void;
  onActivate(e: MouseEvent, card: LibraryCardModel): void;
  onMenu(anchor: HTMLElement, card: LibraryCardModel): void;
  onDragStart(e: DragEvent, id: string): void; onDragEnd(): void;
  onReattached(meta: PdfDocumentMeta): void;
};

export const LibraryCard = memo(function LibraryCard({ card, hit, active, selected, dragging, menuOpen,
  resolved, index, total, view, columns, leaving, onFocus, onActivate, onMenu, onDragStart, onDragEnd, onReattached }: Props) {
  const { meta, cached, secondsOnDevice, notes, words, due } = card;
  const { locale, t } = useI18n();
  const id = 'lib-' + meta.id;
  const [attached, setAttached] = useState<PdfDocumentMeta>();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!attached) return;
    const finish = () => {
      setAttached(undefined);
      onReattached(attached);
    };
    if (reduced) { finish(); return; }
    const timer = setTimeout(finish, DURATION[3]);
    return () => clearTimeout(timer);
  }, [attached, reduced, onReattached]);
  const when = cached && lastOpenedLabel(card.meta.lastOpenedAt, Date.now(), locale);
  const level = resolved.showReadingLevel && meta.level && meta.level.recognised >= 300
    && meta.level.tier === (resolved.glossTier ?? 'cet4') ? meta.level : undefined;
  const counts = [
    notes && t(notes === 1 ? 'library.notesOne' : 'library.notes', { count: notes.toLocaleString(locale) }),
    words && t(words === 1 ? 'library.wordsOne' : 'library.words', { count: words.toLocaleString(locale) }),
    due && t('library.due', { count: due.toLocaleString(locale) }),
    level && t(level.coverage * 100 >= resolved.easyFrom ? 'level.easy'
      : level.coverage * 100 >= resolved.comfortableFrom ? 'level.comfortable' : 'level.demanding'),
  ].filter(Boolean).join(' · ');

  return <div className="library-card" role="option" id={leaving ? undefined : id}
    aria-label={meta.pinned ? t('library.pinnedAria', { name: meta.name }) : meta.name}
    aria-describedby={id + '-meta ' + id + '-counts'} aria-selected={selected}
    aria-posinset={index + 1} aria-setsize={total} tabIndex={active ? 0 : -1}
    style={{ gridRow: Math.floor(index / columns) + 1, gridColumn: index % columns + 1 }}
    data-flip-key={leaving ? undefined : meta.id} data-pinned={meta.pinned || undefined}
    data-ghost={!cached || undefined} data-kept={meta.keepCached || undefined} data-dragging={dragging || undefined}
    data-state={leaving ? 'leaving' : attached && !reduced ? 'reattached' : undefined}
    inert={leaving} aria-hidden={leaving} draggable={true}
    onDragStart={e => onDragStart(e, meta.id)} onDragEnd={onDragEnd}
    onFocus={() => onFocus(meta.id)}
    onContextMenu={e => { e.preventDefault(); onMenu(e.currentTarget, card); }}
    onClick={e => { if (!(e.target as Element).closest('button,input')) onActivate(e, card); }}>
    {/* The two layouts share the focusable card and drop target, but have distinct artwork and text geometry. */}
    <Fragment key={view}>
      <span className="recent-thumb" data-document-id={meta.id} data-sheets={meta.numPages > 40 ? 3 : 2} aria-hidden="true">
        <span className="recent-thumb-front"><i /><i /><i /></span>
        {(!cached || attached) && <span className="library-thumb-hatch" />}
      </span>
      <span className="library-card-text">
        <strong className="library-card-title" data-tip={meta.name}><MiddleEllipsisText name={meta.name} /></strong>
        <span className="library-card-meta" id={id + '-meta'}>{!cached ? t('library.notHere') : <>
          {card.finished ? <span className="library-finished"><Check aria-hidden="true" /> {t('welcome.finished')}</span>
            : t('library.progress', { percent: Math.round(card.progress * 100) + '%' })}
          {' · '}{secondsOnDevice ? t('library.timeOnDevice', { time: durationLabel(secondsOnDevice, t) }) : t('library.timeNone')}
          {when && ' · ' + when}</>}</span>
        <span className="library-card-counts" id={id + '-counts'}>{counts}
          {meta.keepCached && <span className="library-kept">{counts && ' · '}<KeepOnDevice aria-hidden="true" /> {t('library.kept')}</span>}
          <ConnectedCount documentId={meta.id} separated={!!counts || !!meta.keepCached} />
        </span>
        {hit && <Snippet hit={hit} grid={view === 'grid'} />}
      </span>
      <Pin pinned={!!meta.pinned} />
      <button type="button" className="icon-button library-card-menu hit" tabIndex={-1}
        aria-label={t('library.menuAria', { name: meta.name })} aria-haspopup="menu" aria-expanded={menuOpen}
        onClick={e => onMenu(e.currentTarget.parentElement!, card)}><Ellipsis aria-hidden="true" /></button>
    </Fragment>
    {!cached && !leaving && <LibraryCardDrop meta={meta} onReattached={setAttached} />}
  </div>;
});

/** Only a paper with connections offers them. */
export function LibraryConnectionsItem({ documentId }: { documentId: string }) {
  const { t, locale } = useI18n();
  const { cites, citedBy } = useConnections(documentId);
  if (!cites.length && !citedBy.length) return null;
  return <button type="button" role="menuitem" onClick={() => {
    void import('../../core/commands/catalogue').then(({ runCommand }) => runCommand('show_connections', documentId, { locale, documentId }));
  }}><Cites aria-hidden="true" />{t('links.showConnections')}</button>;
}

export function LibraryCiteItem({ cached, meta }: {
  cached: boolean; meta: Pick<PdfDocumentMeta, 'id' | 'citation'>;
}) {
  const { t } = useI18n();
  if (!cached && !isCitationRecord(meta.citation)) return null;
  return <button type="button" role="menuitem" onClick={() => openCite(meta.id)}>
    <Quote aria-hidden="true" />{t('cite.menu')}
  </button>;
}
