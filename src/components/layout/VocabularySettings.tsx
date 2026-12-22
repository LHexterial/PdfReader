import { lazy, Suspense, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { parseKnownList } from '../../core/vocab/knownWords';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { loadWordTiers } from '../../core/vocab/wordTiers';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { lookupKeeping } from '../../core/storage/lookupHistory';
import { clearLookups, useRecentLookups } from '../../store/lookupsView';
import { useHistoryActions } from '../../store/useHistoryStore';
import { clearAll, exportText, importLemmas, useKnownWords } from '../../store/useKnownWords';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { TierLevel, VocabularyPreferences } from '../../types';
import { downloadFile } from '../../utils/download';
import { useModalDialog } from '../../utils/presence';
import spotKnownWords from '../ornaments/art/spot-known-words.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { onDialogBackdropClick } from './controls';
import type { KnownImportSummary } from './KnownWordsImport';
import './VocabularySettings.css';

const KnownWordsImport = lazy(() => import('./KnownWordsImport'));

type SuggestOption = 'off' | Exclude<TierLevel, 'cet4'>;

const suggestOptions = [
  { id: 'off', key: 'prefs.vocab.tier.off' },
  { id: 'cet6', key: 'prefs.vocab.tier.cet6' },
  { id: 'ielts', key: 'prefs.vocab.tier.ielts' },
  { id: 'toefl', key: 'prefs.vocab.tier.toefl' },
  { id: 'gre', key: 'prefs.vocab.tier.gre' },
] as const satisfies readonly { id: SuggestOption; key: MessageKey }[];

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="ambience-toggle" aria-pressed={pressed} onClick={onClick}>
    <span className="ambience-switch" aria-hidden="true" />{children}
  </button>;
}

