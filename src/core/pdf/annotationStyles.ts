import type { AnnotationColor, AnnotationKind } from '../../types';

export const annotationColors: Record<AnnotationColor, { label: string; rgb: readonly [number, number, number] }> = {
  amber: { label: 'Amber', rgb: [0.94, 0.72, 0.28] },
  mint: { label: 'Mint', rgb: [0.39, 0.75, 0.59] },
  sky: { label: 'Sky', rgb: [0.36, 0.67, 0.86] },
  rose: { label: 'Rose', rgb: [0.88, 0.48, 0.59] },
  violet: { label: 'Violet', rgb: [0.65, 0.52, 0.84] },
};

export const annotationColorOptions = Object.keys(annotationColors) as AnnotationColor[];

export const annotationLabels: Record<AnnotationKind, string> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  area: 'Area',
  note: 'Sticky note',
};

/**
 * Map an arbitrary RGB triplet (either [0..1] PDF components or [0..255] bytes)
 * to the nearest LexiPDF annotation color.
 */
export function nearestAnnotationColor(rgb?: readonly number[]): AnnotationColor {
  if (!rgb || rgb.length < 3 || !rgb.slice(0, 3).every(Number.isFinite)) return 'amber';
  const scale = rgb[0] > 1 || rgb[1] > 1 || rgb[2] > 1 ? 255 : 1;
  const r = Math.max(0, Math.min(1, rgb[0] / scale));
  const g = Math.max(0, Math.min(1, rgb[1] / scale));
  const b = Math.max(0, Math.min(1, rgb[2] / scale));
  let best: AnnotationColor = 'amber';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const option of annotationColorOptions) {
    const [pr, pg, pb] = annotationColors[option].rgb;
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    // Perceptual redmean-like weighting.
    const distance = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = option;
    }
  }
  return best;
}
