/**
 * Phase 20 · W2: the reading lamp glides again, using transforms only (style guide §11 rule 1).
 *
 * The shade is twelve flat pieces in one group: four slabs around the lit box, and a nine-slice feather (four
 * corners that only translate, four edges that stretch along their length only). Flat colour scales without loss
 * and the feather's 24px profile never stretches, so the soft edge stays crisp mid-move. The group's opacity is
 * the shade, so the pieces themselves are opaque and overlapping edges never darken.
 */
import type { LampBox } from './lampTarget';

/** Width of the soft edge around the lit box, in CSS pixels. */
export const LAMP_FEATHER = 24;

export type LampPiece =
  | 'top' | 'bottom' | 'left' | 'right'
  | 'edge-top' | 'edge-bottom' | 'edge-left' | 'edge-right'
  | 'corner-tl' | 'corner-tr' | 'corner-bl' | 'corner-br';

export const LAMP_PIECES: readonly LampPiece[] = [
  'top', 'bottom', 'left', 'right',
  'edge-top', 'edge-bottom', 'edge-left', 'edge-right',
  'corner-tl', 'corner-tr', 'corner-bl', 'corner-br',
];

/**
 * The transform for every piece when the lit box is `box`. Coordinates are rounded to whole pixels so adjacent
 * pieces always meet on a pixel edge and never show an anti-aliased seam. A `band` (scanned pages) has no side
 * gap: the slabs meet the box and the side feather falls inside it, as before.
 */
export function lampTransforms(box: LampBox, band: boolean): Record<LampPiece, string> {
  const F = LAMP_FEATHER;
  const l = Math.round(box.left);
  const t = Math.round(box.top);
  const w = Math.max(0, Math.round(box.width));
  const h = Math.max(0, Math.round(box.height));
  const L = band ? l : l - F;
  const R = band ? l + w : l + w + F;
  const T = t - F;
  const B = t + h + F;
  const tr = (x: number, y: number) => `translate(${x}px, ${y}px)`;
  return {
    top: tr(0, T),
    bottom: tr(0, B),
    left: `${tr(L, T)} scaleY(${B - T})`,
    right: `${tr(R, T)} scaleY(${B - T})`,
    'edge-top': `${tr(band ? L : L + F, T)} scaleX(${band ? R - L : w})`,
    'edge-bottom': `${tr(band ? L : L + F, B - F)} scaleX(${band ? R - L : w})`,
    'edge-left': band ? `${tr(L, T)} scaleY(${B - T})` : `${tr(L, T + F)} scaleY(${h})`,
    'edge-right': band ? `${tr(R - F, T)} scaleY(${B - T})` : `${tr(R - F, T + F)} scaleY(${h})`,
    'corner-tl': tr(L, T),
    'corner-tr': tr(R - F, T),
    'corner-bl': tr(L, B - F),
    'corner-br': tr(R - F, B - F),
  };
}

/** A CSS cubic-bezier as a function of progress, for motion that has to be driven frame by frame. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const coordinate = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  const slope = (t: number, a: number, b: number) => 3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t ** 2;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = coordinate(t, x1, x2) - x;
      if (Math.abs(error) < 1e-5) break;
      const d = slope(t, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - error / d));
    }
    return coordinate(t, y1, y2);
  };
}

/** motion.css `--ease-enter`, mirrored in motionTokens.ts. */
export const easeEnter = cubicBezier(0.05, 0.7, 0.1, 1);

export function mixBox(from: LampBox, to: LampBox, progress: number): LampBox {
  const mix = (a: number, b: number) => a + (b - a) * progress;
  return {
    left: mix(from.left, to.left), top: mix(from.top, to.top),
    width: mix(from.width, to.width), height: mix(from.height, to.height),
  };
}
