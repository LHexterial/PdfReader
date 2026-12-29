import { addTokens, type RequestSize } from './usage';
import {
  addResults, buildContext, checkContextLimit, ContextLimitError, definitions, readEvidence, requestRepair,
  requestSize, revisionMessages, shortenHistory, viewMessages, type PromptState,
} from './context';
import { isQuery, isViewQuery, matchesViewPlan, maxPercent, minPercent, readStep, readUndo, viewPlan, type Operation, type UndoPlan, type ViewAccess } from './tools/view';
import { assistantTools, toolNames } from './tools/registry';
import { readToolText, shownText } from './toolText';
import { draftNote, type SheetSink } from './sheetPrompt';
import { failedPlates, requestCorrection, withoutHalfPlate } from './correction';
import { replacePlate } from '../sheet/fences';
import { createSheetStream, type SheetOp } from '../sheet/stream';
import { withoutOpenCite } from '../sheet/cites';
import { createId } from '../../utils/id';
import { checkRound, executeDocumentTool } from './tools/execute';
import { asksForTaskUndo, sheetOnlyUndo, budget, declines, mayRun, navigationPage, newPanePage, runsDirectly, type ToolScope } from './tools/policy';
import { replacementFor, type RevisionTarget } from './revision';
import { mergeBatches, resolveBatch, type Batch, type Problem } from './batch';
import type { OpenDocument } from '../../store/readerState';
import { resolveCall, wantsMark, type Proposal } from './proposal';
import { list, object, withTimeout } from '../translation/providerHttp';
import { LocalizedError, translate } from '../../i18n/message';
import type { ChatCall, ChatMessage } from '../translation/aiProvider';
import { mentionsPaper, nearPassages, type Attachment, type Reading, type Source } from './document';
import { aiConfigIssue, streamChatCompletion } from '../translation/aiProvider';
import type { AiProviderConfig, ResolvedLocale } from '../../types';

// Only local status data reaches the UI. Never store tool arguments in chat history.
export interface ToolReceipt {
  name: string;
  state: 'reading' | 'found' | 'checked' | 'done' | 'validated' | 'invalid' | 'rejected' | 'skipped' | 'failed' | 'emptyRetry' | 'fallback' | 'unread' | 'shortened' | 'tooLong' | 'corrected' | 'uncorrected';
  count?: number;
  total?: number;
  // What the reader reported after an action, such as the new page.
  detail?: string;
}

// A request waiting for the reader's answer. It lives in memory only: a new
// message, a new service or a restart drops it.
export interface Continuation {
  remainingMs?: number;
  prompt?: PromptState;
  question: string;
  // What follows, in the model's words. Empty while waiting for PDF access.
  steps: string;
  access?: boolean;
  instance: number;
  messages: ChatMessage[];
  // Calls still owed a result.
  waiting: string[];
  outcomes: string[];
  seen: string[];
  round: number;
  sources: Source[];
}

export interface Exchange {
  truncated?: boolean;
  /** The study sheet this reply wrote on. Its text stays with the sheet, so nothing of it is in the chat, a backup or sync. */
  sheet?: string;
  /** Asked for with a button, so another attempt asks again. In memory only. */
  sheetAsk?: SheetSink['ask'];
  /** The sheet block it revises. Another attempt revises the same one. In memory only. */
  sheetBlock?: string;
  sizes?: RequestSize[];
  // The request this turn belongs to. Steps after a confirmation keep it. In memory only.
  task?: string;
  undoReview?: UndoPlan;
  next?: Continuation;
  // An undo already ran for this message. Asking again must not reach further back.
  undid?: boolean;
  // A call arrived as text and passed every check. It never writes without a review.
  recovered?: boolean;
  // The reply talks about a change that no tool made.
  unbacked?: boolean;
  receipts?: ToolReceipt[];
  readOnly?: boolean;
  autoApplied?: boolean;
  restoreView?: () => boolean | Promise<boolean>;
  viewReview?: import('./tools/view').ViewReview;
  // The answer is a local view receipt. It stays out of later requests.
  viewOnly?: boolean;
  messageId?: string;
  sources?: Source[];
  revisionTarget?: RevisionTarget;
  revisionStatus?: 'applied' | 'undone' | 'cancelled';
  proposal?: Proposal;
  batch?: Batch;
  appliedBatch?: number;
  batchSelection?: string[];
  invalidProposal?: boolean;
  appliedId?: string;
  cancelled?: boolean;
  suggestion?: string;
  instance?: number;
  attachment?: Attachment;
  read?: boolean;
  question: string;
  answer: string;
  state: 'pending' | 'complete' | 'stopped' | 'error';
}

export function chatSetupIssue(config: AiProviderConfig) {
  return config.enabled ? aiConfigIssue(config) : 'settings.aiDisabled';
}

export function canChat(config: AiProviderConfig) {
  return chatSetupIssue(config) === null;
}

export { chatMessages } from './context';

