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
