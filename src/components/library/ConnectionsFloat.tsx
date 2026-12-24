import { useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { Columns2 } from 'lucide-react';
import { runCommand } from '../../core/commands/catalogue';
import { readingProgress } from '../../core/library/progress';
import { usePaperIdentities } from '../../core/links/deskReference';
import { useI18n } from '../../i18n';
import type { ConnectionSide } from '../../store/connectionsView';
import { resolveAmbience } from '../../store/readerState';
import { getPeekState, schedulePeekClose, showPeek } from '../../store/usePeekStore';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { isCitationRecord } from '../../types/citation';
import { IconButton } from '../layout/controls';
import { IndexTabs } from '../layout/switchers';
import spot from '../ornaments/art/spot-connections.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { paperName, useDeskPaper, useReplacedPane } from '../viewer/deskPaper';
import { preloadPeekCard } from '../viewer/PeekHost';
import { ConnectionThread } from './ConnectionThread';
import { LibraryFloat } from './ReadingLog';
import { useRelatedPapers, type RelatedPaper } from './relatedPapers';
import '../ornaments/ornaments.css';
import './library.css';
import './connections.css';

/** Rows shown before a list scrolls. */
const ROWS = 5;

type Props = { documentId: string; side?: ConnectionSide; anchor?: HTMLElement; onClose(): void };

/** Plan W3 · the reader's papers around this one. The tabs stand under their own half of the drawing. */
export default function ConnectionsFloat({ documentId, side: asked, anchor, onClose }: Props) {
  const { t, locale } = useI18n();
  const papers = useRelatedPapers(documentId);
  const [chosen, setSide] = useState(asked);
  const [active, setActive] = useState<string>();
  const [place] = useState(() => anchor ?? document.querySelector<HTMLElement>('.document-title') ?? document.body);
  const titleId = useId();
  if (!papers.ready) return null;
  const { cites, citedBy } = papers;
  const side = chosen ?? (cites.length || !citedBy.length ? 'cites' : 'citedBy');
  const none = !cites.length && !citedBy.length;
  const rows = Math.min(ROWS, Math.max(cites.length, citedBy.length));
  const label = (which: ConnectionSide) => t(which === 'cites' ? 'links.cites' : 'links.citedBy',
    { count: papers[which].length.toLocaleString(locale) });
  const choose = (which: ConnectionSide) => { setSide(which); setActive(undefined); };

  return <LibraryFloat anchor={place} titleId={titleId} onClose={onClose} className="connections-float scroll-area">
    <h3 id={titleId}>{t('links.floatTitle')}</h3>
    {none ? <div className="conn-empty">
      <Ornament svg={spot} name="spot-connections" still />
      <p>{t('links.noneCites')}</p><p>{t('links.none')}</p>
    </div> : <>
      <ConnectionThread cites={cites} citedBy={citedBy} side={side} onSide={choose} active={active} />
      <IndexTabs name="connections" ariaLabel={t('links.floatTitle')} active={side} setTab={choose}
        tabs={(['citedBy', 'cites'] as const).map(id => ({ id, label: label(id) }))} />
      <div className="conn-panel scroll-area" role="tabpanel" id="connections-panel" aria-labelledby={'connections-tab-' + side}
        style={{ '--rows': rows } as CSSProperties}>
        {papers[side].length ? <Papers key={side} items={papers[side]} side={side}
          active={active} onActive={setActive} onClose={onClose} />
          : <div className="conn-empty">
            <Ornament svg={spot} name="spot-connections" still />
            <p>{t(side === 'cites' ? 'links.noneCites' : 'links.none')}</p>
          </div>}
      </div>
      <button type="button" className="text-button conn-library"
        onClick={() => void runCommand('show_connections', documentId, { locale, documentId })}>{t('links.showInLibrary')}</button>
    </>}
  </LibraryFloat>;
}

function Papers({ items, side, active, onActive, onClose }: {
  items: readonly RelatedPaper[]; side: ConnectionSide;
  active?: string; onActive(id: string | undefined): void; onClose(): void;
}) {
  const { t } = useI18n();
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const paneId = useReaderSelector(({ state }) => state.activeWindowId) ?? '';
  const docInstance = useReaderSelector(({ state }) => state.opened?.instance);
  const cached = useReaderSelector(store => store.cachedRecentIds);
  const canPeek = useReaderSelector(({ state }) => resolveAmbience(state.preferences).peek.enabled);
  const { goToPage } = useReaderActions();
  const identityOf = usePaperIdentities(items.map(({ meta }) => meta.id));
  const paper = useDeskPaper(paneId);
  const replaced = useReplacedPane(paneId);
  const [current, setCurrent] = useState<string>();
  const stop = items.some(({ meta }) => meta.id === current) ? current : items[0].meta.id;

  function onKeyDown(event: KeyboardEvent, index: number) {
    const to = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    list.current?.querySelectorAll<HTMLElement>('.conn-open')[to]?.focus();
  }

  return <ul ref={list} className="conn-list">{items.map(({ meta, connection }, index) => {
    const here = cached.has(meta.id);
    const identity = identityOf(meta.id);
    const citation = isCitationRecord(meta.citation) ? meta.citation : undefined;
    const title = paperName(meta, identity?.title);
    const author = citation?.authors[0]?.trim().split(/\s+/).at(-1) ?? identity?.author;
    const { page, top, label } = connection;
    const tab = meta.id === stop ? 0 : -1;
    const open = () => {
      onClose();
      if (here) paper.open(meta);
      else paper.showInLibrary(meta);
    };
    const beside = () => {
      onClose();
      paper.openBeside(meta);
    };
    const peek = (event: MouseEvent<HTMLElement>) => {
      if (!canPeek || docInstance === undefined) {
        onClose();
        goToPage(page, { x: .08, y: top, width: .84, height: Math.min(.02, 1 - top) }, true);
        return;
      }
      const { left, top: y, right, bottom, width, height } = event.currentTarget.getBoundingClientRect();
      const numbered = label && /^\d+$/.test(label);
      showPeek({
        windowId: paneId, docInstance, anchor: { left, top: y, right, bottom, width, height },
        trigger: (event.nativeEvent as PointerEvent).pointerType === 'touch' ? 'touch' : 'focus',
        subject: { kind: 'internal', sourcePage: page, target: { pageNumber: page, top },
          label: numbered ? `[${label}]` : label, ...(numbered && { referenceKey: 'reference:' + label }) },
      });
    };
    const facts = [author, citation?.year ?? identity?.year, !here && t('links.notHere')].filter(Boolean).join(' · ');
    return <li key={meta.id} className="conn-row" data-active={active === meta.id || undefined}
      style={{ '--progress': readingProgress(meta).progress } as CSSProperties}
      onPointerEnter={() => onActive(meta.id)} onPointerLeave={() => onActive(undefined)}
      onFocus={() => { setCurrent(meta.id); onActive(meta.id); }} onBlur={() => onActive(undefined)}
      onKeyDown={event => onKeyDown(event, index)}>
      <button type="button" className="conn-open" tabIndex={tab} data-autofocus={index === 0 || undefined} aria-label={title}
        aria-describedby={`${id}-${meta.id}`} aria-keyshortcuts={here ? 'Enter Alt+Enter' : 'Enter'}
        data-tip={title} data-tip-detail={t(here ? 'links.open' : 'links.showInLibrary')} data-tip-placement="left"
        onClick={open} onKeyDown={event => {
          if (event.key !== 'Enter' || !event.altKey || !here || event.repeat) return;
          event.preventDefault();
          beside();
        }} />
      <span className="title">{title}</span>
      <span className="meta" id={`${id}-${meta.id}`}>{facts}
        {side === 'cites' && <>{facts && ' · '}<button type="button" className="where" tabIndex={tab}
          aria-label={t('links.refAtAria', { page })} onPointerEnter={preloadPeekCard} onFocus={preloadPeekCard} onClick={peek}
          onBlur={event => {
            const next = event.relatedTarget;
            if (getPeekState().hover?.trigger === 'focus' && !(next instanceof Element && next.closest('.peek-card'))) schedulePeekClose();
          }}>{t('links.refAt', { page })}</button></>}
        {connection.confidence === 'title' && <>{(facts || side === 'cites') && ' · '}<i>{t('links.matchedByTitle')}</i></>}
      </span>
      <i className="bar" />
      {here && <IconButton className="conn-beside" tabIndex={tab} aria-label={`${t('links.openBeside')}: ${title}`}
        label={replaced ? t('links.openBesideReplaces', { title: replaced }) : t('links.openBeside')}
        shortcutHint="Alt + Enter" onClick={beside}><Columns2 aria-hidden="true" /></IconButton>}
    </li>;
  })}</ul>;
}
