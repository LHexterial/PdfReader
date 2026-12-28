import { useEffect, useRef, useState } from 'react';
import { outline, type Batch, type BatchItem } from '../../core/assistant/batch';
import type { Exchange } from '../../core/assistant/chat';
import { book, refreshNotebook } from '../../core/notebook/storage';
import { prepareBatch } from '../../core/storage/assistantBatch';
import { annotationColorLabel, useI18n } from '../../i18n';
import { proposalPreview } from '../../store/chatCapture';
import type { ChatSession } from '../../store/chatSession';
import type { OpenDocument } from '../../store/readerState';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { hasEntry, undoEntry } from '../../store/historyEntry';
import { useHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { Bookmark, StickyNote } from 'lucide-react';
import { Commonplace } from '../icons/commonplace';
import { words } from '../notebook/labels';
import { logStep } from './journal';
import { Outcome, ProofSheet } from './ProofSheet';
import { chatLabels } from './labels';

export function BatchCard({ chat, turn, doc, batch, settled }: {
  settled: (outcome: string) => void; chat: ChatSession; turn: Exchange; doc: OpenDocument; batch: Batch;
}) {
  const { locale, t } = useI18n();
  const copy = chatLabels[locale];
  const notebook = words[locale];
  const reader = useReaderActions();
  const annotations = useAnnotationActions();
  const { annotations: saved, exporting, exportFeedback } = useAnnotationStore();
  const ribbons = useBookmarkActions();
  const { bookmarks } = useBookmarkStore();
  const history = useHistoryActions();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [focused, focus] = useState<string>();
  const duplicate = (item: BatchItem) => item.kind === 'bookmark' && bookmarks.some(b =>
    b.documentId === batch.documentId && b.pageNumber === item.source.page);
  const selected = new Set(batch.items.flatMap(item => item && !duplicate(item)
    && (!turn.batchSelection || turn.batchSelection.includes(item.id)) ? [item.id] : []));
  const active = focused ? batch.items.find(i => i?.id === focused) : batch.items.find(i => i?.mark && selected.has(i.id));
  const open = !turn.cancelled && turn.appliedBatch === undefined;
  const draft = open ? active?.mark?.draft : undefined;
  const ticked = open ? [...selected].join() : '';
  useEffect(() => {
    const ids = ticked.split(',');
    const marks = batch.items.flatMap(item => item?.mark && (item.mark.draft === draft || ids.includes(item.id)) ? [item.mark.draft] : []);
    if (!marks.length) return;
    proposalPreview.patch({ draft, marks });
    return () => {
      if (proposalPreview.getSnapshot().marks === marks) proposalPreview.patch({ draft: undefined, marks: undefined });
    };
  }, [batch, draft, ticked]);

  if (turn.cancelled) return <Outcome text={copy.cancelledBatch} />;
  if (turn.appliedBatch === 0) return <Outcome text={copy.batchUndo} />;
  if (turn.appliedBatch) return <Outcome done fresh={fresh} text={`${t('history.batchAdded')} · ${turn.appliedBatch}`}>
    {batch.items.some(item => item?.kind === 'annotation' && saved.some(a => a.id === item.id)) &&
      <button type="button" className="chat-link" disabled={exporting}
        onClick={() => void annotations.exportPdf(doc)}>{t('annot.exportPdf')}</button>}
    {exportFeedback && <span role="status">{t(exportFeedback)}</span>}
  </Outcome>;

  const labelOf = ({ kind, text }: BatchItem) => kind === 'bookmark' ? copy.bookmark : kind !== 'annotation'
    ? notebook.book + ' · ' + notebook[kind] : text ? copy.note : t('annot.kindHighlight');

  async function apply() {
    if (lock.current || !selected.size) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    const record = history.captureRecord(batch.documentId);
    const current = () => {
      const state = chat.getSnapshot();
      return state.turns.at(-1) === turn && state.turns.length > state.contextStart ? reader.getOpenedDocument() : null;
    };
    try {
      const title = notebook.page + doc.docMeta.name.replace(/\.pdf$/i, '');
      const write = await prepareBatch(batch, selected, title, current);
      const refresh = async (count: number) => {
        chat.batchStatus(batch.id, count);
        await Promise.all([annotations.reload(), ribbons.reload(),
          refreshNotebook().catch(() => book.patch({ error: true }))]);
      };
      await write('apply');
      setFresh(true);
      const chosen = batch.items.filter((item): item is BatchItem => !!item && selected.has(item.id));
      logStep(reader, turn.task, { kind: 'saved', label: copy.batch,
        items: chosen.map(item => ({ label: labelOf(item), page: item.source.page, quote: item.mark?.draft.quote,
          text: item.kind === 'quote' ? undefined : item.text, color: item.mark?.draft.color })),
        live: () => hasEntry(history, batch.documentId, batch.id),
        async undo() {
          let result = { undone: 0, kept: 0 };
          await annotations.flushComments(batch.documentId);
          await undoEntry(history, batch.documentId, batch.id, async () => {
            result = await write('undo', true);
            await refresh(result.kept);
          });
          return result;
        } });
      record({
        labelKey: 'history.actionBatch',
        subject: batch.id,
        undo: async () => {
          await annotations.flushComments(batch.documentId);
          await write('undo');
          await refresh(0);
        },
        redo: async () => { await write('redo'); await refresh(selected.size); },
      }, { toast: { key: 'history.batchAdded', undoable: true } });
      await refresh(selected.size);
      settled('The user applied ' + selected.size + ' of ' + batch.items.length + ' suggestions: ' + outline(batch, selected).join('; '));
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <ProofSheet title={copy.batch} count={`${selected.size}/${batch.items.length}`}>
    <ol className="proof-items">{batch.items.map((item, index) => {
      if (!item) return <li className="proof-item proof-skipped" key={index}>{copy.skipped}</li>;
      const { id, source, kind, mark, text } = item;
      const label = labelOf(item);
      const taken = duplicate(item);
      return <li className="proof-item" key={id} data-color={mark?.draft.color} data-off={!selected.has(id) || undefined}
        data-focused={(!!draft && active === item) || undefined}>
        <div className="proof-row">
          <label>
            <input type="checkbox" className="pencil-tick" disabled={busy || taken} checked={selected.has(id)}
              onChange={event => {
                if (event.target.checked) selected.add(id);
                else selected.delete(id);
                chat.selectBatch(turn, [...selected]);
                focus(event.target.checked ? id : undefined);
              }} />
            {kind === 'bookmark' ? <Bookmark aria-hidden="true" /> : kind !== 'annotation' ? <Commonplace aria-hidden="true" />
              : text ? <StickyNote aria-hidden="true" /> : <span className="annotation-color-dot" aria-hidden="true" />}
            <span>{label}{kind === 'annotation' && mark && ' · ' + annotationColorLabel(locale, mark.draft.color)}</span>
          </label>
          <span className="outline-leader" aria-hidden="true" />
          <button type="button" className="page-cite" onClick={() => {
            focus(id);
            reader.goToPage(source.page, mark?.draft.rects[0] ?? source.rect, true);
          }}>p. {source.page}</button>
        </div>
        {kind === 'annotation' && mark?.draft.quote && <blockquote dir="auto">{mark.draft.quote}</blockquote>}
        {text && <p dir="auto">{text}</p>}
        {taken && <p className="proof-note">{copy.duplicate}</p>}
      </li>;
    })}</ol>
    {error && <p className="proof-error" role="alert">{copy.batchError}</p>}
    <footer className="proof-foot">
      <button type="button" className="button proof-dismiss" disabled={busy}
        onClick={() => chat.batchStatus(batch.id)}>{copy.cancel}</button>
      <button type="button" className="button primary" disabled={busy || !selected.size} onClick={apply}>
        {copy.confirmBatch} ({selected.size})
      </button>
    </footer>
  </ProofSheet>;
}
