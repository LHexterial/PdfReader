import { memo, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import leavesUnfurl from '../ornaments/art/leaves-unfurl.svg?raw';
import vineGrow from '../ornaments/art/vine-grow.svg?raw';
import sealPress from '../ornaments/art/seal-press.svg?raw';
import { FINISH_MIN_PAGES } from '../../core/reading/session';
import { useSessionSeal } from '../reading/sessionSeal';
import { useReducedMotion } from '../../utils/motion';
import { Ornament } from '../ornaments/Ornament';
import { useI18n } from '../../i18n';
import '../ornaments/ornaments.css';

/**
 * O6 · a colophon under the last page, the way a printed book ends. It sits after the page stack, outside the
 * page geometry, so page offsets, progress and the canvases never change. The ornament unfolds the first time the end
 * comes into view; a remounted viewer (another document, or the same one reopened) plays it again.
 *
 * It watches nothing until the viewer reports the last page visible (`near`); only then does a passive scroll check
 * run, and it stops as soon as the colophon is in view.
 */
export const EndColophon = memo(function EndColophon({ pages, near, root, documentId, finishedBefore = false }: {
  pages: number;
  documentId?: string;
  finishedBefore?: boolean;
  near: boolean;
  root: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const node = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [markState, setMarkState] = useState<'drawing' | 'complete' | 'still'>('drawing');
  const reduced = useReducedMotion();
  const long = pages >= 50;
  const still = reduced || markState === 'still';
  const showSeal = pages >= FINISH_MIN_PAGES && seen && (finishedBefore || still || markState === 'complete');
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
  useEffect(() => {
    if (!seen) return;
    // Once reduced motion finishes this ending, turning motion back on must not replay it.
    if (reduced) {
      setMarkState('still');
      return;
    }
    if (pages < FINISH_MIN_PAGES || showSeal) return;
    // Both drawings finish on their last SVG child. Earlier strokes also emit animationend.
    const lastStroke = node.current?.querySelector('.end-colophon-mark svg')?.lastElementChild;
    const finish = () => setMarkState('complete');
    lastStroke?.addEventListener('animationend', finish, { once: true });
    return () => lastStroke?.removeEventListener('animationend', finish);
  }, [seen, pages, reduced, showSeal]);
  // One seal per view (§4.5): while the session card shows this document's seal, the ending keeps only its text.
  const cardSeal = useSessionSeal() === documentId && documentId !== undefined;
  return <div className="end-colophon" ref={node}>
    <span className="end-colophon-mark" data-long={long || undefined}>
      {seen && <Ornament svg={long ? vineGrow : leavesUnfurl} name={long ? 'vine-grow' : 'leaves-unfurl'} still={still} />}
    </span>
    <span className="end-colophon-line">
      {t(pages === 1 ? 'viewer.endOfDocumentOne' : 'viewer.endOfDocument', { count: pages })}
      {showSeal && <>
        <Ornament svg={sealPress} name="seal-press" className="end-colophon-seal" data-yield={cardSeal || undefined} still={finishedBefore || still} />
        <span className="visually-hidden"> · {t('welcome.finished')}</span>
      </>}
    </span>
  </div>;
});
