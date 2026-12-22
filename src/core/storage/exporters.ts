import type { AnnotationColor, AnnotationRecord, VocabEntry } from '../../types';
import { annotationColorOptions, annotationColors, annotationLabels } from '../pdf/annotationStyles';
import type { ColorMeanings } from '../phase28Contracts';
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

export interface MarkdownExportOptions {
  /** The reader's names for the colours (Phase 28 W5). */
  meanings?: ColorMeanings;
  /** One heading per meaning, in the colours' order, then `otherLabel` for the rest. */
  groupByMeaning?: boolean;
  otherLabel?: string;
}

/** A meaning as an Obsidian tag: letters, digits, "_" and "-", and never digits alone. */
function obsidianTag(meaning: string) {
  const tag = meaning.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  return /^[\p{N}_-]*$/u.test(tag) ? '' : tag;
}

export function exportAnnotationsMarkdown(
  docName: string,
  annotations: readonly AnnotationRecord[],
  preset: MarkdownExportPreset = 'standard',
  { meanings = {}, groupByMeaning = false, otherLabel = 'Other' }: MarkdownExportOptions = {},
): string {
  const ordered = [...annotations].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  const named = annotationColorOptions.filter((color) => meanings[color]);
  const groups = !groupByMeaning || !named.length ? [{ heading: undefined, notes: ordered }] : [
    ...named.map((color) => ({ heading: meanings[color]!, notes: ordered.filter((note) => note.color === color) })),
    { heading: otherLabel, notes: ordered.filter((note) => !meanings[note.color]) },
  ].filter(({ notes }) => notes.length);

  if (preset === 'obsidian') {
    const tags = new Set(named.filter((color) => ordered.some((note) => note.color === color))
      .map((color) => obsidianTag(meanings[color]!)).filter(Boolean));
    const sections = [
      [
        '---',
        `title: ${yamlString(docName)}`,
        'source: LexiPDF',
        `exported_at: ${new Date().toISOString()}`,
        `annotations: ${ordered.length}`,
        'tags:',
        '  - pdf-notes',
        ...[...tags].map((tag) => `  - ${tag}`),
        '---',
      ].join('\n'),
      `# ${inline(docName)}`,
    ];
    for (const { heading, notes } of groups) {
      if (heading) sections.push(`## ${inline(heading)}`);
      for (const note of notes) {
        const callout = obsidianCalloutByColor[note.color];
        const meaning = meanings[note.color];
        // The page stays in the #p tag below, so a meaning can be the whole title.
        const title = meaning ? inline(meaning)
          : `Page ${note.pageNumber} · ${annotationLabels[note.kind]} (${annotationColors[note.color].label})`;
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
    }
    return finish(sections);
  }

  if (preset === 'outline') {
    const sections = [`# ${inline(docName)}`];
    const item = (note: AnnotationRecord) => {
      const parts: string[] = [`**p.${note.pageNumber}** (${annotationLabels[note.kind]})`];
      const text = excerpt(note);
      if (text) parts.push(`"${inline(text)}"`);
      if (note.comment.trim()) parts.push(`— ${lines(note.comment.trim()).join(' ')}`);
      return `- ${parts.join(' ')}`;
    };
    for (const { heading, notes } of groups) {
      if (heading) sections.push(`## ${inline(heading)}`);
      if (notes.length) sections.push(notes.map(item).join('\n'));
    }
    return finish(sections);
  }

  const sections = [`# Notes for ${inline(docName)}`];
  for (const { heading, notes } of groups) {
    if (heading) sections.push(`## ${inline(heading)}`);
    let pageNumber = 0;
    for (const note of notes) {
      if (!heading && note.pageNumber !== pageNumber) {
        pageNumber = note.pageNumber;
        sections.push(`## Page ${pageNumber}`);
      }
      sections.push(`### ${heading ? `Page ${note.pageNumber} · ` : ''}${annotationLabels[note.kind]} · ${annotationColors[note.color].label}`);
      const text = excerpt(note);
      if (text) sections.push(quote(text));
      if (note.comment.trim()) sections.push(note.comment.trim());
    }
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
