import { annotationStorage, readerStorage } from '../storage/db';
import { addEntry } from '../notebook/storage';
import { CommandError, type Command } from './types';

function insert(quote: boolean): Command {
  return { async run(args, ctx) {
    if (!ctx.documentId) throw new CommandError('no-document');
    const { text, annotationId } = (args ?? {}) as { text?: string; annotationId?: string };
    if (quote ? typeof annotationId !== 'string' : typeof text !== 'string' || !text.trim()) throw new CommandError('invalid');
    const doc = await readerStorage.getDocument(ctx.documentId);
    if (!doc) throw new CommandError('no-document');
    const title = (ctx.locale === 'zh-CN' ? '阅读笔记 · ' : 'Notes on ') + doc.name.replace(/\.pdf$/i, '');
    const note = quote ? await annotationStorage.get(annotationId!) : undefined;
    if (quote && note?.documentId !== doc.id) throw new CommandError('not-found');
    if (ctx.signal?.aborted) throw new CommandError('aborted');
    return addEntry(doc.id, title, note
      ? { kind: 'quote', text: note.quote, detail: note.comment, annotationId: note.id,
        anchors: [{ documentId: doc.id, name: doc.name, page: note.pageNumber, rect: note.rects[0] }] }
      : { kind: 'paragraph', text: text! });
  } };
}

export const addNotebookEntry = insert(false);
export const linkNotebookQuote = insert(true);
