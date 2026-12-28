import { denormalizeRect } from '../../core/pdf/zoom';
import { cropPdfAreaToDataUrl } from '../../core/pdf/cropAreaImage';
import { loadPageLayout } from '../../core/pdf/paragraphCache';
import type { Attachment } from '../../core/assistant/document';
import type { OpenDocument } from '../../store/readerState';
import type { NormalizedRect } from '../../types';

export async function captureArea(doc: OpenDocument, page: number, rect: NormalizedRect, rotation = 0): Promise<Attachment> {
  const image = await cropPdfAreaToDataUrl(await doc.pdfDoc.getPage(page), denormalizeRect(rect, rotation), { rotation });
  return { page, rect, rotation, image, text: '' };
}

export async function areaText(doc: OpenDocument, attachment: Attachment) {
  const { page, rect } = attachment;
  if (!rect) return '';
  const { paragraphs, visualLines } = await loadPageLayout(doc.pdfDoc, doc.instance, page);
  return (visualLines ?? paragraphs).filter(({ rect: box }) => box.x < rect.x + rect.width && box.x + box.width > rect.x
    && box.y < rect.y + rect.height && box.y + box.height > rect.y).map(p => p.text).join('\n').slice(0, 12000);
}
