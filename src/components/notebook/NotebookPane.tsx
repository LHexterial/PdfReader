import { RevisionButton } from '../assistant/RevisionButton';
import { DockControls, DockDivider } from './DockControls';
import { QUOTE_MIME } from '../../core/phase28Contracts';
import { quoteContent } from './NotebookButton';
import { block } from '../../core/notebook/model';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Download, FileArchive, GripVertical, Plus, Search, Sparkles, TableOfContents, Trash2, X } from 'lucide-react';
import { Commonplace } from '../icons/commonplace';
import { Ornament } from '../ornaments/Ornament';
import openBook from '../ornaments/art/spot-commonplace.svg?raw';
import { markdownBlocks } from '../../core/assistant/setText';
import { PageCiteContext, StudyResponse } from '../translation/StudyResult';
import { active, newPage, removePage, revise, textBlock, visible } from '../../core/notebook/model';
import type { Anchor, Block } from '../../core/notebook/model';
import { book, editPage, flushNotebook, showPage } from '../../core/notebook/storage';
import { readerStorage, annotationStorage, vocabStorage } from '../../core/storage/db';
import { useI18n } from '../../i18n';
import { isMobileViewport } from '../../platform/runtime';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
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

/** Model answers and imported text keep their Markdown; show it set, and give back the source while it is edited. */
function isRich({ kind, text }: Block) {
  if (!text || kind === 'heading') return false;
  if (kind === 'answer' || /\*\*\S|`[^`\n]+`|\[p\. ?\d|^\s*(?:[-*+]|\d+\.|#{1,6})[ \t]+\S|\[[^\[\]\n]+\]\(#[^\s()]+\)/m.test(text)) return true;
  return text.includes('|') && text.includes('\n') && markdownBlocks(text).some(block => block.kind === 'table');
}

/** One reference per page, in page order, for the margin. */
function pageRefs(anchors: Anchor[] = []) {
  return [...new Map(anchors.map(a => [a.documentId + ':' + a.page, a])).values()].sort((a, b) => a.page - b.page);
}

/** Where a click on the set text falls in its Markdown: markup only adds characters, so the shown ones are matched in order. */
function sourceOffset(source: string, set: Element, x: number, y: number) {
  const spot = document.caretPositionFromPoint?.(x, y);
  if (!spot || !set.contains(spot.offsetNode)) return source.length;
  const range = document.createRange();
  range.setStart(set, 0);
  range.setEnd(spot.offsetNode, spot.offset);
  let at = 0;
  for (const char of range.toString().replace(/\s/g, '')) {
    const next = source.indexOf(char, at);
    if (next >= 0) at = next + 1;
  }
  return at;
}

export default function NotebookPane({ id }: { id: string }) {
  const { locale, t } = useI18n();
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
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const drag = useRef('');
  const root = useRef<HTMLElement>(null);
  const live = pages.filter(active);
  const page = live.find(p => p.id === id);
  // A previous local snapshot must never replace a synced page or a confirmed AI edit.
  useLayoutEffect(() => {
    if (localVersion.current?.id !== page?.id || localVersion.current?.updatedAt !== page?.updatedAt) {
      undo.current = [];
      redo.current = [];
    }
  }, [page?.id, page?.updatedAt]);
  const items = page ? visible(page) : [];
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
    if (!book.getSnapshot().scrollOnly) row?.querySelector('textarea')?.focus();
    book.patch({ focusId: undefined, scrollOnly: false });
  }, [focusId, index]);

  function update(next: Block[], title = page?.title, record = true) {
    if (!page) return;
    if (next.length > 2000) return setNotice(copy.full);
    if (record) {
      undo.current.push({ items, title: page.title });
      if (undo.current.length > 60) undo.current.shift();
      redo.current = [];
    }
    const updated = revise(page, next, title);
    localVersion.current = { id: page.id, updatedAt: updated.updatedAt };
    editPage(updated);
  }
  function change(b: Block, text: string) {
    const shortcut = b.kind === 'paragraph' && /^(#{1,2}|-|>) $/.test(text) ? textBlock(text).kind : undefined;
    const next = { ...b, assistantAdded: undefined, kind: shortcut ?? (b.kind === 'answer' ? 'paragraph' : b.kind), text: shortcut ? '' : text };
    setLinking(text.endsWith('[[') ? b.id : '');
    update(items.map(item => item === b ? next : item));
  }
  function insert(at: number, blocks = [textBlock('')]) {
    update(items.toSpliced(at, 0, ...blocks));
    book.patch({ focusId: blocks.at(-1)?.id });
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    update(items.toSpliced(from, 1).toSpliced(to, 0, items[from]));
    book.patch({ focusId: items[from].id });
  }
  function fresh() {
    const next = newPage(copy.free + ' ' + (live.length + 1));
    editPage(next);
    showPage(next.id);
  }
  function panel() {
    if (isMobileViewport()) showPage();
  }
  async function jump(anchor: Anchor) {
    const { page, rect, documentId: target } = anchor;
    if (reader.getOpenedDocument()?.docMeta.id === target) reader.goToPage(page, rect, true);
    else {
      const meta = await readerStorage.getDocument(target);
      if (!meta || !await reader.openRecent(meta, { page, rect })) return setNotice(copy.missing);
    }
    panel();
    if (isMobileViewport()) reader.setPreferences({ rightInspectorOpen: false });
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
  const filtered = live.filter(p => !query || [p.title, ...p.blocks.filter(b => !b.deleted).map(b => b.text + ' ' + (b.detail ?? ''))]
    .some(s => s.toLowerCase().includes(query.toLowerCase())));
  const backlinks = page && live.filter(p => p.id !== id && p.blocks.some(b => !b.deleted && pageLinks(b.text).includes(page.title)));

  return <section className="notebook" ref={root} aria-label={page?.title || copy.book}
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
      <IconButton label={copy.search} aria-expanded={index} onClick={() => setIndex(!index)}><TableOfContents /></IconButton>
      <strong><Commonplace aria-hidden="true" />{copy.book}</strong>
      <DockControls />
      <IconButton label={copy.create} onClick={fresh}><Plus /></IconButton>
      <IconButton label={copy.close} onClick={() => showPage()}><X /></IconButton>
    </header>
    {error && <button type="button" className="nb-notice" data-error="" onClick={() => void flushNotebook().catch(() => {})}>{copy.failed}</button>}
    {notice && <button type="button" className="nb-notice" onClick={() => setNotice('')}><span role="status">{notice}</span><X aria-hidden="true" /></button>}
    <div className="nb-body scroll-area" key={index || !page ? 'contents' : 'page'}>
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
        <ol>{items.map((b, i) => {
          const note = notes.get(b.annotationId ?? '');
          const word = vocabById.get(b.vocabId ?? '');
          const links = live.filter(p => pageLinks(b.text).includes(p.title));
          const refs = pageRefs(b.anchors);
          const folios = refs.map((a, j) => <button className="nb-folio" key={j} type="button" data-tip={a.name}
            aria-label={a.name + ', p. ' + a.page} onClick={() => void jump(a)}>p. {a.page}</button>);
          const rich = !b.annotationId && b.kind !== 'word' && isRich(b);
          const byAi = b.kind === 'answer' || b.assistantAdded;
          return <li key={b.id} data-block={b.id} data-kind={b.kind} data-color={note?.color}
            onDragOver={e => { if (drag.current) { e.preventDefault(); e.currentTarget.dataset.over = ''; } }}
            onDragLeave={e => { delete e.currentTarget.dataset.over; }}
            onDrop={e => {
              delete e.currentTarget.dataset.over;
              if (!drag.current) return;
              e.preventDefault(); move(items.findIndex(item => item.id === drag.current), i); drag.current = '';
            }}
            onKeyDown={e => {
              if (e.altKey && e.shiftKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault(); e.stopPropagation(); move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
              }
            }}>
            <div className="nb-margin">
              <button type="button" className="nb-handle" draggable aria-label={copy.move}
                onDragStart={() => { drag.current = b.id; }} onDragEnd={() => { drag.current = ''; }}><GripVertical /></button>
              {byAi && <Sparkles className="nb-ai" role="img" aria-label={b.assistantAdded ? t('assistant.added') : copy.answer} />}
              {refs.length <= 4 && folios}
            </div>
            <div className="nb-content">
              {b.kind === 'word' ? <button type="button" className="nb-word" disabled={!word} onClick={() => {
                if (word) vocab.focus(word.id);
                reader.setRightTab('vocab', true, true); panel();
              }}><strong>{word?.word ?? b.text}</strong> · {word?.summaryZh ?? b.detail}</button>
                : b.annotationId ? <>
                  <blockquote dir="auto">{note?.quote || b.text}</blockquote>
                  {note && note.documentId === documentId ? <div className="nb-comment">
                    <NoteCommentField note={note} autoGrow label={copy.comment} placeholder={copy.comment} />
                  </div> : <p>{note?.comment ?? b.detail}</p>}
                </> : <div className="nb-text" data-rich={rich || undefined}>
                  <textarea rows={1} value={b.text} dir="auto" placeholder={copy.placeholder}
                    aria-label={copy[b.kind]} onChange={e => change(b, e.target.value)}
                    onPaste={e => {
                      const text = e.clipboardData.getData('text/plain');
                      if (b.text) return;
                      const matches = annotations.filter(n => n.quote && n.quote === text.trim());
                      if (matches.length === 1) {
                        e.preventDefault();
                        update(items.toSpliced(i, 1, block(quoteContent(matches[0], reader.getOpenedDocument()?.docMeta.name ?? ''))));
                        return;
                      }
                      if (!text.includes('\n') && !/^(#{1,2}|-|>) /.test(text)) return;
                      e.preventDefault();
                      const blocks = text.split(/\r?\n/).filter(Boolean).map(textBlock);
                      update(items.toSpliced(i, 1, ...blocks));
                    }}
                    onKeyDown={e => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        const { selectionStart, selectionEnd } = e.currentTarget;
                        const next = textBlock(b.text.slice(selectionEnd));
                        update(items.toSpliced(i, 1, { ...b, assistantAdded: undefined, text: b.text.slice(0, selectionStart) }, next));
                        book.patch({ focusId: next.id });
                      }
                      if (e.key === 'Backspace' && !b.text) {
                        e.preventDefault(); update(items.toSpliced(i, 1)); book.patch({ focusId: items[i - 1]?.id });
                      }
                    }} />
                  {rich && <div className="nb-set" onClick={e => {
                    if ((e.target as HTMLElement).closest('button, a') || !window.getSelection()?.isCollapsed) return;
                    const field = e.currentTarget.parentElement?.querySelector('textarea');
                    const at = sourceOffset(b.text, e.currentTarget, e.clientX, e.clientY);
                    field?.focus({ preventScroll: true });
                    field?.setSelectionRange(at, at);
                  }}><PageCiteContext value={n => { const a = refs.find(ref => ref.page === n); if (a) void jump(a); }}>
                    <StudyResponse content={b.text} /></PageCiteContext></div>}
                </div>}
              {((b.annotationId && !note) || (b.vocabId && !word)) && <small>{copy.gone}</small>}
              {refs.length > 4 && folios}
              {unavailable.has(b.id) ? <small>{copy.missing}</small> : b.messageId && <button className="nb-link" type="button" onClick={() => void conversation(b)}>{copy.link}</button>}
              {(linking === b.id ? live : links).map(p => <button key={p.id} type="button" className="nb-link"
                onClick={() => linking === b.id ? change(b, b.text + p.title + ']]') : showPage(p.id)}>{p.title}</button>)}
            </div>
            <div className="nb-tools">
              {b.annotationId ? note && note.documentId === documentId && <RevisionButton note={note} onOpen={panel} />
                : (!page.documentId || page.documentId === documentId) && <RevisionButton page={page} block={b} onOpen={panel} />}
              <IconButton label={copy.deleteBlock} onClick={() => update(items.toSpliced(i, 1))}><Trash2 /></IconButton>
            </div>
          </li>;
        })}</ol>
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
