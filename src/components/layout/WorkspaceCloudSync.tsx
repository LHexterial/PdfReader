import { useEffect, useState } from 'react';
import { syncStorage } from '../../core/storage/db';
import { SyncError } from '../../core/sync/types';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import type { SyncResult, SyncSettings } from '../../types';
import { SecretInput } from './controls';
import loopSync from '../ornaments/art/loop-sync.svg?raw';
import spotLocal from '../ornaments/art/spot-local.svg?raw';
import spotSync from '../ornaments/art/spot-sync.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import '../ornaments/ornaments.css';

interface Feedback {
  key: MessageKey;
  error?: boolean;
  status?: number;
}

function sameTarget(a: SyncSettings, b: SyncSettings) {
  if (a.backend !== b.backend) return false;
  if (a.backend === 'github-gist') {
    return a.githubGist.gistId === b.githubGist.gistId && a.githubGist.filename === b.githubGist.filename;
  }
  return a.backend !== 'webdav' || a.webdav.url === b.webdav.url;
}

function readSummary(value?: string): SyncResult | undefined {
  if (!value) return undefined;
  try {
    const summary = JSON.parse(value) as SyncResult | null;
    if (summary && [summary.documents, summary.annotations, summary.vocab, summary.bookmarks].every(Number.isInteger)) {
      return summary;
    }
  } catch {
    // The last sync time is still available if its summary cannot be read.
  }
}

