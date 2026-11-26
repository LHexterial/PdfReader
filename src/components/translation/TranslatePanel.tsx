import { useState } from 'react';
import { ArrowRight, Settings2 } from 'lucide-react';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { IconButton } from '../layout/controls';
import { TranslationActions, TranslationCard } from './TranslationCard';

export function TranslatePanel() {
  const store = useTranslationActions();
  const { history, query, result, pending, error } = useTranslationState();
  const [input, setInput] = useState('');

  return <section className="translate-panel">
    <div className="translate-search-head">
      <label htmlFor="manual-translation">Look up or translate</label>
      <IconButton label="Translation settings" onClick={store.openSettings}><Settings2 /></IconButton>
    </div>
    <form className="translate-search" onSubmit={(event) => {
      event.preventDefault();
      store.lookup(input);
    }}>
      <textarea id="manual-translation" rows={2} value={input} placeholder="Enter a word or passage"
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
      <button type="submit" className="icon-button" title="Translate text" aria-label="Translate text" disabled={!input.trim()}>
        <ArrowRight />
      </button>
    </form>
    {query && <div className="inspector-translation">
      <TranslationActions key={query} query={query} result={result} pending={pending} />
      <TranslationCard query={query} result={result} pending={pending} error={error} />
    </div>}
    {history.length > 0 && <section className="translation-history" aria-labelledby="translation-history-heading">
      <h3 id="translation-history-heading">Lookup history</h3>
      <ol>{history.map((entry) => <li key={entry.id}>
        <button type="button" aria-current={result === entry.result ? 'true' : undefined}
          onClick={() => store.showHistory(entry)}>
          <strong>{entry.result.cleanedText}</strong>
          {entry.result.summaryZh && <span dir="auto">{entry.result.summaryZh}</span>}
        </button>
      </li>)}</ol>
    </section>}
  </section>;
}
