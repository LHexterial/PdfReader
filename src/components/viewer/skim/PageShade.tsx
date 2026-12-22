import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { MaskHole } from '../../../core/phase28Contracts';
import { denormalizeRect } from '../../../core/pdf/zoom';
import { resolveAmbience } from '../../../store/readerState';
import { useReaderSelector } from '../../../store/useReaderStore';
import type { NormalizedRect } from '../../../types';
import { prefersReducedMotion } from '../../../utils/motion';
import { DURATION, EASING } from '../../../utils/motionTokens';
import './skim.css';

export interface ShadeSize { width: number; height: number }

/** A page rectangle in the shade's pixels, `pad` larger on each side. */
export function shadeBox(rect: NormalizedRect, rotation: number, size: ShadeSize, pad: number) {
  const shown = denormalizeRect(rect, rotation);
  return {
    x: shown.x * size.width - pad, y: shown.y * size.height - pad,
    width: shown.width * size.width + 2 * pad, height: shown.height * size.height + 2 * pad,
  };
}

/**
 * Phase 28 R15 · the shade over one page, open at its holes: skim's blocks or the reader's own marks. Nothing is
 * drawn until there are holes to draw. `openings` are shapes that open it further, and `children` draws over it.
 */
export function PageShade({ holes: lit, rotation, openings, children }: {
  holes: readonly MaskHole[] | null | undefined;
  rotation: number;
  openings?(size: ShadeSize): ReactNode;
  children?(size: ShadeSize): ReactNode;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const id = useId();
  const dim = useReaderSelector(store => resolveAmbience(store.state.preferences).lamp.dim);
  const [size, setSize] = useState<ShadeSize>();

  // The mask is drawn in the slot's pixels, so padding, corners and feather keep their size at every zoom.
  useLayoutEffect(() => {
    const slot = svg.current?.parentElement;
    if (!slot) return;
    const read = () => {
      const width = slot.clientWidth;
      const height = slot.clientHeight;
      setSize(old => old && old.width === width && old.height === height ? old : { width, height });
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(slot);
    return () => observer.disconnect();
  }, []);

  // Leaving fades the shade out (--dur-3) on a detached copy, so the layer itself can unmount at once.
  useLayoutEffect(() => {
    const node = svg.current;
    return () => {
      const slot = node?.parentElement;
      if (!node || !slot?.isConnected || prefersReducedMotion() || typeof node.animate !== 'function') return;
      const ghost = node.cloneNode(true) as SVGSVGElement;
      ghost.dataset.leaving = 'true';
      slot.append(ghost);
      const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: DURATION[3], easing: EASING.standard, fill: 'forwards' });
      void fade.finished.catch(() => undefined).finally(() => ghost.remove());
    };
  }, []);

  const holes = useMemo(() => lit && size ? lit.flatMap(hole => hole.rects.map(rect => shadeBox(rect, rotation, size, 2))) : [],
    [lit, size, rotation]);

  const ready = Boolean(lit && size && size.width > 0);
  const mask = `${id}-mask`;
  const blur = `${id}-blur`;
  return <svg ref={svg} className="skim-layer" aria-hidden="true" focusable="false"
    viewBox={ready && size ? `0 0 ${size.width} ${size.height}` : undefined}>
    {ready && size && <>
      <defs>
        <filter id={blur} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={size.width} height={size.height}>
          <rect width={size.width} height={size.height} fill="white" />
          <g filter={`url(#${blur})`}>
            {holes.map((hole, i) => <rect key={i} x={hole.x.toFixed(1)} y={hole.y.toFixed(1)}
              width={hole.width.toFixed(1)} height={hole.height.toFixed(1)} rx="3" fill="black" />)}
            {openings && <g fill="black">{openings(size)}</g>}
          </g>
        </mask>
      </defs>
      <rect className="skim-shade" width={size.width} height={size.height} mask={`url(#${mask})`} opacity={dim} />
      {children?.(size)}
    </>}
  </svg>;
}
