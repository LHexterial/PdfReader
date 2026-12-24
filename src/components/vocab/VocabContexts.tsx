import { Suspense, useState } from 'react';
import { flushSync } from 'react-dom';
import { entryContexts, primaryContext } from '../../core/vocab/contextsRead';
import { useI18n } from '../../i18n';
import type { VocabEntry } from '../../types';
import { slideRows } from '../../utils/listMotion';
import { preloadable } from '../../utils/preloadable';
import { WordContexts } from '../icons';
import { Ornament } from '../ornaments/Ornament';
import ribbon from '../ornaments/art/context-primary.svg?raw';

const details = preloadable(() => import('./ContextDetails'));
const warm = () => { void details.preload().catch(() => undefined); };

export function VocabContexts({ entry }: { entry: VocabEntry }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ContextDetails = details.use(open);
  const contexts = entryContexts(entry);
  if (!contexts.length) return null;
  const primary = primaryContext(contexts);
  return <div className="vocab-contexts">
    <button type="button" className="context-toggle" aria-expanded={open}
      onPointerEnter={warm} onFocus={warm}
      onClick={event => slideRows(event.currentTarget.parentElement!, () => flushSync(() => setOpen(!open)))}
      aria-label={t('vocab.contextsToggle', { word: entry.word })}>
      <WordContexts size={16} aria-hidden="true" />
      {contexts.length === 1 ? t('vocab.seenInOne') : t('vocab.seenIn', { count: contexts.length })}
    </button>
    {open && <Suspense fallback={<div className="contexts-pending" style={{ height:
      `calc(${contexts.length + 1} * var(--control-md) + ${contexts.length} * var(--space-1))` }} />}>
      <ContextDetails entry={entry} contexts={contexts} primary={primary}
        ribbon={<Ornament svg={ribbon} name="context-primary" still />} />
    </Suspense>}
  </div>;
}
