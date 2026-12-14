import { lazy, Suspense, useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronLeft, DatabaseBackup, FileText, Info, Keyboard, Languages, Settings, SlidersHorizontal, BookOpen, X } from 'lucide-react';
import { GlossSuggest } from '../icons';
import { useSlidingIndicator } from '../../utils/slidingIndicator';
import { useI18n } from '../../i18n';
import type { SyncResult, SyncSettings } from '../../types';
import { useModalDialog, usePresenceClosing } from '../../utils/presence';
import { shortcutsDialogId } from '../../utils/shortcuts';
import { IconButton, onDialogBackdropClick } from './controls';
import { settingsCategories } from './shellActions';
import type { SettingsCategory } from './shellActions';
import '../ornaments/ornaments.css';
import './settings.css';

/* Each pane keeps its own chunk, so opening one category never loads the others' code. */
const PreferencesContent = lazy(() => import('./AmbienceSettingsPanel')
  .then(({ PreferencesContent }) => ({ default: PreferencesContent })));
const TranslationSettingsContent = lazy(() => import('../translation/TranslationSettingsModal')
  .then(({ TranslationSettingsContent }) => ({ default: TranslationSettingsContent })));
const WorkspaceBackupContent = lazy(() => import('./WorkspaceBackupModal')
  .then(({ WorkspaceBackupContent }) => ({ default: WorkspaceBackupContent })));
const ShortcutsContent = lazy(() => import('./ShortcutsModal')
  .then(({ ShortcutsContent }) => ({ default: ShortcutsContent })));

const VocabularySettings = lazy(() => import('./VocabularySettings'));
const AboutPane = lazy(() => import('./AboutPane'));

const categoryIcons = {
  general: Settings, reading: BookOpen, ambience: SlidersHorizontal, papers: FileText,
  translation: Languages, vocabulary: GlossSuggest, backup: DatabaseBackup, shortcuts: Keyboard, about: Info,
} as const;

/** The id of each pane's title; the dialog takes its accessible name from the pane it shows. */
export const settingsTitleIds: Record<SettingsCategory, string> = {
  general: 'settings-general-title', reading: 'settings-reading-title', ambience: 'ambience-panel-title',
  papers: 'settings-papers-title', translation: 'translation-settings-title', vocabulary: 'settings-vocabulary-title',
  backup: 'backup-dialog-title', shortcuts: 'shortcuts-title', about: 'settings-about-title',
};

export interface BackupPaneProps {
  onRestored: () => Promise<void>;
  onSync: (settings: SyncSettings) => Promise<SyncResult>;
  syncing: boolean;
}

/**
 * One settings dialog (Phase 16 §2.5.4): categories on the left, the chosen pane on the right. On narrow screens it is a
 * two-level page: the category list, then the pane with a back button. The old entry points open their category directly.
 */
export default function SettingsDialog({ category, detail, onCategory, onBack, onClose, backup }: {
  category: SettingsCategory;
  /** Narrow screens: true shows the pane, false the category list. Wide screens show both. */
  detail: boolean;
  onCategory: (category: SettingsCategory) => void;
  onBack: () => void;
  onClose: () => void;
  backup: BackupPaneProps;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);
  const closing = usePresenceClosing();
  const track = useRef<HTMLDivElement>(null);
  const indicator = useSlidingIndicator(track, '[aria-selected="true"]', category);
  useLayoutEffect(() => {
    const nav = dialog.current?.querySelector<HTMLElement>('.settings-nav');
    if (closing || !nav) return;
    const target = detail && getComputedStyle(nav).display === 'none'
      ? dialog.current?.querySelector<HTMLElement>('.settings-content')
      : nav.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
    target?.focus({ preventScroll: true });
  }, [closing, detail]);
  const select = (next: SettingsCategory) => {
    onCategory(next);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('.settings-content')?.focus({ preventScroll: true }));
  };
  const navKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = settingsCategories.length - 1;
    const next = event.key === 'ArrowDown' ? (index + 1) % (last + 1) : event.key === 'ArrowUp' ? (index + last) % (last + 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    onCategory(settingsCategories[next]);
    dialog.current?.querySelector<HTMLButtonElement>(`#settings-nav-${settingsCategories[next]}`)?.focus();
  };

  return <dialog ref={dialog} id={category === 'shortcuts' ? shortcutsDialogId : 'reader-settings'}
    className="settings-dialog scroll-area" data-view={detail ? 'detail' : 'list'}
    aria-labelledby={detail ? settingsTitleIds[category] : 'settings-dialog-title'}
    onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="settings-content-bar">
      <button type="button" className="settings-back" onClick={onBack}><ChevronLeft aria-hidden="true" />{t('prefs.back')}</button>
      <IconButton className="settings-close" label={t('prefs.close')} onClick={onClose}><X /></IconButton>
    </div>
    <nav className="settings-nav scroll-area" aria-labelledby="settings-dialog-title">
      <h2 id="settings-dialog-title">{t('prefs.title')}</h2>
      <div className="indicator-track" ref={track} role="tablist" aria-orientation="vertical" aria-label={t('prefs.categories')}>
        <span className="sliding-indicator" ref={indicator} data-target={category} aria-hidden="true" />
        {settingsCategories.map((id, index) => {
          const Icon = categoryIcons[id];
          return <button key={id} type="button" role="tab" id={`settings-nav-${id}`} aria-selected={id === category}
            aria-controls="settings-content" tabIndex={id === category ? 0 : -1}
            onClick={() => select(id)} onKeyDown={(event) => navKeys(event, index)}>
            <Icon aria-hidden="true" />{t(`prefs.category.${id}`)}
          </button>;
        })}
      </div>
    </nav>
    <div className="settings-content scroll-area" id="settings-content" role="tabpanel" tabIndex={-1}
      aria-labelledby={settingsTitleIds[category]}>
      <Suspense fallback={<div className="settings-pane-loading" aria-hidden="true" />}>
        {(category === 'general' || category === 'reading' || category === 'ambience' || category === 'papers')
          && <PreferencesContent category={category} onClose={onClose} />}
        {category === 'translation' && <TranslationSettingsContent onClose={onClose} />}
        {category === 'vocabulary' && <VocabularySettings titleId={settingsTitleIds.vocabulary}
          onOpenAmbience={() => onCategory('ambience')} />}
        {category === 'backup' && <WorkspaceBackupContent onClose={onClose} {...backup} />}
        {category === 'shortcuts' && <ShortcutsContent />}
        {category === 'about' && <AboutPane titleId={settingsTitleIds.about} />}
      </Suspense>
    </div>
  </dialog>;
}
