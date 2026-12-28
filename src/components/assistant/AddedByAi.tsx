import { Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n';

/** Marks a note or bookmark that came from an AI suggestion the reader applied. */
export function AddedByAi() {
  const { t } = useI18n();
  return <Sparkles size={12} role="img" aria-label={t('assistant.added')} />;
}
