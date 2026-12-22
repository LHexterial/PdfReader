import { memo, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, BookmarkCheck, Ellipsis, X } from 'lucide-react';
import { get } from '../../core/commands/catalogue';
import type { LookupRecord } from '../../core/phase28Contracts';
import { isSingleWord } from '../../core/text/cleanPdfText';
import { getLemmaCandidates } from '../../core/text/lemmatizer';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { clearLookups, removeLookup, takeLookupsFocus } from '../../store/lookupsView';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useOptionalReaderActions, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { DictEntry, NormalizedRect } from '../../types';
import { IconButton, Popover } from '../layout/controls';
import './lookups.css';

type Reader = ReturnType<typeof useReaderActions>;

let lexicon: ReadonlyMap<string, DictEntry> | undefined;
/** The bundled lexicon, before the list first shows, so no row changes height. Nothing is fetched for a gloss (R21). */
export async function loadGlosses() {
  try {
    lexicon ??= (await import('../../core/translation/coreLexicon')).coreLexicon;
  } catch { /* The rows do without. */ }
}
/** More rows than a panel shows. The rest of a long history follows without holding up the first. */
const FIRST_ROWS = 40;

/** Today, yesterday or earlier, by this device's calendar days (a day may have 23 or 25 hours). */
export function lookupDay(at: number, now = Date.now()): MessageKey {
  const midnight = (offset: number) => {
    const day = new Date(now);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset).getTime();
  };
  return at >= midnight(0) ? 'lookups.today' : at >= midnight(-1) ? 'lookups.yesterday' : 'lookups.earlier';
}

/** The word's entry in the bundled lexicon, or its base form's. */
function entryOf(term: string) {
  if (!lexicon) return;
  return lexicon.get(term) ?? getLemmaCandidates(term).map((lemma) => lexicon?.get(lemma)).find(Boolean);
}

