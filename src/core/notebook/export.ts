import type { AnnotationRecord, VocabEntry } from '../../types';
import { active, markdown, visible, type NotebookPage } from './model';

export type NotebookFormat = NonNullable<Parameters<typeof markdown>[1]>;

function filename(title: string, used: Set<string>) {
  const cleaned = title.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').trim().replace(/^\.+/, '');
  // 56 Unicode code points leave room for the extension and collision suffix on UTF-8 filesystems.
  const trimmed = Array.from(cleaned).slice(0, 56).join('').replace(/[ .]+$/, '') || 'Notes';
  const base = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(trimmed) ? '_' + trimmed : trimmed;
  let name = base + '.md';
  for (let i = 2; used.has(name.toLowerCase()); i++) name = base + ' (' + i + ').md';
  used.add(name.toLowerCase());
  return name;
}

export function renderPages(pages: NotebookPage[], format: NotebookFormat, annotations: AnnotationRecord[], entries: VocabEntry[]) {
  const notes = new Map(annotations.map(n => [n.id, n]));
  const words = new Map(entries.map(v => [v.id, v]));
  const names = new Set<string>();
  return pages.filter(active).map(page => {
    const blocks = visible(page).map(b => {
      const note = b.annotationId && notes.get(b.annotationId);
      const word = b.vocabId && words.get(b.vocabId);
      if (note && note.documentId === b.anchors?.[0]?.documentId) return { ...b, text: note.quote, detail: note.comment };
      if (word) return { ...b, text: word.word, detail: word.summaryZh };
      return b;
    });
    return { name: filename(page.title, names), text: markdown({ ...page, blocks }, format) };
  });
}

export async function archive(files: ReturnType<typeof renderPages>): Promise<Uint8Array<ArrayBuffer>> {
  const { strToU8, zipSync } = await import('fflate');
  const data = Object.fromEntries(files.map(file => [file.name, strToU8(file.text)]));
  return new Uint8Array(zipSync(data, { level: 3 }));
}
