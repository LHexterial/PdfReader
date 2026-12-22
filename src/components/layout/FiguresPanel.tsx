import { Pin } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { figureRegion } from '../../core/pdf/pageFigures';
import { loadPageDrawings, loadPageLayout } from '../../core/pdf/paragraphCache';
import { peekCrop, renderPeek } from '../../core/pdf/peekRender';
import { getReferenceIndex, subscribeReferenceProgress, type FigureEntry } from '../../core/pdf/referenceIndex';
import { useI18n } from '../../i18n';
import { setPagesView, usePagesView } from '../../store/pagesView';
import { resolveAmbience, type OpenDocument } from '../../store/readerState';
import { PEEK_CARD_SIZE, pinPeek, showPeek } from '../../store/usePeekStore';
import { useOptionalReaderSelector } from '../../store/useReaderStore';
import type { NormalizedRect } from '../../types';
import { prefersReducedMotion } from '../../utils/motion';
import { getActiveReader } from '../../utils/readerDom';
import { EmptySearchIllustration, EmptyState } from '../icons/EmptyIllustrations';
import { Ornament } from '../ornaments/Ornament';
import writing from '../ornaments/art/loop-writing.svg?raw';
import { watchReadingLine } from '../viewer/FollowTick';
import './figures.css';

type Props = { opened: OpenDocument; goToPage(page: number, rect?: NormalizedRect): void };

// Share slots across rapid filter changes, including jobs still unwinding after abort.
let running = 0;
const waiting = new Set<() => Promise<void>>();
function pump() {
  for (const task of waiting) {
    if (running >= 4) break;
    waiting.delete(task);
    running++;
    void task().catch(() => undefined).finally(() => { running--; pump(); });
  }
}

function padded({ x, y, width, height }: NormalizedRect, pageNumber: number) {
  const left = Math.max(0, x - width * .04);
  const top = Math.max(0, y - height * .04);
  return { pageNumber, left, top, width: Math.min(1, x + width * 1.04) - left,
    height: Math.min(1, y + height * 1.04) - top };
}

function Tile({ opened, goToPage, entry, label, selected, current, select, index, canPin }: Props & {
  entry: FigureEntry; label: string; selected: boolean; current: boolean;
  select(): void; index: number; canPin: boolean;
}) {
  const { t, locale } = useI18n();
  const { pdfDoc, instance } = opened;
  const { pageNumber, top, kind, caption } = entry;
  const page = pageNumber.toLocaleString(locale);
  const tile = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const region = useRef<NormalizedRect | undefined>(undefined);
  const captionBelow = kind === 'figure';
  useEffect(() => {
    const holder = preview.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let width: number;
    async function render() {
      const [layout, drawings] = await Promise.all([
        loadPageLayout(pdfDoc, instance, pageNumber, { idle: true }),
        loadPageDrawings(pdfDoc, instance, pageNumber, { idle: true }),
      ]).catch(() => []);
      if (signal.aborted) return;
      const rect = layout && drawings && figureRegion(drawings, layout.paragraphs, entry);
      region.current = rect;
      const crop = rect ? padded(rect, pageNumber) : peekCrop({ pageNumber, top }, 4 / 3, { captionBelow });
      const canvas = await renderPeek(pdfDoc, crop, width / (crop.width ?? 1), signal,
        { docInstance: instance, dpr: window.devicePixelRatio });
      if (!signal.aborted) {
        canvas.style.animationDelay = 'calc(var(--stagger) * ' + index % 6 + ')';
        holder.replaceChildren(canvas);
      }
    }
    const observer = new IntersectionObserver(([item]) => {
      if (item.isIntersecting && !signal.aborted) {
        width = item.boundingClientRect.width;
        observer.disconnect();
        waiting.add(render);
        pump();
      }
    }, { root: tile.current!.parentElement, rootMargin: '100% 0px' });
    observer.observe(holder);
    return () => { observer.disconnect(); waiting.delete(render); controller.abort(); };
  }, [pdfDoc, instance, entry, pageNumber, top, captionBelow, index]);

  useEffect(() => {
    if (current) tile.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  }, [current]);

  function pin() {
    if (!canPin) return;
    const pane = getActiveReader();
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    showPeek({ windowId: pane.dataset.windowId ?? 'viewer-' + instance, docInstance: instance,
      anchor: tile.current!.getBoundingClientRect(), trigger: 'focus',
      subject: { kind: 'internal', target: { pageNumber, top }, label, captionBelow, sourcePage: pageNumber } });
    const width = Math.min(PEEK_CARD_SIZE.width, box.width - 32);
    pinPeek({ x: box.right - width - 16, y: box.top + 16, width });
  }
  function jump() {
    goToPage(pageNumber, region.current ?? { x: 0, y: top, width: 1, height: Math.min(.02, 1 - top) });
  }
  const pinLabel = t('figures.pinAria', { label });
  const body = caption.replace(/^\s*(图|表|算法)\s*\S+\s+/u, '').replace(/^\s*(?:fig(?:ure|\.)|table|algorithm|图|表|算法)\s*\S+?[:.：．|](?:\s+|(?=[^\d]))/i, '');
  return <div className="figure-tile" ref={tile} role="option" aria-label={t('figures.tileAria', { label, page })}
    aria-selected={selected} aria-current={current || undefined} tabIndex={selected ? 0 : -1}
    onFocus={select} onClick={() => { tile.current?.focus(); jump(); }}
    onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 'p') pin();
      else if (event.key === 'Enter' && event.target === tile.current) jump();
      else return;
      event.preventDefault();
      event.stopPropagation();
    }}>
    <div className="figure-preview" ref={preview} aria-hidden="true" />
    <div className="figure-label"><strong>{label}</strong><span>{t('vocab.pageShort', { page })}</span></div>
    <div className="figure-caption">{body.split(/(?<=[.!?])\s+|(?<=[。！？])/u)[0]}</div>
    {canPin && <button type="button" className="figure-pin hit" tabIndex={selected ? 0 : -1}
      data-tip={pinLabel} data-tip-keys="P" aria-label={pinLabel} aria-keyshortcuts="P"
      onClick={event => { event.stopPropagation(); pin(); }}><Pin aria-hidden="true" /></button>}
  </div>;
}

