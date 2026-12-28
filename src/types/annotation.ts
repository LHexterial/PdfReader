import type { NormalizedRect } from './translation';

export type AnnotationKind = 'highlight' | 'underline' | 'strikethrough' | 'area' | 'note';
export type AnnotationColor = 'amber' | 'mint' | 'sky' | 'rose' | 'violet';
export type AnnotationTool = 'select' | 'area' | 'note' | 'area-ai';

export interface AnnotationRecord {
  assistantAdded?: boolean;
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
  /** Native PDF annotation NM or deterministic signature if imported from a PDF. */
  sourcePdfAnnotId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PdfNativeAnnotationSummary {
  totalCount: number;
  annotIds: string[];
}
