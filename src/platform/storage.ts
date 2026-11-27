import type { PdfDocumentMeta, ReaderPreferences } from '../types';

export interface StorageAdapter {
  listDocuments(): Promise<PdfDocumentMeta[]>;
  listCachedDocumentIds(): Promise<string[]>;
  getDocument(id: string): Promise<PdfDocumentMeta | undefined>;
  getDocumentBytes(id: string): Promise<Uint8Array<ArrayBuffer> | undefined>;
  saveDocument(
    meta: PdfDocumentMeta,
    bytes: Uint8Array<ArrayBuffer>,
    options?: { preserveNativeAnnotationMetadata: boolean },
  ): Promise<void>;
  updateProgress(id: string, lastPage: number, scale: number, updatedAt?: number): Promise<void>;
  updateDocumentMeta(
    id: string,
    patch: Partial<Pick<PdfDocumentMeta, 'importedPdfAnnotIds' | 'pdfAnnotationsSuppressed'>>,
  ): Promise<PdfDocumentMeta | undefined>;
  mergeDocuments(metas: readonly PdfDocumentMeta[]): Promise<number>;
  replaceDocuments(metas: readonly PdfDocumentMeta[]): Promise<number>;
  removeDocument(id: string): Promise<void>;
  readPreferences(): Promise<ReaderPreferences | undefined>;
  writePreferences(preferences: ReaderPreferences): Promise<void>;
}
