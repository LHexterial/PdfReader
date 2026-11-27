import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DatabaseBackup, Download, TriangleAlert, Upload, X } from 'lucide-react';
import {
  createWorkspaceBackup, getWorkspaceStats, parseWorkspaceBackup, restoreWorkspaceBackup,
} from '../../core/storage/backup';
import type { WorkspaceStats } from '../../core/storage/backup';
import { useI18n } from '../../i18n';
import type { BackupImportMode, WorkspaceBackupV1 } from '../../types';
import { downloadFile } from '../../utils/download';
import { IconButton } from './controls';

export function WorkspaceBackupModal({
  onClose,
  onRestored,
}: {
  onClose: () => void;
  onRestored: () => Promise<void>;
}) {
  const { locale, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [stats, setStats] = useState<WorkspaceStats>();
  const [includeApiKey, setIncludeApiKey] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [preview, setPreview] = useState<WorkspaceBackupV1>();
  const [mode, setMode] = useState<BackupImportMode>('merge');
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    let live = true;
    void getWorkspaceStats().then((result) => {
      if (live) setStats(result);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function handleExport() {
    setBusy(true);
    setExportMessage('');
    try {
      const snapshot = await createWorkspaceBackup({ includeApiKey });
      const stamp = new Date(snapshot.exportedAt).toISOString().slice(0, 10);
      downloadFile(
        `lexipdf-backup-${stamp}.lexipdf.json`,
        JSON.stringify(snapshot, null, 2) + '\n',
        'application/json;charset=utf-8',
      );
      setExportMessage(t('backup.exportDone'));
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
      const summary = await restoreWorkspaceBackup(preview, mode);
      await onRestored();
      setStats(await getWorkspaceStats().catch(() => stats));
      setImportMessage(t('backup.restoreDone', {
        notes: summary.annotations,
        vocab: summary.vocab,
        bookmarks: summary.bookmarks,
      }));
      setPreview(undefined);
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
    <dialog
      ref={dialog}
      className="password-dialog translation-settings backup-dialog"
      aria-labelledby="backup-dialog-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="backup-dialog-body">
        <header className="translation-settings-head">
          <span className="panel-icon" aria-hidden="true"><DatabaseBackup /></span>
          <IconButton label={t('backup.close')} onClick={onClose}><X /></IconButton>
          <h2 id="backup-dialog-title">{t('backup.title')}</h2>
        </header>

        <section className="translation-setting-section" aria-labelledby="backup-export-heading">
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
          <label className="translation-setting-toggle">
            <span>{t('backup.includeApiKey')}</span>
            <input
              type="checkbox"
              checked={includeApiKey}
              onChange={(event) => setIncludeApiKey(event.target.checked)}
            />
          </label>
          <div className="translation-setting-actions">
            <button type="button" className="button primary" disabled={busy} onClick={() => void handleExport()}>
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
              disabled={busy}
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
                <button type="button" className="button primary" disabled={busy} onClick={() => void handleRestore()}>
                  {busy ? t('backup.restoring') : t('backup.restoreBtn')}
                </button>
              </div>
            </div>
          )}

          {importError && <p className="password-error" role="alert">{importError}</p>}
          {importMessage && <p role="status">{importMessage}</p>}
        </section>

        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>{t('app.close')}</button>
        </div>
      </div>
    </dialog>
  );
}
