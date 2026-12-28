import { isViewQuery, type ViewAccess } from '../core/assistant/tools/view';
import { requestsAutoHighlight } from '../core/assistant/tools/policy';
import { prepareBatch } from '../core/storage/assistantBatch';
import type { RevisionTarget } from '../core/assistant/revision';
import { createId } from '../utils/id';
import type { OpenDocument } from './readerState';
import type { Proposal } from '../core/assistant/proposal';
import type { Attachment, Reading } from '../core/assistant/document';
import { loadChats, saveChats } from '../core/storage/chats';
import { canChat, requestReply } from '../core/assistant/chat';
import { undoBoth, type Exchange } from '../core/assistant/chat';
import { LocalizedError } from '../i18n/message';
import type { LocalizedMessage } from '../i18n/message';
import type { AiProviderConfig } from '../types';
import { createExternalState } from './externalState';

interface Thread {
  draft: string;
  turns: Exchange[];
  error?: LocalizedMessage;
  // Older turns remain readable, but never leave through a different connection.
  contextStart: number;
}

export function createChatSession(documentId?: string) {
  const { subscribe, getSnapshot, patch } = createExternalState<Thread & {
    readOnly: boolean; fullUntil?: number;
    history: Thread[]; revision?: RevisionTarget; target?: string; attachment?: Attachment; loading: boolean; storageError?: boolean; allowed?: boolean;
  }>({
    readOnly: false, draft: '', turns: [], history: [], contextStart: 0, loading: !!documentId,
  });
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const state = getSnapshot();
    if (!documentId || state.loading || state.storageError || !dirty) return;
    dirty = false;
    const threads = [state, ...state.history];
    return saveChats([{ documentId, drafts: threads.map(t => t.draft), messages: threads.map(t => t.turns) }], 'update')
      .catch(() => patch({ storageError: true }));
  }
  async function restore() {
    if (!documentId) return;
    const [row] = await loadChats(documentId);
    const threads = row?.messages.map((turns, i) => ({
      turns: turns.map(t => ({ ...t, messageId: t.messageId ?? createId() })), draft: row.drafts[i], contextStart: turns.length,
    }));
    patch({ loading: false, allowed: false, error: undefined,
      ...(threads?.[0] ?? { turns: [], draft: '', contextStart: 0 }), history: threads?.slice(1) ?? [] });
  }
  const loaded = restore().then(() => {
    if (!documentId) return;
    subscribe(() => {
      if (getSnapshot().storageError) return;
      dirty = true;
      timer ??= setTimeout(flush, 600);
    });
  }).catch(() => patch({ loading: false, storageError: true }));

  let active: AbortController | undefined;
  let frame: number | undefined;

  function finish(turn: Exchange, error?: LocalizedMessage) {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    active = undefined;
    patch({ turns: getSnapshot().turns.with(-1, turn), error });
    void flush();
  }

  // A connection that refused tools once keeps plain chat at one request a turn.
  let textOnly: string | undefined;
  const connectionOf = (ai: AiProviderConfig, image = false) => ai.baseUrl + ' ' + (image ? ai.visionModel : ai.model);
  let partial = '';
  function stop() {
    if (!active) return;
    active.abort();
    finish({ ...getSnapshot().turns.at(-1)!, answer: partial, state: 'stopped' });
  }

  let expiry: ReturnType<typeof setTimeout> | undefined;
  let grant: { instance: number; until: number; baseUrl: string; model: string } | undefined;
  function downgrade() {
    const wasFull = !!grant;
    grant = undefined;
    clearTimeout(expiry);
    stop();
    patch({ fullUntil: undefined, allowed: false,
      ...(wasFull ? { contextStart: getSnapshot().turns.length } : {}) });
  }

  async function send(ai: AiProviderConfig, retry = false, reading?: Reading, doc?: OpenDocument, view?: ViewAccess, resuming = false, continuation?: string) {
    const { turns, draft, contextStart, attachment, loading, revision } = getSnapshot();
    if (grant && Date.now() >= grant.until) { downgrade(); return; }
    const { readOnly } = getSnapshot();

    if (loading || (doc && doc.docMeta.id !== documentId) || (reading && ((!reading.navigationOnly && !getSnapshot().allowed) || reading.doc.docMeta.id !== documentId))) return;
    if (retry && (turns.length <= contextStart || turns.at(-1)?.revisionTarget)) return;
    if (revision && (retry || reading || attachment || doc?.instance !== revision.instance || doc.docMeta.id !== revision.documentId)) return;
    const last = turns.at(-1);
    if (continuation && (!last?.truncated || turns.length <= contextStart || retry || resuming || revision)) return;
    const resume = resuming ? last?.next : undefined;
    if (resuming && (!resume || turns.length <= contextStart || doc?.instance !== resume.instance)) return;
    // The PDF request picks up the same turn. Later steps get a turn of their own, so each card stays readable.
    const same = retry || resume?.access;
    const question = continuation || (same ? last?.question : resume ? (view?.locale === 'zh-CN' ? '继续：' : 'Next: ') + resume.steps : draft.trim());
    if (!question || active || !canChat(ai)) return;
    if (readOnly && !grant && (revision || (reading?.navigationOnly && !isViewQuery(question)))) return;
    // Keep the latest crop in memory. Earlier crops can be reconstructed from their source.
    const history = releaseTargets(same ? turns.slice(0, -1) : turns).map(turn => turn.attachment?.image
      ? { ...turn, attachment: { ...turn.attachment, image: undefined } } : turn);
    const controller = new AbortController();
    active = controller;
    partial = '';
    const authorization = grant;
    const sent = retry ? last?.attachment : resume || continuation ? undefined : attachment;
    const connection = connectionOf(ai, !!sent?.image);
    const pending: Exchange = {
      task: resume ? last?.task : createId(),
      // Steps already taken stay on record, and one Restore still takes them all back.
      ...(resume && { restoreView: last?.restoreView, ...(resume.access && { receipts: last?.receipts, sizes: last?.sizes?.slice(), viewReview: last?.viewReview, undoReview: last?.undoReview }) }),
      // Neither a new attempt nor a later step may undo twice.
      ...((retry || resume) && { undid: last?.undid }),
      readOnly: readOnly && !grant, revisionTarget: revision, messageId: createId(), question, read: !!reading && !reading.navigationOnly, attachment: sent, answer: '', state: 'pending' };
    const keepDraft = retry || resume || continuation;
    patch({ revision: undefined, attachment: keepDraft ? attachment : undefined, draft: keepDraft ? draft : '',
      turns: [...history, pending], error: undefined });
    try {
      const answer = await requestReply(ai, history.slice(contextStart), pending, controller.signal, text => {
        if (active !== controller) return;
        partial = text;
        if (frame === undefined) frame = requestAnimationFrame(() => {
          frame = undefined;
          if (active === controller) patch({ turns: [...history, { ...pending, answer: partial }] });
        });
      }, reading, doc, undefined, textOnly === connection ? undefined : view, resume);
      if (pending.receipts?.some(r => r.state === 'fallback')) textOnly = connection;
      const batch = pending.batch;
      const live = () => authorization && grant === authorization && Date.now() < authorization.until
        && active === controller && authorization.instance === doc?.instance && authorization.model === ai.model
        && authorization.baseUrl === ai.baseUrl && reading?.isCurrent?.() && reading.isSamePage?.() ? doc : null;
      // A grant never turns an old suggestion, a retry or a mixed batch into a write.
      if (!pending.truncated && !retry && !pending.next && !pending.recovered && batch && live() && requestsAutoHighlight(question)
        && batch.items.every(item => item?.source.page === reading?.current)
        && pending.receipts?.every(r => r.state === 'found' ||
          (r.name === 'propose_highlights' && r.state === 'validated' && r.count === r.total))
        && batch.items.every(item => item?.kind === 'annotation' && !item.text)) {
        const selected = new Set(batch.items.map(item => item!.id));
        const write = await prepareBatch(batch, selected, '', live, controller.signal);
        await write('apply');
        pending.appliedBatch = selected.size;
        pending.autoApplied = true;
      }
      if (active === controller) finish({ ...pending, answer, state: 'complete' });
    } catch (error) {
      if (active !== controller) return;
      finish({ ...pending, answer: partial, state: 'error' },
        error instanceof LocalizedError ? error.localizedMessage : { key: 'phase7.studyFailed' });
    }
  }

  // An archived turn may retain a suggestion, never permission to overwrite a record.
  function releaseTargets(turns: Exchange[]) {
    return turns.map(turn => turn.revisionTarget || turn.restoreView || turn.viewReview || turn.undoReview || turn.next
      ? { ...turn, revisionTarget: undefined, restoreView: undefined, viewReview: undefined, undoReview: undefined, next: undefined } : turn);
  }

  function open(index?: number) {
    downgrade();
    const { turns, draft, error, history, contextStart } = getSnapshot();
    const next = index === undefined ? undefined : history[index];
    const rest = history.filter((_, i) => i !== index);
    if (turns.length || draft) rest.unshift({ turns: releaseTargets(turns), draft, error, contextStart });
    patch({ revision: undefined, attachment: undefined, allowed: false, history: rest, contextStart: next?.contextStart ?? 0, turns: next?.turns ?? [], draft: next?.draft ?? '', error: next?.error });
  }

  return {
    subscribe, getSnapshot, stop, send, flush, loaded, downgrade,
    stopReview(turn: Exchange) {
      const { turns } = getSnapshot();
      if (active || turns.at(-1) !== turn || !turn.next?.steps) return;
      // Keep receipts and the restore point for any steps already committed.
      patch({ turns: turns.with(-1, { ...turn, state: 'stopped', next: undefined,
        viewReview: undefined, undoReview: undefined, cancelled: true, answer: turn.viewOnly ? '' : turn.answer }) });
      void flush();
    },
    resolveViewReview(turn: Exchange, answer: string, restoreView?: Exchange['restoreView']) {
      const { turns } = getSnapshot();
      if (turns.at(-1) !== turn) return;
      // A card on its own becomes its outcome. Beside a real reply it adds a line.
      patch({ turns: turns.with(-1, { ...turn, viewReview: undefined, restoreView: undoBoth(restoreView, turn.restoreView),
        answer: turn.viewOnly || turn.batch || turn.proposal || !turn.answer ? answer : turn.answer + '\n\n' + answer }) });
    },
    resolveUndo(turn: Exchange, answer: string, undid = false) {
      const { turns } = getSnapshot();
      // Undoing updates the turn it undid, and that may be this very list. Find the turn by id.
      const last = turns.at(-1);
      if (!last?.undoReview || last.messageId !== turn.messageId) return;
      patch({ turns: turns.with(-1, { ...last, undoReview: undefined, undid: last.undid || undid || undefined, answer: last.viewOnly || !last.answer ? answer : last.answer + '\n\n' + answer }) });
    },
    // True once every card of the latest turn is answered and more steps are waiting.
    settle(messageId: string | undefined, outcome: string, done = true) {
      const { turns, contextStart } = getSnapshot();
      const turn = turns.at(-1);
      if (!turn?.next || turn.messageId !== messageId || turn.next.access || active || turns.length <= contextStart) return false;
      if (!done) {
        patch({ turns: turns.with(-1, { ...turn, next: undefined }) });
        return false;
      }
      turn.next.outcomes.push(outcome);
      return !turn.viewReview && !turn.undoReview && (!turn.batch || !!turn.appliedBatch) && (!turn.proposal || !!turn.appliedId);
    },
    dropNext() {
      const { turns } = getSnapshot();
      const turn = turns.at(-1);
      if (turn?.next) patch({ turns: turns.with(-1, { ...turn, next: undefined, cancelled: turn.next.access || turn.cancelled }) });
    },
    // This service has already refused tools, so local wording has to decide what to read.
    withoutTools: (ai: AiProviderConfig) => textOnly === connectionOf(ai),
    setReadOnly(readOnly: boolean) {
      downgrade();
      patch({ readOnly, revision: undefined, contextStart: getSnapshot().turns.length });
    },
    enableHighlights(doc: OpenDocument, ai: AiProviderConfig) {
      if (doc.docMeta.id !== documentId || !canChat(ai) || active || getSnapshot().loading) return false;
      downgrade();
      const until = Date.now() + 30 * 60_000;
      grant = { instance: doc.instance, until, baseUrl: ai.baseUrl, model: ai.model };
      expiry = setTimeout(downgrade, 30 * 60_000);
      patch({ fullUntil: until });
      return true;
    },
    async reload() {
      await loaded;
      downgrade();
      clearTimeout(timer);
      dirty = false;
      patch({ loading: true, revision: undefined, attachment: undefined });
      try { await restore(); } finally { patch({ loading: false }); }
    },
    revise: (revision?: RevisionTarget) => patch({ revision, attachment: undefined }),
    revisionStatus(id: string, revisionStatus: Exchange['revisionStatus']) {
      const update = (thread: Thread) => thread.turns.map(turn => turn.messageId === id
        ? { ...turn, revisionStatus } : turn);
      const state = getSnapshot();
      patch({ turns: update(state), history: state.history.map(thread => ({ ...thread, turns: update(thread) })) });
    },
    selectBatch(turn: Exchange, batchSelection: string[]) {
      const { turns } = getSnapshot();
      if (turns.at(-1) === turn) patch({ turns: turns.with(-1, { ...turn, batchSelection }) });
    },
    batchStatus(id: string, appliedBatch?: number) {
      const update = (thread: Thread) => thread.turns.map(turn => turn.batch?.id === id
        ? { ...turn, appliedBatch, cancelled: appliedBatch === undefined } : turn);
      const state = getSnapshot();
      patch({ turns: update(state), history: state.history.map(thread => ({ ...thread, turns: update(thread) })) });
    },
    changeProposal(turn: Exchange, proposal?: Proposal, appliedId?: string) {
      const { turns } = getSnapshot();
      if (turns.at(-1) !== turn) return;
      patch({ turns: turns.with(-1, { ...turn, proposal, appliedId, cancelled: !proposal && !appliedId }) });
    },
    remove(index: number) {
      patch({ history: getSnapshot().history.filter((_, i) => index !== i) });
      void flush();
    },
    locate: (target?: string) => patch({ target }),
    attach: (attachment?: Attachment) => patch({ revision: undefined, attachment }),
    allow: () => patch({ allowed: true }),
    resume: () => patch({ contextStart: 0 }),
    revoke() {
      downgrade();
      const { turns } = getSnapshot();
      patch({ turns: releaseTargets(turns), revision: undefined, allowed: false, contextStart: turns.length });
    },
    setDraft: (draft: string) => patch({ draft }),
    open,
    configure(previous: AiProviderConfig, next: AiProviderConfig) {
      if (next.baseUrl === previous.baseUrl && next.apiKey === previous.apiKey
        && next.visionModel === previous.visionModel && next.enabled === previous.enabled && next.model === previous.model) return;
      downgrade();
      const { turns, history } = getSnapshot();
      patch({
        turns: releaseTargets(turns), revision: undefined, allowed: false, contextStart: turns.length,
        history: history.map(thread => ({ ...thread, contextStart: thread.turns.length })),
      });
    },
  };
}

export type ChatSession = ReturnType<typeof createChatSession>;
