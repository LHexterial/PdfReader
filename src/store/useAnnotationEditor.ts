import { useAnnotationActions } from './useAnnotationStore';
import { useReaderActions } from './useReaderStore';
import type { AnnotationRecord } from '../types';

export function useAnnotationEditor() {
  const actions = useAnnotationActions();
  const { setRightTab } = useReaderActions();
  return (record: AnnotationRecord) => {
    if (record.documentId !== actions.getSnapshot().documentId) return;
    actions.edit(record.id);
    actions.focus(record.id);
    setRightTab('annotations', true);
  };
}
