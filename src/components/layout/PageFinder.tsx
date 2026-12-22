import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, FileText, Hash, Images, Search, Sigma, Table2 } from 'lucide-react';
import { resolveLocation } from '../../core/commands/location';
import { getPageLabels } from '../../core/pdf/pageLabels';
import type { LocationCandidate } from '../../core/phase28Contracts';
import { parsePageQuery } from '../../core/text/pageQuery';
import { useI18n } from '../../i18n';
import { usePlaceholders } from '../../store/placeholdersView';
import { useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderSelector } from '../../store/useReaderStore';
import type { useReaderActions } from '../../store/useReaderStore';
import { Placeholder } from '../icons/craft';
import './pageFinder.css';

type Props = {
  id: string;
  field: HTMLInputElement; open: boolean; query: string; complete: (text: string) => void;
  current: number; count: number; go: ReturnType<typeof useReaderActions>['goToPage'] };
const icons = { section: Hash, heading: Hash, figure: Images, table: Table2, equation: Sigma,
  placeholder: Placeholder, bookmark: Bookmark, label: FileText, page: FileText, relative: FileText, end: FileText, percent: FileText };

export default function PageFinder({ current, count, go, field, open, query, complete, id }: Props) {
  const { t, locale } = useI18n();
  const opened = useReaderSelector(({ state }) => state.opened);
  const { bookmarks } = useBookmarkStore();
  const placeholders = usePlaceholders(opened?.docMeta.id ?? '', count);
  const [anchor, setAnchor] = useState<DOMRect>();
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => setAnchor(field.getBoundingClientRect());
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, field]);
  const [rows, setRows] = useState<LocationCandidate[]>([]);
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState(false);
  const completion = useRef<string | undefined>(undefined);
  const followFirst = useRef(false);
  const selected = rows[active];

  function follow(row: LocationCandidate) {
    field.blur();
    go(row.page, row.top === undefined ? undefined : { x: .08, y: row.top, width: .84, height: .02 }, true);
  }

  useEffect(() => {
    if (!open || !opened || completion.current === query) return;
    completion.current = undefined;
    setRows([]);
    const controller = new AbortController();
    const { signal } = controller;
    const { pdfDoc, instance, outline } = opened;
    async function find() {
      const labels = typeof pdfDoc.getPageLabels === 'function' ? await getPageLabels(pdfDoc) : null;
      return resolveLocation(query, {
        numPages: count, currentPage: current, labels: labels ?? undefined, outline, bookmarks, placeholders, locale,
        references: async () => (await import('../../core/pdf/referenceIndex')).getReferenceIndex(pdfDoc, instance),
      }, signal);
    }
    setPending(true);
    find().catch(() => []).then(results => {
      if (signal.aborted) return;
      setPending(false);
      setRows(results);
      setActive(0);
      if (followFirst.current && results[0]) follow(results[0]);
      followFirst.current = false;
    });
    return () => controller.abort();
  }, [open, opened, current, count, bookmarks, placeholders, locale, query, go]);

  const step = useEffectEvent((delta: number) => {
    const page = current + delta;
    if (page > 0 && page <= count) go(page, undefined, false, true, undefined, true);
  });
  useLayoutEffect(() => {
    let entered = Infinity;
    let last = -Infinity;
    let distance = 0;
    function reset() { entered = Infinity; distance = 0; }
    function enter() { entered = performance.now(); }
    function wheel(event: WheelEvent) {
      const now = performance.now();
      if (field === document.activeElement || event.ctrlKey || !event.deltaY || now - entered < 300) return;
      event.preventDefault();
      if (now - last < 80) return;
      distance = event.deltaMode ? Math.sign(event.deltaY) * 60 : distance + event.deltaY;
      if (Math.abs(distance) < 60) return;
      step(Math.sign(distance));
      distance = 0;
      last = now;
    }
    field.addEventListener('mouseenter', enter);
    field.addEventListener('mouseleave', reset);
    field.addEventListener('wheel', wheel, { passive: false });
    return () => {
      field.removeEventListener('mouseenter', enter);
      field.removeEventListener('mouseleave', reset);
      field.removeEventListener('wheel', wheel);
    };
  }, [field]);

  const submit = useEffectEvent(() => {
    if (pending) followFirst.current = true;
    else if (selected) follow(selected);
  });
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return;
    const { key } = event;
    if (key === 'Escape') field.blur();
    else if (key === 'Enter') submit();
    else if (key === 'Tab' && selected && !completion.current && !event.shiftKey) {
      completion.current = selected.label;
      complete(selected.label);
    } else if ((key === 'ArrowDown' || key === 'ArrowUp') && rows.length) {
      setActive((active + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  useLayoutEffect(() => {
    if (!open) {
      followFirst.current = false;
      completion.current = undefined;
      setRows([]);
      return;
    }
    const cancel = () => { followFirst.current = false; };
    const form = field.form;
    field.addEventListener('input', cancel);
    field.addEventListener('keydown', handleKey);
    form?.addEventListener('submit', submit);
    return () => {
      field.removeEventListener('input', cancel);
      field.removeEventListener('keydown', handleKey);
      form?.removeEventListener('submit', submit);
    };
  }, [open, field]);
  useLayoutEffect(() => {
    if (open && selected) {
      const option = `${id}-${active}`;
      field.setAttribute('aria-activedescendant', option);
      document.getElementById(option)?.scrollIntoView?.({ block: 'nearest' });
    } else field.removeAttribute('aria-activedescendant');
  }, [open, field, selected, active, id]);

  if (!open || !anchor) return null;
  const reading = parsePageQuery(query)[0];
  const message = pending ? (reading?.kind === 'object'
    ? t('pageFinder.looking', { label: t(`pageFinder.${reading.object}`, { label: reading.label }) }) : '')
    : rows.length ? t('pageFinder.results', { count: rows.length })
    : !reading ? t('pageFinder.placeholder')
    : ['number', 'percent', 'relative'].includes(reading.kind) ? t('pageFinder.outOfRange', { count })
    : t('pageFinder.none', { query });

  return createPortal(<div className="page-finder scroll-area" onMouseDown={event => event.preventDefault()}
      style={{ top: anchor.bottom + 8, left: Math.max(8, Math.min(anchor.left, innerWidth - 328)) }}>
      <div className="page-finder-input" aria-hidden="true"><Search size={14} /><span>{query}</span></div>
      <div role="status" className="finder-count">{message}</div>
      {!rows.length && message && <div className="finder-message" aria-hidden="true">{message}</div>}
      <ol role="listbox" id={id} aria-label={t('pageFinder.label')}>
        {rows.map(({ kind, label, page }, i) => {
          const Icon = icons[kind];
          const match = label.toLowerCase().indexOf(query.trim().toLowerCase());
          const end = match + query.trim().length;
          return <li key={i} id={`${id}-${i}`} role="option" aria-selected={active === i} className="finder-option"
            onMouseMove={() => setActive(i)} onClick={() => follow(rows[i])}>
            <Icon aria-hidden="true" /><span className="finder-label"><span>{match < 0 ? label : <>
                {label.slice(0, match)}<mark>{label.slice(match, end)}</mark>{label.slice(end)}
              </>}</span>
              {['heading', 'section', 'figure', 'table', 'equation'].includes(kind) && <span className="outline-leader" />}
            </span><span className="page">{page}</span>
          </li>;
        })}
      </ol>
    </div>, field.closest('.app-shell') ?? document.body);
}
