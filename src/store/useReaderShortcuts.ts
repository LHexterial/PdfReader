import { navigateMarginNotes, runSelectionNote, toggleMarginNotes } from './marginNotesView';
import { toggleSkim } from './skimView';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { isSingleWord, wordQuery } from '../core/text/cleanPdfText';
import { getLemmaCandidates } from '../core/text/lemmatizer';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import { peekPageLayout } from '../core/pdf/paragraphCache';
import { normalizeRotation, stepScale } from '../core/pdf/zoom';
import type { useI18n } from '../i18n';
import type { ReaderPreferences, Rotation } from '../types';
import { getSelectionReader } from '../utils/readerDom';
import { pdfSelectionSignature, readPdfSelection } from '../utils/selection';
import { announceKnown, getWordMarkInputs } from './wordMarkSources';
import { commandKeys, documentSearchSelector, getReaderShortcut, isWindowChordModifier } from '../utils/shortcuts';
import type { CommandKey } from '../utils/shortcuts';
import { getAutoScroll, stopAutoScroll, toggleAutoScrollPlaying } from '../components/viewer/autoScrollState';
import { requestFitColumn } from '../components/viewer/columnView';
import { openDeskSearch } from './deskSearchView';
import type { OpenDocument, ReaderTab } from './readerState';
import type { useAnnotationActions } from './useAnnotationStore';
import type { useBookmarkActions } from './useBookmarkStore';
import type { HistoryActions } from './useHistoryStore';
import type { useReaderActions } from './useReaderStore';
import type { useTranslationActions } from './useTranslationStore';
import type { useVocabActions } from './useVocabStore';

interface ReaderShortcutOptions {
  readerActions: Pick<ReturnType<typeof useReaderActions>,
    'splitWindow' | 'focusWindowDirection' | 'cycleWindow' | 'closeWindow' | 'onlyWindow' | 'equalizeSplits'
    | 'switchTab' | 'getReaderState' | 'getOpenedDocument' | 'changeQuery' | 'setPreferences'
    | 'goToPage' | 'goBack' | 'goForward'>;
  annotationActions: ReturnType<typeof useAnnotationActions>;
  bookmarkActions: ReturnType<typeof useBookmarkActions>;
  history: HistoryActions;
  translations: ReturnType<typeof useTranslationActions>;
  vocab: ReturnType<typeof useVocabActions>;
  t: ReturnType<typeof useI18n>['t'];
  opened: OpenDocument | null;
  preferences: ReaderPreferences;
  tabs: readonly ReaderTab[];
  activeTabId: string | null;
  activeWindowId: string | null;
  deskOpen: boolean;
  focused: boolean;
  immersive: boolean;
  canUseWindowChord: boolean;
  shortcutsOpen: boolean;
  openPicker: () => void;
  openSearch: () => void;
  openShortcuts: () => void;
  setShortcutsOpen: (open: boolean) => void;
  setImmersiveChrome: (open: boolean) => void;
  setFocusSearch: (request: { id: 'focus-search-query'; instance: number }) => void;
  toggleFocusMode: () => void;
  toggleLamp: () => void;
  toggleRuler: () => void;
  toggleAutoScroll: () => void;
  openCommandPalette: () => void;
}

