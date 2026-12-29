import { RevisionButton } from '../assistant/RevisionButton';
import { BlockList, retype, type BlockExtras } from './BlockList';
import { DockControls, DockDivider } from './DockControls';
import { dockPanel } from './DockTabs';
import { useJump } from './useJump';
import { useKeepFocus } from './useKeepFocus';
import { useLeaving } from './useLeaving';
import { usePlace } from './usePlace';
import { QUOTE_MIME } from '../../core/phase28Contracts';
import { quoteContent } from './NotebookButton';
import { block } from '../../core/notebook/model';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Download, FileArchive, Plus, Search, TableOfContents, Trash2, X } from 'lucide-react';
import { Commonplace } from '../icons/commonplace';
import { Ornament } from '../ornaments/Ornament';
import openBook from '../ornaments/art/spot-commonplace.svg?raw';
import { active, newPage, removePage, revise, textBlock, visible } from '../../core/notebook/model';
import type { Block } from '../../core/notebook/model';
import { book, editPage, flushNotebook, showPage } from '../../core/notebook/storage';
import { readerStorage, annotationStorage, vocabStorage } from '../../core/storage/db';
import { useI18n } from '../../i18n';
import { isMobileViewport } from '../../platform/runtime';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { selectedPassage } from '../../core/sheet/cites';
import { useReaderActions } from '../../store/useReaderStore';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import { createChatSession } from '../../store/chatSession';
import { shareOrDownloadFile } from '../../utils/download';
import { NoteCommentField } from '../annotations/NoteCommentField';
import { IconButton } from '../layout/controls';
import { words } from './labels';
import '../ornaments/ornaments.css';
import './notebook.css';

const pageWords = {
  en: { contents: 'Contents', blank: 'A page of your own', none: 'No pages found', cancel: 'Cancel', entries: '{count} entries', entry: '1 entry' },
  'zh-CN': { contents: '目录', blank: '属于你的一页', none: '没有找到页面', cancel: '取消', entries: '{count} 条', entry: '1 条' },
};

type Snapshot = { items: Block[]; title: string };
function pageLinks(text: string) {
  return [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1]);
}

