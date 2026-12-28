import { AssistantPermissions } from '../assistant/AssistantPermissions';
import { sheetLabels } from '../sheet/labels';
import { useEffect, useRef, useState } from 'react';
import { testAiConnection } from '../../core/translation/testConnection';
import { aiConfigIssue } from '../../core/translation/aiProvider';
import { providerPresets, targetLanguages } from '../../core/translation/settings';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import type { LocalizedMessage } from '../../i18n';
import { messageFromError } from '../../i18n/message';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { AiProviderConfig } from '../../types';
import { SubscriptionCheck } from '../assistant/SubscriptionCheck';
import { SecretInput } from '../layout/controls';

/** The "Translation & AI" pane of the settings dialog. Saving or cancelling closes the dialog. */
export function TranslationSettingsContent({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { settingsReady } = useTranslationState();
  return settingsReady ? <TranslationSettingsForm onClose={onClose} />
    : <section className="settings-pane" aria-busy="true">
      <h2 id="translation-settings-title">{t('settings.title')}</h2>
      <p role="status">{t('settings.loading')}</p>
    </section>;
}

function TranslationSettingsForm({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const sheets = sheetLabels[locale];
  const store = useTranslationActions();
  const { customCount, settings } = useTranslationState();
  const [draft, setDraft] = useState(settings);
  const [connection, setConnection] = useState<LocalizedMessage>();
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [dictionaryMessage, setDictionaryMessage] = useState('');
  const issue = aiConfigIssue(draft.ai);
  const connected = typeof connection === 'object' && connection?.key === 'settings.connectionOk';
  const needsSave = draft.ai.enabled !== settings.ai.enabled || draft.ai.baseUrl !== settings.ai.baseUrl ||
    draft.ai.apiKey !== settings.ai.apiKey || draft.ai.model !== settings.ai.model;
  const connectionRequest = useRef<AbortController | null>(null);

  useEffect(() => () => connectionRequest.current?.abort(), []);

  function editAi(patch: Partial<AiProviderConfig>) {
    // Enabling chat does not change the endpoint or credentials used by the test.
    if (patch.enabled === undefined) {
      connectionRequest.current?.abort();
      setTesting(false);
      setConnection(undefined);
    }
    setSaveMessage('');
    setDraft((value) => ({ ...value, ai: { ...value.ai, ...patch } }));
  }

  async function checkConnection() {
    connectionRequest.current?.abort();
    const request = new AbortController();
    connectionRequest.current = request;
    setTesting(true);
    setConnection({ key: 'settings.connecting' });
    try {
      await testAiConnection(draft.ai, request.signal);
      if (!request.signal.aborted) setConnection({ key: 'settings.connectionOk' });
    } catch (error) {
      if (!request.signal.aborted) setConnection(messageFromError(error, { key: 'settings.connectionFailed' }));
    } finally {
      if (!request.signal.aborted) setTesting(false);
    }
  }

  async function storageAction(action: () => Promise<string>) {
    setBusy(true);
    setDictionaryMessage('');
    try {
      setDictionaryMessage(await action());
    } catch (error) {
      setDictionaryMessage(error instanceof Error ? error.message : t('settings.storageUnavailable'));
    } finally {
      setBusy(false);
    }
  }

  return <div className="settings-pane translation-settings">
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (draft.ai.enabled && issue) {
        setSaveMessage(t(issue));
        return;
      }
      setBusy(true);
      setSaveMessage('');
      try {
        await store.saveSettings(draft);
        onClose();
      } catch {
        setSaveMessage(t('settings.storageSaveError'));
      } finally {
        setBusy(false);
      }
    }}>
      <header className="settings-pane-head">
        <h2 id="translation-settings-title">{t('settings.title')}</h2>
      </header>
      <section className="translation-setting-section">
        <label className="translation-setting-toggle">
          <span>{t('settings.autoPopup')}</span>
          <input type="checkbox" checked={draft.autoPopupOnSelect}
            onChange={(event) => setDraft({ ...draft, autoPopupOnSelect: event.target.checked })} />
        </label>
        <label className="translation-setting-toggle">
          <span>{t('settings.onlineFallback')}</span>
          <input type="checkbox" checked={draft.enableOnlineFallback}
            onChange={(event) => setDraft({ ...draft, enableOnlineFallback: event.target.checked })} />
        </label>
        <label className="translation-language">{t('settings.targetLang')}
          <select value={draft.targetLang} onChange={(event) => setDraft({ ...draft, targetLang: event.target.value })}>
            {Object.entries(targetLanguages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
      </section>
      <section className="translation-setting-section" aria-labelledby="ai-settings-heading">
        <h3 id="ai-settings-heading">{t('settings.aiHeading')}</h3>
        <label className="translation-setting-toggle">
          <span>{t('settings.aiToggle')}</span>
          <input type="checkbox" checked={draft.ai.enabled} onChange={(event) => editAi({ enabled: event.target.checked })} />
        </label>
        <p>{t('settings.aiNotice')}</p>
        <label className="translation-setting-toggle">
          <span>{t('settings.streaming')}</span>
          <input type="checkbox" checked={draft.ai.streaming !== false}
            onChange={(event) => editAi({ streaming: event.target.checked })} />
        </label>
        <label className="translation-setting-toggle">
          <span>{sheets.auto}</span>
          <input type="checkbox" checked={draft.openSheets !== false} aria-describedby="open-sheets-hint"
            onChange={(event) => setDraft({ ...draft, openSheets: event.target.checked })} />
        </label>
        <p id="open-sheets-hint">{sheets.autoHint}</p>
        <div className="provider-presets">
          {Object.entries(providerPresets).map(([name, preset]) => <button type="button" key={name}
            onClick={() => editAi({ ...preset, apiKey: draft.ai.baseUrl === preset.baseUrl ? draft.ai.apiKey : '' })}>{name}</button>)}
        </div>
        <div className="provider-fields">
          <label>{t('settings.baseUrl')}<input type="url" value={draft.ai.baseUrl} spellCheck={false} placeholder="https://provider.example/v1"
            onChange={(event) => editAi({ baseUrl: event.target.value })} /></label>
          <label>{t('settings.model')}<input value={draft.ai.model} spellCheck={false} placeholder={t('settings.modelPlaceholder')}
            onChange={(event) => editAi({ model: event.target.value })} /></label>
          <label>{t('settings.visionModel')}<input value={draft.ai.visionModel ?? ''} spellCheck={false}
            placeholder={t('settings.visionModelPlaceholder')} onChange={(event) => editAi({ visionModel: event.target.value })} /></label>
          <SecretInput label={t('settings.apiKey')} value={draft.ai.apiKey} placeholder={t('settings.apiKeyPlaceholder')}
            onChange={(event) => editAi({ apiKey: event.target.value })} />
        </div>
        <div className="translation-setting-actions">
          <button type="button" className="button secondary" disabled={testing || !!issue}
            onClick={() => void checkConnection()}>{t('settings.testConnection')}</button>
          {issue && (draft.ai.enabled || draft.ai.baseUrl) && <span role="status">{t(issue)}</span>}
          {connection && <span role="status">{formatLocalizedMessage(t, connection)}
            {connected && !draft.ai.enabled && <> {t('settings.aiDisabled')}</>}
            {connected && draft.ai.enabled && needsSave && <> {t('settings.aiSaveReminder')}</>}
          </span>}
        </div>
      </section>
      <AssistantPermissions ai={settings.ai} disabled={busy || needsSave || !!issue || !settings.ai.enabled || draft.ai.visionModel !== settings.ai.visionModel} />
      <SubscriptionCheck />
      <section className="translation-setting-section" aria-labelledby="dictionary-settings-heading">
        <h3 id="dictionary-settings-heading">{t('settings.customDictHeading')}</h3>
        <p>{customCount === undefined ? t('settings.checkingDict') : t('settings.importedEntries', { count: customCount.toLocaleString() })}</p>
        <label className="translation-file">{t('settings.importDictLabel')}
          <input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              void storageAction(async () => {
                const imported = await store.importDictionary(await file.text(), /\.json$/i.test(file.name) ? 'json' : 'csv');
                return t('settings.importedSuccess', { count: imported.toLocaleString() });
              });
            }} />
        </label>
        <div className="translation-setting-actions">
          <button type="button" className="button secondary" disabled={busy || !customCount} onClick={() => void storageAction(async () => {
            await store.clearDictionary();
            return t('settings.dictCleared');
          })}>{t('settings.clearDict')}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => void storageAction(async () => {
            await store.clearCache();
            return t('settings.cacheCleared');
          })}>{t('settings.clearCache')}</button>
        </div>
        {dictionaryMessage && <p role="status">{dictionaryMessage}</p>}
      </section>
      {saveMessage && <p role="alert">{saveMessage}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose}>{t('app.cancel')}</button>
        <button type="submit" className="button primary" disabled={busy}>{t('settings.save')}</button>
      </div>
    </form>
  </div>;
}
