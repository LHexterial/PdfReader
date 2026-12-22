import { useEffect, useState } from 'react';
import { loadPageText } from '../../core/pdf/pageText';
import { findTextReferences } from '../../core/pdf/referenceIndex';
import { sampleReadingLineAnchor } from '../../core/reading/anchor';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { setPinnedFollow, type PinnedPeek } from '../../store/usePeekStore';
import { useOptionalReaderSelector } from '../../store/useReaderStore';
import { getActiveReader } from '../../utils/readerDom';
import { READING_LINE_RATIO } from './geometry';
import { isPaneScrolling, isPaneJumping, isPaneZooming, subscribeScrollActivity } from './scrollActivity';
import '../layout/figures.css';

// Both consumers sample only the mounted pages, once on activation and once per idle transition.
export function watchReadingLine(id: string, read: (page: number, y: number, signal: AbortSignal) => void) {
  let pending: AbortController | undefined;
  function check() {
    if (isPaneScrolling(id) || isPaneJumping(id) || isPaneZooming(id)) {
      pending?.abort();
      pending = undefined;
      return;
    }
    if (pending) return;
    const pane = getActiveReader();
    if (!pane || (pane.dataset.windowId && pane.dataset.windowId !== id)) return;
    const box = pane.getBoundingClientRect();
    const pages = Array.from(pane.querySelectorAll<HTMLElement>('.pdf-page[data-page-number]'),
      node => [Number(node.dataset.pageNumber), node.getBoundingClientRect()] as const);
    // Bounds here are viewport-relative, so the origin is the pane's viewport corner.
    const anchor = sampleReadingLineAnchor(pages, {
      scrollTop: box.top, scrollLeft: box.left, clientHeight: pane.clientHeight, clientWidth: pane.clientWidth,
    }, READING_LINE_RATIO, 0);
    if (!anchor) return;
    pending = new AbortController();
    read(anchor.page, anchor.y, pending.signal);
  }
  // Wait for the first layout after mounting the grid. Subsequent idle events run directly.
  const initial = typeof requestIdleCallback === 'function' ? requestIdleCallback(check, { timeout: 150 }) : undefined;
  if (initial === undefined) check();
  const unsubscribe = subscribeScrollActivity(check);
  return () => {
    if (initial !== undefined) cancelIdleCallback(initial);
    unsubscribe();
    pending?.abort();
  };
}

export default function FollowTick({ opened, pinned }: { opened: OpenDocument; pinned: PinnedPeek }) {
  const { t } = useI18n();
  const active = useOptionalReaderSelector(reader => reader?.state.activeWindowId);
  const label = pinned.subject.kind === 'internal' ? pinned.subject.label : undefined;
  const key = label && findTextReferences(label).flatMap(match => match.keys)
    .find(value => /^(figure|table|algorithm):/.test(value));
  const follow = pinned.follow !== false;
  const [mentioned, setMentioned] = useState(false);
  const { pdfDoc, instance } = opened;
  useEffect(() => {
    setMentioned(false);
    if (!key || !follow || (active && active !== pinned.windowId)) return;
    return watchReadingLine(pinned.windowId, (page, y, signal) => {
      void loadPageText(pdfDoc, instance, page, signal).then(model => {
        if (signal.aborted) return;
        // More than one column may intersect the reading line.
        setMentioned(model.paragraphs.some(({ text, rect }) => rect.y <= y && y <= rect.y + rect.height
          && findTextReferences(text).some(match => match.keys.includes(key))));
      }).catch(() => { if (!signal.aborted) setMentioned(false); });
    });
  }, [key, follow, active, pinned.windowId, pdfDoc, instance]);
  if (!key || !label) return null;
  return <>
    <button type="button" className="peek-action figure-follow" aria-pressed={follow}
      data-tip={t('figures.followHint')} onClick={() => setPinnedFollow(pinned.id, !follow)}>{t('figures.follow')}</button>
    <span className="figure-tick" aria-hidden="true" data-visible={mentioned && follow} />
    <span className="visually-hidden" aria-live="polite">{mentioned && follow && t('figures.mentioned', { label })}</span>
  </>;
}
