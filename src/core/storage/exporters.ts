import type { AnnotationColor, AnnotationRecord, VocabEntry } from '../../types';
import { annotationColors, annotationLabels } from '../pdf/annotationStyles';
import { cleanCopiedText, linesFromText } from '../text/cleanCopy';

export type MarkdownExportPreset = 'standard' | 'obsidian' | 'outline';

const lines = (text: string) => text.split(/\r\n?|\n/);
const inline = (text: string) => lines(text).filter(Boolean).join(' ').replace(/[\\`*_{}\[\]<>#!|~]/g, '\\$&');
const quote = (text: string) => lines(text).map((line) => line ? `> ${inline(line)}` : '>').join('\n');
const finish = (sections: string[]) => sections.join('\n\n') + '\n';
/** The excerpt as clean copy would paste it, so exported notes and copied text read the same. */
const excerpt = (note: AnnotationRecord) => cleanCopiedText(linesFromText(note.quote)).text;

const obsidianCalloutByColor: Record<AnnotationColor, string> = {
  amber: 'quote',
  mint: 'tip',
  sky: 'info',
  rose: 'important',
  violet: 'abstract',
};

function yamlString(value: string) {
  return JSON.stringify(lines(value).join(' '));
}

export function exportAnnotationsMarkdown(
  docName: string,
  annotations: readonly AnnotationRecord[],
  preset: MarkdownExportPreset = 'standard',
): string {
  const ordered = [...annotations].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);

  if (preset === 'obsidian') {
    const sections = [
      [
        '---',
        `title: ${yamlString(docName)}`,
        'source: LexiPDF',
        `exported_at: ${new Date().toISOString()}`,
        `annotations: ${ordered.length}`,
        'tags:',
        '  - pdf-notes',
        '---',
      ].join('\n'),
      `# ${inline(docName)}`,
    ];
    for (const note of ordered) {
      const callout = obsidianCalloutByColor[note.color];
      const title = `Page ${note.pageNumber} · ${annotationLabels[note.kind]} (${annotationColors[note.color].label})`;
      const body: string[] = [`> [!${callout}] ${title}`];
      const text = excerpt(note);
      if (text) {
        for (const line of lines(text)) body.push(line ? `> ${inline(line)}` : '>');
      }
      if (note.comment.trim()) {
        if (text) body.push('>');
        for (const line of lines(note.comment.trim())) body.push(line ? `> ${line}` : '>');
      }
      body.push(`> #p${note.pageNumber}`);
      sections.push(body.join('\n'));
    }
    return finish(sections);
  }

  if (preset === 'outline') {
    const sections = [`# ${inline(docName)}`];
    const items = ordered.map((note) => {
      const parts: string[] = [`**p.${note.pageNumber}** (${annotationLabels[note.kind]})`];
      const text = excerpt(note);
      if (text) parts.push(`"${inline(text)}"`);
      if (note.comment.trim()) parts.push(`— ${lines(note.comment.trim()).join(' ')}`);
      return `- ${parts.join(' ')}`;
    });
    if (items.length) sections.push(items.join('\n'));
    return finish(sections);
  }

  const sections = [`# Notes for ${inline(docName)}`];
  let pageNumber = 0;
  for (const note of ordered) {
    if (note.pageNumber !== pageNumber) {
      pageNumber = note.pageNumber;
      sections.push(`## Page ${pageNumber}`);
    }
    sections.push(`### ${annotationLabels[note.kind]} · ${annotationColors[note.color].label}`);
    const text = excerpt(note);
    if (text) sections.push(quote(text));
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