function PercentSlider({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const id = useId();
  return <div className="ambience-slider">
    <label htmlFor={id}>{label}</label>
    <output htmlFor={id} className="vocab-slider-value">{value}%</output>
    <input id={id} type="range" min={min} max={max} step={1} value={value}
      onChange={(event) => onChange(Number(event.currentTarget.value))} />
  </div>;
}

function ClearKnownDialog({ count, busy, onConfirm, onCancel }: {
  count: number; busy: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);

  return <dialog ref={dialog} className="vocab-modal scroll-area" aria-labelledby="known-clear-title"
    onClick={(event) => onDialogBackdropClick(event, onCancel)}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <h3 id="known-clear-title">{t('known.clearTitle')}</h3>
    <p>{t('known.clearBody', { count })}</p>
    <div className="vocab-modal-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>
        {t('app.cancel')}
      </button>
      <button type="button" className="button primary" disabled={busy} onClick={onConfirm}>
        {t('known.clearConfirm')}
      </button>
    </div>
  </dialog>;
}

export default function VocabularySettings({ titleId, onOpenAmbience }: {
  titleId: string;
  onOpenAmbience: () => void;
}) {
  const { t } = useI18n();
  const history = useHistoryActions();
  const { setPreferences } = useReaderActions();
  const { rawVocabulary } = useReaderSelector(({ state }) => ({
    rawVocabulary: state.preferences.vocabulary,
  }), shallowEqual);
  const vocab = resolveVocabulary(rawVocabulary);
  const { records } = useKnownWords();
  const liveCount = Object.values(records).filter((record) => !record.removedAt).length;
  const fileInput = useRef<HTMLInputElement>(null);
  const [importSummary, setImportSummary] = useState<KnownImportSummary | null>(null);
  const [importError, setImportError] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const suggestLabelId = useId();
  const keepLookups = useSyncExternalStore(lookupKeeping.subscribe, lookupKeeping.get);
  const lookups = useRecentLookups();

  const update = (patch: Partial<VocabularyPreferences>) => {
    setPreferences({ vocabulary: resolveVocabulary({ ...vocab, ...patch }) });
  };

  const activeSuggest: SuggestOption = vocab.suggestGlosses
    ? (vocab.glossTier && vocab.glossTier !== 'cet4' ? vocab.glossTier : 'cet6')
    : 'off';

  const onSuggestSelect = (option: SuggestOption) => {
    // R14: Off clears only suggestGlosses so glossTier stays intact for Reading level.
    if (option === 'off') update({ suggestGlosses: false });
    else update({ suggestGlosses: true, glossTier: option });
  };

  const onComfortableChange = (next: number) => {
    const comfortableFrom = Math.min(99, Math.max(90, next));
    const easyFrom = vocab.easyFrom <= comfortableFrom ? Math.min(100, comfortableFrom + 1) : vocab.easyFrom;
    update({ comfortableFrom, easyFrom });
  };

  const onEasyChange = (next: number) => {
    const easyFrom = Math.min(100, Math.max(95, next));
    const comfortableFrom = vocab.comfortableFrom >= easyFrom ? Math.max(90, easyFrom - 1) : vocab.comfortableFrom;
    update({ comfortableFrom, easyFrom });
  };

  async function onFilePicked(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setImportError(false);
    try {
      const text = await file.text();
      if (!text.trim() || text.includes('\u0000')) {
        setImportError(true);
        return;
      }
      const tiers = await loadWordTiers();
      const parsed = parseKnownList(text, tiers);
      const newCount = parsed.lemmas.filter((lemma) => {
        const existing = records[lemma];
        return !existing || Boolean(existing.removedAt);
      }).length;
      setImportSummary({ ...parsed, newCount });
    } catch {
      setImportError(true);
    }
  }

  async function confirmImport() {
    if (!importSummary || busy) return;
    setBusy(true);
    try {
      const added = await importLemmas(importSummary.lemmas);
      setImportSummary(null);
      history.showToast({ key: 'known.imported', params: { count: added } });
    } finally {
      setBusy(false);
    }
  }

  function handleExport() {
    const text = exportText();
    downloadFile('lexipdf-known-words.txt', text, 'text/plain;charset=utf-8');
    history.showToast({ key: 'known.exported' });
  }

  async function handleClearConfirm() {
    if (busy) return;
    setBusy(true);
    try {
      await clearAll();
      setConfirmClear(false);
    } finally {
      setBusy(false);
    }
  }

  return <div className="settings-pane ambience-dialog" data-pane="vocabulary">
    <header className="settings-pane-head">
      <h2 id={titleId}>{t('prefs.category.vocabulary')}</h2>
    </header>

    <section className="ambience-group">
      <h3>{t('prefs.vocab.review')}</h3>
      <Toggle pressed={vocab.clozeTyping} onClick={() => update({ clozeTyping: !vocab.clozeTyping })}>
        {t('prefs.vocab.clozeTyping')}
      </Toggle>
      <p className="ambience-hint">{t('prefs.vocab.clozeTypingHelp')}</p>
    </section>

    <section className="ambience-group">
      <h3>{t('prefs.vocab.glosses')}</h3>
      <div className="ambience-row" role="group" aria-labelledby={suggestLabelId}>
        <span id={suggestLabelId}>{t('prefs.vocab.suggestAbove')}</span>
        <div className="locale-segments">
          {suggestOptions.map((option) => <button key={option.id} type="button"
            aria-pressed={activeSuggest === option.id}
            onClick={() => onSuggestSelect(option.id)}>{t(option.key)}</button>)}
        </div>
      </div>
      <p className="ambience-hint">{t('prefs.vocab.suggestHelp')}</p>
      <Toggle pressed={vocab.matureAsKnown} onClick={() => update({ matureAsKnown: !vocab.matureAsKnown })}>
        {t('prefs.vocab.matureKnown')}
      </Toggle>
      <p className="ambience-hint">{t('prefs.vocab.matureKnownHelp')}</p>
      <Toggle pressed={vocab.describeGlosses} onClick={() => update({ describeGlosses: !vocab.describeGlosses })}>
        {t('prefs.vocab.describeGlosses')}
      </Toggle>
      <p className="ambience-hint">{t('prefs.vocab.describeGlossesHelp')}</p>
      <p className="vocab-fading-note">
        <span>{t('prefs.vocab.fadingNote')}</span>
        <button type="button" className="vocab-fading-link" onClick={onOpenAmbience}>
          {t('prefs.vocab.fadingOpen')}
        </button>
      </p>
    </section>

    <section className="ambience-group">
      <h3>{t('lookups.palette')}</h3>
      <Toggle pressed={keepLookups} onClick={() => lookupKeeping.set(!keepLookups)}>{t('lookups.keep')}</Toggle>
      <p className="ambience-hint">{t('lookups.keepHint')}</p>
      <div className="vocab-known-actions">
        <button type="button" className="button secondary" disabled={!lookups?.length}
          onClick={() => void clearLookups(history)}>{t('lookups.clear')}</button>
      </div>
    </section>

    <section className="ambience-group">
      <h3>{t('prefs.vocab.known')}</h3>
      <div className="vocab-known-head">
        <div className="vocab-known-art" aria-hidden="true">
          <Ornament svg={spotKnownWords} name="spot-known-words" still />
        </div>
        <p className="vocab-known-count">
          {liveCount === 0
            ? t('prefs.vocab.knownNone')
            : t(liveCount === 1 ? 'prefs.vocab.knownCountOne' : 'prefs.vocab.knownCount', { count: liveCount })}
        </p>
      </div>
      <input ref={fileInput} type="file" accept=".txt,.csv,text/plain,text/csv" hidden
        aria-label={t('prefs.vocab.import')} onChange={(event) => void onFilePicked(event)} />
      <div className="vocab-known-actions">
        <button type="button" className="button secondary" onClick={() => fileInput.current?.click()}>
          {t('prefs.vocab.import')}
        </button>
        <button type="button" className="button secondary" disabled={liveCount === 0} onClick={handleExport}>
          {t('prefs.vocab.export')}
        </button>
        <button type="button" className="button secondary" disabled={liveCount === 0}
          onClick={() => setConfirmClear(true)}>
          {t('prefs.vocab.clear')}
        </button>
      </div>
      <p className="ambience-hint">{t('prefs.vocab.importHelp')}</p>
      {importError && <p className="translation-feedback" role="alert">{t('known.importError')}</p>}
    </section>

    <section className="ambience-group">
      <h3>{t('prefs.vocab.level')}</h3>
      <Toggle pressed={vocab.showReadingLevel} onClick={() => update({ showReadingLevel: !vocab.showReadingLevel })}>
        {t('prefs.vocab.showLevel')}
      </Toggle>
      <PercentSlider label={t('prefs.vocab.comfortableFrom')} value={vocab.comfortableFrom}
        min={90} max={99} onChange={onComfortableChange} />
      <PercentSlider label={t('prefs.vocab.easyFrom')} value={vocab.easyFrom}
        min={95} max={100} onChange={onEasyChange} />
      <p className="ambience-hint">{t('prefs.vocab.levelHelp')}</p>
    </section>

    {importSummary && <Suspense fallback={null}>
      <KnownWordsImport summary={importSummary} busy={busy}
        onConfirm={() => void confirmImport()} onCancel={() => setImportSummary(null)} />
    </Suspense>}
    {confirmClear && <ClearKnownDialog count={liveCount} busy={busy}
      onConfirm={() => void handleClearConfirm()} onCancel={() => setConfirmClear(false)} />}
  </div>;
}