export function collectCalls(calls: ChatCall[], value: unknown) {
  list(value).forEach((raw, i) => {
    const part = object(raw);
    if (part.type != null && part.type !== 'function') throw new Error('Invalid tool type');
    // Without an index, a new id starts a new call and anything else belongs to the last one.
    const fresh = typeof part.id === 'string' && part.id && calls.length && !calls.some(c => c?.id === part.id);
    const index = part.index ?? (fresh ? calls.length : list(value).length > 1 ? i : Math.max(0, calls.length - 1));
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= 8) throw new Error('Invalid tool index');
    const fn = object(part.function);
    const call = calls[index] ??= { id: '', type: 'function', function: { name: '', arguments: '' } };
    // Some services repeat the id and name with every fragment.
    const repeated = !!call.id && part.id === call.id;
    if (typeof part.id === 'string' && !repeated) call.id += part.id;
    if (typeof fn.name === 'string' && !(repeated && fn.name === call.function.name)) call.function.name += fn.name;
    if (typeof fn.arguments === 'string') call.function.arguments += fn.arguments;
    // Others send the arguments as an object instead of its text.
    else if (fn.arguments && typeof fn.arguments === 'object') call.function.arguments = JSON.stringify(fn.arguments);
    if (calls.reduce((n, c) => n + c.function.arguments.length, 0) > 32768 || call.id.length > 256 || call.function.name.length > 64) throw new Error('Oversized call');
  });
  return !!calls.length;
}

function rangeIssue(steps: Operation[], pages: number, locale: ResolvedLocale) {
  const zh = locale === 'zh-CN';
  for (const step of steps) {
    if (step.name === 'set_reading_preferences' && 'uiPercent' in step.args &&
        (step.args.uiPercent < 75 || step.args.uiPercent > 150 || step.args.uiPercent % 5 !== 0))
      return zh ? '桌面界面缩放支持 75% 至 150%，步长 5%' : 'Desktop UI zoom supports 75% to 150% in 5% steps.';
    if (step.name === 'go_to' && (step.args.page < 1 || step.args.page > pages))
      return translate(locale, 'assistant.pageRange', { count: pages });
    if (step.name === 'set_zoom' && 'percent' in step.args &&
        (step.args.percent < minPercent || step.args.percent > maxPercent))
      return (zh ? '缩放范围为 ' : 'Zoom range is ') + minPercent + '% – ' + maxPercent + '%';
  }
}

