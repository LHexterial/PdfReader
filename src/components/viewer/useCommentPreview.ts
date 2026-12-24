import { useEffect, useEffectEvent } from 'react';
import type { RefObject } from 'react';
import { useI18n } from '../../i18n';
import { pointAtNote } from '../../store/noteLink';
import { getPass } from '../../store/passView';
import { tooltipHost } from '../layout/tooltipHost';

export interface PreviewHit { id: string; comment: string; line: DOMRect; open(): void }

/** Whether the reader is only reading: a focused control keeps its own Enter. */
function readerHasFocus() {
  const { activeElement } = document;
  return !activeElement || activeElement === document.body || activeElement.matches('.reader-scroll');
}

/**
 * Phase 28 W1 extra · resting on a highlight that has a comment shows the comment's first lines, and Enter opens it.
 * Phase 30 Wave B · the same test tells which note is pointed at, while something beside the page shows notes (`link`).
 * One hit test per frame, and no listener at all on a page with no use for either.
 */
export function useCommentPreview(
  layer: RefObject<HTMLElement | null>, { preview, link }: { preview: boolean; link: boolean }, blocked: string,
  hitTest: (page: HTMLElement, x: number, y: number) => PreviewHit | undefined,
) {
  const { t } = useI18n();
  const hitAt = useEffectEvent(hitTest);
  const show = useEffectEvent(({ comment, line }: PreviewHit) => {
    tooltipHost.show(line, {
      label: t('tip.openNote'), keys: 'Enter', preview: comment.trim().replace(/\n\s*\n/g, '\n'),
      previewMore: (count) => t('tip.moreLines', { count }),
    });
  });

  useEffect(() => {
    const page = layer.current?.closest<HTMLElement>('.pdf-page');
    if (!(preview || link) || !page) return;
    let frame = 0;
    let last: PointerEvent | undefined;
    let current: PreviewHit | undefined;
    const hide = () => {
      if (current) tooltipHost.hide();
      current = undefined;
    };
    const point = (id?: string) => { if (link) pointAtNote('page', id); };
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      hide();
      point();
    };
    const test = () => {
      frame = 0;
      const { target, clientX, clientY } = last!;
      if (window.getSelection()?.isCollapsed === false || getPass()) {
        clear();
        return;
      }
      if (target instanceof Element && target.closest(blocked)) {
        hide();
        point(target.closest<HTMLElement>('.annotation-marker')?.dataset.noteId);
        return;
      }
      const hit = hitAt(page, clientX, clientY);
      point(hit?.id);
      if (!preview || hit?.id === current?.id) return;
      hide();
      if (!hit?.comment.trim()) return;
      current = hit;
      show(hit);
    };
    const move = (event: PointerEvent) => {
      if (event.buttons || event.pointerType === 'touch') { clear(); return; }
      last = event;
      frame ||= requestAnimationFrame(test);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !current || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (!readerHasFocus() || !document.querySelector('#tooltip-host:not([data-state="leaving"])')) return;
      event.preventDefault();
      event.stopPropagation();
      const { open } = current;
      clear();
      open();
    };
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerleave', clear);
    page.addEventListener('pointerdown', clear);
    window.addEventListener('keydown', key, true);
    return () => {
      clear();
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerleave', clear);
      page.removeEventListener('pointerdown', clear);
      window.removeEventListener('keydown', key, true);
    };
  }, [layer, preview, link, blocked]);
}
