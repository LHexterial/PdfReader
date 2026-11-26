import { useState } from 'react';
import { Bookmark, MessageSquarePlus, Strikethrough, Underline } from 'lucide-react';
import { annotationColorOptions, annotationColors } from '../../core/pdf/annotationStyles';
import { wordQuery } from '../../core/text/cleanPdfText';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { AnnotationColor, AnnotationKind, PdfDocumentMeta, SelectionPayload, TranslationResult } from '../../types';
import { ColorDot } from '../annotations/ColorDot';
import { IconButton } from '../layout/controls';

export function SelectionAnnotationActions({ selection, document, result, pending, dismiss }: {
  selection: SelectionPayload;
  document: PdfDocumentMeta;
  result?: TranslationResult;
  pending: boolean;
  dismiss: () => void;
}) {
  const annotations = useAnnotationActions();
  const { ready, activeColor } = useAnnotationStore();
  const openEditor = useAnnotationEditor();
  const vocab = useVocabActions();
  const { ready: vocabReady, error: vocabError } = useVocabStore();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const word = wordQuery(selection.cleanedText);
  const saved = selection.isSingleWord && vocab.isSaved(word);
  const canAnnotate = ready && selection.normalizedRects.length > 0 && !busy;

  async function mark(kind: AnnotationKind, color: AnnotationColor, withComment = false) {
    setBusy(true);
    setFeedback('');
    annotations.setColor(color);
    const note = await annotations.create({
      documentId: document.id, pageNumber: selection.pageNumber, kind, color,
      rects: selection.normalizedRects, comment: '', quote: selection.cleanedText,
    });
    setBusy(false);
    if (!note) {
      setFeedback('Could not save the annotation.');
      return;
    }
    if (annotations.getSnapshot().documentId !== document.id) return;
    window.getSelection()?.removeAllRanges();
    dismiss();
    if (withComment) openEditor(note);
  }

  async function bookmark() {
    setBusy(true);
    setFeedback('');
    await vocab.toggle({
      word, lemma: result?.lemma, phonetic: result?.phonetic, audioUrl: result?.audioUrl,
      summaryZh: result?.summaryZh ?? '', contextualNote: result?.contextualNote,
      contextSentence: selection.contextSentence, documentId: document.id, documentName: document.name,
      pageNumber: selection.pageNumber, rects: selection.normalizedRects,
    });
    setBusy(false);
  }

  return <div className="selection-note-tools" role="group" aria-label="Annotation and vocabulary actions">
    <div className="selection-colors">
      {annotationColorOptions.map((color) => <ColorDot key={color} color={color}
        label={`Highlight ${annotationColors[color].label}`} disabled={!canAnnotate} onClick={() => void mark('highlight', color)} />)}
    </div>
    <IconButton label="Underline selection" disabled={!canAnnotate} onClick={() => void mark('underline', activeColor)}>
      <Underline />
    </IconButton>
    <IconButton label="Strikethrough selection" disabled={!canAnnotate} onClick={() => void mark('strikethrough', activeColor)}>
      <Strikethrough />
    </IconButton>
    <IconButton label="Add note to selection" disabled={!canAnnotate} onClick={() => void mark('highlight', activeColor, true)}>
      <MessageSquarePlus />
    </IconButton>
    <IconButton label={saved ? 'Remove saved word' : 'Save word'} aria-pressed={saved}
      disabled={!selection.isSingleWord || !vocabReady || busy || (!saved && pending && !result)}
      onClick={() => void bookmark()}><Bookmark fill={saved ? 'currentColor' : 'none'} /></IconButton>
    {(feedback || vocabError) && <span className="selection-note-feedback translation-feedback" role="status">
      {feedback || vocabError}
    </span>}
  </div>;
}
