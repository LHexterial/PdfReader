import type { FitMode, ViewMode } from '../../types';

export const MIN_SCALE = 0.5;
export const MAX_SCALE = 3;
export const PAGE_GAP = 20;
export const STAGE_INSET = 24;

export interface Dimensions {
  width: number;
  height: number;
}

export function clampScale(scale: number): number {
  return Number.isNaN(scale) ? 1 : Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function stepScale(scale: number, direction: 1 | -1): number {
  return clampScale(Math.round((scale + direction * 0.1) * 100) / 100);
}

export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
}

export function rotateDimensions(size: Dimensions, rotation: number): Dimensions {
  return normalizeRotation(rotation) % 180 === 90
    ? { width: size.height, height: size.width }
    : size;
}

export function fitScale(
  pages: readonly Dimensions[],
  available: Dimensions,
  fitMode: Exclude<FitMode, 'manual'>,
  viewMode: ViewMode,
  rotation = 0,
  gap = PAGE_GAP,
): number {
  if (!pages.length || available.width <= 0 || available.height <= 0) return 1;
  const rowLength = viewMode === 'double' ? 2 : 1;
  let scale = MAX_SCALE;
  for (let i = 0; i < pages.length; i += rowLength) {
    const first = rotateDimensions(pages[i], rotation);
    const second = rowLength === 2 && pages[i + 1]
      ? rotateDimensions(pages[i + 1], rotation)
      : null;
    const width = first.width + (second?.width ?? 0);
    scale = Math.min(scale, (available.width - (second ? gap : 0)) / width);
    if (fitMode === 'fit-page') {
      scale = Math.min(scale, available.height / Math.max(first.height, second?.height ?? 0));
    }
  }
  return clampScale(scale);
}