/** The passage's place on its page, for a record without one. The page may still be opening, so it asks a few times. */
async function findPassage(record: LookupRecord, locale: string): Promise<NormalizedRect | undefined> {
  const command = await get('span_for_quote')!.load();
  for (let attempt = 0; attempt < 10; attempt++) {
    for (const quote of [record.sentence, record.surface]) {
      if (!quote) continue;
      try {
        const rects = await command.run({ page: record.page, quote }, { documentId: record.documentId, locale }) as NormalizedRect[];
        if (rects[0]) return rects[0];
      } catch (error) {
        const { code } = error as { code?: string };
        if (code === 'no-document' || code === 'aborted') break;
        if (code !== 'not-found') return;
        if (quote === record.surface) return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

async function jump(reader: Reader, record: LookupRecord, locale: string) {
  const { state, cachedRecentIds, recents } = reader.getSnapshot();
  const { documentId, page, rect } = record;
  if (state.opened?.docMeta.id !== documentId || state.deskOpen) {
    const source = state.tabs.find((tab) => tab.documentId === documentId && tab.runtime)?.docMeta
      ?? (cachedRecentIds.has(documentId) && recents.find((meta) => meta.id === documentId));
    if (!source || !await reader.openRecent(source, { page, rect })) return;
  }
  reader.goToPage(page, rect, true);
  if (isNarrowReaderViewport()) reader.setPreferences({ rightInspectorOpen: false });
  if (rect) return;
  const found = await findPassage(record, locale);
  // Only if the reader is still there.
  const now = reader.getSnapshot().state;
  if (found && now.opened?.docMeta.id === documentId && now.currentPage === page) reader.goToPage(page, found, true);
}

const LookupRow = memo(function LookupRow({ record, entry, saved, reach, onShow, onSave, onJump, onRemove }: {
  record: LookupRecord;
  entry?: DictEntry;
  saved: boolean;
  /** The document is open or stored here · known but not stored · no longer in the Library. */
  reach: 'here' | 'away' | 'gone';
  onShow: (record: LookupRecord) => void;
  onSave: (record: LookupRecord) => void;
  onJump: (record: LookupRecord) => void;
  onRemove: (record: LookupRecord) => void;
}) {
  const { t } = useI18n();
  const { id, surface, count, documentName, page } = record;
  // The name may shorten; what follows it never does.
  const gone = reach === 'gone';
  const [, where] = (gone ? t('lookups.documentGone', { document: '\n' }) : t('lookups.where', { document: '\n', page })).split('\n');
  return <li className="lookup-row">
    <div className="lookup-entry">
      <div className="lookup-term">
        <button type="button" id={`lookup-${id}`} onClick={() => onShow(record)}>{surface}</button>
        {count >= 2 && <span className="times">
          <span aria-hidden="true">{t('lookups.count', { count })}</span>
          <span className="visually-hidden">{t('lookups.countAria', { count })}</span>
        </span>}
      </div>
      {entry && <div className="lookup-gloss" lang="zh">{entry.pos ? `${entry.pos} ` : ''}{entry.zh}</div>}
      <div className="lookup-source"><span>{documentName}</span><span>{where}</span></div>
    </div>
    <div className="lookup-actions">
      {isSingleWord(surface) && <IconButton label={t(saved ? 'lookups.saved' : 'lookups.save')} disabled={saved}
        aria-describedby={`lookup-${id}`} onClick={() => onSave(record)}>{saved ? <BookmarkCheck /> : <Bookmark />}</IconButton>}
      <IconButton label={t('lookups.jump')} disabled={reach !== 'here'} aria-describedby={`lookup-${id}`}
        onClick={() => onJump(record)}><ArrowUpRight /></IconButton>
      <IconButton className="lookup-remove" label={t('lookups.remove')} aria-describedby={`lookup-${id}`}
        onClick={() => onRemove(record)}><X /></IconButton>
    </div>
  </li>;
});

/** Phase 28 W6 · *Recent lookups* in Translate › Lookup: this device's terms, by day. */
export default function LookupHistory({ records, onShow }: {
  records: readonly LookupRecord[];
  onShow: (record: LookupRecord) => void;
}) {
  const { t, locale } = useI18n();
  const history = useOptionalHistoryActions();
  const reader = useOptionalReaderActions();
  const vocab = useVocabActions();
  const { entries } = useVocabStore();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  useEffect(() => startTransition(() => setAll(true)), []);
  const documents = useReaderSelector((store) => store.state.tabs);
  const recents = useReaderSelector((store) => store.recents);
  const cached = useReaderSelector((store) => store.cachedRecentIds);
  const openedId = useReaderSelector(({ state }) => state.opened?.docMeta.id);

  useEffect(() => {
    const focus = () => {
      if (!takeLookupsFocus()) return;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'nearest' });
    };
    // The palette closes and the inspector opens first.
    const later = () => requestAnimationFrame(focus);
    const frame = later();
    window.addEventListener('lexipdf:open-lookups', later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('lexipdf:open-lookups', later);
    };
  }, []);

  const groups = useMemo(() => {
    const now = Date.now();
    const days = new Map<MessageKey, LookupRecord[]>();
    for (const record of all ? records : records.slice(0, FIRST_ROWS)) {
      const day = lookupDay(record.lastAt, now);
      const group = days.get(day);
      if (group) group.push(record);
      else days.set(day, [record]);
    }
    return [...days];
  }, [records, all]);
  const savedWords = useMemo(() => new Set(entries.map(({ normalized }) => normalized)), [entries]);
  const reachOf = useMemo(() => {
    const open = new Set(documents.flatMap((tab) => tab.runtime ? [tab.documentId] : []));
    const known = new Set(recents.map(({ id }) => id));
    return (id: string) => id === openedId || open.has(id) || cached.has(id) ? 'here' as const : known.has(id) ? 'away' as const : 'gone' as const;
  }, [documents, recents, cached, openedId]);

  const actions = useRef({ show: onShow, locale });
  useEffect(() => { actions.current = { show: onShow, locale }; });
  const handlers = useMemo(() => ({
    onShow: (record: LookupRecord) => actions.current.show(record),
    onJump: (record: LookupRecord) => { if (reader) void jump(reader, record, actions.current.locale); },
    onSave: async (record: LookupRecord) => {
      const { term, surface, sentence, documentId, documentName, page, rect } = record;
      if (vocab.isSaved(surface)) return;
      const entry = entryOf(term);
      const lemma = entry?.word ?? getLemmaCandidates(term)[0];
      const meaning = entry?.zh ?? await import('../../core/vocab/wordTiers')
        .then(({ lookupShortMeaning }) => lookupShortMeaning(term, lemma ?? term)).catch(() => undefined);
      if (vocab.isSaved(surface)) return;
      await vocab.toggle({ word: surface, lemma, phonetic: entry?.phonetic, summaryZh: meaning ?? '', contextSentence: sentence,
        documentId, documentName, pageNumber: page, rects: rect && [rect] });
    },
    onRemove: async (record: LookupRecord) => {
      const buttons = [...list.current!.querySelectorAll<HTMLElement>('.lookup-remove')];
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? undefined : buttons[at + 1] ?? buttons[at - 1] ?? heading.current;
      next?.focus();
      await removeLookup(history, record);
    },
  }), [reader, vocab, history]);

  return <section className="lookups" aria-labelledby="lookups-heading">
    <header className="lookups-head">
      <h3 id="lookups-heading" ref={heading} tabIndex={-1}>{t('lookups.heading')}</h3>
      <Popover label={t('lookups.more')} trigger={<Ellipsis />}>
        {(dismiss) => <button type="button" onClick={() => { dismiss(); void clearLookups(history); }}>{t('lookups.clear')}</button>}
      </Popover>
    </header>
    <div ref={list}>{groups.map(([day, items]) => <div className="lookups-group" key={day}>
      <h4 id={day}>{t(day)}</h4>
      <ul aria-labelledby={day}>{items.map((record) => <LookupRow key={record.id} record={record} entry={entryOf(record.term)}
        saved={savedWords.has(record.term)} reach={reachOf(record.documentId)} {...handlers} />)}</ul>
    </div>)}</div>
  </section>;
}
