import { displayAnswer } from '../../core/assistant/toolText';
import { ViewReviewCard } from './ViewReviewCard';
import { UndoCard } from './UndoCard';
import { describeTasks, logStep, markRestored, planUndo } from './journal';
import { undoAutoHighlights } from '../../core/storage/assistantBatch';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { isViewQuery, viewPlan } from '../../core/assistant/tools/view';
import { bindView } from './readerView';
import type { ViewControl } from '../../core/assistant/tools/view';
import { HighlightRecovery } from './HighlightRecovery';
import { ToolReceipts } from './ToolReceipts';
import { asksForTaskUndo, newPanePage, requestsAutoHighlight } from '../../core/assistant/tools/policy';
import { NotebookButton } from '../notebook/NotebookButton';
import { wantsMark } from '../../core/assistant/proposal';
import { RevisionCard } from './RevisionCard';
import { ProposalCard } from './ProposalCard';
import { useReaderActions } from '../../store/useReaderStore';
import type { NormalizedRect } from '../../types';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { mentionsPaper, namesPaper } from '../../core/assistant/document';
import { startCapture } from '../../store/chatCapture';
import { areaText, captureArea } from './capture';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUp, ChevronDown, Eye, History, MessageCircle, Paperclip, Plus, RefreshCw, Scan, Search, Settings2, Square, SquarePen, Trash2, Undo2, X } from 'lucide-react';
import { AskPage } from '../icons/ask';
import { Ornament } from '../ornaments/Ornament';
import bracket from '../ornaments/art/margin-bracket.svg?raw';
import dinkus from '../ornaments/art/dinkus.svg?raw';
import askArt from '../ornaments/art/spot-ask.svg?raw';
import letterArt from '../ornaments/art/spot-letter.svg?raw';
import { chatSetupIssue } from '../../core/assistant/chat';
import type { Exchange } from '../../core/assistant/chat';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import { chatPositions, correctPlate, createChatSession, withChatPositions, type SheetRequest } from '../../store/chatSession';
import { sheetSession, singlePlate } from '../../store/sheetSession';
import { citePages } from '../../core/sheet/cites';
import { sourceText } from '../../core/sheet/model';
import { shareable } from '../../core/sheet/apply';
import { visible } from '../../core/notebook/model';
import { dismissed, sheetShown, showPage, showSheet } from '../../core/notebook/storage';
import { readPlate } from '../../core/plates/schema';
import { plateLabels } from '../plates/labels';
import { Plate, StudySheet } from '../icons/sheet';
import { SheetCard } from '../sheet/SheetCard';
import { mayOpen } from '../sheet/opening';
import { sheetLabels } from '../sheet/labels';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { IconButton, Popover } from '../layout/controls';
import { showQuestion } from '../translation/showMe';
import { PlateHostContext } from '../plates/host';
import { PageCiteContext, SourceCiteContext, StudyResponse, StudyResultActions } from '../translation/StudyResult';
import { FullControlBand } from './FullControlBand';
import { Outcome } from './ProofSheet';
import { chatLabels } from './labels';
import '../ornaments/ornaments.css';
import './chat.css';

// The drawing in an empty chat draws itself once in a session, then stays still.
let drawn = false;

