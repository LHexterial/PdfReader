import type { PdfDocumentMeta } from '../../types';

/** How far a document has been read, and whether that counts as finished. */
export function readingProgress({ lastPage, numPages, finishedAt }: Pick<PdfDocumentMeta, 'lastPage' | 'numPages' | 'finishedAt'>) {
  const progress = numPages > 0 ? Math.min(1, Math.max(0, lastPage / numPages)) : 0;
  return { progress, finished: finishedAt !== undefined || progress >= 0.98 };
}
