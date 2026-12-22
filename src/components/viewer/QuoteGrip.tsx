import type { ComponentProps } from 'react';
import { useI18n } from '../../i18n';
import { DragQuote } from '../icons/craft';

/** The hint that a note can be dragged out. *Copy as quote* is the keyboard and screen-reader path (plan W9). */
export function QuoteGrip(props: ComponentProps<'span'>) {
  const { t } = useI18n();
  return <span className="quote-grip" data-tip={t('dragQuote.handle')} aria-hidden="true" {...props}><DragQuote /></span>;
}