/** `tabs` stand in for the title when the paper can have a study sheet too. */
export default function NotebookPane({ id, tabs }: { id: string; tabs?: ReactNode }) {
  const { locale } = useI18n();
  const copy = { ...words[locale], ...pageWords[locale] };
  const reader = useReaderActions();
  const translations = useTranslationActions();
  const annotationActions = useAnnotationActions();
  const [exporting, setExporting] = useState(false);
  const { documentId, annotations } = useAnnotationStore();
  const vocab = useVocabActions();
  const { entries } = useVocabStore();
  const { pages, focusId, error } = useSyncExternalStore(book.subscribe, book.getSnapshot);
  const [index, setIndex] = useState(false);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [format, setFormat] = useState<'markdown' | 'obsidian' | 'outline'>('markdown');
  const [unavailable, setUnavailable] = useState(new Set<string>());
  const [notice, setNotice] = useState('');
  const [other, setOther] = useState<typeof annotations>([]);
  const [linking, setLinking] = useState('');
  const history = useOptionalHistoryActions();
  const localVersion = useRef<{ id: string; updatedAt: number } | undefined>(undefined);
  const typing = useRef({ at: '', time: 0 });
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const root = useRef<HTMLElement>(null);
  const live = pages.filter(active);
  const page = live.find(p => p.id === id);
  // A previous local snapshot must never replace a synced page or a confirmed AI edit.
  useLayoutEffect(() => {
    if (localVersion.current?.id !== page?.id || localVersion.current?.updatedAt !== page?.updatedAt) {
      typing.current.at = '';
      undo.current = [];
      redo.current = [];
    }
  }, [page?.id, page?.updatedAt]);
  const items = page ? visible(page) : [];
  const jump = useJump(showPage, () => setNotice(copy.missing));
  usePlace(id, root);
  useLeaving(root);
  useKeepFocus(root);
  const notes = new Map([...other.filter(n => n.documentId !== documentId), ...annotations].map(n => [n.id, n]));
  const vocabById = new Map(entries.map(v => [v.id, v]));

  useEffect(() => {
    if (items.some(b => b.annotationId && b.anchors?.[0]?.documentId !== documentId))
      void annotationStorage.listAll().then(setOther);
  }, [documentId, id, items.length]);
  useLayoutEffect(() => {
    if (!focusId) return;
    if (index) { setIndex(false); return; }
    const row = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-block]') ?? []).find(el => el.dataset.block === focusId);
    row?.scrollIntoView?.({ block: 'nearest' });
    if (!book.getSnapshot().scrollOnly) row?.querySelector<HTMLElement>('textarea, .plate-probe')?.focus();
    book.patch({ focusId: undefined, scrollOnly: false });
  }, [focusId, index]);

  function update(next: Block[], title = page?.title, record = true) {
    if (!page) return;
    if (next.length > 2000) return setNotice(copy.full);
    typing.current.at = '';
    if (record) {
      undo.current.push({ items, title: page.title });
      if (undo.current.length > 60) undo.current.shift();
      redo.current = [];
    }
    const updated = revise(page, next, title);
    localVersion.current = { id: page.id, updatedAt: updated.updatedAt };
    editPage(updated);
  }
  function change(b: Block, text: string, at = '') {
    setLinking(text.endsWith('[[') ? b.id : '');
    const time = Date.now();
    const record = !at || at !== typing.current.at || time - typing.current.time > 1000;
    update(items.map(item => item === b ? retype(b, text) : item), undefined, record);
    typing.current = { at, time };
  }
  function insert(at: number, blocks = [textBlock('')]) {
    update(items.toSpliced(at, 0, ...blocks));
    book.patch({ focusId: blocks.at(-1)?.id });
  }
  function fresh() {
    const next = newPage(copy.free + ' ' + (live.length + 1));
    editPage(next);
    showPage(next.id);
  }
  function panel() {
    if (isMobileViewport()) showPage();
  }
  async function conversation(b: Block) {
    if (!b.origin || !b.messageId) return;
    if (reader.getOpenedDocument()?.docMeta.id !== b.origin) {
      const meta = await readerStorage.getDocument(b.origin);
      if (!meta || !await reader.openRecent(meta)) return setNotice(copy.missing);
    }
    const chat = translations.chats.get(b.origin) ?? createChatSession(b.origin);
    translations.chats.set(b.origin, chat);
    await chat.loaded;
    const { turns, history } = chat.getSnapshot();
    const matches = (t: { messageId?: string }) => t.messageId === b.messageId;
    if (!turns.some(matches)) {
      const i = history.findIndex(h => h.turns.some(matches));
      if (i < 0) return setUnavailable(prev => new Set(prev).add(b.id));
      if (turns.at(-1)?.state === 'pending') return setNotice(copy.retry);
      chat.open(i);
    }
    chat.locate(b.messageId);
    reader.setRightTab('ask', true, true);
    panel();
  }
  async function download(all: boolean) {
    if (exporting || !page) return;
    setExporting(true);
    setNotice('');
    try {
      if (documentId) await annotationActions.flushComments(documentId);
      await flushNotebook();
      const [notes, vocab, { renderPages, archive }] = await Promise.all([
        annotationStorage.listAll(), vocabStorage.list(), import('../../core/notebook/export'),
      ]);
      const files = renderPages(book.getSnapshot().pages.filter(p => all || p.id === id), format, notes, vocab);
      if (!files.length) return setNotice(copy.missing);
      if (all) await shareOrDownloadFile('LexiPDF-' + copy.book + '.zip', await archive(files), 'application/zip');
      else await shareOrDownloadFile(files[0].name, files[0].text, 'text/markdown;charset=utf-8');
    } catch { setNotice(copy.exportFailed); }
    finally { setExporting(false); }
  }
  const focus = (focusId?: string) => book.patch({ focusId });
  function quotation(text: string) {
    const matches = annotations.filter(n => n.quote && n.quote === text.trim());
    return matches.length === 1 ? block(quoteContent(matches[0], reader.getOpenedDocument()?.docMeta.name ?? '')) : undefined;
  }
  /** What only the notebook knows about a block: its annotation, word, conversation and page links. */
  function extras(b: Block): BlockExtras {
    const note = notes.get(b.annotationId ?? '');
    const word = vocabById.get(b.vocabId ?? '');
    const own = note?.documentId === documentId;
    const linked = linking === b.id ? live : live.filter(p => pageLinks(b.text).includes(p.title));
    return {
      color: note?.color,
      content: b.kind === 'word' ? <button type="button" className="nb-word" disabled={!word} onClick={() => {
        if (word) vocab.focus(word.id);
        reader.setRightTab('vocab', true, true); panel();
      }}><strong>{word?.word ?? b.text}</strong> · {word?.summaryZh ?? b.detail}</button>
        : b.annotationId ? <>
          <blockquote dir="auto">{note?.quote || b.text}</blockquote>
          {note && own ? <div className="nb-comment">
            <NoteCommentField note={note} autoGrow label={copy.comment} placeholder={copy.comment} />
          </div> : <p>{note?.comment ?? b.detail}</p>}
        </> : undefined,
      status: ((b.annotationId && !note) || (b.vocabId && !word)) && <small>{copy.gone}</small>,
      links: <>
        {unavailable.has(b.id) ? <small>{copy.missing}</small> : b.messageId && <button className="nb-link" type="button" onClick={() => void conversation(b)}>{copy.link}</button>}
        {linked.map(p => <button key={p.id} type="button" className="nb-link"
          onClick={() => linking === b.id ? change(b, b.text + p.title + ']]') : showPage(p.id)}>{p.title}</button>)}
      </>,
      tools: b.annotationId ? note && own && <RevisionButton note={note} onOpen={panel} />
        : page && (!page.documentId || page.documentId === documentId) && <RevisionButton page={page} block={b} onOpen={panel} />,
    };
  }
  const filtered = live.filter(p => !query || [p.title, ...p.blocks.filter(b => !b.deleted).map(b => b.text + ' ' + (b.detail ?? ''))]
    .some(s => s.toLowerCase().includes(query.toLowerCase())));
  const backlinks = page && live.filter(p => p.id !== id && p.blocks.some(b => !b.deleted && pageLinks(b.text).includes(page.title)));

  return <section className="notebook" ref={root} tabIndex={-1} aria-label={page?.title || copy.book}
    onDragOver={e => { if (e.dataTransfer.types.includes(QUOTE_MIME)) e.preventDefault(); }}
    onDrop={e => {
      const data = e.dataTransfer.getData(QUOTE_MIME);
      if (!data) return;
      e.preventDefault();
      try {
        const payload = JSON.parse(data);
        const note = notes.get(payload.annotationId);
        if (note && note.documentId === documentId && note.pageNumber === payload.page)
          insert(items.length, [block(quoteContent(note, reader.getOpenedDocument()?.docMeta.name ?? ''))]);
      } catch { setNotice(copy.missing); }
    }}
    onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); if (index) setIndex(false); else showPage(); }
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || !page
        || (e.target as HTMLElement).closest('.nb-comment')) return;
      e.stopPropagation();
      e.preventDefault();
      const snapshot = (e.shiftKey ? redo : undo).current.pop();
      if (!snapshot) {
        const state = history?.getSnapshot();
        const top = e.shiftKey ? state?.redoLabel : state?.undoLabel;
        if (history && !state?.busy && top?.key === 'history.actionRevision' && top.params?.pageId === page.id)
          void history[e.shiftKey ? 'redo' : 'undo']();
        return;
      }
      (e.shiftKey ? undo : redo).current.push({ items, title: page.title });
      update(snapshot.items, snapshot.title, false);
    }}>
    <DockDivider />
    <header className="nb-head">
      {tabs}
      <IconButton label={copy.search} aria-expanded={index} onClick={() => setIndex(!index)}><TableOfContents /></IconButton>
      {!tabs && <strong><Commonplace aria-hidden="true" />{copy.book}</strong>}
      <DockControls />
      <IconButton label={copy.create} onClick={fresh}><Plus /></IconButton>
      <IconButton label={copy.close} onClick={() => showPage()}><X /></IconButton>
    </header>
    {error && <button type="button" className="nb-notice" data-error="" onClick={() => void flushNotebook().catch(() => {})}>{copy.failed}</button>}
    {notice && <button type="button" className="nb-notice" onClick={() => setNotice('')}><span role="status">{notice}</span><X aria-hidden="true" /></button>}
    <div className="nb-body scroll-area" key={index || !page ? 'contents' : 'page'} {...tabs ? dockPanel : undefined}>
      {index || !page ? <div className="nb-contents">
        <h3>{copy.contents}</h3>
        <label className="nb-search"><Search aria-hidden="true" />
          <input type="search" placeholder={copy.search} aria-label={copy.search} value={query} onChange={e => setQuery(e.target.value)} /></label>
        {filtered.map(p => <button type="button" className="nb-row" key={p.id} aria-label={p.title || copy.free}
          aria-current={p.id === id ? 'page' : undefined} onClick={() => { showPage(p.id); setIndex(false); }}>
          <span dir="auto">{p.title || copy.free}</span><span className="outline-leader" />
          <small>{visible(p).length === 1 ? copy.entry : copy.entries.replace('{count}', String(visible(p).length))}</small></button>)}
        {!filtered.length && <p className="nb-none">{copy.none}</p>}
      </div> : <div className="nb-page">
        <textarea className="nb-title" rows={1} dir="auto" aria-label={copy.title} value={page.title} placeholder={copy.free}
          onChange={e => update(items, e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            if (items[0]) book.patch({ focusId: items[0].id });
            else insert(0);
          }} />
        {!items.length && <div className="nb-empty">
          <Ornament svg={openBook} name="commonplace" still />
          <h3>{copy.blank}</h3>
          <p>{copy.hint}</p>
        </div>}
        <BlockList items={items} onChange={update} onType={change} onFocus={focus} onJump={a => void jump(a)}
          passage={() => selectedPassage(reader.getOpenedDocument()?.docMeta, translations.getSnapshot().activeSelection, page.documentId)}
          onPlate={(b, text, how) => how === 'move'
            ? update(items.map(item => item === b ? { ...b, text } : item), undefined, false)
            : change(b, text, b.id)}
          fromPaste={quotation} extras={extras} />
        <button type="button" className="nb-add" onClick={() => insert(items.length)}><Plus aria-hidden="true" />{copy.addBlock}</button>
        {!!backlinks?.length && <p className="nb-backlinks">{copy.backlinks} {backlinks.map(p =>
          <button key={p.id} className="nb-link" type="button" onClick={() => showPage(p.id)}>{p.title}</button>)}</p>}
      </div>}
    </div>
    {!index && page && <footer className="nb-foot">
      {confirm ? <>
        <button type="button" className="button nb-confirm" onClick={() => {
          editPage(removePage(page)); setConfirm(false); setIndex(true);
        }}>{copy.confirm}</button>
        <IconButton label={copy.cancel} onClick={() => setConfirm(false)}><X /></IconButton>
      </> : <>
        <select aria-label={copy.export} value={format} onChange={e => setFormat(e.target.value as typeof format)}>
          <option value="markdown">Markdown</option><option value="obsidian">Obsidian</option><option value="outline">Outline</option>
        </select>
        <IconButton label={copy.export} disabled={exporting} onClick={() => void download(false)}><Download /></IconButton>
        <IconButton label={copy.archive} disabled={exporting} onClick={() => void download(true)}><FileArchive /></IconButton>
        <IconButton label={copy.remove} onClick={() => setConfirm(true)}><Trash2 /></IconButton>
      </>}
    </footer>}
  </section>;
}
