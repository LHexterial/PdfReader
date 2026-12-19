import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SkimBlock } from '../../core/pdf/skimPlan';
import { denormalizeRect, normalizeRotation } from '../../core/pdf/zoom';
import type { OpenDocument } from '../../store/readerState';
import { resolveAmbience } from '../../store/readerState';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { prefersReducedMotion } from '../../utils/motion';
import { DURATION, EASING } from '../../utils/motionTokens';
import { loadSkimPlan, refreshWithFigures } from './skim/plans';
import type { SkimSource } from './skim/plans';
import { markNoText } from './skim/session';
import { useSkimKeys } from './skim/useSkimKeys';
import './skim/skim.css';

type Props = { opened: OpenDocument; pageNumber: number; rotation: number; paneId: string; active: boolean };

const sources = new WeakMap<OpenDocument, SkimSource>();
function sourceOf(opened: OpenDocument): SkimSource {
  let source = sources.get(opened);
  if (!source) sources.set(opened, source = {
    pdfDoc: opened.pdfDoc, instance: opened.instance, outline: opened.outline, pageCount: opened.pages.length,
  });
  return source;
}

/**
 * Phase 24 W4 · skim's shade for one page: everything but the lit blocks (R37). A sibling of the page, never a
 * child, so the canvas never redraws. Every page's layer shares the pane's key and click controller (R34, R38).
 */
export default function SkimLayer({ opened, pageNumber, rotation, paneId, active }: Props) {
  const source = sourceOf(opened);
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const { goToPage } = useReaderActions();
  // The view rotation is the page's displayed rotation without its own.
  const view = rotation - (opened.pages[pageNumber - 1]?.rotation ?? 0);
  useSkimKeys(paneId, {
    source, goToPage,
    rotationOf: page => normalizeRotation((opened.pages[page - 1]?.rotation ?? 0) + view),
    popoverOpen: () => Boolean(annotations.getSnapshot().activePopover || translations?.getSnapshot().popoverOpen),
  });
  return active ? <PageShade source={source} pageNumber={pageNumber} rotation={rotation} /> : null;
}

function PageShade({ source, pageNumber, rotation }: { source: SkimSource; pageNumber: number; rotation: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const id = useId();
  const dim = useReaderSelector(store => resolveAmbience(store.state.preferences).lamp.dim);
  const [plan, setPlan] = useState<readonly SkimBlock[] | null>();
  const [size, setSize] = useState<{ width: number; height: number }>();

  useEffect(() => {
    let live = true;
    void (async () => {
      const first = await loadSkimPlan(source, pageNumber);
      if (!live) return;
      setPlan(first);
      if (!first) {
        markNoText();
        return;
      }
      // Figures join the holes once their drawings arrive at idle. Nothing moves: only the mask changes.
      if (await refreshWithFigures(source, pageNumber) && live) {
        const next = await loadSkimPlan(source, pageNumber);
        if (live) setPlan(next);
      }
    })();
    return () => { live = false; };
  }, [source, pageNumber]);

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

  const holes = useMemo(() => {
    if (!plan || !size) return [];
    return plan.flatMap(block => block.rects.map(rect => {
      const shown = denormalizeRect(rect, rotation);
      return {
        x: shown.x * size.width - 2, y: shown.y * size.height - 2,
        width: shown.width * size.width + 4, height: shown.height * size.height + 4,
      };
    }));
  }, [plan, size, rotation]);

  const ready = Boolean(plan && size && size.width > 0);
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
          </g>
        </mask>
      </defs>
      <rect className="skim-shade" width={size.width} height={size.height} mask={`url(#${mask})`} opacity={dim} />
    </>}
  </svg>;
}
