import { lazy, Suspense, useState } from 'react';
import { entryContexts, primaryContext } from '../../core/vocab/contextsRead';
import { useI18n } from '../../i18n';
import type { VocabEntry } from '../../types';
import wordContexts from '../../../design/phase22/icons/svg/word-contexts.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import ribbon from '../ornaments/art/context-primary.svg?raw';

const ContextDetails = lazy(() => import('./ContextDetails'));

export function VocabContexts({ entry }: { entry: VocabEntry }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const contexts = entryContexts(entry);
  if (!contexts.length) return null;
  const primary = primaryContext(contexts);
  return <div className="vocab-contexts">
    <button type="button" className="context-toggle" aria-expanded={open} onClick={() => setOpen(!open)}
      aria-label={t('vocab.contextsToggle', { word: entry.word })}>
      <Ornament svg={wordContexts} name="word-contexts" still />{contexts.length === 1 ? t('vocab.seenInOne') : t('vocab.seenIn', { count: contexts.length })}
    </button>
    {open && <Suspense fallback={<div className="contexts-pending" style={{ height:
      `calc(${contexts.length + 1} * var(--control-md) + ${contexts.length} * var(--space-1))` }} />}>
      <ContextDetails entry={entry} contexts={contexts} primary={primary}
        ribbon={<Ornament svg={ribbon} name="context-primary" still />} />
    </Suspense>}
  </div>;
}
