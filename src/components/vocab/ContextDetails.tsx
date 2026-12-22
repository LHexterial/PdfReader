import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { PEEK_HOVER_DELAY_MS } from '../../store/usePeekStore';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions } from '../../store/useVocabStore';
import type { VocabContext, VocabEntry } from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { useReducedMotion } from '../../utils/motion';
import { getSelectionReader } from '../../utils/readerDom';
import { readPdfSelection } from '../../utils/selection';
import { Popover } from '../layout/controls';
import { MiddleEllipsisText } from '../layout/MiddleEllipsisText';

function AddSentence({ entry }: { entry: VocabEntry }) {
  const { t } = useI18n();
  const { addManualContext } = useVocabActions();
  const windowId = useReaderSelector(({ state }) => state.activeWindowId);
  const documentId = useReaderSelector(({ state }) => state.opened?.docMeta.id);
  const [matcher, setMatcher] = useState<typeof import('../../core/vocab/contexts')>();
  const [selection, setSelection] = useState<ReturnType<typeof readPdfSelection>>();
  useEffect(() => {
    void import('../../core/vocab/contexts').then(setMatcher);
  }, []);
  useEffect(() => {
    function read() {
      const owner = getSelectionReader();
      setSelection(owner && owner.dataset.windowId === windowId ? readPdfSelection() : undefined);
    }
    read();
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [windowId, documentId]);

  const match = selection && matcher?.locateWord(selection.cleanedText, entry);
  const enabled = documentId && match && match.wordStart >= 0;
  return <button type="button" className="context-add" disabled={!enabled}
    data-tip={enabled ? undefined : t('vocab.addSelectedSentenceHint', { word: entry.word })}
    onMouseDown={event => event.preventDefault()}
    onClick={() => {
      if (!selection || !matcher || !match || !documentId) return;
      const { sentence } = matcher.trimSentence(selection.cleanedText, match.wordStart, match.wordLength);
      void addManualContext(entry, sentence, { documentId, pageNumber: selection.pageNumber, rects: selection.normalizedRects });
    }}>{t('vocab.addSelectedSentence')}</button>;
}

function ContextChip({ entry, ctx, main }: { entry: VocabEntry; ctx: VocabContext; main?: React.ReactNode }) {
  const { t } = useI18n();
  const vocab = useVocabActions();
  const reader = useReaderActions();
  const history = useOptionalHistoryActions();
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  const [peek, setPeek] = useState<'above' | 'below'>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tooltip = useId();
  const chip = useRef<HTMLDivElement>(null);
  const { documentId, documentName, pageNumber: page, sentence, wordStart, wordLength } = ctx;
  const canJump = useReaderSelector(({ state, cachedRecentIds }) => Boolean(documentId && (
    state.opened?.docMeta.id === documentId || state.tabs.some(tab => tab.documentId === documentId && tab.runtime)
    || cachedRecentIds.has(documentId)
  )));
  const name = documentId ? documentName : t('vocab.contextNoDocument');
  const label = t(main ? 'vocab.contextChipMain' : 'vocab.contextChip', { document: name, page });

  async function jump() {
    hide();
    const { state, cachedRecentIds, recents } = reader.getSnapshot();
    const rect = ctx.rects?.[0];
    if (state.opened?.docMeta.id !== documentId || state.deskOpen) {
      const source = state.tabs.find(tab => tab.documentId === documentId && tab.runtime)?.docMeta
        ?? (documentId && cachedRecentIds.has(documentId) && recents.find(meta => meta.id === documentId));
      if (!source || !await reader.openRecent(source, { page, rect })) return;
    }
    reader.goToPage(page, rect, true);
    vocab.focus(entry.id);
    if (isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  }

  function show() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const node = chip.current;
      if (!node) return;
      const bounds = node.closest('.sidebar-content')?.getBoundingClientRect();
      const anchor = node.getBoundingClientRect();
      setPeek(bounds && anchor.top - bounds.top < bounds.bottom - anchor.bottom ? 'below' : 'above');
    }, PEEK_HOVER_DELAY_MS);
  }
  function hide() {
    clearTimeout(timer.current);
    setPeek(undefined);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const node = chip.current;
    if (!leaving || !node) return;
    function finish(event?: AnimationEvent) {
      if (event && event.target !== node) return;
      setLeaving(false);
      void vocab.removeContext(entry, ctx.id);
    }
    if (reduced) return finish();
    node.addEventListener('animationend', finish);
    return () => node.removeEventListener('animationend', finish);
  }, [leaving, reduced, entry, ctx.id, vocab]);

  async function copy() {
    const copied = await copyToClipboard(sentence);
    history?.showToast({ key: copied ? 'vocab.sentenceCopied' : 'app.clipboardUnavailable' });
  }

  return <div className="context-chip" data-state={leaving ? 'leaving' : undefined}
    ref={chip}
    onContextMenu={event => {
      event.preventDefault();
      hide();
      const trigger = event.currentTarget.querySelector<HTMLButtonElement>('.popover-trigger');
      trigger?.focus();
      if (trigger?.getAttribute('aria-expanded') === 'false') trigger.click();
    }}>
    <button type="button" className="context-folio" aria-label={label} aria-disabled={!canJump}
      data-tip={canJump ? t('vocab.jumpToContext') : undefined} onClick={canJump ? jump : undefined}
      aria-describedby={peek ? tooltip : undefined}
      onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
      onKeyDown={event => { if (event.key === 'Escape') hide(); }}>
      {main}
      {documentId ? <MiddleEllipsisText name={name} /> : name}
      {page > 0 && <span>· {t('vocab.pageShort', { page })}</span>}
    </button>
    {peek && <div role="tooltip" id={tooltip} className="context-sentence" data-side={peek} dir="auto">
      {wordStart < 0 || !wordLength ? sentence : <>{sentence.slice(0, wordStart)}
        <mark>{sentence.slice(wordStart, wordStart + wordLength)}</mark>{sentence.slice(wordStart + wordLength)}</>}
    </div>}
    <Popover className="context-menu" label={t('vocab.contextMenu')} trigger={<span aria-hidden="true">⋯</span>}>
      {dismiss => <>
        <button type="button" onClick={() => { dismiss(); void vocab.makeMainContext(entry, ctx.id); }}>{t('vocab.makeMain')}</button>
        <button type="button" onClick={() => { dismiss(); setLeaving(true); }}>{t('vocab.removeContext')}</button>
        <button type="button" onClick={() => { dismiss(); void copy(); }}>{t('vocab.copySentence')}</button>
      </>}
    </Popover>
  </div>;
}

export default function ContextDetails({ entry, contexts, primary, ribbon }: {
  entry: VocabEntry; contexts: VocabContext[]; primary?: VocabContext; ribbon: React.ReactNode;
}) {
  return <>
    {contexts.map(ctx => <ContextChip key={ctx.id} entry={entry} ctx={ctx} main={ctx === primary && ribbon} />)}
    <AddSentence entry={entry} />
  </>;
}
