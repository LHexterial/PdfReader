import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { X } from 'lucide-react';
import { PlayPauseMorph } from '../icons/morph';
import { useI18n } from '../../i18n';
import { useOptionalReaderSelector } from '../../store/useReaderStore';
import {
  AUTO_SCROLL_SPEED, setAutoScrollSpeed, stopAutoScroll, toggleAutoScrollPlaying, useAutoScrollState,
} from '../viewer/autoScrollState';
import './reading.css';

/** After this long without interaction the capsule shrinks to a dot. */
export const AUTO_SCROLL_COLLAPSE_MS = 3000;
/** A rough on-screen line height at 100% zoom, for the "lines per minute" readout. */
const LINE_HEIGHT_PX = 18;

export function linesPerMinute(speed: number, scale: number) {
  return Math.max(1, Math.round(speed * 60 / (LINE_HEIGHT_PX * Math.max(0.25, scale))));
}

/** The floating play / pause capsule with a speed slider. Loaded on demand. */
export function AutoScrollControl({ scale, activeWindowId }: { scale?: number; activeWindowId?: string | null }) {
  const { t } = useI18n();
  const effectiveScale = useOptionalReaderSelector((state) => state?.state.effectiveScale) ?? 1;
  const { playing, speed } = useAutoScrollState();
  const [expanded, setExpanded] = useState(true);
  const timer = useRef<number | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const wake = () => {
    setExpanded(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!root.current?.contains(document.activeElement)) setExpanded(false);
    }, AUTO_SCROLL_COLLAPSE_MS);
  };
  useEffect(() => {
    wake();
    return () => window.clearTimeout(timer.current);
  }, [playing]);
  const [paneRight, setPaneRight] = useState<number>();
  // Sit in the corner of the active reading pane, not over an open inspector.
  useLayoutEffect(() => {
    const measure = () => {
      const pane = document.querySelector('.reader-scroll[data-active-window]') ?? document.querySelector('.reader-scroll');
      const rect = pane?.getBoundingClientRect();
      setPaneRight(rect && rect.width > 0 ? Math.max(0, Math.round(window.innerWidth - rect.right)) : undefined);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    document.querySelectorAll('.reader-scroll').forEach((pane) => observer?.observe(pane));
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeWindowId]);
  const lines = linesPerMinute(speed, scale ?? effectiveScale);

  return <div ref={root} className="auto-scroll-control" role="group" aria-label={t('autoScroll.controls')}
    data-expanded={expanded || undefined} data-playing={playing || undefined}
    style={paneRight === undefined ? undefined : { '--auto-scroll-pane-right': `${paneRight}px` } as CSSProperties}
    onPointerEnter={wake} onPointerDown={wake} onFocus={wake}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) wake();
    }}>
    {expanded ? <>
      <button type="button" className="auto-scroll-play" aria-keyshortcuts="Space"
        aria-label={t(playing ? 'autoScroll.pause' : 'autoScroll.play')} data-tip={t(playing ? 'autoScroll.pause' : 'autoScroll.play')}
        onClick={() => toggleAutoScrollPlaying()}>
        <PlayPauseMorph playing={playing} />
      </button>
      <label className="auto-scroll-speed">
        <span className="visually-hidden">{t('autoScroll.speed')}</span>
        <input type="range" min={AUTO_SCROLL_SPEED.min} max={AUTO_SCROLL_SPEED.max} step={5} value={speed}
          aria-valuetext={t('autoScroll.linesPerMinute', { lines })}
          onChange={(event) => setAutoScrollSpeed(Number(event.currentTarget.value))} />
        <output>{t('autoScroll.linesPerMinute', { lines })}</output>
      </label>
      <button type="button" className="auto-scroll-stop" aria-keyshortcuts="Escape" aria-label={t('autoScroll.stop')}
        data-tip={t('autoScroll.stop')} onClick={stopAutoScroll}><X aria-hidden="true" /></button>
    </> : <button type="button" className="auto-scroll-dot" aria-label={t('autoScroll.expand')}
      onClick={() => {
        // Tapping the dot resumes a paused scroll, as the plan asks, and shows the controls.
        if (!playing) toggleAutoScrollPlaying();
        wake();
      }}>
      <PlayPauseMorph playing={playing} />
    </button>}
  </div>;
}
