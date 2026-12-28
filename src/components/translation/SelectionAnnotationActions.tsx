import { words } from '../notebook/labels';
import { quoteContent } from '../notebook/NotebookButton';
import { registerSelectionNote, requestMarginEditor } from '../../store/marginNotesView';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useOnceHint } from '../../store/onceHints';
import { getActiveReader, getSelectionReader } from '../../utils/readerDom';
import { useEffect, useRef, useState } from 'react';
import { Bookmark, ClipboardType, MessageSquarePlus, Strikethrough, TextQuote, Underline } from 'lucide-react';
import { CommonplaceAdd } from '../icons/commonplace';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { wordQuery } from '../../core/text/cleanPdfText';
import { cleanCopiedText, linesFromText } from '../../core/text/cleanCopy';
import { formatQuote, loadQuoteSource } from '../../core/text/quote';
import { useTransientState } from '../../utils/useTransientState';
import { copyToClipboard } from '../../utils/clipboard';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { openGlossary } from '../../store/glossaryView';
import { useTranslationActions } from '../../store/useTranslationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import { resolveAmbience } from '../../store/readerState';
import { useOptionalReaderActions, useOptionalReaderSelector } from '../../store/useReaderStore';
import type { ReaderStoreValue } from '../../store/useReaderStore';
import { flyToVocab, isDelightsEnabled } from '../../utils/flyTo';
import type { AnnotationColor, AnnotationKind, PdfDocumentMeta, SelectionPayload, TranslationResult } from '../../types';
import { useColorName } from '../../store/meaningsView';
import { ColorDot } from '../annotations/ColorDot';
import { Glossary } from '../icons';
import { CopyStateIcon, IconButton, useCopyConfirmation } from '../layout/controls';

const selectDelights = (store: ReaderStoreValue | null) => !store || resolveAmbience(store.state.preferences).delights;
const selectQuoteFormat = (store: ReaderStoreValue | null) =>
  store ? resolveAmbience(store.state.preferences).paper.quoteFormat : 'plain';