export default function ChatPanel({ documentId }: { documentId: string }) {
  const { t, locale } = useI18n();
  const copy = chatLabels[locale];
  const sheets = sheetLabels[locale];
  const reader = useReaderActions();
  const annotations = useAnnotationActions();
  const translations = useTranslationActions();
  const { settings: { ai }, settingsReady, activeSelection } = useTranslationState();
  const [chat] = useState(() => translations.chats.get(documentId) ?? createChatSession(documentId));
  const { readOnly, fullUntil, turns, asked: figure, draft, error, history, contextStart, attachment, revision, block, allowed, loading, storageError, target, sheetCutoff } = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
  const session = sheetSession(documentId);
  const asked = useSyncExternalStore(session.subscribe, () => session.getSnapshot().asked);
  const withheld = useSyncExternalStore(session.subscribe, () => {
    const sheet = session.current();
    const blocks = sheet ? visible(sheet) : [];
    return shareable({ blocks }, sheetCutoff).length < blocks.length;
  });
  // The sheet block to revise, as it reads now. Gone with the block.
  const front = useSyncExternalStore(session.subscribe, session.current);
  const piece = block && front && visible(front).find(b => b.id === block) || undefined;
  const plateTitle = useMemo(() => {
    const source = piece && singlePlate(piece.text);
    return source && readPlate(source, piece?.anchors).plate?.title;
  }, [piece]);
  const fixes = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = fixes.current = new AbortController();
    return () => controller.abort();
  }, [documentId, ai.enabled, ai.baseUrl, ai.model]);
  const [, refreshActions] = useState(0);
  const [play] = useState(() => !drawn);
  /** The PDF is asked for before anything is sent. It keeps what a button wanted. */
  const [permission, setPermission] = useState<false | { sheet?: 'make'; under?: boolean; question?: string }>(false);
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState<number>();
  const [showHistory, setShowHistory] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const issue = settingsReady ? chatSetupIssue(ai) : 'settings.loading';
  const ready = issue === null;
  const meta = reader.getOpenedDocument()?.docMeta;
  const last = turns.at(-1);
  const restricted = readOnly && !fullUntil;
  const blocked = restricted && !piece && !!(revision || (viewPlan(draft) && !isViewQuery(draft)) || wantsMark(draft));
  const toolHint = !draft.trim() ? undefined
    : piece ? undefined
    : revision ? copy.reviseHint
    : !attachment && viewPlan(draft) !== undefined ? copy.navigateHint
    : fullUntil && !attachment && requestsAutoHighlight(draft)
      ? copy.autoHint
    : wantsMark(draft) ? (attachment ? copy.attachedHint : copy.markHint)
    : !attachment && mentionsPaper(draft) ? copy.readHint : undefined;
  const pending = last?.state === 'pending';
  const reviewing = !restricted && last?.state === 'complete' && turns.length > contextStart && !!last.next?.steps && waits(last);
  const stop = () => reviewing ? chat.stopReview(last) : chat.stop();
  // The model asked for the PDF, or the wording did before anything was sent.
  const asking = !!permission || !!(last?.next?.access && !pending && turns.length > contextStart);
  const connect = !turns.length && !!issue && issue !== 'settings.loading';
  const openPage = (page: number, rect?: NormalizedRect) => {
    reader.goToPage(page, rect, true);
    if (isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  };
  useLayoutEffect(() => { if (!loading) drawn = true; }, [loading]);

  useLayoutEffect(() => {
    translations.chats.set(documentId, chat);
  }, [chat, documentId, translations]);
  useLayoutEffect(() => {
    if (ready && !showHistory && !document.activeElement?.matches('[role="tab"]:focus-visible')) {
      input.current?.focus({ preventScroll: true });
    }
  }, [ready, showHistory, loading]);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [turns, showHistory]);

  useLayoutEffect(() => {
    if (attachment || revision || block) {
      setShowHistory(false);
      setPermission(false);
      input.current?.focus();
    }
    setNotice('');
  }, [attachment, revision, block]);

  useLayoutEffect(() => {
    if (!target) return;
    if (showHistory) { setShowHistory(false); return; }
    const article = Array.from(list.current?.querySelectorAll('article') ?? []).find(el => el.dataset.message === target);
    if (!article) return;
    follow.current = false;
    article.scrollIntoView?.({ block: 'center' });
    chat.locate();
  }, [chat, target, showHistory, turns]);

  // For the slips, and to say what of it isn't sent.
  useLayoutEffect(() => { if (!session.getSnapshot().sheet) void session.load(); }, [session]);

  // Consume the selection request once, after any saved draft has been restored.
  useLayoutEffect(() => {
    if (!figure || loading || !settingsReady || !chat.getSnapshot().asked) return;
    chat.ask();
    setShowHistory(false);
    if (!attachment?.selection) return;
    if (!draft) chat.setDraft(showQuestion[locale]);
    if (ready && allowed && !draft && !pending && !revision && !block && !asking && meta?.id === documentId) submit();
    else input.current?.focus();
  }, [figure, loading, settingsReady]);

  // Pressed on the sheet or in the palette, and asked here.
  useLayoutEffect(() => {
    if (!asked || loading || !settingsReady) return;
    session.ask();
    if (pending || !ready) return;
    setShowHistory(false);
    if (asked === 'retry' && last && turns.length <= contextStart) {
      // The service was changed since, perhaps for this very reason. The question is asked anew, with nothing from before.
      chat.attach(last.attachment ?? attachment);
      submit({ sheet: 'make', question: last.question });
      chat.attach(attachment);
    } else if (asked === 'retry') void again();
    else submit({ sheet: asked });
  }, [asked, loading, settingsReady]);

  function openSheet(focus = true) {
    showSheet(documentId, reader.getReaderState().activeWindowId ?? undefined, focus);
    if (focus && isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  }

  function openKept(pageId: string) {
    showPage(pageId);
    if (isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  }

  function capture() {
    const doc = reader.getOpenedDocument();
    if (!doc || doc.docMeta.id !== documentId) return;
    startCapture({ documentId, async finish(area) {
      if (reader.getOpenedDocument()?.instance !== doc.instance) return;
      reader.setRightTab('ask', true, true);
      if (!area) return;
      try {
        const crop = await captureArea(doc, area.page, area.rect, area.rotation);
        if (reader.getOpenedDocument()?.instance === doc.instance) chat.attach(crop);
      } catch { setNotice(copy.cropError); }
    } });
    if (isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  }

  async function previewText() {
    const doc = reader.getOpenedDocument();
    if (!attachment || !doc || doc.docMeta.id !== documentId) return;
    const text = await areaText(doc, attachment).catch(() => '');
    if (attachment !== chat.getSnapshot().attachment) return;
    if (!text) setNotice(copy.noText);
    else chat.attach({ ...attachment, text, image: undefined });
  }

  function open(index?: number) {
    follow.current = true;
    setPermission(false);
    chat.open(index);
    setShowHistory(false);
    input.current?.focus();
  }
  function submit({ retry = false, resume = false, search, declined = false, continuing = false, sheet, under = false, question }: {
    retry?: boolean; resume?: boolean; search?: boolean; declined?: boolean; continuing?: boolean;
    sheet?: 'make' | 'continue'; /** The sheet is about the answer above it. */ under?: boolean; question?: string;
  } = {}) {
    // Closed counts here: an answer that broke off still goes on where it was.
    const front = session.getSnapshot().kept ? undefined : session.getSnapshot().sheet;
    let only = !retry && !resume && !sheet && !question ? piece?.id : undefined;
    // The reader's own press opens a sheet wherever they are. One the AI starts keeps to the opening rules.
    let pressed = !!sheet;
    // The same question again, or with the PDF it asked for.
    if (retry || (resume && last?.next?.access)) {
      sheet = last?.sheetAsk;
      only = last?.sheetBlock;
      pressed = sheet === 'make';
    }
    // A sheet that broke off with the answer goes on with it.
    else if (continuing && last?.sheet && last.sheet === front?.id && front?.unfinished) sheet = 'continue';
    if (sheet === 'continue' && !retry && !resume) {
      const end = front && visible(front).at(-1);
      if (end && !shareable({ blocks: [end] }, chat.getSnapshot().sheetCutoff).length) {
        // What it would go on from stays on the device until the reader shares it again, right beside this line.
        setNotice(sheets.withheld);
        return;
      }
      continuing = true;
    }
    const button = question ?? (sheet === 'make' && !retry && !resume ? under ? sheets.continue : draft.trim() ? undefined : sheets.make : undefined);
    const instruction = button || (continuing ? copy.continuePrompt : retry ? last?.question ?? '' : resume ? last?.next?.question ?? '' : chat.getSnapshot().draft);
    const attached = retry ? last?.attachment : resume || continuing || under || only ? undefined : attachment;
    const navigationOnly = !resume && !revision && !attached && !sheet && !only && viewPlan(instruction) !== undefined;
    if (restricted && !only && !isViewQuery(instruction) && (navigationOnly || revision || wantsMark(instruction))) return;
    const plain = chat.withoutTools(ai);
    const about = !revision && !attached && !navigationOnly && !declined && !asksForTaskUndo(instruction);
    const pageReference = mentionsPaper(instruction) && newPanePage(instruction) === undefined;
    const direct = about && (search ?? (pageReference || (!only && wantsMark(instruction)) || (retry && !!last?.sources?.length)));
    if (!chat.getSnapshot().allowed && direct && !resume
      // Anything less clear goes to the model, which can ask for the PDF itself.
      && (search || plain || namesPaper(instruction) || (!only && wantsMark(instruction)))) {
      if (retry) chat.setDraft(instruction);
      setPermission({ sheet: sheet === 'make' ? sheet : undefined, under, question });
      return;
    }
    setPermission(false);
    setNotice('');
    const doc = reader.getOpenedDocument();
    follow.current = true;
    const { allowed } = chat.getSnapshot();
    const { currentPage } = reader.getReaderState();
    const place = () => {
      const { activeWindowId, activeTabId } = reader.getReaderState();
      return activeWindowId + ' ' + activeTabId;
    };
    let here = place();
    const windowId = reader.getReaderState().activeWindowId;
    const isCurrent = () => !!doc && reader.getOpenedDocument()?.instance === doc.instance && place() === here;
    const bound = bindView(reader, locale === 'zh-CN');
    // The request follows its own steps into a new pane, never the reader's.
    const control: ViewControl = steps => {
      const ours = isCurrent();
      const result = bound(steps);
      if (ours) here = place();
      const { undo } = result;
      if (undo) logStep(reader, chat.getSnapshot().turns.at(-1)?.task, { kind: 'view', label: undo.label, undo: () => ({ undone: undo.run() ? 1 : 0 }) });
      return result;
    };
    const wasShown = sheetShown(documentId);
    const wasDismissed = dismissed.get(documentId);
    const begun = resume && !!last?.sheet;
    const request: SheetRequest | undefined = !revision && !navigationOnly && meta ? {
      ask: sheet, only, question: button || undefined, name: meta.name,
      onStart() {
        // Another paper is in front, so its page keeps its room. The slip in the chat leads to the sheet.
        if (reader.getOpenedDocument()?.docMeta.id !== documentId) return;
        if (!pressed) {
          const { readOnly, fullUntil } = chat.getSnapshot();
          if ((readOnly && !fullUntil) || translations.getSnapshot().settings.openSheets === false) return;
          // Closed or put aside since the question, or in an earlier part of this answer: the reader wants the room.
          if (begun || wasDismissed !== dismissed.get(documentId) || (wasShown && !sheetShown(documentId)) || !mayOpen()) return;
        }
        openSheet(false);
      },
    } : undefined;
    const read = about && allowed && (direct || resume || !plain);
    const sent = chat.send(ai, retry, (read || navigationOnly) && doc ? {
      navigationOnly, locale, controlView: navigationOnly ? control : undefined, isCurrent, lazy: read && !direct,
      doc, current: currentPage,
      isSamePage: () => reader.getReaderState().currentPage === currentPage,
      jump(page) {
        reader.goToPage(page, undefined, undefined, undefined, windowId ?? undefined);
      },
    } : undefined, doc ?? undefined, doc && !revision ? {
      control, isCurrent, locale, pages: doc.docMeta.numPages,
      undoable: () => describeTasks(reader, documentId),
      undo(request) {
        const plan = planUndo(reader, documentId, request, locale === 'zh-CN');
        return plan && { ...plan, async run() {
          const ours = isCurrent();
          const result = await plan.run();
          // Later steps of this request start from the restored view.
          if (ours) here = place();
          bound([{ name: 'get_view_state', args: {} }]);
          return result;
        } };
      },
      desktop: !!window.lexipdfDesktop?.setZoomFactor,
      askForPdf: !allowed && !declined && !attached,
    } : undefined, resume, continuing ? instruction : undefined, request);
    void sent.then(() => {
      const { batch, autoApplied, task } = chat.getSnapshot().turns.at(-1) ?? {};
      if (!batch || !autoApplied) return;
      const { id } = batch;
      logStep(reader, task, { kind: 'saved', label: copy.batch,
        items: batch.items.flatMap(item => item ? [{ label: t('annot.kindHighlight'), page: item.source.page, quote: item.mark?.draft.quote, color: item.mark?.draft.color }] : []),
        live: () => chat.getSnapshot().turns.some(turn => turn.batch?.id === id && !!turn.appliedBatch),
        async undo() {
          await annotations.flushComments(documentId);
          const kept = await undoAutoHighlights(documentId, id);
          chat.batchStatus(id, kept);
          await annotations.reload();
          return { undone: batch.items.length - kept, kept };
        } });
    });
    input.current?.focus();
  }

  // A card was answered. If the request had more steps, go on from what was really applied.
  const settled = (outcome: string) => { if (chat.settle(last?.messageId, outcome)) submit({ resume: true }); };

  async function again() {
    // The new attempt starts where the first one did, so "one page on" doesn't add up.
    const { restoreView, task } = last ?? {};
    if (restoreView && await Promise.resolve(restoreView()).catch(() => false)) markRestored(reader, task);
    submit({ retry: true });
  }

  function share() {
    setNotice('');
    chat.resume();
  }
  // The line under the last message covers the sheet as well. Without one, a new conversation says it here.
  const unshared = withheld && !(contextStart && turns.length >= contextStart) && <p className="chat-boundary">
    <span>{sheets.withheld}</span> <button type="button" disabled={pending} onClick={share}>{sheets.share}</button></p>;

  // Even a text-only fallback shares the request budget across the permission prompt.
  const answerAccess = () => ({ resume: true, search: last?.next?.messages.length ? undefined : true });

  const fill = (text: string) => {
    chat.setDraft(text);
    input.current?.focus();
  };

  if (loading) return <section className="ai-chat" aria-busy="true" />;
  const status = storageError ? copy.failed : issue && !connect ? t(issue)
    : ready && !blocked && !pending && !permission && toolHint || copy.temporary;
  return <section className="ai-chat" aria-label={t('settings.aiHeading')}>
    <header className="chat-head">
      {connect ? <span className="chat-model" /> : <button type="button" className="chat-model" data-tip={t('topbar.translationSettings')}
        onClick={translations.openSettings}>
        <Settings2 aria-hidden="true" /><span>{ready ? ai.model : copy.setup}</span>
      </button>}
      {meta && <NotebookButton doc={meta} />}
      <IconButton label={copy.history} disabled={!history.length || pending} aria-expanded={showHistory}
        onClick={() => { setDeleting(undefined); setShowHistory(!showHistory); }}><History /></IconButton>
      <IconButton label={copy.new} disabled={pending || (!turns.length && !draft)}
        onClick={() => open()}><SquarePen /></IconButton>
    </header>
    {fullUntil && <FullControlBand until={fullUntil} stop={chat.downgrade} />}
    {restricted && <p className="chat-band"><Eye aria-hidden="true" /><span><strong>{copy.readOnly}</strong> · {copy.readOnlyHint}</span></p>}
    <HighlightRecovery chat={chat} last={last} documentId={documentId} />
    {showHistory ? <div className="chat-history scroll-area">
      <h3>{copy.history}</h3>
      <ol>{history.map((item, i) => <li key={i} data-deleting={deleting === i || undefined}>
        <button type="button" className="chat-history-open" aria-label={item.turns[0]?.question || item.draft} onClick={() => open(i)}>
          <span dir="auto">{item.turns[0]?.question || item.draft}</span>
          <small>{item.turns.length === 1 ? copy.question : copy.questions.replace('{count}', String(item.turns.length))}</small>
        </button>
        {deleting === i ? <>
          <button type="button" className="button chat-quiet" onClick={() => {
            chat.remove(i);
            setDeleting(undefined);
            if (history.length === 1) setShowHistory(false);
          }}>{copy.confirm}</button>
          <IconButton label={copy.cancel} onClick={() => setDeleting(undefined)}><X /></IconButton>
        </> : <IconButton label={copy.delete} onClick={() => setDeleting(i)}><Trash2 /></IconButton>}
      </li>)}</ol>
      <p className="chat-status">{copy.temporary}</p>
    </div> : <>
      <div className="chat-list scroll-area" ref={list} role="log" aria-busy={pending}
        onScroll={e => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}>
        {!turns.length && <div className="chat-empty">
          <Ornament svg={connect ? letterArt : askArt} name={connect ? 'letter' : 'ask'} still={connect || !play} />
          <h3>{connect ? copy.connectTitle : copy.welcome}</h3>
          <p role={connect ? 'status' : undefined}>{connect ? t(issue) : copy.privacy}</p>
          {connect ? <button type="button" className="button primary" onClick={translations.openSettings}>{copy.setup}</button>
            : !attachment && !revision && !piece && <ul className="chat-starters">
              {!restricted && <li><button type="button" onClick={() => fill(copy.pagePrompt)}>
                <span className="annotation-color-dot" data-color="amber" aria-hidden="true" />{copy.markPage}</button></li>}
              <li><button type="button" onClick={() => fill(copy.argue)}><MessageCircle aria-hidden="true" />{copy.argue}</button></li>
              <li><button type="button" onClick={capture}><Scan aria-hidden="true" />{copy.figure}</button></li>
            </ul>}
          {!connect && unshared}
        </div>}
        {!!turns.length && unshared}
        {turns.map(({ question, answer: rawAnswer, state, sources, suggestion, receipts, attachment: sent }, index) => {
          const id = turns[index].messageId;
          const answer = displayAnswer(rawAnswer, locale === 'zh-CN');
          const keptAnswer = id && state !== 'pending' ? withChatPositions(id, rawAnswer) : rawAnswer;
          const latest = index === turns.length - 1 && index >= contextStart;
          return <article key={turns[index].messageId ?? index} data-message={turns[index].messageId} data-state={state}>
            {index > 0 && index !== contextStart && <div className="study-dinkus"><Ornament svg={dinkus} name="dinkus" still /></div>}
            <p className="chat-question" dir="auto"><Ornament name="margin-bracket" svg={bracket} data-fixed-stroke="" still />{question}</p>
            {sent && <button className="chat-again" type="button" onClick={async () => {
              const doc = reader.getOpenedDocument();
              if (!doc || doc.docMeta.id !== documentId) return;
              try {
                const restored = !sent.image && !sent.text && sent.rect
                  ? await captureArea(doc, sent.page, sent.rect, sent.rotation) : sent;
                if (reader.getOpenedDocument()?.instance !== doc.instance) return;
                chat.attach(restored);
              } catch { setNotice(copy.cropError); return; }
              if (state === 'error' && !draft) chat.setDraft(question);
            }}>{sent.image ? <img src={sent.image} alt="" /> : <Paperclip aria-hidden="true" />}<span>{copy.again}</span></button>}
            {suggestion && ((!turns[index].proposal && !turns[index].batch && !turns[index].revisionTarget) || !latest) &&
              <p className="chat-aside" dir="auto">{copy.suggestion} · {suggestion}</p>}
            {!latest && turns[index].appliedBatch !== undefined && <Outcome done={!!turns[index].appliedBatch}
              text={turns[index].appliedBatch ? `${t('history.batchAdded')} · ${turns[index].appliedBatch}` : copy.batchUndo} />}
            {!!receipts?.length && <ToolReceipts items={receipts} stopped={state === 'stopped'} />}
            {answer && <SourceCiteContext value={sources?.length ? { sources, open: n => openPage(sources[n].page, sources[n].rect) } : null}>
              <PageCiteContext value={page => openPage(page, sources?.find(s => s.page === page)?.rect)}>
                <PlateHostContext value={{
                  live: state === 'pending',
                  positions: id ? n => chatPositions(id, n) : undefined,
                  onMove: id ? (n, at) => { chatPositions(id, n, at); refreshActions(i => i + 1); } : undefined,
                  onFix: id && ready && state !== 'pending' ? (n, failed) =>
                    correctPlate(ai, fixes.current!.signal, n, failed, sources ?? [],
                      () => chat.getSnapshot().turns.find(turn => turn.messageId === id)?.answer,
                      text => chat.putAnswer(id, text)) : undefined,
                }}><StudyResponse content={answer} /></PlateHostContext>
              </PageCiteContext>
            </SourceCiteContext>}
            {turns[index].sheet && <SheetCard documentId={documentId} id={turns[index].sheet} onOpen={openSheet} onKept={openKept} />}
            {!!sources?.length && <Sources sources={sources} label={copy.sources} open={openPage} />}
            {!restricted && !turns[index].truncated && state === 'complete' && latest &&
              (turns[index].undoReview ? <UndoCard key={turns[index].messageId} chat={chat} turn={turns[index]} settled={settled} />
                : turns[index].viewReview ? <ViewReviewCard chat={chat} turn={turns[index]} settled={settled} />
                : turns[index].revisionTarget ? <RevisionCard chat={chat} turn={turns[index]} />
                : <ProposalCard chat={chat} turn={turns[index]} settled={settled} />)}
            {!restricted && state === 'complete' && latest && turns[index].next?.steps && waits(turns[index]) &&
              <p className="chat-aside" dir="auto">{copy.then} · {turns[index].next.steps}</p>}
            {state === 'pending' && !answer && !turns[index].sheet && <p className="translation-pending">{t('phase7.generating')}</p>}
            {state === 'complete' && turns[index].truncated && <Outcome text={copy.cutoff}>
              {latest && !revision && <button type="button" className="chat-link"
                disabled={!ready} onClick={() => submit({ continuing: true })}>{copy.resumeText}</button>}
            </Outcome>}
            {state === 'stopped' && <Outcome text={t('phase7.stopped')} />}
            {state === 'error' && <p className="chat-error">
              {index === turns.length - 1 && error ? formatLocalizedMessage(t, error) : t('phase7.studyFailed')}
            </p>}
            {state !== 'pending' && <footer className="chat-actions">
              {answer && state === 'complete' && meta && <NotebookButton doc={meta} turn={{ ...turns[index], answer: citePages(keptAnswer, sources) }} />}
              {answer && state === 'complete' && latest && !turns[index].sheet && !revision && !turns[index].viewOnly && !turns[index].next && !turns[index].revisionTarget && meta &&
                <button type="button" className="button secondary" disabled={!ready} onClick={() => submit({ sheet: 'make', under: true })}><StudySheet />{sheets.continue}</button>}
              {answer && <StudyResultActions content={citePages(displayAnswer(keptAnswer, locale === 'zh-CN'), sources)} />}
              {!revision && !turns[index].revisionTarget && !turns[index].next?.access && latest && (!sent || sent.text || sent.image) && <button type="button" className="button secondary"
                disabled={!ready || (restricted && (wantsMark(question) || (viewPlan(question) !== undefined && !isViewQuery(question))))} onClick={() => void again()}><RefreshCw />
                {state === 'complete' ? copy.regenerate : t('phase7.retry')}
              </button>}
              {!restricted && turns[index].restoreView && latest &&
                <button type="button" className="button secondary" onClick={async () => {
                  const restored = await Promise.resolve(turns[index].restoreView?.()).catch(() => false);
                  if (restored) markRestored(reader, turns[index].task);
                  setNotice(restored ? copy.restored : copy.restoreKept);
                }}><Undo2 />{copy.restore}</button>}
            </footer>}
            {index + 1 === contextStart && <p className="chat-boundary"><span>{copy.boundary}</span> <button type="button" disabled={pending}
              onClick={share}>{copy.resume}</button></p>}
          </article>;
        })}
      </div>
      {notice && <p role="status" className="chat-notice">{notice}</p>}
      {asking && <section className="chat-consent" aria-label={copy.permissionTitle}>
        <h4><AskPage aria-hidden="true" />{copy.permissionTitle}
          <IconButton label={copy.cancel} onClick={() => { if (permission) setPermission(false); else chat.dropNext(); }}><X /></IconButton></h4>
        <p>{copy.permissionBody} <strong>{ai.baseUrl}</strong></p>
        <div>
          <button type="button" className="button primary" onClick={() => { chat.allow(); submit(permission ? { ...permission, search: true } : answerAccess()); }}>{copy.allow}</button>
          <button type="button" className="button chat-quiet" onClick={() => submit({ ...(permission || answerAccess()), declined: true })}>{copy.skip}</button>
        </div>
      </section>}
      {!!turns.length && !restricted && !draft.trim() && !pending && !revision && !piece && !asking && !attachment &&
        <button type="button" className="study-chip chat-quick" onClick={() => fill(copy.pagePrompt)}>
          <span className="annotation-color-dot" data-color="amber" aria-hidden="true" />{copy.markPage}</button>}
      <form className="chat-composer" onSubmit={event => {
        event.preventDefault();
        if (ready && !pending && draft.trim()) submit();
      }}>
        {revision && <div className="chat-slip">
          <div>
            <p className="chat-slip-note">{revision.notebook ? copy.reviseBlock : copy.reviseComment}</p>
            <blockquote dir="auto" className="chat-excerpt scroll-area">{revision.text}</blockquote>
            <p className="chat-slip-note">{copy.shareText} {ai.baseUrl}</p>
          </div>
          <IconButton label={copy.remove} onClick={() => chat.revise()}><X /></IconButton>
        </div>}
        {piece && <div className="chat-slip">
          <div>
            <p className="chat-slip-note">{plateTitle ? <><Plate size="1em" aria-hidden="true" />{plateLabels[locale].revising}</> : sheets.revise}</p>
            <blockquote dir="auto" className="chat-excerpt scroll-area">{plateTitle || citePages(sourceText(piece), piece.anchors)}</blockquote>
            {!shareable({ blocks: [piece] }, sheetCutoff).length && <p className="chat-slip-note">{sheets.shareBlock.replace('{service}', () => ai.baseUrl)}</p>}
          </div>
          <IconButton label={copy.remove} onClick={() => chat.reviseBlock()}><X /></IconButton>
        </div>}
        {attachment && <div className="chat-slip">
          <div>
            {attachment.image ? <img src={attachment.image} alt={copy.area} />
              : <blockquote className="chat-excerpt scroll-area" dir="auto">{attachment.text}</blockquote>}
            <p className="chat-slip-note"><span className="chat-folio">p. {attachment.page}</span>
              {attachment.image && <button type="button" onClick={previewText}>{copy.text}</button>}
              {attachment.selection && <span>{copy.unchanged}</span>}</p>
            {attachment.selection && !restricted && !draft.trim() && !pending && !revision && !permission &&
              <button type="button" className="study-chip" onClick={() => fill(copy.selectionPrompt)}>{copy.markSelection}</button>}
          </div>
          <IconButton label={copy.remove} onClick={() => chat.attach()}><X /></IconButton>
        </div>}
        <textarea ref={input} dir="auto" rows={1} maxLength={16000} value={draft}
          aria-label={copy.prompt} placeholder={revision || piece ? copy.instruction : copy.prompt}
          onChange={e => { setPermission(false); chat.setDraft(e.target.value); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            } else if (e.key === 'Escape' && (pending || reviewing)) {
              e.stopPropagation();
              stop();
            }
          }} />
        <div className="chat-composer-tools">
          {revision || piece ? <IconButton label={copy.add} disabled><Plus /></IconButton>
            : <Popover label={copy.add} trigger={<Plus />} align="start" className="chat-attach">{dismiss => <>
              <button type="button" onClick={() => { dismiss(); setPermission(false); capture(); }}><Scan aria-hidden="true" />{copy.area}</button>
              {activeSelection && <button type="button" onClick={() => {
                dismiss();
                chat.attach({
                  page: activeSelection.pageNumber, rect: activeSelection.normalizedRects[0], selection: activeSelection.normalizedRects,
                  text: activeSelection.copyText || activeSelection.cleanedText,
                });
              }}><Paperclip aria-hidden="true" /><span className="chat-attach-text" dir="auto">{activeSelection.cleanedText.slice(0, 48)}</span></button>}
              {!attachment && <button type="button" disabled={!ready || blocked || !draft.trim() || pending}
                onClick={() => { dismiss(); submit({ search: true }); }}><Search aria-hidden="true" />{copy.paper}</button>}
              {meta && <button type="button" disabled={!ready || pending || (restricted && blocked)}
                onClick={() => { dismiss(); submit({ sheet: 'make' }); }}><StudySheet aria-hidden="true" />{sheets.make}</button>}
              {!draft.trim() && !attachment && !pending && <label className="chat-commands"><Settings2 aria-hidden="true" />
                <select aria-label={copy.readerActions} tabIndex={0} value="" onChange={event => {
                  dismiss();
                  fill(event.target.value);
                }}>
                  <option disabled value="">{copy.readerActionsPick}</option>
                  {readerCommands[locale].filter(text => !restricted || isViewQuery(text)).map(text => <option key={text}>{text}</option>)}
                  {!restricted && window.lexipdfDesktop?.setZoomFactor && <option>{locale === 'zh-CN' ? '界面缩放到 110%' : 'Set UI zoom to 110%'}</option>}
                </select><ChevronDown aria-hidden="true" /></label>}
            </>}</Popover>}
          {allowed && <button type="button" className="button chat-quiet" onClick={chat.revoke}>{copy.revoke}</button>}
          {pending || (reviewing && !draft.trim()) ? <IconButton key="stop" className="chat-send" label={t('phase7.stop')} onClick={stop}><Square /></IconButton>
            : <IconButton key="send" className="chat-send" type="submit" label={copy.send} disabled={!ready || blocked || !draft.trim()}><ArrowUp /></IconButton>}
        </div>
      </form>
      <p className="chat-status" role={storageError || (issue && !connect) ? 'status' : undefined}>{status}</p>
    </>}
  </section>;
}

// Something on this turn still needs an answer.
function waits({ viewReview, undoReview, batch, appliedBatch, proposal, appliedId, cancelled }: Exchange) {
  return !!viewReview || !!undoReview || (!cancelled && ((!!batch && appliedBatch === undefined) || (!!proposal && !appliedId)));
}

const readerCommands = {
  en: ['Show current view', 'List tabs', 'Zoom to 125%', 'Fit width', 'Switch to double page', 'Split vertically', 'Focus pane 1',
    'Switch to tab 1', 'Switch to dark theme', 'Switch to light theme', 'Switch to sepia theme', 'Save current layout', 'Close tab 1', 'Restore last tab'],
  'zh-CN': ['查看当前视图', '列出标签页', '放大到 125%', '适合宽度', '切换到双页模式', '左右分屏', '聚焦第 1 个窗格',
    '切换到第 1 个标签页', '切换到深色主题', '切换到浅色主题', '切换到护眼主题', '保存当前布局', '关闭第 1 个标签页', '恢复最近关闭的标签页'],
};

/** Footnotes under an answer: each passage once, in page order. */
function Sources({ sources, label, open }: {
  sources: NonNullable<Exchange['sources']>; label: string; open: (page: number, rect?: NormalizedRect) => void;
}) {
  const rows = [...new Map(sources.map(source => [source.page + source.text, source])).values()].sort((a, b) => a.page - b.page);
  return <details className="chat-sources">
    <summary>{label} · {[...new Set(rows.map(source => source.page))].join(', ')}<ChevronDown aria-hidden="true" /></summary>
    <ol>{rows.map(({ page, text, rect }, i) => <li key={i}><button type="button" onClick={() => open(page, rect)}>
      <span className="chat-folio">p. {page}</span> <span dir="auto">{text.slice(0, 120)}</span></button></li>)}</ol>
  </details>;
}
