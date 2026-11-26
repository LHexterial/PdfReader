import type { NormalizedRect } from '../../types';
import { normalizeRotation } from './zoom';

/** Map canonical, top-left page coordinates to fractions of the displayed page. */
export function denormalizeRect(rect: NormalizedRect, rotation: number): NormalizedRect {
  const { x, y, width, height } = rect;
  switch (normalizeRotation(rotation)) {
    case 90: return { x: 1 - (y + height), y: x, width: height, height: width };
    case 180: return { x: 1 - (x + width), y: 1 - (y + height), width, height };
    case 270: return { x: y, y: 1 - (x + width), width: height, height: width };
    default: return { ...rect };
  }
}

/**
 * Convert a canonical rectangle to PDF default user space. The dimensions are the
 * unrotated visible box dimensions from pdf-lib. /Rotate only affects the viewer's
 * display transform, so it is already accounted for by canonicalization.
 */
export function normalizedRectToPdfBox(
  rect: NormalizedRect, pageWidth: number, pageHeight: number, _pageRotate: number,
  origin: { x: number; y: number } = { x: 0, y: 0 },
) {
  return {
    x: origin.x + rect.x * pageWidth,
    y: origin.y + (1 - (rect.y + rect.height)) * pageHeight,
    width: rect.width * pageWidth,
    height: rect.height * pageHeight,
  };
}
