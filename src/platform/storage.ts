import type { PdfDocumentMeta, ReaderPreferences, ReadingAnchor } from '../types';

export interface StorageAdapter {
  listDocuments(): Promise<PdfDocumentMeta[]>;
  listCachedDocumentIds(): Promise<string[]>;
  getDocument(id: string): Promise<PdfDocumentMeta | undefined>;
  getDocumentBytes(id: string): Promise<Uint8Array<ArrayBuffer> | undefined>;
  saveDocument(
    meta: PdfDocumentMeta,
    bytes: Uint8Array<ArrayBuffer>,
    options?: { preserveNativeAnnotationMetadata?: boolean; maxTotalBytes?: number },
  ): Promise<void>;
  updateProgress(
    id: string, lastPage: number, scale: number, updatedAt?: number, anchor?: ReadingAnchor | null,
  ): Promise<void>;
  updateDocumentMeta(
    id: string,
    patch: Partial<Pick<PdfDocumentMeta, 'importedPdfAnnotIds' | 'pdfAnnotationsSuppressed' | 'inferredOutline'>>,
  ): Promise<PdfDocumentMeta | undefined>;
  mergeDocuments(metas: readonly PdfDocumentMeta[]): Promise<number>;
  replaceDocuments(metas: readonly PdfDocumentMeta[]): Promise<number>;
  removeDocument(id: string): Promise<void>;
  readPreferences(): Promise<ReaderPreferences | undefined>;
  writePreferences(preferences: ReaderPreferences): Promise<void>;
}
