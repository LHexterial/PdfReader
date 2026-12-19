import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import type { AnnotationRecord } from '../../types';

export function NoteCommentField({ note, inputRef, label, placeholder, autoGrow, maxRows, onExit }: {
  note: AnnotationRecord;
  inputRef?: Ref<HTMLTextAreaElement>;
  label: string;
  placeholder: string;
  autoGrow?: boolean;
  maxRows?: number;
  onExit?: () => void;
}) {
  const actions = useAnnotationActions();
  const [value, setValue] = useState(note.comment);
  const latestNote = useRef(note);
  const draft = useRef(note.comment);
  const baselineRef = useRef(note.comment);
  const composing = useRef(false);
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
    const nextValue = autoGrow && !draft.current.trim() ? '' : draft.current;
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
      toast: autoGrow && !nextValue && baseline.trim() ? { key: 'margin.cleared' } : undefined,
      previous: { comment: baseline, color: current.color },
    }).then((saved) => {
      pending.current--;
      if (!saved && !pending.current && draft.current === baselineRef.current) {
        const comment = latestNote.current.comment;
        draft.current = baselineRef.current = comment;
        setValue(comment);
      }
    });
  }, [actions, autoGrow]);

  useLayoutEffect(() => {
    const unregister = actions.registerCommentEditor(note.documentId, commit);
    return () => {
      unregister();
      commit();
    };
  }, [actions, commit, note.documentId]);

  function schedule() {
    clearTimeout(timer.current);
    // An empty margin draft remains editable until exit, even for the last note.
    if (!composing.current && (!autoGrow || draft.current.trim())) timer.current = setTimeout(commit, 250);
  }

  return <textarea ref={inputRef} aria-label={label} placeholder={placeholder} rows={autoGrow ? 1 : 2}
    style={autoGrow ? { fieldSizing: 'content', maxHeight: maxRows ? `min(var(--margin-limit, 100vh), calc(${maxRows}lh + 8px))` : undefined } : undefined}
    onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }}
    onCompositionEnd={() => { composing.current = false; schedule(); }} value={value}
    onChange={(event) => {
      const next = event.target.value;
      draft.current = next;
      setValue(next);
      schedule();
    }}
    onBlur={() => { commit(); onExit?.(); }}
    onKeyDown={(event) => {
      if (composing.current || event.nativeEvent.isComposing) return;
      if (!(onExit && event.key === 'Escape') && !(event.key === 'Enter' && (event.ctrlKey || event.metaKey))) return;
      if (onExit) event.stopPropagation();
      event.preventDefault();
      commit();
      onExit?.();
    }} />;
}
