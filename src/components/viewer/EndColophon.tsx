import { memo, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import leavesUnfurl from '../ornaments/art/leaves-unfurl.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { useI18n } from '../../i18n';
import '../ornaments/ornaments.css';

/**
 * O6 · a leaf colophon under the last page, the way a printed book ends. It sits after the page stack, outside the
 * page geometry, so page offsets, progress and the canvases never change. The leaves unfurl the first time the end
 * comes into view; a remounted viewer (another document, or the same one reopened) plays it again.
 *
 * It watches nothing until the viewer reports the last page visible (`near`); only then does a passive scroll check
 * run, and it stops as soon as the colophon is in view.
 */
export const EndColophon = memo(function EndColophon({ pages, near, root }: {
  pages: number;
  near: boolean;
  root: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const node = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const scroller = root.current;
    if (seen || !near || !scroller) return;
    const check = () => {
      const box = node.current?.getBoundingClientRect();
      if (box && box.height && box.top + box.height * .6 <= scroller.getBoundingClientRect().bottom) setSeen(true);
    };
    check();
    scroller.addEventListener('scroll', check, { passive: true });
    return () => scroller.removeEventListener('scroll', check);
  }, [seen, near, root]);
  return <div className="end-colophon" ref={node}>
    <span className="end-colophon-mark">{seen && <Ornament svg={leavesUnfurl} name="leaves-unfurl" />}</span>
    <span>{t(pages === 1 ? 'viewer.endOfDocumentOne' : 'viewer.endOfDocument', { count: pages })}</span>
  </div>;
});
