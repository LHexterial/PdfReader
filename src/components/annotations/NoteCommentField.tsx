import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import type { AnnotationRecord } from '../../types';

export function NoteCommentField({ note, inputRef, label, placeholder }: {
  note: AnnotationRecord;
  inputRef?: Ref<HTMLTextAreaElement>;
  label: string;
  placeholder: string;
}) {
  const actions = useAnnotationActions();
  const [value, setValue] = useState(note.comment);
  const latestNote = useRef(note);
  const draft = useRef(note.comment);
  const baselineRef = useRef(note.comment);
  const pending = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    latestNote.current = note;
    if (pending.current || draft.current !== baselineRef.current) return;
    draft.current = baselineRef.current = note.comment;
    setValue(note.comment);
  }, [note]);

  const commit = useCallback(() => {
    clearTimeout(timer.current);
    const current = latestNote.current;
    const nextValue = draft.current;
    const baseline = baselineRef.current;
    if (nextValue === baseline) {
      if (!pending.current && current.comment !== baseline) {
        draft.current = baselineRef.current = current.comment;
        setValue(current.comment);
      }
      return;
    }
    baselineRef.current = nextValue;
    pending.current++;
    void actions.update(current, { comment: nextValue }, {
      previous: { comment: baseline, color: current.color },
    }).then((saved) => {
      pending.current--;
      if (!saved && !pending.current && draft.current === baselineRef.current) {
        const comment = latestNote.current.comment;
        draft.current = baselineRef.current = comment;
        setValue(comment);
      }
    });
  }, [actions]);

  useLayoutEffect(() => {
    const unregister = actions.registerCommentEditor(note.documentId, commit);
    return () => {
      unregister();
      commit();
    };
  }, [actions, commit, note.documentId]);

  return <textarea ref={inputRef} aria-label={label} placeholder={placeholder} rows={2} value={value}
    onChange={(event) => {
      const next = event.target.value;
      draft.current = next;
      setValue(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(commit, 250);
    }}
    onBlur={commit}
    onKeyDown={(event) => {
      if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.nativeEvent.isComposing) return;
      event.preventDefault();
      commit();
    }} />;
}
