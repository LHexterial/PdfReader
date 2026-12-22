import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import type { Placeholder } from '../../core/phase28Contracts';
import { goToPlaceholder, liftPlaceholder } from '../../core/commands/placeholders';
import { useI18n } from '../../i18n';
import { placeholdersView } from '../../store/placeholdersView';
import { registerPlaceholderPane } from '../../store/placeholderPanes';
import { resolveNavigationWindow } from '../../store/readerState';
import { useOptionalReaderActions } from '../../store/useReaderStore';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { denormalizeRect } from '../../core/pdf/zoom';
import { READING_LINE_RATIO } from './geometry';
import { exitDuration } from '../../utils/motionTokens';
import './placeholders.css';

interface Props {
  documentId: string;
  pageNumber: number;
  side: 'left' | 'right';
}

/** One registration per reader. Keep the pane's progress reader live even when page 1 is off screen. */
function PaneBinding({ documentId }: { documentId: string }) {
  const actions = useOptionalReaderActions();
  const history = useOptionalHistoryActions();
  useLayoutEffect(() => {
    if (!actions?.getWindowProgress) return;
    return registerPlaceholderPane(requestedId => {
      const { tab, tabId, leaf, windowId } = resolveNavigationWindow(actions.getReaderState(), requestedId);
      if (!windowId || (requestedId && windowId !== requestedId) || !tabId) return;
      const opened = tab?.runtime ?? actions.getOpenedDocument();
      if (!opened || opened.docMeta.id !== documentId) return;
      const node = Array.from(document.querySelectorAll<HTMLElement>('.reader-scroll'))
        .find(reader => reader.dataset.windowId === windowId);
      if (!node) return;
      const bounds = (page: number) => node.querySelector<HTMLElement>(`.pdf-page[data-page-number="${page}"]`)?.getBoundingClientRect();
      return {
        documentId, count: opened.docMeta.numPages, name: opened.docMeta.name, history,
        source: {
          doc: opened.pdfDoc, docInstance: opened.instance,
          rotation: leaf?.rotation ?? actions.getReaderState().preferences.rotation,
          suppressMarkupAnnotations: Boolean(opened.docMeta.pdfAnnotationsSuppressed),
        },
        read() {
          const anchor = actions.getWindowProgress(windowId, tabId)?.anchor;
          // Resume treats the start of the file as y=0. Slips use the physical reading line there too.
          if (anchor?.page !== 1 || anchor.y !== 0 || node.scrollTop > 1) return anchor;
          const page = bounds(1);
          if (!page?.height) return anchor;
          const line = node.getBoundingClientRect().top + node.clientHeight * READING_LINE_RATIO;
          return { page: 1, y: Math.max(0, Math.min(1, (line - page.top) / page.height)) };
        },
        height: page => bounds(page)?.height ?? 0,
        back: () => actions.goBack(windowId),
        jump({ page, y }) {
          const geometry = opened.pages[page - 1];
          if (!geometry) return;
          const rotation = leaf?.rotation ?? actions.getReaderState().preferences.rotation;
          const band = { x: .08, y: Math.min(.98, Math.max(0, y - .01)), width: .84, height: .02 };
          const rect = denormalizeRect(band, -(geometry.rotation + rotation));
          actions.goToPage(page, rect, true, false, windowId, false, y);
        },
      };
    });
  }, [actions, history, documentId]);
  return null;
}

const empty: readonly Placeholder[] = [];

/** Keep the snapshot stable for pages without slips, even on a thousand-page document. */
export function PlaceholderSlips(props: Props) {
  const { documentId, pageNumber } = props;
  const items = useSyncExternalStore(placeholdersView.subscribe, () => {
    const list = placeholdersView.list(documentId);
    return list.some(p => p.page === pageNumber) ? list : empty;
  });
  const binding = pageNumber === 1 ? <PaneBinding documentId={documentId} /> : null;
  const [previous, setPrevious] = useState(items);
  // Keep removed IDs for the exit fade, including when the same slot is immediately reused.
  useLayoutEffect(() => {
    if (items === previous) return;
    const leaving = previous.filter(p => p.page === pageNumber && !items.some(item => item.id === p.id));
    if (!leaving.length) { setPrevious(items); return; }
    const timer = setTimeout(() => setPrevious(items), exitDuration(2));
    return () => clearTimeout(timer);
  }, [items, previous, pageNumber]);
  if (!items.length && !previous.length) return binding;
  return <>{binding}{[...items, ...previous.filter(p => !items.some(item => item.id === p.id))].map(item => item.page === pageNumber &&
    <Slip key={item.id} {...props} item={item} leaving={!items.includes(item)} />)}</>;
}

function Slip({ documentId, side, item, leaving }: Props & { item: Placeholder; leaving: boolean }) {
  const { locale, t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const actions = useOptionalReaderActions();
  useLayoutEffect(() => {
    const slot = ref.current?.parentElement;
    if (!slot || slot.dataset.spreadSide || !actions?.getWindowProgress) return;
    const id = slot.closest<HTMLElement>('.reader-scroll')?.dataset.windowId;
    const { tab } = resolveNavigationWindow(actions.getReaderState(), id);
    const opened = tab?.runtime ?? actions.getOpenedDocument();
    let disposed = false;
    opened?.pdfDoc.getViewerPreferences?.().then(prefs => {
      if (!disposed && prefs?.get('Direction') === 'R2L') slot.dataset.slipsRtl = 'true';
    }).catch(() => {});
    return () => { disposed = true; };
  }, [actions, side]);
  const context = () => ({ documentId, paneId: ref.current?.closest<HTMLElement>('.reader-scroll')?.dataset.windowId, locale });
  // Margin notes are lazy siblings. Measure their outer edge only for pages that carry a slip.
  useLayoutEffect(() => {
    const slip = ref.current!;
    const slot = slip.parentElement!;
    const update = () => {
      const region = slot.querySelector<HTMLElement>(`.margin-region[data-side="${side}"]`);
      slip.style.setProperty('--slip-gutter', `${region ? region.offsetWidth + 16 : 0}px`);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(slot, { childList: true });
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    resize?.observe(slot.parentElement ?? slot);
    return () => { observer.disconnect(); resize?.disconnect(); };
  }, [side]);
  const label = t('placeholder.tip', { n: item.slot, page: item.page });
  return <div ref={ref} className="placeholder-slip" data-side={side} data-near-top={item.y < .1 || undefined}
    data-state={leaving ? 'leaving' : 'entering'}
    inert={leaving} style={{ top: `clamp(0px, calc(${item.y * 100}% - 16px), 100% - 32px)` }}>
    <button type="button" className="slip-jump" aria-label={label} data-tip={label} data-tip-placement={side}
      data-tip-keys="' + M" data-tip-detail={t('placeholder.liftShort')} aria-keyshortcuts="' Shift+'"
      onClick={() => void goToPlaceholder.run(item.slot, context())}>{item.slot}</button>
    <button type="button" className="slip-lift hit" aria-label={`${t('placeholder.lift')} ${item.slot}`} aria-keyshortcuts="M"
      data-tip={t('placeholder.lift')} data-tip-keys="M" onClick={() => void liftPlaceholder.run(item.slot, context())}>
      <X size={12} aria-hidden="true" />
    </button>
  </div>;
}
