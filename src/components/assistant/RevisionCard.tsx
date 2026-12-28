import { useRef, useState } from 'react';
import type { Exchange } from '../../core/assistant/chat';
import { changedSpan } from '../../core/assistant/revision';
import { book, refreshNotebook } from '../../core/notebook/storage';
import { prepareRevision, RevisionConflict } from '../../core/storage/assistantRevision';
import { useI18n } from '../../i18n';
import type { ChatSession } from '../../store/chatSession';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { hasEntry, undoEntry } from '../../store/historyEntry';
import { useHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { logStep } from './journal';
import { Outcome, ProofSheet } from './ProofSheet';
import { chatLabels } from './labels';

export function RevisionCard({ chat, turn }: { chat: ChatSession; turn: Exchange }) {
  const { locale, t } = useI18n();
  const copy = chatLabels[locale];
  const history = useHistoryActions();
  const reader = useReaderActions();
  const annotations = useAnnotationActions();
  const [error, setError] = useState<'conflict' | 'batchError'>();
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const lock = useRef(false);
  const { revisionTarget: target, suggestion, messageId, revisionStatus } = turn;
  if (!target || !messageId) return null;
  if (revisionStatus) return <Outcome done={revisionStatus === 'applied'} fresh={fresh} text={revisionStatus === 'applied'
    ? t('history.revised') : revisionStatus === 'undone' ? copy.revisionUndone : copy.cancelledBatch} />;
  if (!suggestion) return <Outcome text={copy.noRevision} />;
  const { prefix, removed, added, suffix } = changedSpan(target.text, suggestion);

  async function apply() {
    if (lock.current || !target || !messageId || !suggestion) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    const record = history.captureRecord(target.documentId);
    try {
      const write = prepareRevision(messageId, target, suggestion, () => {
        const doc = reader.getOpenedDocument();
        const state = chat.getSnapshot();
        return doc?.instance === target.instance && doc.docMeta.id === target.documentId
          && state.turns.at(-1) === turn && state.turns.length > state.contextStart;
      });
      const commit = async (mode: 'apply' | 'undo' | 'redo') => {
        if (!target.notebook) await annotations.flushComments(target.documentId);
        await write(mode);
        chat.revisionStatus(messageId, mode === 'undo' ? 'undone' : 'applied');
        if (target.notebook) await refreshNotebook().catch(() => book.patch({ error: true }));
        else await annotations.reload();
      };
      setFresh(true);
      await commit('apply');
      logStep(reader, turn.task, { kind: 'saved', label: copy.reviseComment,
        items: [{ label: target.notebook ? copy.reviseBlock : copy.reviseComment, page: turn.sources?.[0]?.page ?? reader.getReaderState().currentPage, text: suggestion }],
        live: () => hasEntry(history, target.documentId, messageId),
        async undo() {
          try { return { undone: await undoEntry(history, target.documentId, messageId) ? 1 : 0 }; } catch (e) {
            if (e instanceof RevisionConflict) return { undone: 0, kept: 1 };
            throw e;
          }
        } });
      record({ subject: messageId, labelKey: 'history.actionRevision', labelParams: target.notebook && { pageId: target.notebook.pageId },
        undo: () => commit('undo'), redo: () => commit('redo') },
        { toast: { key: 'history.revised', undoable: true } });
    } catch (e) {
      setError(e instanceof RevisionConflict ? 'conflict' : 'batchError');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return <ProofSheet className="chat-revision" title={target.notebook ? copy.reviseBlock : copy.reviseComment}>
    <h5>{copy.before}</h5>
    <p dir="auto">{prefix}<del>{removed}</del>{suffix}</p>
    <h5>{copy.after}</h5>
    <p dir="auto">{prefix}<ins>{added}</ins>{suffix}</p>
    {error && <p className="proof-error" role="alert">{copy[error]}</p>}
    <footer className="proof-foot">
      <button className="button proof-dismiss" type="button" disabled={busy}
        onClick={() => chat.revisionStatus(messageId, 'cancelled')}>{copy.cancel}</button>
      <button className="button primary" type="button" disabled={busy || error === 'conflict'} onClick={apply}>{copy.applyRevision}</button>
    </footer>
  </ProofSheet>;
}
