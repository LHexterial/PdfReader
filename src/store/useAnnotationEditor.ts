import { useAnnotationActions } from './useAnnotationStore';
import { useReaderStore } from './useReaderStore';
import type { AnnotationRecord } from '../types';

export function useAnnotationEditor() {
  const actions = useAnnotationActions();
  const { setRightTab } = useReaderStore();
  return (record: AnnotationRecord) => {
    if (record.documentId !== actions.getSnapshot().documentId) return;
    actions.edit(record.id);
    actions.focus(record.id);
    setRightTab('annotations', true);
  };
}
