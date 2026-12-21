import { useMemo } from 'react';
import { useI18n } from '../../i18n';
import type { SelectionPayload } from '../../types';
import { selectionUnit } from '../viewer/selectionState';
import './selectionUnitLabel.css';

export function SelectionUnitLabel({ selection }: { selection: SelectionPayload }) {
  const { t } = useI18n();
  const unit = useMemo(() => selectionUnit(selection.pageNumber), [selection]);
  if (!unit || unit === 'word') return null;
  return <span key={unit} className="selection-unit" data-fresh="">
    {t(unit === 'sentence' ? 'select.unitSentence' : 'select.unitParagraph')}
  </span>;
}
