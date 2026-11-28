import type { FitMode, ViewMode } from '../../types';

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 5;
export const ZOOM_PRESETS = [0.25, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5] as const;
export const PAGE_GAP = 20;
export const PAGE_GAP_COMPACT = 12;
export const STAGE_INSET = 24;
export const STAGE_INSET_COMPACT = 8;

export interface Dimensions {
  width: number;
  height: number;
}

export function clampScale(scale: number): number {
  return Number.isNaN(scale) ? 1 : Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function stepScale(scale: number, direction: 1 | -1): number {
  const current = clampScale(scale);
  const epsilon = 0.005;
  return direction === 1
    ? ZOOM_PRESETS.find((preset) => preset > current + epsilon) ?? MAX_SCALE
    : ZOOM_PRESETS.findLast((preset) => preset < current - epsilon) ?? MIN_SCALE;
}

export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
}

export function rotateDimensions(size: Dimensions, rotation: number): Dimensions {
  return normalizeRotation(rotation) % 180 === 90
    ? { width: size.height, height: size.width }
    : size;
}

export function pageRowLength(start: number, pageCount: number, viewMode: ViewMode, coverPage = false): number {
  return viewMode === 'double' && start + 1 < pageCount && !(coverPage && start === 0) ? 2 : 1;
}

export function fitScale(
  pages: readonly Dimensions[],
  available: Dimensions,
  fitMode: Exclude<FitMode, 'manual'>,
  viewMode: ViewMode,
  rotation = 0,
  gap = PAGE_GAP,
  coverPage = false,
): number {
  if (!pages.length || available.width <= 0 || available.height <= 0) return 1;
  let scale = MAX_SCALE;
  for (let i = 0; i < pages.length;) {
    const rowLength = pageRowLength(i, pages.length, viewMode, coverPage);
    const first = rotateDimensions(pages[i], rotation);
    const second = rowLength === 2
      ? rotateDimensions(pages[i + 1], rotation)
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
