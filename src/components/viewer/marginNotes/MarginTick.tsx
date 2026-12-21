import { useCallback, useState, type ReactNode } from 'react';
import type { AnnotationRecord } from '../../../types';
import { useI18n } from '../../../i18n';
import { TickCard } from './TickCard';

export function MarginTick({ note, open, toggle, children }: {
  note: AnnotationRecord; open: boolean; toggle(id?: string): void; children: ReactNode;
}) {
  const { t } = useI18n();
  const [tick, setTick] = useState<HTMLButtonElement | null>(null);
  const close = useCallback(() => {
    toggle();
    tick?.focus({ preventScroll: true });
  }, [toggle, tick]);
  const text = note.comment.trim().split('\n')[0] || t('margin.sticky');
  return <>
    <button className="margin-tick hit" data-color={note.color} ref={setTick} data-tip={text}
      aria-label={t(note.kind === 'note' ? 'margin.stickyTickAria' : 'margin.tickAria', { text })}
      aria-expanded={open} onClick={() => open ? close() : toggle(note.id)} />
    {open && tick && <TickCard tick={tick} close={close}>{children}</TickCard>}
  </>;
}
