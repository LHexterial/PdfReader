import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isMobileViewport, subscribeRuntimeViewport } from '../../platform/runtime';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { Presence } from '../../utils/presence';
import type { BackupPaneProps } from './SettingsDialog';
import type { SettingsCategory } from './shellActions';

const SettingsDialog = lazy(() => import('./SettingsDialog'));

const noopBackup: BackupPaneProps = { onRestored: async () => {}, onSync: async () => { throw new Error('Sync unavailable'); }, syncing: false };

/**
 * Owns the single settings dialog. `category` is the app's request (null = closed); the translation store's
 * `settingsOpen` flag (raised by every "Translation settings" entry point) opens the Translation & AI pane.
 */
export function SettingsHost({ category, onCategory, backup = noopBackup }: {
  category: SettingsCategory | null;
  onCategory: (category: SettingsCategory | null) => void;
  backup?: BackupPaneProps;
}) {
  const { settingsOpen } = useTranslationState();
  const translations = useTranslationActions();
  const mobile = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const active: SettingsCategory | null = settingsOpen ? 'translation' : category;
  const last = useRef<SettingsCategory>(active ?? 'general');
  if (active) last.current = active;
  // Every entry point names a pane, so narrow screens open the sheet on it; Back shows the category list.
  const [detail, setDetail] = useState(true);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (settingsOpen && category !== 'translation') onCategory('translation');
  }, [settingsOpen, category, onCategory]);
  useEffect(() => {
    const open = (event: Event) => onCategory((event as CustomEvent<SettingsCategory>).detail);
    window.addEventListener('lexipdf:open-settings', open);
    return () => window.removeEventListener('lexipdf:open-settings', open);
  }, [onCategory]);
  useEffect(() => {
    if (active && !wasOpen.current) setDetail(true);
    wasOpen.current = Boolean(active);
  }, [active]);

  const close = () => {
    if (settingsOpen) translations.closeSettings();
    onCategory(null);
  };
  const select = (next: SettingsCategory) => {
    setDetail(true);
    if (next === 'translation') translations.openSettings();
    else if (settingsOpen) translations.closeSettings();
    onCategory(next);
  };

  return <Presence show={Boolean(active)}>
    <Suspense fallback={null}>
      <SettingsDialog category={active ?? last.current} detail={!mobile || detail}
        onCategory={select} onBack={() => setDetail(false)} onClose={close} backup={backup} />
    </Suspense>
  </Presence>;
}