export function useReaderShortcuts({
  readerActions, annotationActions, bookmarkActions, history, translations, vocab, t,
  opened, preferences, tabs, activeTabId, activeWindowId, deskOpen, focused, immersive,
  canUseWindowChord, shortcutsOpen, openPicker, openSearch, openShortcuts, setShortcutsOpen,
  setImmersiveChrome, setFocusSearch, toggleFocusMode, toggleLamp, toggleRuler, toggleAutoScroll, openCommandPalette,
}: ReaderShortcutOptions) {
  const {
    splitWindow, focusWindowDirection, cycleWindow, closeWindow, onlyWindow, equalizeSplits,
    switchTab, getReaderState, getOpenedDocument, changeQuery, setPreferences, goToPage, goBack, goForward,
  } = readerActions;
  const quickHighlightPending = useRef(false);
  const [windowChord, setWindowChord] = useState(false);
  const windowChordTimer = useRef<number | undefined>(undefined);
  const clearWindowChord = useCallback(() => {
    window.clearTimeout(windowChordTimer.current);
    windowChordTimer.current = undefined;
    setWindowChord(false);
  }, []);
  useLayoutEffect(() => {
    if (!canUseWindowChord) clearWindowChord();
  }, [canUseWindowChord, clearWindowChord]);

  const handleWindowChord = useEffectEvent((event: KeyboardEvent) => {
    if (!canUseWindowChord || windowChordTimer.current === undefined
      || isWindowChordModifier(event.key)) return;
    clearWindowChord();
    const shortcut = getReaderShortcut(event, true);
    if (!shortcut) return;
    // Handle chord keys before target handlers and the Escape listeners on document.
    event.preventDefault();
    event.stopPropagation();
    switch (shortcut.command) {
      case 'split-vertical': splitWindow('vertical'); break;
      case 'split-horizontal': splitWindow('horizontal'); break;
      case 'window-left': focusWindowDirection('left'); break;
      case 'window-down': focusWindowDirection('down'); break;
      case 'window-up': focusWindowDirection('up'); break;
      case 'window-right': focusWindowDirection('right'); break;
      case 'window-next': cycleWindow(1); break;
      case 'window-prev': cycleWindow(-1); break;
      case 'window-close': closeWindow(); break;
      case 'window-only': onlyWindow(); break;
      case 'window-equalize': equalizeSplits(); break;
      case 'escape': break;
    }
  });

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    const transSnap = translations.getSnapshot();
    const selWord = transSnap.popoverOpen && transSnap.activeSelection?.isSingleWord
      ? wordQuery(transSnap.activeSelection.cleanedText) : '';
    const lookupWordOpen = Boolean(selWord && isSingleWord(selWord) && /^[a-z][a-z'\u2019-]{1,47}$/i.test(selWord));
    const shortcut = getReaderShortcut(event, false, lookupWordOpen);
    if (!shortcut) return;
    const { command } = shortcut;
    if (command === 'window-prefix') {
      if (!canUseWindowChord) return;
      event.preventDefault();
      setWindowChord(true);
      windowChordTimer.current = window.setTimeout(clearWindowChord, 1800);
      return;
    }
    if (command === 'shortcuts') {
      event.preventDefault();
      if (shortcutsOpen) setShortcutsOpen(false);
      else openShortcuts();
      return;
    }
    if (command === 'open') {
      event.preventDefault();
      openPicker();
      return;
    }
    if (command === 'command-palette') {
      event.preventDefault();
      openCommandPalette();
      return;
    }
    if (command === 'desk-search') {
      event.preventDefault();
      openDeskSearch({ scope: 'everything' });
      return;
    }
    if (command === 'switch-tab' || command === 'prev-tab' || command === 'next-tab') {
      if (command !== 'switch-tab' && tabs.length < 2) return;
      const currentIndex = tabs.findIndex((tab) => tab.tabId === activeTabId);
      const offset = command === 'prev-tab' ? -1 : 1;
      const index = command === 'switch-tab' ? shortcut.index : (currentIndex + offset + tabs.length) % tabs.length;
      const targetTab = tabs[index];
      if (!targetTab) return;
      event.preventDefault();
      void switchTab(targetTab.tabId);
      return;
    }
    if (!opened || deskOpen) return;
    // Phase 28 R10 · registry commands load with the catalogue on first use.
    if (commandKeys.includes(command as CommandKey)) {
      const ctx = { documentId: opened.docMeta.id, paneId: activeWindowId ?? undefined, locale: document.documentElement.lang };
      void import('../core/commands/catalogue').then(({ runKey }) => runKey(command as CommandKey, ctx));
      event.preventDefault();
      return;
    }
    if (command === 'auto-scroll-space') {
      // With auto-scroll off, useHandPan handles Space + drag.
      if (!getAutoScroll().active) return;
      toggleAutoScrollPlaying();
      event.preventDefault();
      return;
    }
    const currentState = getReaderState();
    const { currentPage, effectiveScale, searchQuery } = currentState;
    if (command === 'highlight') {
      const { ready, activeTool } = annotationActions.getSnapshot();
      if (!ready || activeTool !== 'select' || quickHighlightPending.current) return;
      const selectionReader = getSelectionReader();
      if (selectionReader?.dataset.windowId && selectionReader.dataset.windowId !== activeWindowId) return;
      const selection = readPdfSelection(window.getSelection(), (page) =>
        peekPageLayout(opened.pdfDoc, opened.instance, page));
      if (!selection?.normalizedRects.length) return;
      const signature = pdfSelectionSignature(selection);
      const { popoverOpen, activeSelection, settings } = translations.getSnapshot();
      if (popoverOpen) {
        if (!activeSelection || pdfSelectionSignature(activeSelection) !== signature) return;
      } else if (settings.autoPopupOnSelect) return;

      quickHighlightPending.current = true;
      void annotationActions.create({
        documentId: opened.docMeta.id, pageNumber: selection.pageNumber, kind: 'highlight', color: shortcut.color,
        rects: selection.normalizedRects, quote: selection.copyText ?? selection.cleanedText, comment: '',
      }).then((note) => {
        if (!note || getOpenedDocument()?.instance !== opened.instance) return;
        annotationActions.setColor(shortcut.color);
        const current = readPdfSelection();
        if (current && getSelectionReader() === selectionReader && pdfSelectionSignature(current) === signature) {
          window.getSelection()?.removeAllRanges();
        }
        if (translations.getSnapshot().activeSelection === activeSelection) translations.dismissPopover();
      }).finally(() => { quickHighlightPending.current = false; });
    } else if (command === 'escape') {
      const { activeTool, activePopover } = annotationActions.getSnapshot();
      // After overlay handlers, Escape stops auto-scroll before clearing reader tools.
      if (getAutoScroll().active) stopAutoScroll();
      else if (activeTool !== 'select') {
        annotationActions.setTool('select');
        translations.dismissPopover();
      } else if (activePopover) annotationActions.closePopover();
      else if (translations.getSnapshot().popoverOpen) {
        annotationActions.setTool('select');
        translations.dismissPopover();
      } else if (immersive && !document.querySelector('dialog[open]')) setImmersiveChrome(false);
      else return;
    } else if (command === 'undo' || command === 'redo') {
      const documentId = opened.docMeta.id;
      void annotationActions.flushComments(documentId).then(() => history[command](documentId));
    } else if (command === 'search') {
      const searchInput = [document.activeElement, event.target].find((input): input is HTMLInputElement =>
        input instanceof HTMLInputElement && input.matches(documentSearchSelector));
      if (searchInput) {
        openDeskSearch({ scope: 'everything', query: searchInput.value });
      } else {
        const selectionWindow = getSelectionReader()?.dataset.windowId;
        const selectedText = (!selectionWindow || selectionWindow === activeWindowId)
          ? readPdfSelection()?.cleanedText.trim().replace(/\s+/g, ' ').slice(0, 200).trimEnd() : undefined;
        if (selectedText && selectedText !== searchQuery) changeQuery(selectedText);
        if (focused) setFocusSearch({ id: 'focus-search-query', instance: opened.instance });
        else openSearch();
      }
    } else if (command === 'focus-page-input') {
      if (focused || immersive) return;
      const input = document.querySelector<HTMLInputElement>('#reader-page-number');
      input?.focus({ preventScroll: true });
      input?.select();
    } else if (command === 'toggle-left-sidebar') {
      if (focused) return;
      setPreferences({ leftSidebarOpen: !preferences.leftSidebarOpen });
    } else if (command === 'toggle-right-inspector') {
      if (focused) return;
      setPreferences({ rightInspectorOpen: !preferences.rightInspectorOpen });
    } else if (command === 'rotate-cw') {
      setPreferences({ rotation: normalizeRotation(preferences.rotation + 90) as Rotation });
    } else if (command === 'previous' || command === 'next') {
      const page = currentPage + (command === 'previous' ? -1 : 1);
      if (page >= 1 && page <= opened.docMeta.numPages) goToPage(page, undefined, undefined, true);
    } else if (command === 'history-back') {
      goBack();
    } else if (command === 'history-forward') {
      goForward();
    } else if (command === 'bookmark') {
      void bookmarkActions.togglePage(
        opened.docMeta.id,
        currentPage,
        t('bookmarks.defaultTitle', { page: currentPage }),
      );
    } else if (command === 'know-word' || command === 'save-word') {
      if (!lookupWordOpen) return;
      const { activeSelection, result, pending } = translations.getSnapshot();
      if (!activeSelection) return;
      const normalized = normalizeVocabWord(selWord);
      const candidates = getLemmaCandidates(normalized);
      const lemma = normalizeVocabWord(result?.lemma ?? '') || candidates[0] || normalized;
      const matchedKnownLemma = () => {
        const { known } = getWordMarkInputs(opened.docMeta.id);
        return known.has(lemma) ? lemma : candidates.find(c => known.has(c));
      };
      if (command === 'save-word') {
        const canSave = () => vocab.getSnapshot().ready && !vocab.isSaved(selWord) && !matchedKnownLemma();
        if ((pending && !result) || !canSave()) return;
        const save = (summaryZh = '') => {
          if (!canSave()) return;
          void vocab.save({
            word: selWord, lemma, phonetic: result?.phonetic, audioUrl: result?.audioUrl,
            summaryZh, contextualNote: result?.contextualNote,
            contextSentence: activeSelection.contextSentence ?? result?.contextSentence, documentId: opened.docMeta.id,
            documentName: opened.docMeta.name, pageNumber: activeSelection.pageNumber,
            rects: activeSelection.normalizedRects,
          });
        };
        if (result?.summaryZh) save(result.summaryZh);
        else void import('../core/vocab/wordTiers')
          .then(({ lookupShortMeaning }) => lookupShortMeaning(normalized, lemma))
          .then(save, () => save());
      } else {
        void import('./useKnownWords').then(async ({ loadKnownWords, markKnown, markUnknown }) => {
          await loadKnownWords();
          const matchedKnown = matchedKnownLemma();
          if (matchedKnown) {
            await markUnknown(matchedKnown);
          } else {
            await markKnown(lemma, 'reader');
            announceKnown({
              lemma, documentId: opened.docMeta.id, pageNumber: activeSelection.pageNumber,
              rects: activeSelection.normalizedRects,
            });
          }
        });
      }
    } else if (command === 'gloss') {
      vocab.setInlineGloss(!vocab.getSnapshot().showInlineGloss);
    } else if (command === 'toggle-focus-mode') {
      toggleFocusMode();
    } else if (command === 'margin-note-or-toggle') {
      if (!runSelectionNote()) toggleMarginNotes();
    } else if (command === 'next-margin-note' || command === 'previous-margin-note') {
      if (!navigateMarginNotes(command === 'next-margin-note' ? 1 : -1)) return;
    } else if (command === 'toggle-skim') {
      toggleSkim(undefined);
    } else if (command === 'toggle-lamp') {
      toggleLamp();
    } else if (command === 'toggle-ruler') {
      toggleRuler();
    } else if (command === 'toggle-auto-scroll') {
      toggleAutoScroll();
    } else if (command === 'fit-column') {
      requestFitColumn();
    } else if (command === 'fit-width' || command === 'fit-page') {
      setPreferences({ fitMode: command });
    } else {
      const scale = command === 'reset-zoom' ? 1
        : stepScale(effectiveScale, command === 'zoom-in' ? 1 : -1, currentState.preferences.zoomStepPercent);
      if (scale !== effectiveScale || command === 'reset-zoom') setPreferences({ fitMode: 'manual', scale });
    }
    event.preventDefault();
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleShortcut(event);
    const onWindowChord = (event: KeyboardEvent) => handleWindowChord(event);
    window.addEventListener('keydown', onWindowChord, true);
    window.addEventListener('blur', clearWindowChord);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onWindowChord, true);
      window.removeEventListener('blur', clearWindowChord);
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(windowChordTimer.current);
    };
  }, [clearWindowChord]);

  return { windowChord };
}