// Text can't change anything. If it says otherwise and no tool ran, the reader should know.
function claimsChange(answer: string) {
  return /\bI(?:['’]ve| have)?(?: just| now)? (?:highlighted|annotated|bookmarked|commented|saved|switched|zoomed|jumped|undone|undid|reverted|restored)\b|(?:^|[，。,\s])(?:我)?已经?(?:为你|帮你|替你|将|把)?(?:高亮|标注|标亮|添加|加入|保存|切换|跳转|放大|缩小|撤销|恢复|还原)/i.test(answer);
}

const reasons: Record<Problem['reason'], string> = {
  missing: 'These words are not in the PDF as quoted. Copy a sentence exactly from the excerpts. If the PDF does not say this, leave the item out and tell the user.',
  repeated: 'This text appears more than once. Quote more of the sentence.',
  unplaced: 'The words are there, but their place on the page is unclear. Choose another sentence.',
  invalid: 'Use a sourceId already returned to you and fill in every field.',
};
const toolOf = ({ kind, text }: Batch['items'][number] & object) => kind === 'annotation' ? text ? 'propose_notes' : 'propose_highlights'
  : kind === 'bookmark' ? 'propose_bookmarks' : 'propose_reading_notes';

// Each request and all its tool rounds stay on the same transport.
export type Completion = (messages: ChatMessage[], options: NonNullable<Parameters<typeof streamChatCompletion>[2]>) => Promise<string>;

type Definitions = ReturnType<typeof assistantTools.definitions>;

// Every model reply comes through here, so a call means the same whichever way the service sent it.
async function converse(turn: Exchange, complete: Completion, messages: ChatMessage[], tools: Definitions,
  options: { signal: AbortSignal; modelOverride?: string }, update: (text: string) => void, sheet?: SheetSink) {
  const calls: ChatCall[] = [];
  let truncated = false;
  const live = sheet && createSheetStream(sheet);
  let read = 0;
  const show = (text: string) => {
    if (!live) { update(text); return; }
    if (text.length > read) live.push(text.slice(read));
    read = Math.max(read, text.length);
    const { ops, chat } = live.read();
    sheet.write(ops, turn.sources ?? []);
    update(withoutOpenCite(chat));
  };
  // The finished text is read afresh: only now is it certain what was a tool call. Half a reply never acts on half a line.
  const settle = (prose: string) => {
    if (!sheet) return { answer: truncated ? withoutHalfPlate(prose) : prose, wrote: false };
    const whole = createSheetStream(sheet);
    whole.push(prose);
    whole.end(!truncated);
    const { ops, chat } = whole.read();
    sheet.write(ops, turn.sources ?? []);
    return { answer: truncated ? withoutHalfPlate(withoutOpenCite(chat)) : chat, wrote: !!ops.length };
  };
  const answer = await complete(messages, { ...options, onEnd: reason => { truncated ||= reason === 'length'; },
    onDelta: (_, text) => show(shownText(text)),
    ...(tools.length && { tools, onCalls: value => collectCalls(calls, value) }) });
  options.signal.throwIfAborted();
  if (truncated) {
    // Never recover text commands, repair, validate or dispatch any part of this round.
    turn.truncated = true;
    const prose = shownText(answer);
    const skipped: ToolReceipt[] = calls.filter(Boolean).map(call => ({
      name: toolNames.includes(call.function.name) ? call.function.name : '', state: 'skipped',
    }));
    if (!skipped.length && prose !== answer) skipped.push({ name: '', state: 'skipped' });
    if (skipped.length) turn.receipts = [...(turn.receipts ?? []), ...skipped];
    return { ...settle(prose), calls: [], recovered: false, unread: false };
  }
  const { prose, written, calls: found } = readToolText(answer, tools, messages, toolNames);
  // Real calls win. The text beside them is the same call again, or a fragment of it.
  const recovered = !calls.length && !!found;
  if (recovered) calls.push(...found.map(call => ({ ...call, id: createId() })));
  for (const call of calls) if (call && !call.id.trim()) call.id = createId();
  return { ...settle(prose), calls, recovered, unread: !calls.length && !!written };
}

const unreadNote = (zh: boolean) => zh ? 'AI 服务返回的操作指令无法识别，这一步没有执行。请重试；若反复出现，请换用支持工具调用的模型或服务'
  : 'The AI service sent an action LexiPDF could not read, so this step did not run. Try again. If it keeps happening, choose a model or service that supports tool calls.';

// The calls of this message that really ran, by name and arguments.
const callKey = ({ function: { name, arguments: args } }: ChatCall) => {
  try { return name + JSON.stringify(JSON.parse(args.trim() || '{}')); } catch { return name + args; }
};
function alreadyRun(messages: readonly ChatMessage[]) {
  const ok = new Set(messages.flatMap(m => {
    if (m.role !== 'tool' || typeof m.content !== 'string') return [];
    try { return JSON.parse(m.content).ok ? [m.tool_call_id] : []; } catch { return []; }
  }));
  return new Set(messages.flatMap(m => m.tool_calls ?? []).filter(c => ok.has(c.id)).map(callKey));
}

export async function requestReply(config: AiProviderConfig, history: readonly Exchange[], turn: Exchange,
  signal: AbortSignal, update: (text: string) => void, reading?: Reading, doc: OpenDocument | undefined = reading?.doc,
  complete: Completion = (messages, options) => streamChatCompletion(config, messages, options), view?: ViewAccess, resume?: Continuation, sheet?: SheetSink,
  onSettled?: (answer: string) => void) {
  // Charge only time spent on the transport. No timer or authority survives a review.
  const prompt: PromptState = { historyPairs: 0, shortened: false, ...resume?.prompt };
  let remaining = resume?.remainingMs ?? 600_000;
  let correcting = false;
  const timed: Completion = async (messages, options) => {
    if (remaining <= 0) throw new DOMException('The provider timed out.', 'TimeoutError');
    const start = performance.now();
    try {
      return await withTimeout(signal, remaining, async roundSignal => {
        let started = false;
        const send = () => {
          roundSignal.throwIfAborted();
          const size = correcting
            ? requestSize({ historyPairs: 0, shortened: false }, messages, String(messages[1].content))
            : requestSize(prompt, messages, resume?.question ?? turn.question, options.tools);
          (turn.sizes ??= []).push(size);
          return complete(messages, { ...options, signal: roundSignal, onProviderError: correcting ? () => { throw new Error('Correction rejected'); } : checkContextLimit,
            onDelta: (delta, text) => { started = true; options.onDelta?.(delta, text); },
            ...(options.onCalls && { onCalls: (calls: unknown) => { started = true; return options.onCalls!(calls); } }),
            onUsage: usage => addTokens(size, usage) });
        };
        try {
          return await send();
        } catch (error) {
          roundSignal.throwIfAborted();
          if (correcting || started || !(error instanceof ContextLimitError) || !shortenHistory(prompt, messages)) throw error;
          turn.receipts = [...(turn.receipts ?? []), { name: '', state: 'shortened' }];
          return send();
        }
      });
    } catch (error) {
      if (!correcting && error instanceof ContextLimitError)
        turn.receipts = [...(turn.receipts ?? []), { name: '', state: 'tooLong' }];
      throw error;
    } finally {
      remaining -= performance.now() - start;
    }
  };
  let latest: SheetOp[] = [];
  const sink: SheetSink | undefined = sheet && { ...sheet, write(ops, sources) {
    if (ops.length) latest = ops;
    sheet.write(ops, sources);
  } };
  const result = await runReply(config, history, turn, signal, update, reading, doc, timed, prompt, view,
    resume?.messages.length ? resume : undefined, sink);
  if (turn.next) {
    turn.next.remainingMs = Math.max(0, remaining);
    turn.next.prompt = prompt;
  }
  if (!sheet || signal.aborted || turn.truncated || turn.next || turn.batch || turn.proposal ||
    turn.viewReview || turn.undoReview || turn.revisionTarget) return result;

  // The answer and the last sheet draft share one correction and one transport budget.
  const sources = turn.sources ?? [];
  const texts = [result, ...latest.map(op => 'text' in op ? op.text : '')];
  const failed = texts.flatMap((text, index) => failedPlates(text, sources).map(f => ({ ...f, index })));
  if (!failed.length) return result;
  onSettled?.(result);
  correcting = true;
  const fixes = await requestCorrection(timed, failed, sources, signal);
  signal.throwIfAborted();
  let count = 0, changedSheet = false;
  fixes.forEach((source, i) => {
    if (source === undefined) return;
    const { index, n } = failed[i];
    texts[index] = replacePlate(texts[index], n, source);
    changedSheet ||= index > 0;
    count++;
  });
  if (changedSheet) sheet.write(latest.map((op, i) => 'text' in op ? { ...op, text: texts[i + 1] } : op), sources);
  turn.receipts = [...(turn.receipts ?? []), { name: '', state: count ? 'corrected' : 'uncorrected', count, total: failed.length }];
  return texts[0];
}

async function runReply(config: AiProviderConfig, history: readonly Exchange[], turn: Exchange,
  signal: AbortSignal, update: (text: string) => void, reading: Reading | undefined, doc: OpenDocument | undefined,
  complete: Completion, prompt: PromptState, view?: ViewAccess, resume?: Continuation, sheet?: SheetSink) {
  signal.throwIfAborted();
  const { question, attachment } = turn;
  const record = (...entries: ToolReceipt[]) => {
    turn.receipts = [...(turn.receipts ?? []), ...entries];
  };
  const target = turn.revisionTarget;
  // Keep the target local. Only the displayed text and this instruction go to the provider.
  if (target) {
    if (!doc || doc.instance !== target.instance || doc.docMeta.id !== target.documentId) throw new Error('Stale revision');
    const scope = { revise: true };
    const messages = revisionMessages(question, target.text);
    const { answer, calls, unread } = await converse(turn, complete, messages, definitions(scope), { signal }, update);
    signal.throwIfAborted();
    if (turn.truncated) return answer;
    if (unread) {
      record({ name: 'propose_text_revision', state: 'unread' });
      return [answer, unreadNote((reading?.locale ?? view?.locale) === 'zh-CN')].filter(Boolean).join('\n\n');
    }
    if (checkRound(scope, calls, new Set()) === 'revise') {
      turn.suggestion = replacementFor(target, calls[0].function.arguments);
      record({ name: 'propose_text_revision', state: turn.suggestion ? 'validated' : 'invalid' });
    } else if (calls.length) record({ name: '', state: 'rejected' });
    return answer;
  }
  const navigation = !turn.readOnly && reading && !attachment && !sheet?.ask && !sheet?.only ? navigationPage(question) : undefined;
  const plan = reading && !attachment && !sheet?.ask && !sheet?.only && (!turn.readOnly || isViewQuery(question)) ? viewPlan(question) : undefined;
  if (reading?.navigationOnly && !plan) throw new Error('Navigation scope mismatch');
  if (reading && plan) {
    const locale = reading.locale ?? 'en';
    const zh = locale === 'zh-CN';
    if (reading.isCurrent?.() === false) return translate(locale, 'assistant.viewChanged');
    const issue = rangeIssue(plan, reading.doc.pdfDoc.numPages, locale);
    if (issue) return issue;
    const scope = navigation === undefined ? { view: plan.map(step => step.name) } : { navigation };
    const { answer, calls, unread } = await converse(turn, complete, viewMessages(question), definitions(scope), { signal }, () => {});
    signal.throwIfAborted();
    if (reading.isCurrent?.() === false) return translate(locale, 'assistant.viewChanged');
    if (turn.truncated) return answer;
    if (!checkRound(scope, calls, new Set()) || !matchesViewPlan(plan, calls)) {
      if (unread) return unreadNote(zh);
      if (navigation !== undefined) return translate(locale, 'assistant.noJump');
      return zh ? '模型返回的操作与指令不一致，未修改视图' : 'The actions did not match your request. View unchanged.';
    }
    if (reading.controlView) {
      const result = reading.controlView(plan);
      turn.restoreView = result.restore;
      turn.viewReview = result.review;
      return result.text;
    }
    // The headless document adapter supports only the original single-page command.
    if (navigation !== undefined && await executeDocumentTool(scope, reading, calls[0], question, signal))
      return translate(locale, 'assistant.jumped', { page: navigation });
    return translate(locale, 'assistant.noJump');
  }
  const image = attachment?.image;
  const paper = attachment ? undefined : reading;
  if (reading?.isCurrent?.() === false) throw new Error('Stale reading context');
  if (doc) turn.instance = doc.instance;
  // The first wording still decides what was refused and what to look for.
  const asked = resume?.question ?? question;
  // Without reader controls the service has turned tools down before, so only a plain request tries again.
  let scope: ToolScope = { read: !!paper, access: !paper && !attachment && !!view?.askForPdf,
    propose: !turn.readOnly && !!doc && !!(paper || (attachment && (view || wantsMark(question)))),
    ...(view && { control: turn.readOnly ? 'query' as const : 'change' as const, desktop: view.desktop }) };
  const panePage = newPanePage(asked);
  const undoTask = scope.control === 'change' && asksForTaskUndo(asked);
  const { messages, instruct, fallback } = await buildContext(history, turn, signal, paper, view, resume, sheet);
  if (!resume) prompt.historyPairs = (messages.length - 2) / 2;
  const seen = new Set<string>(resume?.seen);
  const moved: string[] = [];
  // Refused once, a tool is gone for the rest of the message.
  const sheetOnly = sheetOnlyUndo(asked);
  const withheld = new Set<string>(sheetOnly ? ['undo_actions'] : []);
  let repaired = false;
  let split = false;
  let redundantFocus = false;
  // Any round of this reply wrote on the sheet. A receipt or a card then stands beside it, not in its place.
  let wrote = false;
  let queriedForUndo = false;
  const zhView = view?.locale === 'zh-CN';
  const missingJump = zhView ? '已分屏，未完成跳页。' : 'Split view opened, but the page did not change.';
  // A query is not an undo. Fall back to local confirmation when the model
  // couldn't finish an explicit request to undo the previous task.
  const offerUndo = () => {
    if (!undoTask || turn.undid || moved.length || !view?.isCurrent()) return;
    const plan = view.undo?.({ scope: 'task' });
    if (!plan) return zhView ? '没有可撤销的任务。' : 'No task to undo.';
    turn.undoReview = plan;
    turn.viewOnly = true;
    return zhView ? '尚未撤销，请核对上次任务。' : 'Nothing was undone yet. Review the last task.';
  };
  // A call that couldn't be read is asked for once more, in a request that costs no round.
  let resent = false;
  // A new attempt at the same message finds the undo already done.
  const undidBefore = !!turn.undid;
  // Suggestions that already matched, while the model corrects the rest.
  let held: Batch | undefined;
  const present = (batch: Batch) => {
    turn.batch = batch;
    turn.suggestion = batch.items.flatMap(item => item ? [item.text || item.mark?.draft.quote] : []).join('\n');
  };
  const presentHeld = (batch: Batch) => {
    present(batch);
    for (const name of new Set(batch.items.flatMap(item => item ? [toolOf(item)] : []))) {
      const count = batch.items.filter(item => item && toolOf(item) === name).length;
      record({ name, state: 'validated', count, total: count });
    }
  };
  for (let round = resume?.round ?? 0; ; round++) {
    signal.throwIfAborted();
    if (reading?.isCurrent?.() === false) throw new Error('Stale reading context');
    // A redundant focus on the newly created pane can consume the last
    // round. Use the final answer slot for that exact jump only, then stop.
    const finishJump = redundantFocus && round === budget.rounds && !repaired && seen.size < budget.calls;
    const available = definitions(scope, withheld, finishJump);
    // A correction gets a round of its own, so looking things up first doesn't use it up.
    const useTools = available.length && (finishJump || round < budget.rounds + (repaired ? 1 : 0)) && seen.size < budget.calls;
    instruct(scope, !!useTools || !available.length, queriedForUndo && !turn.undid, finishJump, !withheld.has('undo_actions'));
    const model = { signal, modelOverride: image ? config.visionModel : undefined };
    let reply;
    try {
      reply = await converse(turn, complete, messages, useTools ? available : [], model, update, sheet);
    } catch (error) {
      if (held && !signal.aborted && reading?.isCurrent?.() !== false) { presentHeld(held); return ''; }
      const empty = error instanceof LocalizedError && error.localizedMessage.key === 'translate.aiEmptyResponse';
      // The sheet was written beside the action, and there was nothing more to say.
      if (empty && wrote && moved.length && !signal.aborted) return moved.join(' ');
      // Recover an empty follow-up once, using existing evidence only. No
      // tools on this request, even if the service prints a command in text.
      if (empty && !resume && !signal.aborted && reading?.isCurrent?.() !== false && view?.isCurrent() !== false
        && turn.receipts?.some(r => r.state === 'found') && turn.receipts.every(r => r.state === 'found')) {
        record({ name: '', state: 'emptyRetry' });
        instruct(scope, false, false, false, false);
        const last = await converse(turn, complete, messages, [], model, update, sheet);
        if (reading?.isCurrent?.() === false) throw new Error('Stale reading context');
        return last.unread ? [last.answer, unreadNote(view?.locale === 'zh-CN')].filter(Boolean).join('\n\n') : last.answer;
      }
      if (!useTools || round || resume || !(error instanceof LocalizedError)
        || ![400, 405, 415, 422, 501].includes(Number(error.localizedMessage.params?.status))) throw error;
      signal.throwIfAborted();
      if (reading?.isCurrent?.() === false) throw new Error('Stale reading context');
      record({ name: '', state: 'fallback' });
      if (scope.access && doc && (mentionsPaper(question) || wantsMark(question))) {
        turn.next = { question, steps: '', access: true, instance: doc.instance, messages: [], waiting: [], outcomes: [], seen: [], round: 0, sources: [] };
        return '';
      }
      // Without tools the reader can't be operated, so nothing may promise that.
      scope = { propose: scope.propose };
      fallback(scope);
      const plainReply = await converse(turn, complete, messages, [], model, update, sheet);
      return plainReply.unread ? [plainReply.answer, unreadNote(view?.locale === 'zh-CN')].filter(Boolean).join('\n\n') : plainReply.answer;
    }
    signal.throwIfAborted();
    const { answer, calls } = reply;
    wrote ||= reply.wrote;
    // What the model finds of this round in the next one.
    const spoken = reply.wrote ? [answer, draftNote].filter(Boolean).join('\n\n') : answer;
    // Reading on elsewhere while a sheet is written is the point of it. Only what acts on the paper needs it in front.
    if (reading?.isCurrent?.() === false && !(wrote && !calls.length && !reply.unread)) throw new Error('Stale reading context');
    if (turn.truncated) return answer;
    if (reply.unread) {
      // Nothing ran. Guessing at a damaged or doubtful call could do the wrong thing, so the model sends it again.
      if (!resent) {
        resent = true;
        requestRepair(messages, spoken, !!useTools);
        sheet?.round('view');
        update('');
        round--;
        continue;
      }
      record({ name: '', state: 'unread' });
      if (held) presentHeld(held);
      return [answer, unreadNote((view?.locale ?? reading?.locale) === 'zh-CN'), offerUndo()].filter(Boolean).join('\n\n');
    }
    if (reply.recovered) turn.recovered = true;
    if (!calls.length) {
      if (finishJump) return missingJump;
      if (queriedForUndo) {
        const review = offerUndo();
        if (review) return review;
      }
      if (held) { presentHeld(held); return answer; }
      if (!answer.trim()) return moved.join(' ');
      turn.unbacked = !moved.length && !resume && !wrote && claimsChange(answer) || undefined;
      return answer;
    }
    if (finishJump && (calls.length !== 1 || calls[0]?.function.name !== 'go_to'))
      return missingJump;
    if (!checkRound(scope, calls, seen)) {
      record({ name: '', state: 'rejected', count: calls.length });
      throw new Error('Invalid or unauthorized tool round');
    }
    const locale = view?.locale ?? 'en';
    const zh = locale === 'zh-CN';
    const kinds = new Map(calls.map(call => [call, assistantTools.resolve(scope, call.function.name)]));
    const results = new Map<ChatCall, object>();
    const open = (...of: (typeof kinds extends Map<ChatCall, infer K> ? K : never)[]) => calls.filter(c => !results.has(c) && of.includes(kinds.get(c)));
    const skip = (list: ChatCall[], reason: string, state: ToolReceipt['state'] = 'skipped') => list.forEach(call => {
      results.set(call, { ok: false, reason });
      if (kinds.get(call) !== 'next' && kinds.get(call) !== 'access') record({ name: call.function.name, state });
    });
    // A call read from text never repeats what this message has already done.
    if (reply.recovered) {
      const ran = alreadyRun(messages);
      skip(calls.filter(c => !isQuery(c.function.name) && ran.has(callKey(c))), 'Already done for this message. Not run again.');
    }
    const readerUndos = open('undo');
    if (readerUndos.length && sheetOnly) {
      skip(readerUndos, 'Reader undo cannot edit study sheets. Continue the sheet request without reader undo.');
    }
    // A question or a refusal gets an answer, whatever the model tried.
    const refused = open('view', 'navigation', 'propose', 'undo').filter(c => !isQuery(c.function.name) && declines(asked, c.function.name, !!turn.sources?.length));
    if (refused.length) {
      if (answer.trim() && refused.length === calls.length) return answer + '\n\n' + (zh ? '未做任何更改' : 'Nothing was changed.');
      skip(refused, 'Not run. The user asked a question or said not to. Answer in text.');
      for (const call of refused) withheld.add(call.function.name);
    }
    const queries = open('view').filter(c => isQuery(c.function.name));
    if (undoTask && queries.length === calls.length) queriedForUndo = true;
    for (const call of queries) {
      const query = readStep(call, false);
      const state = query && view?.isCurrent() ? view.control([query]) : undefined;
      if (!state || state.failed) skip([call], 'Unavailable', 'invalid');
      else {
        results.set(call, { ok: true, state: state.text });
        record({ name: call.function.name, state: 'checked' });
      }
    }
    // Undo comes first, so it never takes back what this same round is about to do.
    // All of them are looked up before any runs: undoing one task renumbers the rest.
    const undos = open('undo').map(call => {
      const request = readUndo(call.function.arguments);
      if (undoTask && (request?.scope !== 'task' || (request.task ?? 1) !== 1)) return { call };
      return { call, request, plan: request && view?.isCurrent() && !turn.undoReview ? view.undo?.(request) : undefined };
    });
    for (const { call, request, plan } of undos) {
      // "The latest" is something else once it has been undone. Going further back takes a clear request.
      if (request && (undidBefore || (turn.undid && request.task === undefined))) {
        skip([call], 'Already undone for this message, so nothing more was changed. Tell the user.'
          + (undidBefore ? '' : ' Only if the user asked to go further back, call this again with a task number from stillThere.'));
        continue;
      }
      if (plan?.saved && turn.undoReview) { skip([call], 'Not run. Another undo is waiting for the user.'); continue; }
      if (!plan) { skip([call], request ? 'Nothing of yours is left to undo there. Tell the user.' : 'Invalid input.', 'invalid'); continue; }
      if (plan.saved) { turn.undoReview = plan; continue; }
      const { ok, text } = await plan.run();
      signal.throwIfAborted();
      if (!ok) { skip([call], text, 'invalid'); continue; }
      turn.undid = true;
      moved.push(text);
      const left = view?.undoable?.();
      results.set(call, { ok: true, state: text, ...(left && { stillThere: left, note: 'Earlier tasks were not undone. Say so in a few words.' }) });
      record({ name: call.function.name, state: 'done', detail: text });
      update('');
      if (!view?.isCurrent()) {
        skip(calls.filter(c => !results.has(c)), 'The view moved to another document.');
        turn.viewOnly = !wrote || undefined;
        return wrote ? [answer, text].filter(Boolean).join('\n\n') : text;
      }
    }
    const actions = open('view', 'navigation');
    const proposals = open('propose');
    // Local text ends the turn when nothing else depends on it.
    const only = actions.length === calls.length;
    const beside = (text: string) => wrote ? [answer, text].filter(Boolean).join('\n\n') : text;
    const local = (text: string) => { turn.viewOnly = (!moved.length && !wrote) || undefined; update(''); return beside(text); };
    if (actions.length && view) {
      if (queries.length) skip(actions, 'Not run. Send it again now that you have the lookup result.');
      else if (!view.isCurrent()) {
        if (only) return local(translate(locale, 'assistant.viewChanged'));
        skip(actions, 'The user moved to another view.');
      } else {
        // The whole group is checked before its first step runs.
        const steps = actions.map(call => readStep(call, view.desktop));
        const wrongPage = panePage !== undefined && (split || steps.some(s => s?.name === 'split_view'))
          && steps.some(s => s?.name === 'go_to' && s.args.page !== panePage);
        const issue = wrongPage ? (zh ? '页码与要求不一致，未跳页。' : 'The page did not match your request. No jump was made.')
          : steps.some(step => !step || !mayRun(step.name)) || new Set(steps.map(s => s!.name)).size !== steps.length
          ? zh ? '未修改视图。请说明具体目标，每类设置一次只改一项' : 'View unchanged. Ask with a clear target, one change of each kind.'
          : rangeIssue(steps as Operation[], view.pages, locale);
        if (issue) {
          if (only) return local(issue);
          skip(actions, issue, 'invalid');
        }
        for (const [i, call] of issue ? [] : actions.entries()) {
          const step = steps[i]!;
          if (!runsDirectly(step.name) && turn.viewReview) {
            skip([call], 'Not run. Only one setting can wait for confirmation. Use continue_after_review for the next.');
            continue;
          }
          const { text, failed, review, restore, alreadyFocused } = view.control([step]);
          if (failed) {
            if (only && i === actions.length - 1 && !turn.viewReview) return local([...moved, text].join(' '));
            skip(actions.slice(i), text, 'invalid');
            break;
          }
          if (review) { turn.viewReview = review; continue; }
          if (step.name === 'split_view') split = true;
          redundantFocus = !!alreadyFocused && split && panePage !== undefined && calls.length === 1 && round === budget.rounds - 1
            && !turn.receipts?.some(r => r.name === 'go_to' && r.state === 'done');
          moved.push(text);
          turn.restoreView = undoBoth(restore, turn.restoreView);
          results.set(call, { ok: true, state: text });
          record({ name: step.name, state: 'done', detail: text });
          update('');
          if (finishJump) return local(text);
          // Another document, or a dialog of the app's own, takes over from here.
          if (!view.isCurrent() || !runsDirectly(step.name)) {
            skip(calls.filter(c => !results.has(c)), 'The view moved to another document.');
            return local(text);
          }
        }
      }
    }
    // A proposal may only cite sources the model had already seen when it made
    // this call. Never resolve a guessed ID against a sibling read's results.
    const evidence = turn.sources ?? [];
    const reads = open('read');
    for (const [index, call] of reads.entries()) {
      if (!paper) throw new Error('Tool outside attachment scope');
      const name = call.function.name;
      const previous = turn.receipts ?? [];
      turn.receipts = [...previous, { name, state: 'reading' }];
      update(proposals.length ? answer : '');
      let result;
      try {
        result = await executeDocumentTool(scope, paper, call, asked, signal);
        if (paper.isCurrent?.() === false) throw new Error('Stale reading context');
      } catch (error) {
        turn.receipts = [...previous, { name, state: 'failed' }];
        for (const next of [...reads.slice(index + 1), ...proposals]) record({ name: next.function.name, state: 'skipped' });
        throw error;
      }
      turn.receipts = previous;
      record(result ? { name, state: 'found', count: result.length } : { name, state: 'invalid' });
      if (result) {
        const evidenceRead = readEvidence(turn.sources ?? [], result, name === 'read_page');
        turn.sources = evidenceRead.sources;
        results.set(call, { ...evidenceRead.result, pageCount: paper.doc.pdfDoc.numPages });
      } else results.set(call, { ok: false, reason: name === 'read_page'
        ? 'Use a single integer page number from 1 to ' + paper.doc.pdfDoc.numPages + '.' : 'Invalid input.' });
    }
    if (proposals.length) {
      if (!doc) throw new Error('Missing proposal context');
      update(answer);
      const counts: { count: number; total: number }[] = [];
      const problems: Problem[] = [];
      const fresh = await resolveBatch(doc, evidence, proposals.map(c => c.function),
        (count, total) => counts.push({ count, total }), problem => problems.push(problem));
      const flat = !fresh && proposals.length === 1 ? proposals[0].function : undefined;
      const proposal = flat && await resolveCall(doc, evidence, flat.name, flat.arguments, reason => problems.push({ name: flat.name, item: 1, reason }));
      signal.throwIfAborted();
      if (reading?.isCurrent?.() === false) throw new Error('Stale reading context');
      const matched = fresh?.items.some(Boolean) ? fresh : undefined;
      // Nothing was shown or saved, so one corrected attempt is safe. What matched already is kept.
      if (!repaired && seen.size < budget.calls && ((!matched && !proposal) || problems.some(p => p.reason !== 'invalid'))) {
        repaired = true;
        held = matched && { ...matched, items: matched.items.filter(Boolean) };
        // Look the passage up again, so the correction starts from the printed text and not from memory.
        const again = new Map<string, Source>();
        for (const { quote, source } of problems.filter(p => p.reason !== 'invalid' && p.source).slice(0, 3)) {
          const near = paper && quote ? await nearPassages(paper, quote, source!.page, signal) : [];
          for (const passage of near.length ? near : [source!]) {
            const known = turn.sources ?? [];
            let at = known.findIndex(s => s === passage || (passage.paragraph !== undefined && s.page === passage.page && s.paragraph === passage.paragraph));
            if (at < 0) at = (turn.sources = [...known, passage]).length - 1;
            again.set('s' + (at + 1), turn.sources![at]);
          }
        }
        const passages = [...again].map(([sourceId, { page, text }]) => ({ sourceId, page, text }));
        for (const [n, call] of proposals.entries()) results.set(call, { ok: false,
          ...(held && { kept: held.items.length, note: 'Items that matched are kept. Send only the corrected ones, and every later step again.' }),
          problems: problems.filter(p => p.name === call.function.name).map(({ item, reason, quote }) => ({ item, quote: quote?.slice(0, 120), reason: reasons[reason] })),
          ...(!problems.length && { reason: reasons.invalid }), ...(!n && passages.length && { excerpts: passages }) });
      } else {
        const batch = held ? matched ? mergeBatches(held, matched) : { ...held, items: [...held.items, ...problems.map(() => null)] } : matched;
        turn.proposal = proposal;
        turn.invalidProposal = !batch && !proposal;
        if (held && batch) presentHeld(batch);
        else proposals.forEach(({ function: { name } }, i) => {
          const stats = fresh ? counts[i] : undefined;
          record({ name, state: proposal || stats?.count ? 'validated' : 'invalid', ...stats });
        });
        held = undefined;
        if (batch) present(batch);
        if (proposal) turn.suggestion = proposal.draft.comment || proposal.draft.quote;
        if (!batch && !proposal) return answer;
      }
    }
    const access = open('access');
    const later = open('next');
    const reviewing = turn.viewReview || turn.undoReview || turn.batch || turn.proposal;
    // A correction is still open: its card, and whatever follows it, come in the next round.
    const correcting = proposals.length > 0 && !turn.batch && !turn.proposal;
    if (!reviewing || correcting) skip(later, correcting ? 'Call this again with the corrected items.' : 'Nothing is waiting for the user. Go on with the next step now.');
    const steps = reviewing && later.some(c => !results.has(c)) ? readSteps(later[0]) : '';
    // Unless the rest depends on it, a setting waits on its own and holds nothing up.
    if (!steps) for (const call of open('view', 'undo')) results.set(call, { ok: true, status: 'Waiting for the user to confirm. Not applied yet.' });
    const waiting = calls.filter(c => !results.has(c)).map(c => c.id);
    addResults(messages, spoken, calls, results);
    if ((access.length || steps) && doc) turn.next = { question: asked, steps, access: !steps && !!access.length || undefined, instance: doc.instance,
      messages, waiting, outcomes: [], seen: [...seen], round: steps ? round + 1 : round, sources: turn.sources ?? [] };
    if (turn.batch || turn.proposal || (turn.undoReview && !correcting) || (turn.viewReview && !correcting && !reads.length && !queries.length && !access.length)) {
      // The card speaks for a setting. The model can't have seen the outcome yet.
      if (!turn.viewReview && !turn.undoReview) return answer;
      turn.viewOnly = !turn.batch && !turn.proposal && !moved.length && !wrote || undefined;
      update('');
      return beside(zh ? '请确认以下操作' : 'Review this change');
    }
    if (access.length) return answer;
    sheet?.round(reads.length ? 'read' : 'view');
    update('');
  }
}

// Later steps are undone first. If the reader has moved since, nothing is.
export function undoBoth(last: Exchange['restoreView'], first: Exchange['restoreView']): Exchange['restoreView'] {
  if (!last || !first) return last ?? first;
  return async () => await last() && await first();
}

function readSteps(call: ChatCall) {
  try {
    const { steps, ...rest } = JSON.parse(call.function.arguments);
    return typeof steps === 'string' && !Object.keys(rest).length ? steps.trim().slice(0, 200) : '';
  } catch { return ''; }
}
