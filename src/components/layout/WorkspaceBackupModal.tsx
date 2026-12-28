import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { useEffect, useRef, useState } from 'react';
import { Download, TriangleAlert, Upload } from 'lucide-react';
import {
  createWorkspaceBackup, getWorkspaceStats, parseWorkspaceBackup, restoreWorkspaceBackup,
} from '../../core/storage/backup';
import type { WorkspaceStats } from '../../core/storage/backup';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import type { BackupImportMode, SyncResult, SyncSettings, WorkspaceBackupV1 } from '../../types';
import { shareOrDownloadFile } from '../../utils/download';
import papersSettle from '../ornaments/art/papers-settle.svg?raw';
import spotBackup from '../ornaments/art/spot-backup.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { WorkspaceCloudSync } from './WorkspaceCloudSync';
import './WorkspaceBackupModal.css';

const tabs = ['cloud', 'local'] as const;

/** The “Backup & sync” pane of the settings dialog. */
export function WorkspaceBackupContent({
  onClose,
  onRestored,
  onSync,
  syncing,
}: {
  onClose: () => void;
  onRestored: () => Promise<void>;
  onSync: (settings: SyncSettings) => Promise<SyncResult>;
  syncing: boolean;
}) {
  const { locale, t } = useI18n();
  const translations = useOptionalTranslationActions();
  const { flushProgress } = useReaderStore();
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<typeof tabs[number]>('cloud');
  const [stats, setStats] = useState<WorkspaceStats>();
  const [includeApiKey, setIncludeApiKey] = useState(false);
  const [includeChats, setIncludeChats] = useState(false);
  const [includeReadingStats, setIncludeReadingStats] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [preview, setPreview] = useState<WorkspaceBackupV1>();
  const [mode, setMode] = useState<BackupImportMode>('merge');
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoreCount, setRestoreCount] = useState(0);

  function selectTab(next: typeof tabs[number]) {
    if (tab === next) return;
    setTab(next);
    setRestoreCount(0);
  }

  useEffect(() => {
    if (tab !== 'local' || syncing) return;
    let live = true;
    void getWorkspaceStats().then((result) => {
      if (live) setStats(result);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [tab, syncing]);

  async function handleExport() {
    setBusy(true);
    setExportMessage('');
    try {
      await flushProgress();
      if (includeChats) await Promise.all(Array.from(translations?.chats.values() ?? [], chat => chat.flush()));
      const snapshot = await createWorkspaceBackup({ includeApiKey, includeReadingStats, includeChats });
      const stamp = new Date(snapshot.exportedAt).toISOString().slice(0, 10);
      const result = await shareOrDownloadFile(
        `lexipdf-backup-${stamp}.lexipdf.json`,
        JSON.stringify(snapshot, null, 2) + '\n',
        'application/json;charset=utf-8',
      );
      if (result !== 'cancelled') setExportMessage(t(result === 'shared' ? 'backup.shared' : 'backup.exportDone'));
    } catch {
      setExportMessage(t('backup.exportFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectFile(file: File) {
    setImportMessage('');
    setImportError('');
    try {
      const parsed = parseWorkspaceBackup(await file.text());
      setPreview(parsed);
    } catch {
      setPreview(undefined);
      setImportError(t('backup.invalidFile'));
    }
  }

  async function handleRestore() {
    if (!preview) return;
    setBusy(true);
    setImportMessage('');
    setImportError('');
    try {
      await flushProgress();
      const chats = mode === 'replace' || preview.data.chats ? Array.from(translations?.chats.values() ?? []) : [];
      await Promise.all(chats.map(chat => { chat.stop(); return chat.flush(); }));
      const summary = await restoreWorkspaceBackup(preview, mode);
      await Promise.all(chats.map(chat => chat.reload()));
      await onRestored();
      setStats(await getWorkspaceStats().catch(() => stats));
      setImportMessage(t('backup.restoreDone', {
        notes: summary.annotations,
        vocab: summary.vocab,
        bookmarks: summary.bookmarks,
      }));
      setPreview(undefined);
      setRestoreCount((count) => count + 1);
    } catch {
      setImportError(t('backup.restoreFailed'));
    } finally {
      setBusy(false);
    }
  }

  const previewDate = preview
    ? new Date(preview.exportedAt).toLocaleString(locale === 'zh-CN' ? 'zh-CN' : 'en-US')
    : '';

  return (
    <div className="settings-pane translation-settings backup-dialog" ref={root}>
      <div className="backup-dialog-body">
        <header className="settings-pane-head">
          <h2 id="backup-dialog-title">{t('backup.title')}</h2>
        </header>
        <div className="backup-tabs" role="tablist" aria-label={t('sync.tabs')}>
          {tabs.map((value) => <button type="button" role="tab" key={value} id={`backup-tab-${value}`}
            aria-selected={tab === value} aria-controls={`backup-panel-${value}`} tabIndex={tab === value ? 0 : -1}
            disabled={busy}
            onClick={() => selectTab(value)}
            onKeyDown={(event) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? 'cloud' : event.key === 'End' ? 'local'
                : value === 'cloud' ? 'local' : 'cloud';
              selectTab(next);
              root.current?.querySelector<HTMLButtonElement>(`#backup-tab-${next}`)?.focus();
            }}>
            {t(value === 'cloud' ? 'sync.cloudTab' : 'sync.localTab')}
          </button>)}
        </div>
        <div role="tabpanel" id="backup-panel-cloud" aria-labelledby="backup-tab-cloud" hidden={tab !== 'cloud'}>
          <WorkspaceCloudSync syncing={syncing} onSync={onSync} />
        </div>
        <div role="tabpanel" id="backup-panel-local" aria-labelledby="backup-tab-local" hidden={tab !== 'local'}>
          <section className="translation-setting-section" aria-labelledby="backup-export-heading">
            <div className="backup-lead">
              <div className="backup-lead-text">
                <h3 id="backup-export-heading">{t('backup.exportHeading')}</h3>
                <p>{t('backup.exportDesc')}</p>
                <p className="backup-stats">
                  {stats
                    ? t('backup.statsSummary', {
                      docs: stats.documents,
                      notes: stats.annotations,
                      vocab: stats.vocab,
                      bookmarks: stats.bookmarks,
                    })
                    : t('backup.statsLoading')}
                </p>
              </div>
              <div className="backup-plate">
                {restoreCount > 0
                  ? <Ornament key={restoreCount} svg={papersSettle} name="papers-settle" data-fixed-stroke="" />
                  : <Ornament svg={spotBackup} name="spot-backup" still data-fixed-stroke="" />}
              </div>
            </div>
            <label className="translation-setting-toggle">
              <span>{t('backup.includeApiKey')}</span>
              <input
                type="checkbox"
                checked={includeApiKey}
                onChange={(event) => setIncludeApiKey(event.target.checked)}
              />
            </label>
            <label className="translation-setting-toggle">
              <span>{locale === 'zh-CN' ? '包含 AI 对话、引用和草稿' : 'Include AI chats, sources and drafts'}</span>
              <input type="checkbox" checked={includeChats} onChange={e => setIncludeChats(e.target.checked)} />
            </label>
            <label className="translation-setting-toggle">
              <span>{t('backup.includeReadingStats')}</span>
              <input
                type="checkbox"
                checked={includeReadingStats}
                onChange={(event) => setIncludeReadingStats(event.target.checked)}
              />
            </label>
            <div className="translation-setting-actions">
              <button type="button" className="button primary" disabled={busy || syncing} onClick={() => void handleExport()}>
                <Download /> {t('backup.exportBtn')}
              </button>
              {exportMessage && <span role="status">{exportMessage}</span>}
            </div>
          </section>

          <section className="translation-setting-section" aria-labelledby="backup-import-heading">
            <h3 id="backup-import-heading">{t('backup.importHeading')}</h3>
            <label className="translation-file">
              <Upload /> {t('backup.chooseFile')}
              <input
                type="file"
                accept=".json,.lexipdf.json,application/json"
                disabled={busy || syncing}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void handleSelectFile(file);
                }}
              />
            </label>

            {preview && (
              <div className="backup-preview">
                <strong>{t('backup.previewTitle', { date: previewDate })}</strong>
                <p>
                  {t('backup.previewStats', {
                    docs: preview.data.documents.length,
                    notes: preview.data.annotations.length,
                    vocab: preview.data.vocab.length,
                    bookmarks: preview.data.bookmarks?.length ?? 0,
                  })}
                </p>
                <div className="backup-modes" role="radiogroup" aria-label={t('backup.importHeading')}>
                  <label className="backup-mode-option">
                    <input
                      type="radio"
                      name="backup-mode"
                      value="merge"
                      checked={mode === 'merge'}
                      onChange={() => setMode('merge')}
                    />
                    <span>
                      <strong>{t('backup.modeMerge')}</strong>
                      <small>{t('backup.modeMergeDesc')}</small>
                    </span>
                  </label>
                  <label className="backup-mode-option">
                    <input
                      type="radio"
                      name="backup-mode"
                      value="replace"
                      checked={mode === 'replace'}
                      onChange={() => setMode('replace')}
                    />
                    <span>
                      <strong>{t('backup.modeReplace')}</strong>
                      <small>{t('backup.modeReplaceDesc')}</small>
                    </span>
                  </label>
                </div>
                {mode === 'replace' && (
                  <p className="backup-warning" role="alert">
                    <TriangleAlert /> {t('backup.replaceWarning')}
                  </p>
                )}
                <div className="translation-setting-actions">
                  <button type="button" className="button primary" disabled={busy || syncing} onClick={() => void handleRestore()}>
                    {busy ? t('backup.restoring') : t('backup.restoreBtn')}
                  </button>
                </div>
              </div>
            )}

            {importError && <p className="password-error" role="alert">{importError}</p>}
            {importMessage && <p role="status">{importMessage}</p>}
          </section>
        </div>

        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>{t('app.close')}</button>
        </div>
      </div>
    </div>
  );
}
