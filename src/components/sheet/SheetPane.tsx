import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Check, History, Minus, Plus, X } from 'lucide-react';
import { active, textBlock, visible, type Block } from '../../core/notebook/model';
import { book, loadNotebookIndex, showPage, showSheet } from '../../core/notebook/storage';
import { written, type SheetBlock } from '../../core/sheet/model';
import { flushSheets, sheetSaves } from '../../core/sheet/storage';
import { useI18n } from '../../i18n';
import { isMobileViewport } from '../../platform/runtime';
import { correctPlate, createChatSession } from '../../store/chatSession';
import { proofOf, sheetSession } from '../../store/sheetSession';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { selectedPassage } from '../../core/sheet/cites';
import { useReaderActions } from '../../store/useReaderStore';
import { useOptionalTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { canChat } from '../../core/assistant/chat';
import { Revise } from '../icons/ask';
import { CommonplaceAdd, CommonplaceKept } from '../icons/commonplace';
import { IconButton } from '../layout/controls';
import { BlockList, retype } from '../notebook/BlockList';
import { DockControls, DockDivider } from '../notebook/DockControls';
import { DockTabs, dockPanel, turnTo } from '../notebook/DockTabs';
import { words } from '../notebook/labels';
import { useJump } from '../notebook/useJump';
import { useKeepFocus } from '../notebook/useKeepFocus';
import { useLeaving } from '../notebook/useLeaving';
import { usePlace } from '../notebook/usePlace';
import { Ornament } from '../ornaments/Ornament';
import blank from '../ornaments/art/spot-study-sheet.svg?raw';
import broken from '../ornaments/art/spot-unfinished.svg?raw';
import { sheetLabels } from './labels';
import { RecentSheets } from './RecentSheets';
import { changesToCheck } from './SheetCard';
import { SheetProof } from './SheetProof';
import '../ornaments/ornaments.css';
import '../notebook/notebook.css';
import '../assistant/chat.css';
import './sheet.css';

const pen = <span className="sheet-pen" aria-hidden="true" />;

/** A paper's temporary study sheet, in the notebook's dock. The reader can write on it with no reply at all. */
export function SheetPane({ documentId }: { documentId: string }) {
  const { locale } = useI18n();
  const copy = words[locale];
  const labels = sheetLabels[locale];
  const session = sheetSession(documentId);
  const { sheet, focusId, writing, cut, held, revised, kept, keeping, listing } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { failed: unsaved } = useSyncExternalStore(sheetSaves.subscribe, sheetSaves.getSnapshot);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLElement>(null);
  // On a phone the sheet covers the page. It waits at the edge while the reader looks.
  const jump = useJump(session.aside, () => setNotice(copy.missing));
  const items: Block[] = sheet ? visible(sheet) : [];
  const reader = useReaderActions();
  const history = useOptionalHistoryActions();
  const translations = useOptionalTranslationActions();
  const [unkept, setUnkept] = useState(false);
  const locked = !!kept || !!keeping;
  const { ai } = useTranslationState().settings;
  const ready = canChat(ai);
  const fixes = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = fixes.current = new AbortController();
    return () => controller.abort();
  }, [documentId, sheet?.id, ai.enabled, ai.baseUrl, ai.model, !!writing, locked]);
  // What was here before the reply doesn't play its entrance when the pane comes back.
  const settled = useRef(false);
  useEffect(() => { settled.current = !!sheet; }, [sheet]);
  const follow = useRef(false);
  const nearEnd = (el: Element) => el.scrollHeight - el.clientHeight - el.scrollTop < 260;
  const busy = !!writing;
  const { pages } = useSyncExternalStore(book.subscribe, book.getSnapshot);
  /** Where each block that was added to the notebook is. */
  const added = useMemo(() => new Map(pages.filter(active).flatMap(p => p.blocks.flatMap(b => b.deleted ? [] : [[b.id, p.id] as const]))), [pages]);
  const proofs = held.filter(change => items.some(b => b.id === change.id && proofOf(b as SheetBlock, change)));
  const wasBusy = useRef(false);
  if (busy) wasBusy.current = true;
  useLayoutEffect(() => {
    const body = root.current?.querySelector('.nb-body');
    if (body) follow.current = nearEnd(body);
  }, [busy, sheet?.id]);
  useLayoutEffect(() => {
    const body = root.current?.querySelector('.nb-body');
    if (busy && follow.current && body) body.scrollTop = body.scrollHeight;
  }, [sheet, busy]);
  const failed = cut === 'failed' && !items.length;
  const tail = writing?.at === undefined || writing.at === items.at(-1)?.id;
  /** The chat asks, so the reader sees the question and what is sent with it. */
  function ask(what: 'continue' | 'retry') {
    session.ask(what);
    reader.setRightTab('ask', true, true);
  }

  async function revise(b: Block) {
    if (!translations) return;
    const chat = translations.chats.get(documentId) ?? createChatSession(documentId);
    translations.chats.set(documentId, chat);
    await chat.loaded;
    chat.reviseBlock(b.id);
    reader.setRightTab('ask', true, true);
    if (isMobileViewport()) session.aside();
  }
  async function keep() {
    setUnkept(false);
    await session.keep().catch(() => setUnkept(true));
  }
  async function add(b: SheetBlock) {
    const page = added.get(b.id);
    if (page) return showPage(page, b.id);
    const name = reader.getReaderState().tabs.find(tab => tab.documentId === documentId)?.docMeta.name ?? '';
    await session.keepBlock(b, copy.page + name.replace(/\.pdf$/i, '')).catch(() => setNotice(copy.failed));
  }
  function close() {
    const id = session.close();
    root.current?.parentElement?.querySelector<HTMLElement>(':scope > .reader-scroll')?.focus({ preventScroll: true });
    if (!id) return;
    history?.showToast({ key: 'sheet.closed', action: { labelKey: 'history.undoAction', async onAction() {
      history.dismissToast();
      if (await session.show(id)) showSheet(documentId, reader.getReaderState().activeWindowId ?? undefined);
    } } }, documentId);
  }
  /** Brings the first waiting change into view, with its answer under the reader's hand. */
  function check() {
    session.list(false);
    const proof = root.current?.querySelector('.sheet-proof');
    proof?.scrollIntoView?.({ block: 'nearest' });
    proof?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }

  useEffect(() => { void session.load(true); void loadNotebookIndex(); return () => session.list(false); }, [session]);
  usePlace(documentId, root, !!sheet && !listing);
  useLeaving(root, documentId);
  useKeepFocus(root);
  useLayoutEffect(() => {
    // Opened by the reader, not brought back at startup.
    if (book.getSnapshot().focusId !== documentId) return;
    book.patch({ focusId: undefined });
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [documentId]);
  useLayoutEffect(() => {
    if (!focusId) return;
    const row = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-block]') ?? []).find(el => el.dataset.block === focusId);
    row?.scrollIntoView?.({ block: 'nearest' });
    row?.querySelector<HTMLElement>('textarea, .plate-probe')?.focus();
    session.focus();
  }, [focusId, session]);

  function edit(next: Block[], title?: string, at?: string) {
    setNotice(session.edit(next, title, at) ? '' : labels.full);
  }
  function type(b: Block, text: string) {
    edit(items.map(item => item === b ? retype(b, text) : item), undefined, b.id);
  }

  function insert(at: number) {
    const added = textBlock('');
    edit(items.toSpliced(at, 0, added));
    session.focus(added.id);
  }

  return <section className="notebook sheet-dock" ref={root} tabIndex={-1} aria-label={sheet?.title || labels.name}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape' && listing) {
        e.stopPropagation();
        session.list(false);
        root.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
      } else if (e.key === 'Escape') {
        // Out of the text, then back to the page. It never closes the sheet.
        e.stopPropagation();
        if ((e.target as HTMLElement).matches('textarea')) root.current?.focus();
        else if (!isMobileViewport()) root.current?.parentElement?.querySelector<HTMLElement>(':scope > .reader-scroll')?.focus({ preventScroll: true });
      }
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || !sheet) return;
      e.preventDefault();
      e.stopPropagation();
      session.step(!e.shiftKey);
    }}>
    <DockDivider label={labels.resize} />
    <header className="nb-head">
      <DockTabs documentId={documentId} />
      <IconButton label={labels.recent} aria-expanded={!!listing} onClick={() => session.list(!listing)}><History /></IconButton>
      <DockControls labels={labels} documentId={documentId} />
      {sheet && written(sheet) && !kept && <IconButton label={labels.aside} onClick={session.aside}><Minus /></IconButton>}
      <IconButton label={labels.close} onClick={close}><X /></IconButton>
    </header>
    {notice && <button type="button" className="nb-notice" onClick={() => setNotice('')}><span role="status">{notice}</span><X aria-hidden="true" /></button>}
    <div className="nb-body scroll-area" key={listing ? 'recent' : 'sheet'} {...dockPanel} aria-busy={busy} onScroll={({ currentTarget: el }) => {
      // Followed only from near the end. Scrolling up lets go of it.
      follow.current = nearEnd(el);
    }}>
      {listing ? <RecentSheets documentId={documentId} current={session.current()?.id} onNotice={setNotice} onDone={() => session.list(false)} />
        : sheet && <div className="nb-page sheet-page">
        <textarea className="nb-title" rows={1} dir="auto" aria-label={copy.title} value={sheet.title} placeholder={copy.free} readOnly={locked}
          onChange={e => edit(items, e.target.value.replace(/\s*\n\s*/g, ' '), 'title')}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            if (items[0]) session.focus(items[0].id);
            else insert(0);
          }} />
        {failed ? <div className="sheet-empty" role="alert">
          <Ornament svg={broken} name="unfinished" still />
          <h3>{labels.failedTitle}</h3>
          <p>{labels.failedBody}</p>
          {ready && <button type="button" className="button secondary" onClick={() => ask('retry')}>{labels.retry}</button>}
        </div> : !items.length && !writing && <div className="sheet-empty" onClick={() => insert(0)}>
          <Ornament svg={blank} name="study-sheet" still />
          <h3>{labels.emptyTitle}</h3>
          <p>{labels.emptyBody}</p>
        </div>}
        <BlockList margin={false} locked={locked} items={items} onChange={edit} onFocus={session.focus} onJump={a => void jump(a)}
          onType={type}
          onPlateFix={ready && !locked && !writing ? (b, n, failed) =>
            correctPlate(ai, fixes.current!.signal, n, failed, b.anchors ?? [], () => {
              const current = session.current();
              return current && current.id === sheet.id ? visible(current).find(item => item.id === b.id)?.text : undefined;
            }, text => session.putPlate(b.id, text)) : undefined}
          passage={() => selectedPassage(reader.getOpenedDocument()?.docMeta, translations?.getSnapshot().activeSelection, documentId)}
          onPlate={(b, text, how) => how === 'move' ? session.tune(b.id, text) : type(b, text)}
          extras={b => ({
            edited: (b as SheetBlock).author === 'reader',
            live: writing && (writing.mine.has(b.id) || writing.at === b.id),
            ...writing && {
            state: writing.phase === 'lookup' && writing.mine.has(b.id) ? 'draft' : settled.current && writing.mine.has(b.id) && writing.at !== b.id ? 'new' : undefined,
            busy: writing.phase === 'writing' && writing.at === b.id && writing.mine.has(b.id),
            },
            status: writing ? !tail && writing.at === b.id && pen
              : held.filter(change => change.id === b.id).map(change =>
                <SheetProof key={change.id} block={b as SheetBlock} change={change} onAnswer={ok => session.answer(b.id, ok)} />),
            tools: !writing && b.text.trim() && <>
              {ready && translations && <IconButton label={labels.revise} onClick={() => void revise(b)}><Revise /></IconButton>}
              <IconButton label={added.has(b.id) ? labels.show : labels.keepBlock} onClick={() => void add(b as SheetBlock)}>
                {added.has(b.id) ? <CommonplaceKept /> : <CommonplaceAdd />}</IconButton>
            </>,
          })} />
        {writing ? tail && pen : sheet.unfinished && !locked && <div className="sheet-break">
          <span role="status">{cut === 'full' ? labels.full : cut === 'tooLong' ? labels.tooLong : labels.stopped}</span>
          {ready && cut !== 'full' && <button type="button" className="button secondary" onClick={() => ask('continue')}>{labels.resume}</button>}
        </div>}
        {!locked && <button type="button" className="nb-add" onClick={() => insert(items.length)}><Plus aria-hidden="true" />{copy.addBlock}</button>}
      </div>}
    </div>
    <footer className="sheet-foot">
      {writing && <span aria-hidden="true">{writing.phase === 'lookup' ? labels.lookup : labels.writing}</span>}
      {/* Read out once at the start and once at the end, not for each lookup on the way. */}
      <span role="status" className={busy ? 'visually-hidden' : undefined}>
        {busy ? labels.writing : <>
          {wasBusy.current && <span className="visually-hidden">{items.length === 1 ? labels.block : labels.blocks.replace('{n}', String(items.length))}. </span>}
          {kept ? <span className="kept-mark"><Check aria-hidden="true" />{labels.kept}</span>
            : unkept || unsaved ? <button type="button" className="sheet-unsaved" onClick={() => void (unkept ? keep() : flushSheets().catch(() => {}))}>{copy.failed}</button>
            : proofs.length ? <button type="button" className="nb-link" onClick={check}>{changesToCheck(labels, proofs.length)}</button> : labels.temporary}
        </>}
      </span>
      {writing ? <button type="button" className="button secondary" onClick={writing.stop}>{labels.stop}</button>
        : kept ? <button type="button" className="button secondary" data-next onClick={() => turnTo(kept)}>{labels.show}</button>
        : sheet && written(sheet) && !listing && <>
          {revised === sheet.updatedAt && <button type="button" className="button chat-quiet" onClick={() => session.step(true)}>{labels.undo}</button>}
          <button type="button" className="button secondary" aria-disabled={keeping} onClick={() => void keep()}>{labels.keep}</button>
        </>}
    </footer>
  </section>;
}