export function WorkspaceCloudSync({ syncing, onSync }: {
  syncing: boolean;
  onSync: (settings: SyncSettings) => Promise<SyncResult>;
}) {
  const { locale, t } = useI18n();
  const [configuration, setConfiguration] = useState<{ saved: SyncSettings; draft: SyncSettings }>();
  const { draft, saved } = configuration ?? {};
  const [feedback, setFeedback] = useState<Feedback>();
  const [operation, setOperation] = useState<'save' | 'test' | 'sync'>();

  useEffect(() => {
    if (syncing) return;
    let live = true;
    void syncStorage.readSettings().then((settings) => {
      if (!live) return;
      setConfiguration((current) => ({
        saved: settings,
        draft: current && current.draft !== current.saved ? current.draft : settings,
      }));
    }).catch(() => {
      if (live) setFeedback({ key: 'sync.errorStorage', error: true });
    });
    return () => { live = false; };
  }, [syncing]);

  function update(patch: Partial<SyncSettings>) {
    setConfiguration((current) => current && { ...current, draft: { ...current.draft, ...patch } });
    setFeedback(undefined);
  }

  async function operate(action: 'save' | 'test' | 'sync') {
    if (!draft || syncing || operation) return;
    setOperation(action);
    setFeedback(undefined);
    const next: SyncSettings = {
      ...draft,
      githubGist: {
        token: draft.githubGist.token.trim(),
        gistId: draft.githubGist.gistId.trim(),
        filename: draft.githubGist.filename.trim() || 'lexipdf-sync.json',
      },
      webdav: { ...draft.webdav, url: draft.webdav.url.trim() },
    };
    try {
      if (action === 'test') {
        const { testWorkspaceSyncConnection } = await import('../../core/sync/syncEngine');
        await testWorkspaceSyncConnection(next);
        setFeedback({ key: 'sync.connected' });
        return;
      }
      const settings = await syncStorage.updateSettings((current) => {
        const same = sameTarget(current, next);
        return {
          ...next,
          lastSyncedAt: same ? current.lastSyncedAt : undefined,
          lastSyncSummary: same ? current.lastSyncSummary : undefined,
        };
      });
      setConfiguration({ saved: settings, draft: settings });
      if (action === 'sync') {
        await onSync(settings);
        const updated = await syncStorage.readSettings();
        setConfiguration({ saved: updated, draft: updated });
        setFeedback({ key: 'sync.done' });
      } else setFeedback({ key: 'sync.saved' });
    } catch (error) {
      setFeedback(error instanceof SyncError
        ? { key: error.key, error: true, status: error.status }
        : { key: action === 'save' ? 'sync.errorStorage' : 'sync.errorFailed', error: true });
    } finally {
      setOperation(undefined);
    }
  }

  const isSyncing = syncing || operation === 'sync';
  const syncOff = draft?.backend === 'none' && !isSyncing;
  const busy = syncing || operation !== undefined;
  const status = saved && draft && sameTarget(saved, draft) ? saved : undefined;
  const stats = readSummary(status?.lastSyncSummary);

  return (
    <>
      <section className="translation-setting-section">
        <div className="backup-lead">
          <div className="backup-lead-text">
            {syncOff && <p className="backup-plate-caption">{t('sync.off')}</p>}
            <p>{t('sync.description')}</p>
            <p>{t('sync.deletions')}</p>
          </div>
          <div className="backup-plate">
            {isSyncing ? <Ornament svg={loopSync} name="loop-sync" data-fixed-stroke="" />
              : syncOff ? <Ornament svg={spotLocal} name="spot-local" still data-fixed-stroke="" />
              : draft && <Ornament svg={spotSync} name="spot-sync" still data-fixed-stroke="" />}
          </div>
        </div>
        {draft ? <>
          <fieldset className="sync-fields" disabled={busy}>
            <label className="translation-field">
              <span>{t('sync.backend')}</span>
              <select value={draft.backend} onChange={(event) => update({ backend: event.target.value as SyncSettings['backend'] })}>
                <option value="none">{t('sync.none')}</option>
                <option value="github-gist">{t('sync.githubGist')}</option>
                <option value="webdav">{t('sync.webdav')}</option>
              </select>
            </label>
            {draft.backend === 'github-gist' && <>
              <p>{t('sync.gistHelp')}</p>
              <SecretInput className="translation-field" label={t('sync.gistToken')} value={draft.githubGist.token}
                onChange={(event) => update({ githubGist: { ...draft.githubGist, token: event.target.value } })} />
              <div className="translation-field">
                <label htmlFor="sync-gist-id">{t('sync.gistId')}</label>
                <input id="sync-gist-id" autoComplete="off" spellCheck={false} value={draft.githubGist.gistId} aria-describedby="sync-gist-id-hint"
                  onChange={(event) => update({ githubGist: { ...draft.githubGist, gistId: event.target.value } })} />
                <small id="sync-gist-id-hint">{t('sync.gistIdHint')}</small>
              </div>
              <label className="translation-field">
                <span>{t('sync.gistFilename')}</span>
                <input autoComplete="off" spellCheck={false} value={draft.githubGist.filename}
                  onChange={(event) => update({ githubGist: { ...draft.githubGist, filename: event.target.value } })} />
              </label>
            </>}
            {draft.backend === 'webdav' && <>
              <p>{t('sync.davHelp')}</p>
              <label className="translation-field">
                <span>{t('sync.davUrl')}</span>
                <input type="url" autoComplete="off" spellCheck={false} value={draft.webdav.url}
                  onChange={(event) => update({ webdav: { ...draft.webdav, url: event.target.value } })} />
              </label>
              <label className="translation-field">
                <span>{t('sync.davUsername')}</span>
                <input autoComplete="off" value={draft.webdav.username}
                  onChange={(event) => update({ webdav: { ...draft.webdav, username: event.target.value } })} />
              </label>
              <SecretInput className="translation-field" label={t('sync.davPassword')} value={draft.webdav.password}
                onChange={(event) => update({ webdav: { ...draft.webdav, password: event.target.value } })} />
            </>}
            <label className="translation-setting-toggle">
              <span>{t('sync.auto')}</span>
              <input type="checkbox" checked={draft.autoSyncOnLaunch} disabled={draft.backend === 'none'}
                onChange={(event) => update({ autoSyncOnLaunch: event.target.checked })} />
            </label>
          </fieldset>
          <div className="translation-setting-actions">
            <button type="button" className="button primary sync-action" disabled={busy || draft.backend === 'none'}
              onClick={() => void operate('sync')}>
              <span hidden={isSyncing}>{t('sync.now')}</span>
              <span hidden={!isSyncing}>{t('sync.syncing')}</span>
            </button>
            <button type="button" className="button secondary" disabled={busy || draft.backend === 'none'}
              onClick={() => void operate('test')}>{t(operation === 'test' ? 'sync.testing' : 'sync.test')}</button>
            <button type="button" className="button secondary" disabled={busy}
              onClick={() => void operate('save')}>{t('sync.save')}</button>
          </div>
          <p className="sync-feedback" role={feedback && (feedback.error ? 'alert' : 'status')}>
            {feedback && t(feedback.key, { status: feedback.status ?? '' })}
          </p>
          <p className="backup-stats sync-status">
            {status?.lastSyncedAt ? t('sync.last', { date: new Date(status.lastSyncedAt).toLocaleString(locale) }) : t('sync.never')}
            {stats && <><br />{t('backup.statsSummary', {
              docs: stats.documents, notes: stats.annotations, vocab: stats.vocab, bookmarks: stats.bookmarks,
            })}</>}
          </p>
        </> : feedback ? <p role="alert">{t(feedback.key)}</p> : <p className="sync-loading" role="status">{t('sync.load')}</p>}
      </section>
    </>
  );
}
