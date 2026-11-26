import { useState } from 'react';
import { ArrowUpRight, Download, Search, Trash2, Volume2 } from 'lucide-react';
import { exportVocabAnkiTsv, exportVocabCsv, exportVocabMarkdown } from '../../core/storage/exporters';
import { useReaderStore } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { PdfDocumentMeta, VocabEntry } from '../../types';
import { downloadFile, pdfStem } from '../../utils/download';
import { pronounce } from '../../utils/speech';
import { IconButton, Popover } from '../layout/controls';

const exportFormats = [
  { label: 'Anki TSV', extension: 'tsv', mime: 'text/tab-separated-values', format: exportVocabAnkiTsv },
  { label: 'CSV', extension: 'csv', mime: 'text/csv', format: exportVocabCsv },
  { label: 'Markdown', extension: 'md', mime: 'text/markdown', format: exportVocabMarkdown },
];

export function VocabPanel({ document }: { document: PdfDocumentMeta }) {
  const { goToPage } = useReaderStore();
  const { entries, ready, error, showInlineGloss, focusedEntryId } = useVocabStore();
  const actions = useVocabActions();
  const [scope, setScope] = useState<'document' | 'all'>('document');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const needle = query.trim().toLowerCase();
  const scoped = entries.filter((entry) => scope === 'all' || entry.documentId === document.id);
  const filtered = scoped.filter((entry) => [
    entry.word, entry.lemma, entry.summaryZh, entry.contextSentence, entry.contextualNote, entry.documentName,
  ].some((part) => part?.toLowerCase().includes(needle))).sort((a, b) => b.updatedAt - a.updatedAt);

  function jump(entry: VocabEntry) {
    if (entry.documentId !== document.id || !entry.pageNumber) return;
    goToPage(entry.pageNumber, entry.rects?.[0]);
    actions.focus(entry.id);
  }

  function exportWords({ label, extension, mime, format }: typeof exportFormats[number]) {
    try {
      const name = scope === 'document' ? `${pdfStem(document.name)}-vocabulary` : 'lexipdf-vocabulary';
      downloadFile(`${name}.${extension}`, format(filtered), `${mime};charset=utf-8`);
      setFeedback(`${label} downloaded.`);
    } catch {
      setFeedback('Could not export vocabulary.');
    }
  }

  return <div className="study-panel">
    <div className="study-filters">
      <label className="gloss-setting">
        <span>Inline word gloss</span>
        <input type="checkbox" checked={showInlineGloss}
          onChange={(event) => actions.setInlineGloss(event.target.checked)} />
      </label>
      <div className="vocab-scope" role="group" aria-label="Vocabulary scope">
        <button className="study-filter" type="button" aria-pressed={scope === 'document'}
          onClick={() => setScope('document')}>Current document</button>
        <button className="study-filter" type="button" aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}>All words</button>
      </div>
      <label className="search-field"><Search /><input type="search" value={query}
        aria-label="Search vocabulary" placeholder="Search saved words" onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="study-exports">
        <Popover className="vocab-export" label="Export vocabulary" trigger={<><Download /><span>Export</span></>}>
          {(dismiss) => exportFormats.map((format) => <button key={format.extension} type="button"
            disabled={!filtered.length} onClick={() => { exportWords(format); dismiss(); }}>{format.label}</button>)}
        </Popover>
      </div>
    </div>
    {(error || feedback) && <p className="study-status" role="status">{error || feedback}</p>}
    {ready && !filtered.length && <p className="study-status">
      {scoped.length ? 'No saved words match your search.' : 'Bookmark a word from the selection popover to save it here.'}
    </p>}
    <ul className="study-cards">
      {filtered.map((entry) => <li key={entry.id} className="study-card vocab-card" data-focused={focusedEntryId === entry.id}>
        <div className="study-card-head">
          <div className="vocab-word"><h3>{entry.word}</h3>{entry.phonetic && <span>{entry.phonetic}</span>}</div>
          <IconButton label={`Pronounce ${entry.word}`} onClick={() => {
            setFeedback('');
            void pronounce(entry.lemma ?? entry.word, entry.audioUrl).catch((issue: Error) => setFeedback(issue.message));
          }}><Volume2 /></IconButton>
          <IconButton label={`Delete ${entry.word}`} onClick={() => void actions.remove(entry)}><Trash2 /></IconButton>
        </div>
        {entry.summaryZh && <p className="vocab-meaning" dir="auto">{entry.summaryZh}</p>}
        {entry.contextualNote && <p className="vocab-context" dir="auto">{entry.contextualNote}</p>}
        {entry.contextSentence && <blockquote className="study-quote">{entry.contextSentence}</blockquote>}
        {entry.documentId === document.id && entry.pageNumber ? <button className="study-jump vocab-source"
          type="button" onClick={() => jump(entry)}>Page {entry.pageNumber} <ArrowUpRight /></button> :
          (entry.documentName || entry.pageNumber) && <p className="vocab-source">
            {[entry.documentName, entry.pageNumber && `p. ${entry.pageNumber}`].filter(Boolean).join(' · ')}
          </p>}
      </li>)}
    </ul>
  </div>;
}
