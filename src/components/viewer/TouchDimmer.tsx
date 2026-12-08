import { useEffect, useRef, useState } from 'react';
import { SunDim } from 'lucide-react';
import { useI18n } from '../../i18n';

/** The swipe must start this far inside the right edge, clear of the system back gesture and the marks rail. */
export const DIMMER_EDGE = { min: 28, max: 64 } as const;
/** The swipe direction is decided within this long. */
export const DIMMER_DECIDE_MS = 120;
export const DIMMER_MAX_ALPHA = 0.6;
const DECIDE_DISTANCE = 6;
const HUD_FADE_MS = 800;
const storageKey = 'lexipdf-touch-dim';

/** Whether a touch at `x` starts in the dimming strip along the right edge. */
export function isDimmerStart(x: number, viewportWidth: number) {
  const fromRight = viewportWidth - x;
  return fromRight >= DIMMER_EDGE.min && fromRight <= DIMMER_EDGE.max;
}

/** Down darkens, up brightens; a swipe over half the screen covers the whole range. */
export function dimmerAlpha(startAlpha: number, dy: number, viewportHeight: number) {
  const next = startAlpha + dy / Math.max(1, viewportHeight * 0.5) * DIMMER_MAX_ALPHA;
  return Math.round(Math.min(DIMMER_MAX_ALPHA, Math.max(0, next)) * 1000) / 1000;
}

export function readDimmerAlpha() {
  try {
    const stored = Number(window.localStorage.getItem(storageKey));
    return Number.isFinite(stored) ? Math.min(DIMMER_MAX_ALPHA, Math.max(0, stored)) : 0;
  } catch {
    return 0;
  }
}

function writeDimmerAlpha(alpha: number) {
  try {
    if (alpha > 0) window.localStorage.setItem(storageKey, String(alpha));
    else window.localStorage.removeItem(storageKey);
  } catch { /* Kept for this session only. */ }
}

/**
 * An in-app black veil over the reading area, adjusted by a vertical swipe along the right edge. The level is
 * device-local (never synced) and restored on the next launch. The gesture only listens while `enabled`; the veil
 * stays while the reader is open.
 */
export function TouchDimmer({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  const [alpha, setAlpha] = useState(readDimmerAlpha);
  const [hud, setHud] = useState(false);
  const alphaRef = useRef(alpha);
  alphaRef.current = alpha;

  useEffect(() => {
    if (!enabled) return;
    let gesture: { x: number; y: number; time: number; start: number; claimed: boolean } | undefined;
    let fade: number | undefined;
    const release = () => { gesture = undefined; };
    const start = (event: TouchEvent) => {
      gesture = undefined;
      if (event.touches.length !== 1 || !(event.target instanceof Element) || !event.target.closest('.reader-scroll')) return;
      const touch = event.touches[0];
      if (!isDimmerStart(touch.clientX, window.innerWidth)) return;
      gesture = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, start: alphaRef.current, claimed: false };
    };
    const move = (event: TouchEvent) => {
      if (!gesture) return;
      if (event.touches.length !== 1) {
        release();
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.claimed) {
        if (event.timeStamp - gesture.time > DIMMER_DECIDE_MS) {
          release();
          return;
        }
        if (Math.hypot(dx, dy) < DECIDE_DISTANCE) return;
        if (Math.abs(dy) <= 2 * Math.abs(dx)) {
          release();
          return;
        }
        gesture.claimed = true;
        window.clearTimeout(fade);
        setHud(true);
      }
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      setAlpha(dimmerAlpha(gesture.start, dy, window.innerHeight));
    };
    const end = (event: TouchEvent) => {
      if (gesture?.claimed) {
        if (event.type === 'touchend') {
          event.stopPropagation();
          if (event.cancelable) event.preventDefault();
        }
        writeDimmerAlpha(alphaRef.current);
        window.clearTimeout(fade);
        fade = window.setTimeout(() => setHud(false), HUD_FADE_MS);
      }
      release();
    };
    document.addEventListener('touchstart', start, { capture: true, passive: true });
    document.addEventListener('touchmove', move, { capture: true, passive: false });
    document.addEventListener('touchend', end, { capture: true, passive: false });
    document.addEventListener('touchcancel', end, true);
    return () => {
      window.clearTimeout(fade);
      document.removeEventListener('touchstart', start, true);
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('touchend', end, true);
      document.removeEventListener('touchcancel', end, true);
    };
  }, [enabled]);

  const percent = Math.round((1 - alpha) * 100);
  return <>
    {alpha > 0 && <div className="touch-dimmer" aria-hidden="true" style={{ opacity: alpha }} />}
    <div className="touch-dimmer-hud" data-visible={hud || undefined} role="status" aria-live="polite">
      {hud && <><SunDim aria-hidden="true" />{t('touch.brightness', { percent })}</>}
    </div>
  </>;
}
