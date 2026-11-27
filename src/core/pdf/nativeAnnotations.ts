import type { AnnotationKind } from '../../types';
import type { PdfBox } from './annotationCoords';

export const nativeAnnotationKinds = new Map<string, AnnotationKind>([
  ['Highlight', 'highlight'],
  ['Underline', 'underline'],
  ['StrikeOut', 'strikethrough'],
  ['Square', 'area'],
  ['Text', 'note'],
]);

export const SUPPORTED_NATIVE_SUBTYPES = new Set(nativeAnnotationKinds.keys());

export interface NativeAnnotationDescriptor {
  nativeId: string;
  pageNumber: number;
  kind: AnnotationKind;
  visibleBox: PdfBox;
  rect: number[];
  quadPoints: number[];
  color?: number[];
  comment: string;
}
