import type { NormalizedRect } from './translation';

export type AnnotationKind = 'highlight' | 'underline' | 'strikethrough' | 'area' | 'note';
export type AnnotationColor = 'amber' | 'mint' | 'sky' | 'rose' | 'violet';
export type AnnotationTool = 'select' | 'area' | 'note';

export interface AnnotationRecord {
  id: string;
  documentId: string;
  /** One-based page index. */
  pageNumber: number;
  kind: AnnotationKind;
  color: AnnotationColor;
  /** Fractions of the unrotated visible page, measured from the top left. */
  rects: NormalizedRect[];
  quote: string;
  comment: string;
  createdAt: number;
  updatedAt: number;
}
