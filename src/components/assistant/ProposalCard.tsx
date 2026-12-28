import { useEffect, useRef, useState } from 'react';
import type { Exchange } from '../../core/assistant/chat';
import { commitProposal, preview, wantsMark } from '../../core/assistant/proposal';
import { annotationColorLabel, useI18n } from '../../i18n';
import { proposalPreview } from '../../store/chatCapture';
import type { ChatSession } from '../../store/chatSession';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { hasEntry, undoEntry } from '../../store/historyEntry';
import { useHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { annotationStorage } from '../../core/storage/db';
import { BatchCard } from './BatchCard';
import { logStep } from './journal';
import { Outcome, ProofSheet } from './ProofSheet';
import { chatLabels } from './labels';

export function ProposalCard({ chat, turn, settled }: { chat: ChatSession; turn: Exchange; settled: (outcome: string) => void }) {
  const reader = useReaderActions();
  const actions = useAnnotationActions();
  const history = useHistoryActions();
  const { annotations, ready, documentId, exporting, exportFeedback } = useAnnotationStore();
  const { locale, t } = useI18n();
  const copy = chatLabels[locale];
  const { proposal, appliedId, sources, attachment } = turn;
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const lock = useRef(false);
  const doc = reader.getOpenedDocument();
  const draft = proposal?.draft;
  const live = doc && doc.instance === turn.instance && doc.docMeta.id === documentId;

  useEffect(() => {
    if (!live || !draft) return;
    proposalPreview.patch({ draft, marks: [draft] });
    return () => {
      if (proposalPreview.getSnapshot().draft === draft) proposalPreview.patch({ draft: undefined, marks: undefined });
    };
  }, [draft, live]);

  if (turn.batch && live && ready) return <BatchCard key={turn.batch.id} batch={turn.batch} chat={chat} turn={turn} doc={doc} settled={settled} />;
  if (turn.batch) return live ? null : <Outcome text={copy.invalid} />;
  if (turn.cancelled) return <Outcome text={proposal || turn.receipts?.some(r => r.name.startsWith('propose_')) ? copy.cancelled : copy.noAccess} />;
  if (turn.invalidProposal || (!live && proposal)) return <Outcome text={copy.invalid} />;
  if (!doc || !live || !ready) return null;
  if (appliedId) {
    if (!annotations.some(a => a.id === appliedId)) return <Outcome text={copy.undone} />;
    return <Outcome done fresh={fresh} text={t('history.annotationAdded')}>
      <button type="button" className="chat-link" disabled={exporting}
        onClick={() => void actions.exportPdf(doc)}>{t('annot.exportPdf')}</button>
      {exportFeedback && <span role="status">{t(exportFeedback)}</span>}
    </Outcome>;
  }
  if (turn.unbacked) return <Outcome text={copy.unbacked} />;
  if (!proposal || !draft) {
    if (turn.read && !attachment && turn.answer && wantsMark(turn.question)) {
      return <Outcome text={copy.textOnly} />;
    }
    const source = sources?.[0];
    if (!attachment || !source || !turn.answer || (!source.selection && !attachment.image)) return null;
    return <button type="button" className="chat-link" onClick={async () => {
      const result = await preview(doc, source, source.text, turn.answer, 'amber');
      if (result) chat.changeProposal(turn, result);
      else setError(true);
    }}>{error ? copy.invalid : copy.manual}</button>;
  }

  async function apply() {
    if (lock.current || !proposal) return;
    lock.current = true;
    setBusy(true);
    const current = () => {
      const state = chat.getSnapshot();
      return state.turns.at(-1) === turn && state.turns.length > state.contextStart ? reader.getOpenedDocument() : null;
    };
    try {
      const record = await actions.create(proposal.draft, item => commitProposal(proposal, item, current));
      if (!record) setError(true);
      else {
        setFresh(true);
        chat.changeProposal(turn, undefined, record.id);
        const { documentId: id, quote, comment, color, pageNumber } = record;
        logStep(reader, turn.task, { kind: 'saved', label: copy.preview,
          items: [{ label: comment ? copy.note : t(record.kind === 'area' ? 'annot.kindArea' : 'annot.kindHighlight'), page: pageNumber, quote, text: comment, color }],
          live: () => hasEntry(history, id, record.id),
          async undo() {
            await actions.flushComments(id);
            const now = (await annotationStorage.list(id)).find(a => a.id === record.id);
            if (now && (now.comment !== comment || now.color !== color)) return { undone: 0, kept: 1 };
            return { undone: await undoEntry(history, id, record.id) ? 1 : 0 };
          } });
        settled('The user applied the suggestion.');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <ProofSheet title={copy.preview} color={draft.color}>
    <div className="proof-item" data-focused="">
      <div className="proof-row">
        <span className="proof-kind"><span className="annotation-color-dot" aria-hidden="true" />
          <span>{t(draft.kind === 'area' ? 'annot.kindArea' : 'annot.kindHighlight')} · {annotationColorLabel(locale, draft.color)}</span></span>
        <span className="outline-leader" aria-hidden="true" />
        <button type="button" className="page-cite"
          onClick={() => reader.goToPage(draft.pageNumber, draft.rects[0], true)}>p. {draft.pageNumber}</button>
      </div>
      {draft.quote && <blockquote dir="auto">{draft.quote}</blockquote>}
      {draft.comment && <p dir="auto">{draft.comment}</p>}
    </div>
    {error && <p className="proof-error" role="alert">{t('annot.saveError')}</p>}
    <footer className="proof-foot">
      <button type="button" className="button proof-dismiss" disabled={busy}
        onClick={() => chat.changeProposal(turn)}>{copy.cancel}</button>
      <button type="button" className="button primary" disabled={busy} onClick={apply}>{copy.apply}</button>
    </footer>
  </ProofSheet>;
}
