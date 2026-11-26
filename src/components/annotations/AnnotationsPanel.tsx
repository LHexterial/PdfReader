import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Download, FileText, Search, Trash2 } from 'lucide-react';
import { annotationColorOptions, annotationColors, annotationLabels } from '../../core/pdf/annotationStyles';
import { exportAnnotationsMarkdown } from '../../core/storage/exporters';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useReaderStore } from '../../store/useReaderStore';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationColor, AnnotationRecord } from '../../types';
import { downloadFile, pdfStem } from '../../utils/download';
import { IconButton } from '../layout/controls';
import { ColorDot } from './ColorDot';

export function AnnotationsPanel({ opened }: { opened: OpenDocument }) {
  const { goToPage } = useReaderStore();
  const { annotations, ready, error, editingId, exporting, focusedAnnotationId } = useAnnotationStore();
  const actions = useAnnotationActions();
  const [color, setColor] = useState<AnnotationColor>();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const needle = query.trim().toLowerCase();
  const filtered = annotations.filter((note) => note.id === editingId || (
    (!color || note.color === color) &&
    `${note.quote}\n${note.comment}\n${annotationLabels[note.kind]}`.toLowerCase().includes(needle)
  )).sort((a, b) => a.createdAt - b.createdAt);
  const pages = new Map<number, AnnotationRecord[]>();
  for (const note of filtered) {
    const group = pages.get(note.pageNumber);
    if (group) group.push(note);
    else pages.set(note.pageNumber, [note]);
  }

  useLayoutEffect(() => {
    if (!editingId || !editor.current) return;
    setColor(undefined);
    setQuery('');
    editor.current.focus();
    actions.edit();
  }, [editingId, actions]);

  async function exportMarkdown() {
    try {
      const saved = await actions.listSaved(opened.docMeta.id);
      downloadFile(`${pdfStem(opened.docMeta.name)}-notes.md`,
        exportAnnotationsMarkdown(opened.docMeta.name, saved), 'text/markdown;charset=utf-8');
      setFeedback('Notes downloaded.');
    } catch {
      setFeedback('Could not export notes.');
    }
  }

  function jump(note: AnnotationRecord) {
    goToPage(note.pageNumber, note.rects[0]);
    actions.focus(note.id);
  }

  return <div className="study-panel">
    <div className="study-filters">
      <div className="note-colors" role="group" aria-label="Filter annotations by color">
        <button className="study-filter" type="button" aria-pressed={!color} onClick={() => setColor(undefined)}>All</button>
        {annotationColorOptions.map((option) => <ColorDot key={option} color={option} aria-pressed={color === option}
          onClick={() => setColor(option)} />)}
      </div>
      <label className="search-field"><Search /><input type="search" value={query}
        aria-label="Search notes" placeholder="Search notes or quotes" onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="study-exports" role="group" aria-label="Export notes">
        <button className="button secondary" type="button" disabled={!ready || exporting}
          onClick={() => void actions.exportPdf(opened)}><Download />{exporting ? 'Exporting…' : 'PDF'}</button>
        <button className="button secondary" type="button" disabled={!annotations.length}
          onClick={() => void exportMarkdown()}><FileText />Markdown</button>
      </div>
    </div>
    {(error || feedback) && <p className="study-status" role="status">{error || feedback}</p>}
    {ready && !filtered.length && <p className="study-status">
      {annotations.length ? 'No notes match these filters.' : 'Select text or use the annotation tools to add a note.'}
    </p>}
    {Array.from(pages.entries()).sort(([a], [b]) => a - b).map(([pageNumber, notes]) => <section key={pageNumber}
      className="study-page-group" aria-label={`Notes on page ${pageNumber}`}>
      <h3>Page {pageNumber}</h3>
      <ul className="study-cards">
        {notes.map((note) => <li key={note.id} className="study-card note-card" data-color={note.color}
          data-focused={focusedAnnotationId === note.id} onClick={(event) => {
            if (event.target instanceof Element && !event.target.closest('button, textarea, select')) jump(note);
          }}>
          <div className="study-card-head">
            <button className="study-jump" type="button" onClick={() => jump(note)}
              aria-label={`Jump to ${annotationLabels[note.kind].toLowerCase()} on page ${pageNumber}`}>
              {annotationLabels[note.kind]} <ArrowUpRight />
            </button>
            <select aria-label={`Color of ${annotationLabels[note.kind].toLowerCase()}`} value={note.color}
              onChange={(event) => void actions.update(note, { color: event.target.value as AnnotationColor })}>
              {annotationColorOptions.map((option) => <option key={option} value={option}>{annotationColors[option].label}</option>)}
            </select>
            <IconButton label={`Delete ${annotationLabels[note.kind].toLowerCase()}`}
              onClick={() => void actions.remove(note)}><Trash2 /></IconButton>
          </div>
          {note.quote && <blockquote className="study-quote">
            <button type="button" onClick={() => jump(note)}>{note.quote}</button>
          </blockquote>}
          <textarea ref={editingId === note.id ? editor : undefined}
            aria-label={`Comment on ${annotationLabels[note.kind].toLowerCase()}`} placeholder="Add a comment…"
            rows={2} defaultValue={note.comment}
            onChange={(event) => void actions.update(note, { comment: event.target.value })} />
        </li>)}
      </ul>
    </section>)}
  </div>;
}
