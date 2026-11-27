import type { NormalizedRect } from '../../types';
import { normalizeRotation } from './zoom';

export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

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
): PdfBox {
  return {
    x: origin.x + rect.x * pageWidth,
    y: origin.y + (1 - (rect.y + rect.height)) * pageHeight,
    width: rect.width * pageWidth,
    height: rect.height * pageHeight,
  };
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Inverse of normalizedRectToPdfBox: convert a PDF default user-space box
 * (bottom-left origin) into canonical top-left [0, 1] page fractions.
 */
export function pdfBoxToNormalizedRect(
  box: PdfBox, pageWidth: number, pageHeight: number,
  origin: { x: number; y: number } = { x: 0, y: 0 },
): NormalizedRect {
  if (pageWidth <= 0 || pageHeight <= 0) return { x: 0, y: 0, width: 0, height: 0 };
  const bx = box.x + Math.min(box.width, 0);
  const by = box.y + Math.min(box.height, 0);
  const bw = Math.abs(box.width);
  const bh = Math.abs(box.height);
  const left = clamp01((bx - origin.x) / pageWidth);
  const right = clamp01((bx + bw - origin.x) / pageWidth);
  const top = clamp01(1 - (by + bh - origin.y) / pageHeight);
  const bottom = clamp01(1 - (by - origin.y) / pageHeight);
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * Convert PDF [x1, y1, x2, y2] rect array into a normalized top-left rectangle.
 */
export function pdfRectArrayToNormalizedRect(
  rect: readonly number[], pageWidth: number, pageHeight: number,
  origin: { x: number; y: number } = { x: 0, y: 0 },
): NormalizedRect | undefined {
  if (rect.length < 4 || !rect.slice(0, 4).every(Number.isFinite)) return undefined;
  const x1 = Math.min(rect[0], rect[2]);
  const x2 = Math.max(rect[0], rect[2]);
  const y1 = Math.min(rect[1], rect[3]);
  const y2 = Math.max(rect[1], rect[3]);
  return pdfBoxToNormalizedRect({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 }, pageWidth, pageHeight, origin);
}

/**
 * Convert PDF /QuadPoints (groups of 8 coordinates) into canonical normalized rectangles.
 * Handles both Adobe Acrobat and PDF.js vertex orders by taking axis-aligned bounds per quad.
 */
export function pdfQuadPointsToNormalizedRects(
  quadPoints: readonly number[], pageWidth: number, pageHeight: number,
  origin: { x: number; y: number } = { x: 0, y: 0 },
): NormalizedRect[] {
  const rects: NormalizedRect[] = [];
  for (let i = 0; i + 7 < quadPoints.length; i += 8) {
    const slice = quadPoints.slice(i, i + 8);
    if (!slice.every(Number.isFinite)) continue;
    const xs = [slice[0], slice[2], slice[4], slice[6]];
    const ys = [slice[1], slice[3], slice[5], slice[7]];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const normalized = pdfBoxToNormalizedRect(
      { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      pageWidth, pageHeight, origin,
    );
    if (normalized.width > 0 || normalized.height > 0) rects.push(normalized);
  }
  return rects;
}

/** Deterministic signature for a native PDF annotation when /NM is absent. */
export function nativeAnnotSignature(pageNumber: number, subtype: string, rect: readonly number[]): string {
  const rounded = rect.slice(0, 4).map((value) => Math.round(value * 10)).join(',');
  return `p${pageNumber}:${subtype}:${rounded}`;
}