const kinds = ['all', 'figure', 'table', 'algorithm'] as const;
export default function FiguresPanel(props: Props) {
  return <Panel key={props.opened.instance} {...props} />;
}

function Panel({ opened, goToPage }: Props) {
  const { t, locale } = useI18n();
  const { pdfDoc, instance, docMeta } = opened;
  const { filter } = usePagesView(docMeta.id);
  const pane = useOptionalReaderSelector(reader => reader?.state.activeWindowId) ?? 'viewer-' + instance;
  const visible = useOptionalReaderSelector(reader => !reader || reader.state.preferences.leftSidebarOpen);
  const canPin = useOptionalReaderSelector(reader => !reader || resolveAmbience(reader.state.preferences).peek.enabled);
  const [entries, setEntries] = useState<readonly FigureEntry[]>();
  const [done, setDone] = useState(1);
  const [query, setQuery] = useState<string>();
  const [selection, setSelection] = useState(0);
  const [current, setCurrent] = useState<string>();
  const grid = useRef<HTMLDivElement>(null);
  const format = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);
  useEffect(() => {
    let live = true;
    const stop = subscribeReferenceProgress(instance, setDone);
    void getReferenceIndex(pdfDoc, instance).then(index => { if (live) setEntries(index.figures); })
      .catch(() => { if (live) setEntries([]); });
    return () => { live = false; stop(); };
  }, [instance, pdfDoc]);

  const items = useMemo(() => (entries ?? []).filter(entry => filter === 'all' || filter === entry.kind)
    .map(entry => ({ entry, label: t(`figures.kind.${entry.kind}`, { label: entry.label }) }))
    .filter(({ entry, label }) => !query || (label + ' ' + entry.caption).toLowerCase().includes(query.toLowerCase())),
  [entries, filter, query, t]);

  useEffect(() => {
    if (!visible || !items.length) return;
    return watchReadingLine(pane, (page, y) => {
      if (grid.current?.closest('[hidden]')) return;
      let best = Infinity;
      let key;
      for (const { entry } of items) {
        const distance = Math.abs(entry.pageNumber - page + entry.top - y);
        if (distance < best) { best = distance; key = entry.key; }
      }
      setCurrent(key);
    });
  }, [items, pane, visible]);

  const selected = Math.min(selection, items.length - 1);
  const fieldRef = useRef<HTMLInputElement>(null);
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    const node = grid.current!;
    const field = event.target instanceof HTMLInputElement;
    if (event.key === 'Escape' && query !== undefined) {
      setQuery(undefined);
      requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
    } else if (field) {
      if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
      node.querySelector<HTMLElement>('[role=option]')?.focus();
    } else if (event.key.startsWith('Arrow') && node.contains(event.target as Node)) {
      const columns = getComputedStyle(node).gridTemplateColumns.split(' ').length;
      const delta = ({ ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 })[event.key];
      if (delta) (node.children[selected + delta] as HTMLElement | undefined)?.focus();
    } else if (entries && event.key.length === 1 && event.key !== ' ') {
      setSelection(0);
      setQuery(event.key);
      fieldRef.current?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  return <div className="figures-panel" onKeyDown={onKey}>
    <div className="figure-filters" role="group" aria-label={t('figures.filterLabel')}>
      {!entries ? <><Ornament svg={writing} name="loop-writing" />
        {t('figures.finding', { page: format(done), total: format(pdfDoc.numPages) })}</>
        : query !== undefined ? <input ref={fieldRef} autoFocus value={query} aria-label={t('figures.filterField')}
          placeholder={t('figures.filterField')} onChange={event => setQuery(event.target.value)} />
          : kinds.map(kind => {
            const count = entries.filter(entry => entry.kind === kind).length;
            if (!count && kind !== 'all') return null;
            return <button type="button" className="hit" key={kind} aria-pressed={filter === kind}
              onClick={() => { setSelection(0); setPagesView(docMeta.id, { filter: kind }); }}>
              {kind === 'all' ? t('figures.filter.all') : t(`figures.filter.${kind}s`, { count: format(count) })}
            </button>;
          })}
    </div>
    <div key={filter + ':' + (query ?? '')} className="figure-grid scroll-area" role="listbox" ref={grid} aria-label={t('figures.listLabel')} aria-busy={!entries}>
      {items.map(({ entry, label }, index) => <Tile key={entry.key} {...{ opened, goToPage, entry, label, index, canPin }}
        selected={selected === index} current={current === entry.key} select={() => setSelection(index)} />)}
    </div>
    {entries && !items.length && <div className="figure-empty" role="status">
      {query ? t('figures.noMatch', { query })
        : <EmptyState illustration={<EmptySearchIllustration />} body={t('figures.empty')} actions={null} />}
    </div>}
  </div>;
}
