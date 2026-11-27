import { useRef, useState } from 'react';
import { Bookmark, MessageSquarePlus, Strikethrough, Underline } from 'lucide-react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { wordQuery } from '../../core/text/cleanPdfText';
import { annotationColorLabel, formatLocalizedMessage, useI18n } from '../../i18n';
import type { LocalizedMessage } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { useTranslationActions } from '../../store/useTranslationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { AnnotationColor, AnnotationKind, PdfDocumentMeta, SelectionPayload, TranslationResult } from '../../types';
import { ColorDot } from '../annotations/ColorDot';
import { IconButton } from '../layout/controls';

export function SelectionAnnotationActions({ selection, document: documentMeta, result, pending, dismiss, canOpenInspector }: {
  selection: SelectionPayload;
  document: PdfDocumentMeta;
  result?: TranslationResult;
  pending: boolean;
  dismiss: () => void;
  canOpenInspector: boolean;
}) {
  const { locale, t } = useI18n();
  const annotations = useAnnotationActions();
  const { ready, activeColor } = useAnnotationStore();
  const openEditor = useAnnotationEditor();
  const translations = useTranslationActions();
  const vocab = useVocabActions();
  const { ready: vocabReady, error: vocabError } = useVocabStore();
  const [busy, setBusy] = useState(false);
  const [wordBusy, setWordBusy] = useState(false);
  const saving = useRef(false);
  const [feedback, setFeedback] = useState<LocalizedMessage>();
  const word = wordQuery(selection.cleanedText);
  const saved = selection.isSingleWord && vocab.isSaved(word);
  const canAnnotate = ready && selection.normalizedRects.length > 0 && !busy;

  async function mark(kind: AnnotationKind, color: AnnotationColor, withComment = false) {
    if (!canAnnotate || saving.current) return;
    saving.current = true;
    setBusy(true);
    setFeedback(undefined);
    annotations.setColor(color);
    const note = await annotations.create({
      documentId: documentMeta.id, pageNumber: selection.pageNumber, kind, color,
      rects: selection.normalizedRects, comment: '', quote: selection.cleanedText,
    });
    saving.current = false;
    setBusy(false);
    if (!note) {
      setFeedback({ key: 'annot.createError' });
      return;
    }
    if (annotations.getSnapshot().documentId !== documentMeta.id) return;
    if (translations.getSnapshot().activeSelection === selection) {
      window.getSelection()?.removeAllRanges();
      dismiss();
    }
    if (withComment) openEditor(note);
  }

  async function bookmark() {
    setWordBusy(true);
    setFeedback(undefined);
    await vocab.toggle({
      word, lemma: result?.lemma, phonetic: result?.phonetic, audioUrl: result?.audioUrl,
      summaryZh: result?.summaryZh ?? '', contextualNote: result?.contextualNote,
      contextSentence: selection.contextSentence, documentId: documentMeta.id, documentName: documentMeta.name,
      pageNumber: selection.pageNumber, rects: selection.normalizedRects,
    });
    setWordBusy(false);
  }

  const status = feedback ?? vocabError;
  return <div className="selection-note-tools" role="group" aria-label={t('annot.selectionGroup')}>
    <div className="selection-colors">
      {annotationColorOptions.map((color) => <ColorDot key={color} color={color}
        label={t('annot.highlightColor', { color: annotationColorLabel(locale, color) })}
        disabled={!canAnnotate} onClick={() => void mark('highlight', color)} />)}
    </div>
    <IconButton label={t('annot.underlineSelection')} disabled={!canAnnotate} onClick={() => void mark('underline', activeColor)}>
      <Underline />
    </IconButton>
    <IconButton label={t('annot.strikethroughSelection')} disabled={!canAnnotate} onClick={() => void mark('strikethrough', activeColor)}>
      <Strikethrough />
    </IconButton>
    {canOpenInspector && <IconButton label={t('annot.addNoteSelection')} disabled={!canAnnotate} onClick={() => void mark('highlight', activeColor, true)}>
      <MessageSquarePlus />
    </IconButton>}
    <IconButton label={saved ? t('annot.removeWord') : t('annot.saveWord')} aria-pressed={saved}
      disabled={!selection.isSingleWord || !vocabReady || wordBusy || (!saved && pending && !result)}
      onClick={() => void bookmark()}><Bookmark fill={saved ? 'currentColor' : 'none'} /></IconButton>
    {status && <span className="selection-note-feedback translation-feedback" role="status">
      {formatLocalizedMessage(t, status)}
    </span>}
  </div>;
}
