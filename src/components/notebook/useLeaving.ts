import { useLayoutEffect, type RefObject } from 'react';
import { dock } from '../../core/notebook/layout';
import { book } from '../../core/notebook/storage';
import { EASING, exitDuration, motionDuration } from '../../utils/motionTokens';

/**
 * A dock the reader closes leaves by the edge it came from, over a page that already has its new place. Changing tabs,
 * papers or panes takes it away without a word.
 */
export function useLeaving(root: RefObject<HTMLElement | null>, documentId?: string) {
  useLayoutEffect(() => {
    const node = root.current!;
    const container = node.parentElement!;
    // Opened again before it was gone.
    for (const old of container.querySelectorAll(':scope > .notebook[data-leaving]')) old.remove();
    return () => {
      const { sheets, direction } = dock.getSnapshot();
      const open = book.getSnapshot().pageId || (documentId ? sheets?.includes(documentId) : sheets?.length);
      if (open || !node.animate || !motionDuration(3) || !container.isConnected) return;
      const from = node.getBoundingClientRect();
      const frame = container.getBoundingClientRect();
      const body = node.querySelector('.nb-body');
      const top = body?.scrollTop ?? 0;
      const row = top ? [...body!.querySelectorAll<HTMLElement>('[data-block]')].find(el => el.getBoundingClientRect().bottom > from.top) : undefined;
      const offset = row?.getBoundingClientRect().top;
      // React takes the pane out in this commit. What is left of it plays the exit, dead to the reader and to queries.
      queueMicrotask(() => {
        if (node.isConnected || !container.isConnected) return;
        node.dataset.leaving = '';
        node.inert = true;
        node.ariaHidden = 'true';
        for (const el of [node, ...node.querySelectorAll('[id]')]) el.removeAttribute('id');
        Object.assign(node.style, { position: 'absolute', gridArea: 'auto', inset: 'auto', margin: '0', transition: 'none',
          left: from.left - frame.left - container.clientLeft + 'px', top: from.top - frame.top - container.clientTop + 'px',
          width: from.width + 'px', height: from.height + 'px' });
        container.append(node);
        if (body) {
          body.scrollTop = top;
          if (row) body.scrollTop += row.getBoundingClientRect().top - offset!;
        }
        const away = documentId ? 24 : 16;
        const gone = () => node.remove();
        node.animate({ opacity: [1, 0], translate: ['none', direction === 'vertical' ? away + 'px 0' : '0 ' + away + 'px'] },
          { duration: exitDuration(3), easing: EASING.exit, fill: 'forwards' }).finished.then(gone, gone);
      });
    };
  }, [root, documentId]);
}
