import { useLayoutEffect, useRef } from 'react';
import type { AnnotationRecord } from '../../../types';
import { useI18n } from '../../../i18n';
import { NoteCommentField } from '../../annotations/NoteCommentField';

export function MarginEditor({ note, onExit }: { note: AnnotationRecord; onExit(): void }) {
  const { t } = useI18n();
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (input.current && input.current !== event.target) input.current.blur();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, []);
  return <NoteCommentField note={note} inputRef={input} autoGrow maxRows={12} onExit={onExit}
    label={t('margin.editing')} placeholder={t('notes.commentPlaceholder')} />;
}
