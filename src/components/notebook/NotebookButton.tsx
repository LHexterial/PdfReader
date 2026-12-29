import { addEntry, book, loadNotebookIndex, notebookFor, showPage } from '../../core/notebook/storage';
import { active } from '../../core/notebook/model';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AnnotationRecord, PdfDocumentMeta, VocabEntry } from '../../types';
import type { Exchange } from '../../core/assistant/chat';
import { useI18n } from '../../i18n';
import { IconButton } from '../layout/controls';
import { Commonplace, CommonplaceAdd, CommonplaceKept } from '../icons/commonplace';
import { words } from './labels';

let cached: ReturnType<typeof book.getSnapshot>['pages'] | undefined;
const links = new Map<string, { pageId: string; focusId: string }>();
function locations() {
  const { pages } = book.getSnapshot();
  if (pages === cached) return links;
  cached = pages;
  const previous = new Map(links);
  links.clear();
  for (const page of pages) {
    if (!active(page)) continue;
    for (const b of page.blocks) {
      const key = b.annotationId ?? b.vocabId ?? b.messageId;
      if (!key || b.deleted || links.has(key)) continue;
      const last = previous.get(key);
      links.set(key, last?.pageId === page.id && last.focusId === b.id ? last : { pageId: page.id, focusId: b.id });
    }
  }
  return links;
}

export function quoteContent(note: AnnotationRecord, name: string) {
  return { kind: 'quote' as const, annotationId: note.id, text: note.quote, detail: note.comment,
    anchors: [{ documentId: note.documentId, name, page: note.pageNumber, rect: note.rects[0] }] };
}

export function NotebookButton({ doc, turn, note, word }: {
  doc: PdfDocumentMeta; turn?: Exchange; note?: AnnotationRecord; word?: VocabEntry;
}) {
  const { locale } = useI18n();
  const copy = words[locale];
  useEffect(() => { void loadNotebookIndex(); }, []);
  const sourceId = turn?.messageId ?? note?.id ?? word?.id;
  const saved = useSyncExternalStore(book.subscribe, () => sourceId ? locations().get(sourceId) : undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const add = turn || note || word;
  const label = failed ? copy.failed : saved && !busy ? copy.open : add ? copy.add : copy.book;
  const icon = saved ? <CommonplaceKept /> : add ? <CommonplaceAdd /> : <Commonplace />;
  async function run() {
    setBusy(true);
    try {
      const title = copy.page + doc.name.replace(/\.pdf$/i, '');
      if (!add) return showPage((await notebookFor(doc.id, title)).id);
      if (saved && book.getSnapshot().pages.find(p => p.id === saved.pageId)?.blocks.some(b => b.id === saved.focusId && !b.deleted))
        return showPage(saved.pageId, saved.focusId);
      await addEntry(doc.id, title, turn ? {
        kind: 'answer', messageId: turn.messageId, origin: doc.id,
        // Markdown appends page references. Keep them off the closing fence.
        text: turn.sources?.length && /^ {0,3}`{3,}[ \t]*plate[ \t]*\r?$/m.test(turn.answer) && /(?:^|\n) {0,3}`{3,}[ \t]*$/.test(turn.answer)
          ? turn.answer + '\n' : turn.answer,
        anchors: turn.sources?.map(({ page, rect, rotation }) => ({ documentId: doc.id, name: doc.name, page, rect, rotation })),
      } : note ? quoteContent(note, doc.name) : { kind: 'word', text: word!.word, detail: word!.summaryZh, vocabId: word!.id });
      setFailed(false);
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  return turn ? <button type="button" className="button secondary" onClick={run} disabled={busy}>
    {icon}{label}</button>
    : <IconButton label={label} disabled={busy} onClick={run}>{icon}</IconButton>;
}
