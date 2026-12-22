import { useEffect, useState } from 'react';
import { getLemmaCandidates } from '../../core/text/lemmatizer';
import { isRecorded, lookupHistory, lookupKeeping, lookupTerm, shouldRecordLookup } from '../../core/storage/lookupHistory';
import { useI18n } from '../../i18n';
import { useKnownWords } from '../../store/useKnownWords';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { SelectionPayload, TranslationResult } from '../../types';
import './lookupTimesLine.css';

const FROM = 3;
/** Long enough to have been seen: a double-click on its way to a triple-click doesn't spend it. */
const SEEN_MS = 600;
const seen = new Set<string>();

interface Props { query: string; selection: SelectionPayload; result?: TranslationResult }

/** Phase 28 W6 · "Looked up 3 times" under an unsaved, unknown word, once per session. Save stands out beside it. */
export function LookupTimesLine({ selection, ...props }: Omit<Props, 'selection'> & { selection?: SelectionPayload }) {
  return selection ? <TimesLine selection={selection} {...props} /> : null;
}

function TimesLine({ query, selection, result }: Props) {
  const { t } = useI18n();
  const vocab = useVocabActions();
  useVocabStore();
  const { known } = useKnownWords();
  const [count, setCount] = useState(0);
  const term = lookupTerm(query);

  // This lookup is recorded a moment after its result, so the history may not hold it yet.
  useEffect(() => {
    setCount(0);
    if (seen.has(term) || !lookupKeeping.get() || !shouldRecordLookup(query)) return;
    let live = true;
    void lookupHistory.list().then((records) => {
      if (live) setCount((records.find((record) => record.term === term)?.count ?? 0) + (isRecorded(selection) ? 0 : 1));
    }).catch(() => {});
    return () => { live = false; };
  }, [selection, term, query]);

  const lemmas = [term, ...(result?.lemma ? [result.lemma.toLowerCase()] : []), ...getLemmaCandidates(term)];
  const show = count >= FROM && Boolean(result) && !vocab.isSaved(query) && !lemmas.some((lemma) => known.has(lemma));
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => seen.add(term), SEEN_MS);
    return () => clearTimeout(timer);
  }, [show, term]);
  return show ? <p className="popover-times">{t('lookups.times', { count })}</p> : null;
}
