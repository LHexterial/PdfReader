import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { useOnceHint } from '../../store/onceHints';
import { endSkim } from '../../store/skimView';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { Presence } from '../../utils/presence';
import { announce, useSkimNoText } from './skim/session';

/** R35 · skim's status in the placement-tool chip's slot, with one way back to reading. */
export default function SkimChip() {
  const { t } = useI18n();
  const hint = useOnceHint('skim');
  const history = useOptionalHistoryActions();
  const noText = useSkimNoText();
  const [message, setMessage] = useState('');

  useEffect(() => {
    // R45 · the first pass explains Space and the click back to reading, once.
    if (hint.show) {
      setMessage(t('skim.hint'));
      history?.showToast({ key: 'skim.hint' });
      hint.spend();
    } else setMessage(t('skim.on'));
    return () => announce(t('skim.off'));
    // Announced once per pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (noText) setMessage(t('skim.noText'));
  }, [noText, t]);

  return <Presence show>
    <div className="tool-mode-chip" role="group" aria-label={t('skim.chip')}>
      <span className="tool-mode-chip-label">{t('skim.chip')}</span>
      <span className="visually-hidden" role="status" aria-live="polite">{message}</span>
      <button type="button" className="button" aria-keyshortcuts="Escape" onClick={endSkim}>{t('skim.exit')}</button>
    </div>
  </Presence>;
}
