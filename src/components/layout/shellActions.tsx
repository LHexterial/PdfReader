import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ComponentType, ReactNode } from 'react';
import {
  Images, ListStart, PanelRightDashed, Quote, ArrowLeft, ArrowRight, Bookmark, BookImage, BookOpenText, Columns2, Compass, DatabaseBackup, Download, FolderOpen, House, Keyboard, Languages,
  GalleryVerticalEnd, Moon, MoveHorizontal, PanelLeft, PanelRight, RotateCw, Rows2, Scan, Search, Settings, Sun, BookOpen, Command, X,
} from 'lucide-react';
import { openFigures } from '../../store/pagesView';
import { openCite } from '../../store/citeView';
import { toggleSkim, useSkimming } from '../../store/skimView';
import { toggleMarginNotes } from '../../store/marginNotesView';
import { openDeskSearch } from '../../store/deskSearchView';
import { openLibrary } from '../../store/libraryView';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { effectiveLampMode, useAmbienceRuntime } from '../../store/ambienceRuntime';
import { resolveAmbience, resolveBufferBarMode, shouldShowBufferBar } from '../../store/readerState';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import { countLeaves, MAX_WINDOWS } from '../../store/windowTree';
import type { ReadingTheme, Rotation } from '../../types';
import { normalizeRotation } from '../../core/pdf/zoom';
import { toggleAutoScroll, useAutoScrollActive } from '../viewer/autoScrollState';
import { requestFitColumn } from '../viewer/columnView';
import { AutoScroll, FitColumn, FocusMode, Glossary, GlossSuggest, InlineGloss, ReadingLamp, ReadingRuler, TrimMargins, WordKnown } from '../icons';
import { Buffers, ToolbarCustomize } from '../icons/phase17';
import { replayFirstSteps } from './firstStepsState';
import { sessionQueue } from '../../core/vocab/fsrs';
import { openReviewDeck } from '../vocab/reviewDeckState';

export type SettingsCategory = 'general' | 'reading' | 'ambience' | 'papers' | 'translation' | 'vocabulary' | 'backup' | 'shortcuts' | 'about';
export const settingsCategories = [
  'general', 'reading', 'ambience', 'papers', 'translation', 'vocabulary', 'backup', 'shortcuts', 'about',
] as const satisfies readonly SettingsCategory[];

/** App-level commands the shell can't reach through a store. Provided once by the workspace. */
export interface ShellCommands {
  openPicker: () => void;
  openSearch: () => void;
  openSettings: (category: SettingsCategory) => void;
  openCommandPalette: () => void;
  openBufferList: (anchor?: HTMLElement | null) => void;
  openToolbarEditor: () => void;
  toggleDesk?: () => void;
  switchDeskTab?: (tabId: string, documentId: string) => void;
  focused: boolean;
  toggleFocusMode: () => void;
  toggleLamp: () => void;
  toggleRuler: () => void;
  setTheme: (theme: ReadingTheme, origin?: HTMLElement | null) => void;
}

const ShellCommandsContext = createContext<ShellCommands | null>(null);
export function ShellCommandsProvider({ value, children }: { value: ShellCommands; children: ReactNode }) {
  return <ShellCommandsContext.Provider value={value}>{children}</ShellCommandsContext.Provider>;
}
export function useShellCommands() {
  return useContext(ShellCommandsContext);
}

export type ShellActionGroup = 'file' | 'history' | 'view' | 'reading' | 'windows' | 'annotations' | 'app' | 'theme';

export interface ShellAction {
  id: string;
  group: ShellActionGroup;
  label: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>;
  /** Display form, platform-neutral ("Ctrl / ⌘ + O"); rendered with platformShortcut(). */
  shortcut?: string;
  keys?: string;
  stateKind?: 'toggle' | 'radio';
  pressed?: boolean;
  /** Needs an open document; stays listed but explains why it is disabled (details §3.6). */
  needsDocument?: boolean;
  disabled?: boolean;
  badge?: number;
  /** Opens a dialog. */
  dialog?: boolean;
  run: (origin?: HTMLElement | null) => void;
}

const themeOptions = [
  { id: 'light', key: 'topbar.themeLight', Icon: Sun },
  { id: 'sepia', key: 'topbar.themeSepia', Icon: BookOpen },
  { id: 'dark', key: 'topbar.themeDark', Icon: Moon },
] as const satisfies readonly { id: ReadingTheme; key: MessageKey; Icon: unknown }[];
export { themeOptions };

