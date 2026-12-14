import { useRef } from 'react';
import { useI18n } from '../../i18n';
import { useModalDialog } from '../../utils/presence';
import spotKnownWords from '../ornaments/art/spot-known-words.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { onDialogBackdropClick } from './controls';

export interface KnownImportSummary {
  lemmas: string[];
  recognised: number;
  skipped: number;
  newCount: number;
}

export default function KnownWordsImport({ summary, busy, onConfirm, onCancel }: {
  summary: KnownImportSummary;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);

  return <dialog ref={dialog} className="vocab-modal scroll-area" aria-labelledby="known-import-title"
    onClick={(event) => onDialogBackdropClick(event, onCancel)}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <div className="vocab-known-art" aria-hidden="true">
      <Ornament svg={spotKnownWords} name="spot-known-words" still />
    </div>
    <h3 id="known-import-title">{t('known.importTitle')}</h3>
    <p>{t('known.importSummary', { count: summary.recognised, skipped: summary.skipped })}</p>
    <p>{t('known.importNew', { count: summary.newCount })}</p>
    <div className="vocab-modal-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>
        {t('app.cancel')}
      </button>
      <button type="button" className="button primary" disabled={busy || summary.newCount === 0} onClick={onConfirm}>
        {t('known.importConfirm', { count: summary.newCount })}
      </button>
    </div>
  </dialog>;
}
