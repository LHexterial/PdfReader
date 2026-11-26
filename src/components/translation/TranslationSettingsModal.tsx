import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import { isAiConfigured, testAiConnection } from '../../core/translation/aiProvider';
import { providerPresets, targetLanguages } from '../../core/translation/settings';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { AiProviderConfig } from '../../types';
import { IconButton } from '../layout/controls';

export function TranslationSettingsModal() {
  const { settingsOpen, settingsReady } = useTranslationState();
  return settingsOpen && settingsReady ? <SettingsDialog /> : null;
}

function SettingsDialog() {
  const store = useTranslationActions();
  const { customCount, settings } = useTranslationState();
  const [draft, setDraft] = useState(settings);
  const [connection, setConnection] = useState('');
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [dictionaryMessage, setDictionaryMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const connectionRequest = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => () => connectionRequest.current?.abort(), []);

  function editAi(patch: Partial<AiProviderConfig>) {
    connectionRequest.current?.abort();
    setTesting(false);
    setConnection('');
    setSaveMessage('');
    setDraft((value) => ({ ...value, ai: { ...value.ai, ...patch } }));
  }

  async function checkConnection() {
    connectionRequest.current?.abort();
    const request = new AbortController();
    connectionRequest.current = request;
    setTesting(true);
    setConnection('Connecting…');
    try {
      await testAiConnection(draft.ai, request.signal);
      if (!request.signal.aborted) setConnection('Connection successful.');
    } catch (error) {
      if (!request.signal.aborted) setConnection(error instanceof Error ? error.message : 'Connection failed.');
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
      setDictionaryMessage(error instanceof Error ? error.message : 'Local storage is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  return <dialog className="password-dialog translation-settings" ref={dialog} aria-labelledby="translation-settings-title"
    onCancel={(event) => { event.preventDefault(); store.closeSettings(); }}>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (draft.ai.enabled && !isAiConfigured(draft.ai)) {
        setSaveMessage('Enter a valid base URL, model, and API key if your provider requires one.');
        return;
      }
      setBusy(true);
      setSaveMessage('');
      try {
        await store.saveSettings(draft);
        store.closeSettings();
      } catch {
        setSaveMessage('Settings are active for this session. Local storage could not save them.');
      } finally {
        setBusy(false);
      }
    }}>
      <header className="translation-settings-head">
        <span className="panel-icon" aria-hidden="true"><Languages /></span>
        <IconButton label="Close translation settings" onClick={store.closeSettings}><X /></IconButton>
        <h2 id="translation-settings-title">Translation settings</h2>
      </header>
      <section className="translation-setting-section">
        <label className="translation-setting-toggle">
          <span>Show popover when selecting PDF text</span>
          <input type="checkbox" checked={draft.autoPopupOnSelect}
            onChange={(event) => setDraft({ ...draft, autoPopupOnSelect: event.target.checked })} />
        </label>
        <label className="translation-setting-toggle">
          <span>Use online dictionary and translation fallback</span>
          <input type="checkbox" checked={draft.enableOnlineFallback}
            onChange={(event) => setDraft({ ...draft, enableOnlineFallback: event.target.checked })} />
        </label>
        <label className="translation-language">Target language
          <select value={draft.targetLang} onChange={(event) => setDraft({ ...draft, targetLang: event.target.value })}>
            {Object.entries(targetLanguages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
      </section>
      <section className="translation-setting-section" aria-labelledby="ai-settings-heading">
        <h3 id="ai-settings-heading">AI context translation</h3>
        <label className="translation-setting-toggle">
          <span>Use AI for PDF context and passage translation</span>
          <input type="checkbox" checked={draft.ai.enabled} onChange={(event) => editAi({ enabled: event.target.checked })} />
        </label>
        <p>The provider receives the selected text and its surrounding sentence when AI translation runs.</p>
        <div className="provider-presets">
          {Object.entries(providerPresets).map(([name, preset]) => <button type="button" key={name}
            onClick={() => editAi({ ...preset, apiKey: draft.ai.baseUrl === preset.baseUrl ? draft.ai.apiKey : '' })}>{name}</button>)}
        </div>
        <div className="provider-fields">
          <label>Base URL<input type="url" value={draft.ai.baseUrl} spellCheck={false} placeholder="https://provider.example/v1"
            onChange={(event) => editAi({ baseUrl: event.target.value })} /></label>
          <label>Model<input value={draft.ai.model} spellCheck={false} placeholder="Model identifier"
            onChange={(event) => editAi({ model: event.target.value })} /></label>
          <label>API key<input type="password" value={draft.ai.apiKey} autoComplete="off" placeholder="Provider key"
            onChange={(event) => editAi({ apiKey: event.target.value })} /></label>
        </div>
        <div className="translation-setting-actions">
          <button type="button" className="button secondary" disabled={testing || !draft.ai.baseUrl || !draft.ai.model}
            onClick={() => void checkConnection()}>Test connection</button>
          {connection && <span role="status">{connection}</span>}
        </div>
      </section>
      <section className="translation-setting-section" aria-labelledby="dictionary-settings-heading">
        <h3 id="dictionary-settings-heading">Custom offline dictionary</h3>
        <p>{customCount === undefined ? 'Checking local dictionary…' : `${customCount.toLocaleString()} imported entries`}</p>
        <label className="translation-file">Import JSON, CSV, or ECDICT
          <input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              void storageAction(async () => {
                const imported = await store.importDictionary(await file.text(), /\.json$/i.test(file.name) ? 'json' : 'csv');
                return `Imported ${imported.toLocaleString()} entries.`;
              });
            }} />
        </label>
        <div className="translation-setting-actions">
          <button type="button" className="button secondary" disabled={busy || !customCount} onClick={() => void storageAction(async () => {
            await store.clearDictionary();
            return 'Custom dictionary cleared.';
          })}>Clear dictionary</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => void storageAction(async () => {
            await store.clearCache();
            return 'Translation cache cleared.';
          })}>Clear cache</button>
        </div>
        {dictionaryMessage && <p role="status">{dictionaryMessage}</p>}
      </section>
      {saveMessage && <p role="alert">{saveMessage}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={store.closeSettings}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>Save settings</button>
      </div>
    </form>
  </dialog>;
}