/** Every action the old top bar offered, plus the app-level ones; shared by the "⋯" menu and the command palette. */
export function useShellActions(forToolbar = false, paletteIcons?: Pick<typeof import('../icons/library'), 'DeskSearch' | 'Collections'>): ShellAction[] {
  const { t } = useI18n();
  const commands = useShellCommands();
  const reader = useReaderActions();
  const translations = useTranslationActions();
  const { activeSelection } = useTranslationState();
  const bookmarks = useBookmarkActions();
  const { bookmarks: documentBookmarks } = useBookmarkStore();
  const annotations = useAnnotationActions();
  const { ready: annotationsReady, exporting } = useAnnotationStore();
  const vocab = useVocabActions();
  const { showInlineGloss, entries: vocabEntries } = useVocabStore();
  const reviewDue = useMemo(() => sessionQueue(vocabEntries, Date.now()).length, [vocabEntries]);
  const autoScrollActive = useAutoScrollActive();
  const runtime = useAmbienceRuntime();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const state = useReaderSelector(({ state, canGoBack, canGoForward }) => {
    const { preferences, opened, deskOpen } = state;
    const ambience = resolveAmbience(preferences);
    const windowCount = countLeaves(state.windowTree);
    return {
      opened: deskOpen ? null : opened, hasDocument: Boolean(opened), deskOpen, canGoBack, canGoForward,
      fitMode: preferences.fitMode, viewMode: preferences.viewMode, coverPage: Boolean(preferences.doublePageCover),
      rotation: preferences.rotation, theme: preferences.theme, trimMargins: Boolean(preferences.trimMargins),
      pageBookmarked: !deskOpen && documentBookmarks.some(({ pageNumber }) => pageNumber === state.currentPage),
      leftSidebarOpen: preferences.leftSidebarOpen, rightInspectorOpen: preferences.rightInspectorOpen,
      marginNotes: ambience.paper.marginNotes !== 'off', notesRoom: !!preferences.notesRoom,
      lampMode: ambience.lamp.mode, ruler: ambience.ruler.enabled,
      splitDisabled: windowCount >= MAX_WINDOWS,
      otherWindowCount: Math.max(0, windowCount - 1), bufferBarMode: resolveBufferBarMode(preferences),
      tabCount: state.tabs.length,
      suggestGlosses: Boolean(preferences.vocabulary?.suggestGlosses),
    };
  }, shallowEqual);
  const skimming = useSkimming();
  const lampOn = effectiveLampMode(state.lampMode, runtime) !== 'off';

  return useMemo(() => {
    const { opened } = state;
    const docOnly = !opened;
    const selection = !activeSelection && typeof window !== 'undefined' ? window.getSelection() : null;
    const anchor = selection?.anchorNode;
    const element = anchor instanceof Element ? anchor : anchor?.parentElement;
    const pdfText = element?.closest('.pdf-page, .textLayer') ? selection?.toString() : '';
    const rawDraft = (activeSelection?.cleanedText ?? pdfText ?? '').replace(/\s+/g, ' ').trim();
    const glossaryDraft = rawDraft.length > 0 && rawDraft.length <= 80 && rawDraft.split(' ').length <= 6 ? rawDraft : '';
    const tabsVisible = shouldShowBufferBar({
      tabCount: state.tabCount, deskOpen: state.deskOpen, focusMode: Boolean(commands?.focused),
      otherWindowCount: state.otherWindowCount, compactTouchUi, mode: state.bufferBarMode,
    });
    const list: ShellAction[] = [];
    const add = (action: ShellAction) => list.push(action);
    const settings = (category: Parameters<ShellCommands['openSettings']>[0]) => () => commands?.openSettings(category);

    add({ id: 'open', group: 'file', label: t('topbar.openLocal'), Icon: FolderOpen, shortcut: 'Ctrl / ⌘ + O',
      keys: 'Control+O Meta+O', run: () => commands?.openPicker() });
    add({ id: 'find', group: 'file', label: t('topbar.findInDoc'), Icon: Search, shortcut: 'Ctrl / ⌘ + F',
      keys: 'Control+F Meta+F', needsDocument: true, disabled: docOnly, run: () => commands?.openSearch() });
    add({ id: 'palette', group: 'file', label: t('topbar.commandPalette'), Icon: Command, shortcut: 'Ctrl / ⌘ + K',
      keys: 'Control+K Meta+K', dialog: true, run: () => commands?.openCommandPalette() });
    add({ id: 'buffers', group: 'file', label: t('buffers.switchAction'), Icon: Buffers, dialog: true,
      disabled: state.tabCount === 0, badge: tabsVisible ? undefined : state.tabCount,
      run: (anchor) => commands?.openBufferList(anchor) });

    // The palette supplies its own lazy icons so these commands stay out of the toolbar and overflow menu.
    if (paletteIcons) {
      add({ id: 'search-everything', group: 'file', label: t('palette.searchEverything'), Icon: paletteIcons.DeskSearch,
        shortcut: 'Ctrl / ⌘ + Shift + F', dialog: true, run: () => openDeskSearch({ scope: 'everything' }) });
      add({ id: 'open-library', group: 'file', label: t('palette.openLibrary'), Icon: paletteIcons.Collections,
        run: () => { openLibrary(); if (opened) window.dispatchEvent(new CustomEvent('lexipdf:open-desk')); } });
    }

    add({ id: 'history-back', group: 'history', label: t('topbar.historyBack'), Icon: ArrowLeft, shortcut: 'Alt + ←',
      needsDocument: true, disabled: docOnly || !state.canGoBack, run: () => reader.goBack() });
    add({ id: 'history-forward', group: 'history', label: t('topbar.historyForward'), Icon: ArrowRight, shortcut: 'Alt + →',
      needsDocument: true, disabled: docOnly || !state.canGoForward, run: () => reader.goForward() });

    add({ id: 'sidebar', group: 'view', label: t('shell.navPanel'), Icon: PanelLeft,
      shortcut: 'Ctrl / ⌘ + \\', needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.leftSidebarOpen,
      run: () => reader.setPreferences({ leftSidebarOpen: !state.leftSidebarOpen }) });
    add({ id: 'inspector', group: 'view', label: t('shell.inspectorPanel'),
      Icon: PanelRight, shortcut: 'Ctrl / ⌘ + Shift + \\', needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.rightInspectorOpen,
      run: () => reader.setPreferences({ rightInspectorOpen: !state.rightInspectorOpen }) });
    add({ id: 'fit-width', group: 'view', label: t('topbar.fitWidth'), Icon: MoveHorizontal, shortcut: 'W', keys: 'W',
      needsDocument: true, disabled: docOnly, stateKind: 'radio', pressed: state.fitMode === 'fit-width',
      run: () => reader.setPreferences({ fitMode: 'fit-width' }) });
    add({ id: 'fit-page', group: 'view', label: t('topbar.fitPage'), Icon: Scan, shortcut: 'F', keys: 'F',
      needsDocument: true, disabled: docOnly, stateKind: 'radio', pressed: state.fitMode === 'fit-page',
      run: () => reader.setPreferences({ fitMode: 'fit-page' }) });
    add({ id: 'fit-column', group: 'view', label: t('topbar.fitColumn'), Icon: FitColumn, shortcut: 'Shift + W', keys: 'Shift+W',
      needsDocument: true, disabled: docOnly, run: () => requestFitColumn() });
    add({ id: 'trim-margins', group: 'view', label: t('topbar.trimMargins'), Icon: TrimMargins,
      needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.trimMargins,
      run: () => reader.setPreferences({ trimMargins: !state.trimMargins }) });
    add({ id: 'two-page', group: 'view', label: t('topbar.twoPage'), Icon: BookOpenText, needsDocument: true, disabled: docOnly,
      stateKind: 'toggle', pressed: state.viewMode === 'double',
      run: () => reader.setPreferences({ viewMode: state.viewMode === 'single' ? 'double' : 'single' }) });
    if (state.viewMode === 'double') add({ id: 'cover', group: 'view', label: t('topbar.separateCover'), Icon: BookImage,
      needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.coverPage,
      run: () => reader.setPreferences({ doublePageCover: !state.coverPage }) });
    add({ id: 'rotate', group: 'view', label: t('topbar.rotateCw'), Icon: RotateCw, shortcut: 'R', keys: 'R',
      needsDocument: true, disabled: docOnly,
      run: () => reader.setPreferences({ rotation: normalizeRotation(state.rotation + 90) as Rotation }) });

    add({ id: 'margin-notes', group: 'reading', label: t('margin.toggle'), Icon: PanelRightDashed,
      shortcut: 'N', keys: 'N', needsDocument: true, disabled: docOnly, stateKind: 'toggle',
      pressed: state.marginNotes, run: toggleMarginNotes });
    add({ id: 'skim', group: 'reading', label: t('skim.toggle'), Icon: ListStart,
      shortcut: 'Shift + S', keys: 'Shift+S', needsDocument: true, disabled: docOnly, stateKind: 'toggle',
      pressed: skimming, run: () => toggleSkim(undefined) });
    if (paletteIcons) {
      add({ id: 'figures', group: 'view', label: t('figures.open'), Icon: Images,
        needsDocument: true, disabled: docOnly, run: () => openFigures() });
      add({ id: 'cite', group: 'file', label: t('cite.menu'), Icon: Quote, dialog: true,
        needsDocument: true, disabled: docOnly, run: () => { if (opened) openCite(opened.docMeta.id); } });
      add({ id: 'notes-room', group: 'view', label: t('zoom.roomForNotes'), Icon: PanelRightDashed,
        needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.notesRoom,
        run: () => reader.setPreferences({ notesRoom: !state.notesRoom }) });
    }
    add({ id: 'lamp', group: 'reading', label: t('cmd.readingLamp'), Icon: ReadingLamp, shortcut: 'L', keys: 'L',
      needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: lampOn, run: () => commands?.toggleLamp() });
    add({ id: 'ruler', group: 'reading', label: t('cmd.readingRuler'), Icon: ReadingRuler, shortcut: 'Shift + L', keys: 'Shift+L',
      needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.ruler, run: () => commands?.toggleRuler() });
    add({ id: 'auto-scroll', group: 'reading', label: t('autoScroll.label'), Icon: AutoScroll, shortcut: 'Shift + A',
      keys: 'Shift+A', needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: autoScrollActive, run: () => toggleAutoScroll() });
    add({ id: 'gloss', group: 'reading', label: t('annot.inlineGloss'), Icon: InlineGloss, shortcut: 'G', keys: 'G',
      stateKind: 'toggle', pressed: showInlineGloss, run: () => vocab.setInlineGloss(!showInlineGloss) });
    add({ id: 'suggested-glosses', group: 'reading', label: t('palette.suggestedGlosses'), Icon: GlossSuggest,
      stateKind: 'toggle', pressed: state.suggestGlosses,
      run: () => {
        const current = resolveVocabulary(reader.getReaderState().preferences.vocabulary);
        const nextOn = !current.suggestGlosses;
        reader.setPreferences({
          vocabulary: {
            ...current,
            suggestGlosses: nextOn,
            ...(nextOn && !current.glossTier ? { glossTier: 'cet6' as const } : {}),
          },
        });
      } });
    add({ id: 'review', group: 'reading', label: t('review.title'), Icon: GalleryVerticalEnd, dialog: true,
      badge: reviewDue || undefined, run: () => openReviewDeck() });
    add({ id: 'preview-words', group: 'reading', label: t('palette.previewWords'), Icon: WordKnown,
      needsDocument: true, disabled: docOnly, dialog: true,
      run: () => {
        if (!opened) return;
        const documentId = opened.docMeta.id;
        void import('../learning/VocabularyRuntime').then(async ({ ensureReadingLevel }) => {
          const currentState = reader.getReaderState();
          if (currentState.opened?.docMeta.id !== documentId || currentState.deskOpen) return;
          const level = await ensureReadingLevel(documentId, {
            opened: currentState.opened,
            vocabulary: currentState.preferences.vocabulary,
            patchDocumentMeta: reader.patchDocumentMeta,
          });
          if (reader.getReaderState().opened?.docMeta.id !== documentId) return;
          openReviewDeck({ mode: 'preview', documentId, lemmas: level?.hardWords ?? [] });
        });
      } });
    add({ id: 'open-glossary', group: 'reading', label: t('palette.openGlossary'), Icon: Glossary,
      needsDocument: true, disabled: docOnly,
      run: () => { if (opened) void import('../../store/glossaryView').then(({ openGlossary }) => openGlossary({ documentId: opened.docMeta.id })); } });
    add({ id: 'add-to-glossary', group: 'reading', label: t('palette.addToGlossary'), Icon: Glossary,
      needsDocument: true, disabled: docOnly || !glossaryDraft,
      run: () => { if (opened && glossaryDraft) void import('../../store/glossaryView').then(({ openGlossary }) => openGlossary({ documentId: opened.docMeta.id, addDraft: glossaryDraft })); } });
    add({ id: 'focus', group: 'reading', label: t('shell.focusMode'), Icon: FocusMode, shortcut: 'Shift + F', keys: 'Shift+F',
      needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: Boolean(commands?.focused),
      run: () => commands?.toggleFocusMode() });
    add({ id: 'bookmark', group: 'reading', label: t('shell.pageBookmark'),
      Icon: Bookmark, shortcut: 'B', keys: 'B', needsDocument: true, disabled: docOnly, stateKind: 'toggle', pressed: state.pageBookmarked,
      run: () => {
        const { opened, deskOpen, currentPage } = reader.getReaderState();
        if (opened && !deskOpen) {
          void bookmarks.togglePage(opened.docMeta.id, currentPage, t('bookmarks.defaultTitle', { page: currentPage }));
        }
      } });

    if (!compactTouchUi || forToolbar) {
      add({ id: 'split-vertical', group: 'windows', label: t('windows.splitVertical'), Icon: Columns2, shortcut: 'Alt + W  V',
        needsDocument: true, disabled: docOnly || state.splitDisabled || compactTouchUi, run: () => reader.splitWindow('vertical') });
    }
    if (!compactTouchUi) {
      add({ id: 'split-horizontal', group: 'windows', label: t('windows.splitHorizontal'), Icon: Rows2, shortcut: 'Alt + W  S',
        needsDocument: true, disabled: docOnly || state.splitDisabled, run: () => reader.splitWindow('horizontal') });
    }

    add({ id: 'export', group: 'annotations', label: t('annot.exportPdf'), Icon: Download, needsDocument: true,
      disabled: docOnly || !annotationsReady || exporting, run: () => { if (opened) void annotations.exportPdf(opened); } });
    add({ id: 'customize-toolbar', group: 'annotations', label: t('toolbar.customizeAction'), Icon: ToolbarCustomize,
      needsDocument: true, disabled: docOnly, dialog: true, run: () => commands?.openToolbarEditor() });

    add({ id: 'settings', group: 'app', label: t('topbar.settings'), Icon: Settings, dialog: true, run: settings('general') });
    add({ id: 'translation-settings', group: 'app', label: t('topbar.translationSettings'), Icon: Languages, dialog: true,
      run: () => translations.openSettings() });
    add({ id: 'vocabulary-settings', group: 'app', label: t('palette.vocabularySettings'), Icon: GlossSuggest, dialog: true,
      run: settings('vocabulary') });
    add({ id: 'backup', group: 'app', label: t('topbar.backupRestore'), Icon: DatabaseBackup, dialog: true, run: settings('backup') });
    add({ id: 'shortcuts', group: 'app', label: t('topbar.shortcuts'), Icon: Keyboard, shortcut: '?', keys: '?', dialog: true,
      run: settings('shortcuts') });
    add({ id: 'first-steps', group: 'app', label: t('onboarding.replay'), Icon: Compass,
      run: () => {
        replayFirstSteps();
        if (state.hasDocument && !state.deskOpen) reader.openDesk();
      } });
    if (state.hasDocument) add({ id: 'desk', group: 'app', label: t('tabs.home'), Icon: House, stateKind: 'toggle', pressed: state.deskOpen,
      run: commands?.toggleDesk ?? (state.deskOpen ? reader.closeDesk : reader.openDesk) });
    add({ id: 'close', group: 'app', label: t('topbar.closeDoc'), Icon: X, needsDocument: true, disabled: docOnly,
      run: () => reader.closeDocument() });

    for (const { id, key, Icon } of themeOptions) {
      add({ id: `theme-${id}`, group: 'theme', label: t('cmd.theme', { theme: t(key) }), Icon, stateKind: 'radio', pressed: state.theme === id,
        run: (origin) => commands?.setTheme(id, origin) });
    }
    return list;
  }, [t, commands, reader, translations, activeSelection, annotations, annotationsReady, exporting, vocab, showInlineGloss, reviewDue,
    autoScrollActive, compactTouchUi, forToolbar, paletteIcons, state, lampOn, skimming, bookmarks]);
}
