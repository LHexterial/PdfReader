import type { PdfDocumentMeta } from '../../types';
import { sha256 } from '../../utils/sha256';
import { readerStorage } from '../storage/db';

export async function reattachFile(meta: PdfDocumentMeta, file: File | Blob,
  { saveDocument = readerStorage.saveDocument }: { saveDocument?: typeof readerStorage.saveDocument } = {},
): Promise<'reattached' | 'different' | 'error'> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (await sha256(bytes) !== meta.id) return 'different';
    await saveDocument(meta, bytes, { preserveNativeAnnotationMetadata: true });
    return 'reattached';
  } catch {
    return 'error';
  }
}
