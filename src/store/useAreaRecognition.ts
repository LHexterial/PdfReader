import type { AnnotationRecord } from '../types';
import { useReaderActions } from './useReaderStore';
import { useOptionalTranslationActions } from './useTranslationStore';

export function useAreaRecognition() {
  const { getOpenedDocument, setRightTab } = useReaderActions();
  const translations = useOptionalTranslationActions();

  return (note: AnnotationRecord) => {
    const opened = getOpenedDocument();
    if (!translations || opened?.docMeta.id !== note.documentId || note.kind !== 'area' || !note.rects.length) return;
    const rect = note.rects.reduce((box, next) => {
      const x = Math.min(box.x, next.x);
      const y = Math.min(box.y, next.y);
      return {
        x, y,
        width: Math.max(box.x + box.width, next.x + next.width) - x,
        height: Math.max(box.y + box.height, next.y + next.height) - y,
      };
    });
    setRightTab('translate', true, true);
    void translations.analyzeArea({
      page: () => opened.pdfDoc.getPage(note.pageNumber),
      documentId: note.documentId, pageNumber: note.pageNumber, rect, mode: 'auto', annotationId: note.id,
    });
  };
}
