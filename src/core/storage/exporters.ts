import type { AnnotationRecord, VocabEntry } from '../../types';
import { annotationColors, annotationLabels } from '../pdf/annotationStyles';

const lines = (text: string) => text.split(/\r\n?|\n/);
const inline = (text: string) => lines(text).join(' ').replace(/[\\`*_{}\[\]<>#!|~]/g, '\\$&');
const quote = (text: string) => lines(text).map((line) => line ? `> ${inline(line)}` : '>').join('\n');
const finish = (sections: string[]) => sections.join('\n\n') + '\n';

export function exportAnnotationsMarkdown(docName: string, annotations: readonly AnnotationRecord[]): string {
  const sections = [`# Notes for ${inline(docName)}`];
  let pageNumber = 0;
  const ordered = [...annotations].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  for (const note of ordered) {
    if (note.pageNumber !== pageNumber) {
      pageNumber = note.pageNumber;
      sections.push(`## Page ${pageNumber}`);
    }
    sections.push(`### ${annotationLabels[note.kind]} · ${annotationColors[note.color].label}`);
    if (note.quote.trim()) sections.push(quote(note.quote));
    if (note.comment.trim()) sections.push(note.comment.trim());
  }
  return finish(sections);
}

function source(entry: VocabEntry) {
  return [entry.documentName, entry.pageNumber ? `p. ${entry.pageNumber}` : ''].filter(Boolean).join(' · ');
}

function ankiHtml(text: string) {
  return lines(text).join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll('\t', '&#9;').replaceAll('\n', '<br>');
}

export function exportVocabAnkiTsv(entries: readonly VocabEntry[]): string {
  const headers = ['#separator:Tab', '#html:true', '#tags column:3', '#columns:Front\tBack\tTags'];
  const rows = entries.map((entry) => {
    const front = [entry.word, entry.phonetic].filter(Boolean).map((part) => ankiHtml(part!)).join('<br>');
    const back = [entry.summaryZh, entry.contextualNote, entry.contextSentence, source(entry)]
      .filter(Boolean).map((part) => ankiHtml(part!)).join('<br>');
    return [front, back, 'LexiPDF'].join('\t');
  });
  return [...headers, ...rows].join('\n') + '\n';
}

function csvField(value: string | number | undefined) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function exportVocabCsv(entries: readonly VocabEntry[]): string {
  const header = ['Word', 'Lemma', 'Phonetic', 'Meaning', 'Context note', 'Original sentence', 'Document', 'Page'];
  const rows = entries.map((entry) => [
    entry.word, entry.lemma, entry.phonetic, entry.summaryZh, entry.contextualNote,
    entry.contextSentence, entry.documentName, entry.pageNumber,
  ]);
  return '\uFEFF' + [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}

export function exportVocabMarkdown(entries: readonly VocabEntry[]): string {
  const sections = ['# Vocabulary'];
  for (const entry of entries) {
    sections.push(`## ${inline(entry.word)}`);
    if (entry.phonetic) sections.push(inline(entry.phonetic));
    if (entry.summaryZh) sections.push(entry.summaryZh);
    if (entry.contextualNote) sections.push(entry.contextualNote);
    if (entry.contextSentence) sections.push(quote(entry.contextSentence));
    if (source(entry)) sections.push(`*Source* ${inline(source(entry))}`);
  }
  return finish(sections);
}
