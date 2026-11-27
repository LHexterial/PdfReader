import { isTouchViewport } from '../platform/runtime';

function safeFilename(name: string) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-');
}

export function downloadFile(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFilename(name);
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function shareOrDownloadFile(
  filename: string, content: BlobPart, mimeType: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (isTouchViewport() && typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    const files = [new File([content], safeFilename(filename), { type: mimeType })];
    if (navigator.canShare({ files })) {
      try {
        await navigator.share({ files, title: filename });
        return 'shared';
      } catch (error) {
        if (!error || typeof error !== 'object' || !('name' in error)) throw error;
        if (error.name === 'AbortError') return 'cancelled';
        // Preparing the export can outlast transient user activation.
        if (error.name !== 'NotAllowedError' && error.name !== 'SecurityError') throw error;
      }
    }
  }
  downloadFile(filename, content, mimeType);
  return 'downloaded';
}

export function pdfStem(name: string) {
  return name.replace(/\.pdf$/i, '') || 'document';
}
