import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPageLayout, peekPageLayout } from '../../core/pdf/paragraphCache';
import { useI18n } from '../../i18n';
import { setRulerRatio, useAmbienceRuntime } from '../../store/ambienceRuntime';
import type { RulerPreferences } from '../../types';
import { READING_LINE_RATIO } from './geometry';
import { LAMP_SETTLE_MS, rulerHeight } from './lampTarget';
import { locatePage } from './ReadingLampLayer';
import type { PageLocator } from './ReadingLampLayer';

/**
 * A translucent band that keeps the eye on one line of dense multi-column text. With a mouse it follows the
 * pointer (transform only, one write per animation frame); on touch it stays where the reader drags its handle.
 * It sits in a zero-height sticky anchor, so it never shifts layout or scrolls away.
 */
export const ReadingRuler = memo(function ReadingRuler({
  root, locator, doc, docInstance, scale, rotation, ruler, touch, withLamp, layoutKey,
}: {
  root: RefObject<HTMLElement | null>;
  locator: PageLocator;
  doc: PDFDocumentProxy;
  docInstance: number;
  scale: number;
  rotation: number;
  ruler: RulerPreferences;
  touch: boolean;
  withLamp: boolean;
  layoutKey: string;
}) {
  const { t } = useI18n();
  const band = useRef<HTMLDivElement>(null);
  const { rulerRatio } = useAmbienceRuntime();
  const pointerY = useRef<number | undefined>(undefined);
  const [linePitch, setLinePitch] = useState<number>();
  const height = rulerHeight(linePitch, ruler.lines, scale);

  const centerOffset = () => {
    const node = root.current;
    if (!node) return 0;
    if (touch) return node.clientHeight * rulerRatio;
    return pointerY.current ?? node.clientHeight * READING_LINE_RATIO;
  };

  const place = useEffectEvent(() => {
    band.current?.style.setProperty('transform', `translateY(${Math.round(centerOffset() - height / 2)}px)`);
  });

  const measure = useEffectEvent(() => {
    const node = root.current;
    if (!node) return;
    const offset = centerOffset();
    const located = locatePage(locator, offset, {});
    if (!located) return;
    const sideways = (rotation % 180 + 180) % 180 !== 0;
    const layout = peekPageLayout(doc, docInstance, located.page);
    if (!layout) {
      void loadPageLayout(doc, docInstance, located.page, { idle: true }).then(() => measure()).catch(() => undefined);
      return;
    }
    // Pitch is measured on the unrotated page; sideways pages fall back to the em estimate.
    setLinePitch(layout.lineHeight && !sideways ? layout.lineHeight * located.rect.height : undefined);
  });

  useLayoutEffect(() => place());

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let frame: number | undefined;
    let settle: number | undefined;
    const settleMeasure = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(measure, LAMP_SETTLE_MS);
    };
    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      pointerY.current = event.clientY - node!.getBoundingClientRect().top;
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        place();
      });
      settleMeasure();
    }
    measure();
    node.addEventListener('scroll', settleMeasure, { passive: true });
    if (!touch) node.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      node.removeEventListener('scroll', settleMeasure);
      node.removeEventListener('pointermove', onPointerMove);
    };
  }, [root, touch, layoutKey, docInstance]);

  const drag = useRef<number | undefined>(undefined);
  function onHandleDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    drag.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function onHandleMove(event: ReactPointerEvent<HTMLDivElement>) {
    const node = root.current;
    if (drag.current !== event.pointerId || !node?.clientHeight) return;
    setRulerRatio((event.clientY - node.getBoundingClientRect().top) / node.clientHeight);
  }
  function onHandleUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current !== event.pointerId) return;
    drag.current = undefined;
    measure();
  }
  function onHandleKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowUp' ? -0.02 : event.key === 'ArrowDown' ? 0.02 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    setRulerRatio(rulerRatio + step);
  }

  return <div className="reading-ruler-anchor">
    <div className="reading-ruler" ref={band} data-tint={ruler.tint} data-with-lamp={withLamp || undefined}
      data-touch={touch || undefined} data-lines={ruler.lines} style={{ height }} aria-hidden={!touch || undefined}>
      {touch && <div className="reading-ruler-handle" role="slider" tabIndex={0} aria-label={t('ambience.ruler.handle')}
        aria-orientation="vertical" aria-valuemin={8} aria-valuemax={92} aria-valuenow={Math.round(rulerRatio * 100)}
        onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp}
        onKeyDown={onHandleKey} />}
    </div>
  </div>;
});
