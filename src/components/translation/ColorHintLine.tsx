import { useSyncExternalStore } from 'react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useColorMeanings } from '../../store/meaningsView';
import './colorHintLine.css';

/** Phase 28 W5 · the keys 1–5: once as a hint, and as the reader's own legend ("1 Claim  2 Method …") from the first name on. */
export function ColorHintLine({ hint }: { hint: boolean }) {
  const { t } = useI18n();
  const meanings = useColorMeanings();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const named = annotationColorOptions.flatMap((color, index) => meanings[color] ? [{ color, key: index + 1, name: meanings[color] }] : []);
  if (named.length && !compactTouchUi) return <p className="selection-hint color-legend" role="note">
    {named.map(({ color, key, name }) => <span key={color}><kbd>{key}</kbd> {name}</span>)}
  </p>;
  return hint && <p className="selection-hint" role="note">
    <kbd>1</kbd>–<kbd>5</kbd> <span>{t('hint.selectionHighlight')}</span>
  </p>;
}
