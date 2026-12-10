import type { FitMode, NormalizedRect, ViewMode } from '../../types';

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 5;
export const ZOOM_PRESETS = [0.25, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5] as const;
export const DEFAULT_ZOOM_STEP_PERCENT = 2;
export const MIN_ZOOM_STEP_PERCENT = 1;
export const MAX_ZOOM_STEP_PERCENT = 50;
export const ZOOM_STEP_PRESETS = [2, 5, 10, 25] as const;
export const PAGE_GAP = 20;
export const PAGE_GAP_COMPACT = 12;
export const STAGE_INSET = 24;
export const PILL_RESERVE = 64;
export const STAGE_INSET_COMPACT = 8;

export interface Dimensions {
  width: number;
  height: number;
  rotation?: number;
}

export function clampScale(scale: number): number {
  return Number.isNaN(scale) ? 1 : Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function clampZoomStepPercent(step?: number): number {
  return typeof step === 'number' && Number.isFinite(step)
    ? Math.min(MAX_ZOOM_STEP_PERCENT, Math.max(MIN_ZOOM_STEP_PERCENT, Math.round(step)))
    : DEFAULT_ZOOM_STEP_PERCENT;
}

export function stepScale(scale: number, direction: 1 | -1, stepPercent = DEFAULT_ZOOM_STEP_PERCENT): number {
  const step = clampZoomStepPercent(stepPercent) / 100;
  return clampScale(Math.round((clampScale(scale) + direction * step) * 1000) / 1000);
}

export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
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

export function rotateDimensions(size: Dimensions, rotation: number): Dimensions {
  return normalizeRotation(rotation) % 180 === 90
    ? { width: size.height, height: size.width }
    : size;
}

export function pageRowLength(start: number, pageCount: number, viewMode: ViewMode, coverPage = false): number {
  return viewMode === 'double' && start + 1 < pageCount && !(coverPage && start === 0) ? 2 : 1;
}

/** Page dimensions already incorporate its inherent rotation. The box is in canonical coordinates. */
function trimmed(page: Dimensions, rotation: number, box: NormalizedRect | undefined, outer?: 'left' | 'right'): Dimensions {
  const size = rotateDimensions(page, rotation);
  if (!box) return size;
  const { x, width, height } = denormalizeRect(box, (page.rotation ?? 0) + rotation);
  const widthFraction = outer === 'left' ? 1 - x : outer === 'right' ? x + width : width;
  return { width: size.width * widthFraction, height: size.height * height };
}

export function fitScale(
  pages: readonly Dimensions[],
  available: Dimensions,
  fitMode: Exclude<FitMode, 'manual'>,
  viewMode: ViewMode,
  rotation = 0,
  gap = PAGE_GAP,
  coverPage = false,
  /** Phase 15 · fit this part of each page (its text block) instead of the whole sheet; unrotated fractions. */
  contentBox?: NormalizedRect,
): number {
  if (!pages.length || available.width <= 0 || available.height <= 0) return 1;
  let scale = MAX_SCALE;
  for (let i = 0; i < pages.length;) {
    const rowLength = pageRowLength(i, pages.length, viewMode, coverPage);
    const first = trimmed(pages[i], rotation, contentBox, rowLength === 2 ? 'left' : undefined);
    const second = rowLength === 2
      ? trimmed(pages[i + 1], rotation, contentBox, 'right')
      : null;
    const width = first.width + (second?.width ?? 0);
    scale = Math.min(scale, (available.width - (second ? gap : 0)) / width);
    if (fitMode === 'fit-page') {
      scale = Math.min(scale, available.height / Math.max(first.height, second?.height ?? 0));
    }
    i += rowLength;
  }
  return clampScale(scale);
}