function selectionOrigin(fallback: HTMLElement): DOMRect {
  try {
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : undefined;
    const box = typeof range?.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : undefined;
    if (box && box.width > 0 && box.height > 0) return box;
  } catch { /* Some engines cannot measure a range; the button is a fine starting point. */ }
  return fallback.getBoundingClientRect();
}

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
  const reader = useOptionalReaderActions();
  const delights = useOptionalReaderSelector(selectDelights);
  const quoteFormat = useOptionalReaderSelector(selectQuoteFormat);
  const [quoteCopied, confirmQuote] = useCopyConfirmation();
  const [originalCopied, confirmOriginal] = useCopyConfirmation();
  const colorName = useColorName();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [wordBusy, setWordBusy] = useState(false);
  const saving = useRef(false);
  const [feedback, setFeedback] = useTransientState<MessageKey>();
  const word = wordQuery(selection.cleanedText);
  const saved = selection.isSingleWord && vocab.isSaved(word);
  const canAnnotate = ready && selection.normalizedRects.length > 0 && !busy;
  const glossaryDraft = selection.cleanedText.replace(/\s+/g, ' ').trim();
  const glossaryWordCount = glossaryDraft ? glossaryDraft.split(' ').length : 0;
  const canAddToGlossary = glossaryDraft.length > 0 && glossaryDraft.length <= 80 && glossaryWordCount <= 6;

  const pane = getSelectionReader() ?? getActiveReader();
  const row = pane?.querySelector(`[data-page-number="${selection.pageNumber}"]`)?.closest<HTMLElement>('.page-row');
  const destination = row?.dataset.marginMode ?? (row ?? pane)?.dataset.marginalia;
  const margin = destination === 'notes' || destination === 'ticks';
  const canAddNote = !pane?.closest('[data-focus-mode="true"]') && (canOpenInspector || margin);
  const hint = useOnceHint('marginalia');
  const history = useOptionalHistoryActions();
  useEffect(() => {
    if (!canAddNote || !margin || !hint.show || !history) return;
    history.showToast({ key: 'margin.hint' });
    const id = history.getSnapshot().toast?.id;
    const unsubscribe = history.subscribe(() => {
      if (history.getSnapshot().toast?.id === id) return;
      unsubscribe();
      hint.spend();
    });
  }, [canAddNote, margin, hint.show, history]);
  useEffect(() => registerSelectionNote(() => {
    if (!canAddNote || !canAnnotate) return false;
    void mark('highlight', activeColor, true);
    return true;
  }));

  async function mark(kind: AnnotationKind, color: AnnotationColor, withComment = false, notebook = false) {
    if (!canAnnotate || saving.current) return;
    saving.current = true;
    setBusy(true);
    setFeedback(undefined);
    annotations.setColor(color);
    const note = await annotations.create({
      documentId: documentMeta.id, pageNumber: selection.pageNumber, kind, color,
      rects: selection.normalizedRects, comment: '', quote: selection.copyText ?? selection.cleanedText,
    });
    saving.current = false;
    setBusy(false);
    if (!note) {
      setFeedback('annot.createError');
      return;
    }
    if (annotations.getSnapshot().documentId !== documentMeta.id) return;
    if (translations.getSnapshot().activeSelection === selection) {
      window.getSelection()?.removeAllRanges();
      dismiss();
    }
    if (notebook) {
      const { addEntry, showPage } = await import('../../core/notebook/storage');
      try {
        const result = await addEntry(documentMeta.id, words[locale].page + documentMeta.name.replace(/\.pdf$/i, ''),
          quoteContent(note, documentMeta.name));
        showPage(result.pageId, result.focusId);
      } catch { history?.showToast({ key: 'annot.saveError' }); }
    }
    if (withComment && margin) {
      if (history?.getSnapshot().toast?.key === 'margin.hint') history.dismissToast();
      requestMarginEditor(note.id);
    } else if (withComment) openEditor(note);
  }

  async function bookmark(button: HTMLElement) {
    const adding = !saved;
    // Capture where the word sits before the popover closes or the selection changes.
    const origin = adding && delights ? selectionOrigin(button) : undefined;
    setWordBusy(true);
    setFeedback(undefined);
    await vocab.toggle({
      word, lemma: result?.lemma, phonetic: result?.phonetic, audioUrl: result?.audioUrl,
      summaryZh: result?.summaryZh ?? '', contextualNote: result?.contextualNote,
      contextSentence: selection.contextSentence, documentId: documentMeta.id, documentName: documentMeta.name,
      pageNumber: selection.pageNumber, rects: selection.normalizedRects,
    });
    if (mounted.current) setWordBusy(false);
    const sameDocument = !reader || reader.getOpenedDocument()?.docMeta.id === documentMeta.id;
    if (origin && mounted.current && sameDocument && isDelightsEnabled() && vocab.isSaved(word)) {
      void flyToVocab(origin, word);
    }
  }

  async function copy(text: string, confirm: () => void) {
    setFeedback(undefined);
    if (await copyToClipboard(text)) {
      if (mounted.current) {
        confirm();
        setFeedback('app.copied', true);
      }
    } else if (mounted.current) setFeedback('app.clipboardUnavailable');
  }

  async function copyQuote() {
    const text = selection.copyText ?? cleanCopiedText(linesFromText(selection.text, selection.pageNumber)).text;
    const opened = reader?.getOpenedDocument();
    const source = opened?.docMeta.id === documentMeta.id
      ? await loadQuoteSource(opened.pdfDoc, selection.pageNumber, documentMeta.name, locale)
      : { title: documentMeta.name.replace(/\.pdf$/i, ''), page: String(selection.pageNumber) };
    await copy(formatQuote(text, source, quoteFormat, locale), confirmQuote);
  }

  const status = feedback ? t(feedback) : vocabError && formatLocalizedMessage(t, vocabError);
  return <div className="selection-note-tools" role="group" aria-label={t('annot.selectionGroup')}>
    <div className="selection-colors">
      {annotationColorOptions.map((color) => <ColorDot key={color} color={color}
        label={t('annot.highlightColor', { color: colorName(color) })}
        disabled={!canAnnotate} onClick={() => void mark('highlight', color)} />)}
    </div>
    <IconButton label={t('annot.underlineSelection')} disabled={!canAnnotate} onClick={() => void mark('underline', activeColor)}>
      <Underline />
    </IconButton>
    <IconButton label={t('annot.strikethroughSelection')} disabled={!canAnnotate} onClick={() => void mark('strikethrough', activeColor)}>
      <Strikethrough />
    </IconButton>
    {canAddNote && <IconButton label={t('annot.addNoteSelection')} disabled={!canAnnotate} onClick={() => void mark('highlight', activeColor, true)}>
      <MessageSquarePlus />
    </IconButton>}
    <IconButton label={words[locale].add} disabled={!canAnnotate} onClick={() => void mark('highlight', activeColor, false, true)}>
      <CommonplaceAdd />
    </IconButton>
    <IconButton label={saved ? t('annot.removeWord') : t('annot.saveWord')} aria-pressed={saved}
      disabled={!selection.isSingleWord || !vocabReady || wordBusy || (!saved && pending && !result)}
      onClick={(event) => void bookmark(event.currentTarget)}><Bookmark fill={saved ? 'currentColor' : 'none'} /></IconButton>
    {canAddToGlossary && <IconButton label={t('glossary.addSelection')} onClick={() => {
      openGlossary({ documentId: documentMeta.id, addDraft: glossaryDraft });
      dismiss();
    }}><Glossary /></IconButton>}
    <IconButton label={t('annot.copyAsQuote')} onClick={() => void copyQuote()}>
      <CopyStateIcon copied={quoteCopied} icon={<TextQuote />} />
    </IconButton>
    <IconButton label={t('annot.copyOriginal')} onClick={() => void copy(selection.text, confirmOriginal)}>
      <CopyStateIcon copied={originalCopied} icon={<ClipboardType />} />
    </IconButton>
    <span className={status && feedback !== 'app.copied'
      ? 'selection-note-feedback translation-feedback' : 'visually-hidden'} role="status">
      {status}
    </span>
  </div>;
}
