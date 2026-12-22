import { DeskRow } from './DeskRow';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { citingRect, getCitationLedger, type CitationOccurrence } from '../../core/pdf/citationLedger';
import { peekReferenceIndex } from '../../core/pdf/referenceIndex';
import { referenceLinks } from '../../core/pdf/referenceLinks';
import { loadPageLayout } from '../../core/pdf/paragraphCache';
import { loadPageText } from '../../core/pdf/pageText';
import { useI18n } from '../../i18n';
import { resolveNavigationWindow, type OpenDocument } from '../../store/readerState';
import type { PeekSubject } from '../../store/usePeekStore';
import { useReaderActions } from '../../store/useReaderStore';
import { copyToClipboard } from '../../utils/clipboard';
import { getActiveReader } from '../../utils/readerDom';
import { CopyStateIcon, useCopyConfirmation } from '../layout/controls';
import { READING_LINE_RATIO } from './geometry';
import '../layout/cite.css';

type Subject = Extract<PeekSubject, { kind: 'internal' }>;
// Pinning remounts the card with the same subject, before the destination has scrolled into view.
const transfers = new WeakMap<Subject, number>();

const pendingSteps = new WeakMap<Subject, CitationOccurrence>();

function nearest(items: readonly CitationOccurrence[], page: number) {
  const pane = getActiveReader();
  const line = pane && pane.getBoundingClientRect().top + pane.clientHeight * READING_LINE_RATIO;
  let distance = Infinity;
  let index = 0;
  items.forEach(({ pageNumber, top }, i) => {
    const box = pane?.querySelector(`.pdf-page[data-page-number="${pageNumber}"]`)?.getBoundingClientRect();
    const d = box?.height && line != null ? Math.abs(box.top + box.height * top - line) / box.height
      : Math.abs(pageNumber + top - page);
    if (d < distance) { distance = d; index = i; }
  });
  return index;
}

export default function LedgerRow({ opened, subject, windowId, pinnedId, onPin }: {
  opened: OpenDocument; subject: Subject; windowId: string; pinnedId?: string; onPin(): void;
}) {
  const { t, locale } = useI18n();
  const { pdfDoc, instance } = opened;
  const { goToPage, getSnapshot } = useReaderActions();
  const key = subject.referenceKey!;
  const entry = peekReferenceIndex(instance)?.entries.get(key);
  const row = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<readonly CitationOccurrence[]>();
  const [index, setIndex] = useState(0);
  const [copied, confirm] = useCopyConfirmation();
  useEffect(() => {
    let live = true;
    setItems(undefined);
    void getCitationLedger(pdfDoc, instance).then(({ citedBy }) => {
      if (!live) return;
      const list = citedBy.get(key) ?? [];
      const transfer = pinnedId && transfers.get(subject);
      if (typeof transfer === 'number') {
        transfers.delete(subject);
        row.current?.closest<HTMLElement>('.peek-card')?.focus({ preventScroll: true });
        setIndex(transfer);
      } else setIndex(nearest(list, subject.sourcePage));
      setItems(list);
    }).catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, [pdfDoc, instance, key, subject, pinnedId]);

  async function step(delta: number) {
    if (!items?.length) return;
    const next = (index + delta + items.length) % items.length;
    const item = items[next];
    const { pageNumber: page, top } = item;
    pendingSteps.set(subject, item);
    setIndex(next);
    if (!pinnedId) {
      transfers.set(subject, next);
      onPin();
    }
    const rect = await Promise.all([loadPageText(pdfDoc, instance, page), loadPageLayout(pdfDoc, instance, page)])
      .then(([model, layout]) => citingRect(model, layout.visualLines ?? [], item, entry?.label ?? key.split(':')[1]))
      .catch(() => undefined);
    if (pendingSteps.get(subject) !== item) return;
    pendingSteps.delete(subject);
    // A closed pane would otherwise fall back to the active document.
    const { state } = getSnapshot();
    const target = resolveNavigationWindow(state, windowId);
    const current = target.windowId ? target.tab?.runtime : state.opened;
    if ((target.windowId ?? `viewer-${instance}`) !== windowId || current?.instance !== instance) return;
    goToPage(page, rect ?? { x: 0, y: top, width: 1, height: Math.min(.02, 1 - top) }, true, undefined, windowId);
  }

  useEffect(() => {
    const card = row.current?.closest<HTMLElement>('.peek-card');
    function press(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || ![',', '.'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      void step(event.key === ',' ? -1 : 1);
    }
    card?.addEventListener('keydown', press);
    return () => card?.removeEventListener('keydown', press);
  });

  const text = entry?.text;
  const links = text && referenceLinks(text);
  const count = items?.length.toLocaleString(locale) ?? '';
  return <div className="ledger" data-tip={t('ledger.keyHint')} ref={row}>
    <div>
      <span>{!items ? t('ledger.counting') : !items.length ? t('ledger.notCited')
        : items.length === 1 ? t('ledger.citedOne') : t('ledger.citedTimes', { count })}</span>
      {!!items?.length && <>
        <button aria-label={t('ledger.previous')} onClick={() => step(-1)}><ChevronLeft /></button>
        <span aria-live="polite">{t('ledger.position', { index: (index + 1).toLocaleString(locale), count })}</span>
        <button aria-label={t('ledger.next')} onClick={() => step(1)}><ChevronRight /></button>
      </>}
    </div>
    {links && <div>
      <button aria-label={t('ledger.copy')} onClick={async () => { if (await copyToClipboard(text)) confirm(); }}>
        <CopyStateIcon copied={copied} />
      </button>
      {([
        [links.arxiv, 'arXiv', t('ledger.arxivAria')],
        [links.doi, 'DOI', t('ledger.doiAria')],
        [links.scholar?.url, t('ledger.scholar'), t('ledger.scholarAria'),
          links.scholar && t('ledger.scholarTitle', { query: links.scholar.query })],
      ] as const).map(([href, label, aria, title]) => href &&
        <a key={href} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
          aria-label={aria} data-tip={title}>{label}<ExternalLink /></a>)}
    </div>}
    {opened.docMeta && <DeskRow documentId={opened.docMeta.id} referenceKey={key} paneId={windowId} />}
  </div>;
}
