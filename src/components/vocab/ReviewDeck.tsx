/**
 * Phase 20 · O1: the word-review deck. An L4 sheet over the desk, one card at a time: the word first, then its
 * meaning in the sentence it was saved from, then four grades scheduled with FSRS (src/core/vocab/fsrs.ts).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, Ref } from 'react';
import { ArrowUpRight, Undo2, Volume2, X } from 'lucide-react';
import { nextDue, previewIntervals, readReview, schedule, sessionQueue } from '../../core/vocab/fsrs';
import type { ReviewGrade } from '../../core/vocab/fsrs';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { VocabContext, VocabEntry } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { useModalDialog } from '../../utils/presence';
import { pronounce } from '../../utils/speech';
import { IconButton, onDialogBackdropClick } from '../layout/controls';
import finished from '../ornaments/art/finished.svg?raw';
import spotHourglass from '../ornaments/art/spot-hourglass.svg?raw';
import spotVocabulary from '../ornaments/art/spot-vocabulary.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import '../ornaments/ornaments.css';
import { formatWait } from './formatWait';
import { clozeRotationStorage } from '../../core/storage/db';
import { useOnceHint } from '../../store/onceHints';
import { Cloze } from '../icons';
import { chooseFace, eligibleContexts, suggestedGrade, surface } from './clozeFace';
import { ClozeCard } from './ClozeCard';
import { PreviewDeck } from './PreviewDeck';
import { getReviewDeckOptions } from './reviewDeckState';
import { layCards, leaveStack } from './reviewStack';
import type { CardEnter, CardExit } from './reviewStack';
import './ReviewDeck.css';

const LEARNING_WINDOW = 10 * 60_000;
const grades: readonly { grade: ReviewGrade; key: MessageKey }[] = [
  { grade: 1, key: 'review.again' },
  { grade: 2, key: 'review.hard' },
  { grade: 3, key: 'review.good' },
  { grade: 4, key: 'review.easy' },
];

/** The saved sentence with the word marked, matched without regard to case. */
function MarkedSentence({ sentence, word }: { sentence: string; word: string }) {
  const at = sentence.toLowerCase().indexOf(word.toLowerCase());
  if (at < 0 || !word) return <>{sentence}</>;
  return <>{sentence.slice(0, at)}<mark>{sentence.slice(at, at + word.length)}</mark>{sentence.slice(at + word.length)}</>;
}

/** What one card shows. A graded card keeps its last face while it leaves. */
interface Face {
  key: string;
  /** Its place in the session: an earlier card stays ahead of a later one in the document, so neither is moved. */
  order: number;
  entry: VocabEntry;
  isNew: boolean;
  context?: VocabContext;
  contexts: VocabContext[];
  revealed: boolean;
  hint: boolean;
  typing: boolean;
  canJump: boolean;
}

/** Longer than `--dur-3`, the slowest exit. */
const EXIT_MS = 320;

function ReviewCard({ face, exit, enter, loading, input, answer, check, next, jump }: {
  face: Face; exit?: CardExit; enter?: CardEnter; loading?: boolean;
  input?: Ref<HTMLInputElement>; answer?: Ref<HTMLDivElement>; check(): void; next(): void; jump(): void;
}) {
  const { t } = useI18n();
  const [speechFailed, setSpeechFailed] = useState(false);
  const { entry, context, contexts, revealed, canJump } = face;
  const titleId = exit ? undefined : 'review-word';
  const where = [entry.documentName, entry.pageNumber && t('vocab.pageShort', { page: entry.pageNumber })].filter(Boolean).join(' · ');
  const away = Boolean(exit) || loading || undefined;
  return <section className="review-card" data-exit={exit} data-enter={exit ? undefined : enter} aria-labelledby={titleId}
    aria-hidden={away} aria-busy={loading || undefined} inert={away}>
    {context ? <ClozeCard entry={entry} context={context} contexts={contexts} revealed={revealed} titleId={titleId}
      hint={face.hint} typing={face.typing} input={input} answer={answer} check={check} next={next}
      jump={canJump ? jump : undefined} /> : <>
      <div className="review-word-row">
        <h3 id={titleId} className="review-word" lang="en">{entry.word}</h3>
        {entry.phonetic && <span className="review-phonetic">{entry.phonetic}</span>}
        <IconButton label={t('vocab.pronounce', { word: entry.word })} onClick={() => {
          setSpeechFailed(false);
          void pronounce(entry.lemma ?? entry.word, entry.audioUrl).catch(() => setSpeechFailed(true));
        }}><Volume2 /></IconButton>
        {face.isNew && <span className="review-tag">{t('review.new')}</span>}
      </div>
      {speechFailed && <p className="review-note" role="status">{t('translate.speechUnavailable')}</p>}
      <div className="review-answer-space" data-revealed={revealed || undefined}>
        <div className="review-cover" aria-hidden={revealed || undefined}>
          <p className="review-prompt">{t('review.prompt')}</p>
        </div>
        <div className="review-answer" role="region" aria-label={t('review.answer')} ref={answer} tabIndex={-1}
          aria-hidden={!revealed || undefined} inert={!revealed || undefined}>
          {entry.summaryZh && <p className="review-meaning" dir="auto">{entry.summaryZh}</p>}
          {entry.contextualNote && <p className="review-note" dir="auto">{entry.contextualNote}</p>}
          {entry.contextSentence && <blockquote className="review-sentence" dir="auto">
            <MarkedSentence sentence={entry.contextSentence} word={entry.word} />
          </blockquote>}
          {entry.pageNumber && (canJump
            ? <button type="button" className="study-jump review-source" onClick={jump}>{where}<ArrowUpRight /></button>
            : <p className="review-source">{where}</p>)}
        </div>
      </div>
    </>}
  </section>;
}

interface Step {
  queue: string[];
  revealed: boolean;
  contextId?: string;
  suggestion?: 1 | 2 | 3;
}

export default function ReviewDeck({ onClose }: { onClose: () => void }) {
  const options = getReviewDeckOptions();
  return options.mode === 'preview' ? <PreviewDeck {...options} onClose={onClose} /> : <ScheduledDeck onClose={onClose} />;
}

function ScheduledDeck({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);
  const { locale, t } = useI18n();
  const { entries } = useVocabStore();
  const vocab = useVocabActions();
  const { goToPage, openRecent } = useReaderActions();
  const { openedId, recents, cachedRecentIds, typing, tabs } = useReaderSelector(({ state, recents, cachedRecentIds }) => ({
    typing: !!state.preferences.vocabulary?.clozeTyping, tabs: state.tabs,
    openedId: state.deskOpen ? undefined : state.opened?.docMeta.id, recents, cachedRecentIds,
  }), shallowEqual);
  const byId = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  // The session is chosen once, when the deck opens; grading changes entries but never the set of cards.
  const [session] = useState(() => sessionQueue(entries, Date.now()).map(({ id }) => id));
  const [step, setStep] = useState<Step>({ queue: session, revealed: false });
  const [history, setHistory] = useState<{ step: Step; entry: VocabEntry; exit: CardExit }[]>([]);
  const [reviewed, setReviewed] = useState(0);
  const [leaving, setLeaving] = useState<(Face & { exit: CardExit })[]>([]);
  const [enter, setEnter] = useState<CardEnter>();
  const reduced = useReducedMotion();

  const queue = step.queue.filter((id) => byId.has(id));
  const current = queue.length ? byId.get(queue[0]) : undefined;
  const remaining = new Set(queue).size;
  const total = session.length;
  const position = Math.min(total, total - remaining + 1);
  const now = Date.now();
  const card = current && readReview(current.review);
  const waits = current && card ? previewIntervals(card, now, current.id) : undefined;
  const hint = useOnceHint('cloze');
  const [rotation, setRotation] = useState<Record<string, string>>();
  useLayoutEffect(() => {
    let live = true;
    void clozeRotationStorage.get().catch(() => ({})).then(map => { if (live) setRotation(map); });
    return () => { live = false; };
  }, []);
  const face = current && chooseFace(current, rotation ?? {});
  const contexts = current && face?.face === 'cloze' ? eligibleContexts(current) : [];
  const context = face?.face === 'cloze' ? (contexts.find(c => c.id === step.contextId) ?? face.context) : undefined;
  const location = context ?? current;
  const docId = location?.documentId;
  const source = docId && location.pageNumber ? (docId === openedId ? 'open'
    : tabs.find(tab => tab.documentId === docId && tab.runtime)?.docMeta
      ?? (cachedRecentIds.has(docId) ? recents.find(({ id }) => id === docId) : undefined)) : undefined;
  const loading = !!context && !rotation;
  const shown: Face | undefined = current && card && { key: `${current.id}:${reviewed}`, order: reviewed, entry: current,
    isNew: card.state === 'new', context, contexts, revealed: step.revealed, hint: hint.show, typing, canJump: Boolean(source) };

  const stack = useRef<HTMLDivElement>(null);
  // The stack keeps the tallest height so far, so a shorter card doesn't pull the grade buttons up.
  useLayoutEffect(() => {
    if (stack.current) stack.current.style.minHeight = `${stack.current.offsetHeight}px`;
  }, [shown?.key, step.contextId, loading]);
  useEffect(() => {
    const reset = () => { if (stack.current) stack.current.style.minHeight = ''; };
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);
  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  function leave(exit: CardExit) {
    if (shown && !reduced) setLeaving((cards) => leaveStack(cards, { ...shown, exit }));
  }

  function nextContext() {
    if (!context || step.revealed || contexts.length < 2) return;
    const next = contexts[(contexts.findIndex(item => item.id === context.id) + 1) % contexts.length];
    setStep({ ...step, contextId: next.id });
  }

  const input = useRef<HTMLInputElement>(null);
  const showAnswer = useRef<HTMLButtonElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const [completedHeight, setCompletedHeight] = useState<number>();
  // A hidden control loses focus. Move it to what just appeared (the answer is read next by assistive technology),
  // which also keeps the grade shortcuts inside the dialog.
  useLayoutEffect(() => {
    if (!current || loading) return;
    (step.revealed ? answer.current : input.current ?? showAnswer.current)?.focus({ preventScroll: true });
  }, [current?.id, step.revealed, loading, reviewed, step.contextId]);

  function reveal() {
    setStep({ ...step, revealed: true, contextId: context?.id,
      suggestion: context ? suggestedGrade(surface(context), input.current?.value ?? '') : undefined });
  }

  function grade(value: ReviewGrade) {
    if (!current || !card || !step.revealed) return;
    if (context && rotation) {
      hint.spend();
      const updated = { ...rotation, [current.id]: context.id };
      setRotation(updated);
      void clozeRotationStorage.put(updated).catch(() => undefined);
    }
    const next = schedule(card, value, Date.now(), current.id);
    const exit = value === 1 ? 'again' : 'done';
    leave(exit);
    setEnter('pile');
    setHistory((past) => [...past.slice(-19), { step, entry: current, exit }]);
    setReviewed((count) => count + 1);
    const [, ...rest] = queue;
    // A word still in its learning steps comes back later in this session.
    const upcoming = next.due - Date.now() <= LEARNING_WINDOW ? [...rest, current.id] : rest;
    if (!upcoming.length) setCompletedHeight(dialog.current?.offsetHeight);
    setStep({ queue: upcoming, revealed: false });
    void vocab.setReview(current, next);
  }

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    leave('under');
    setEnter(last.exit === 'again' ? 'undo-again' : 'undo');
    setHistory((past) => past.slice(0, -1));
    setReviewed((count) => Math.max(0, count - 1));
    setStep({ ...last.step, revealed: true });
    const saved = byId.get(last.entry.id);
    if (saved) void vocab.setReview(saved, last.entry.review);
  }

  async function jump() {
    if (!current || !location?.pageNumber || !source) return;
    const rect = location.rects?.[0];
    onClose();
    const page = location.pageNumber;
    if (source !== 'open' && !await openRecent(source, { page, rect })) return;
    if (context) goToPage(page, rect, true);
    else if (source === 'open') goToPage(page, rect);
    vocab.focus(current.id);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (loading || event.repeat) return;
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && history.length) {
        event.preventDefault();
        undo();
      }
      return;
    }
    if (!current || event.target instanceof HTMLInputElement) return;
    if (context && event.key.toLowerCase() === 'j') {
      event.preventDefault();
      void jump();
    } else if (context && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      nextContext();
    } else if (!step.revealed && (event.key === ' ' || event.key === 'Enter')) {
      if (event.target instanceof HTMLButtonElement && event.target !== showAnswer.current) return;
      event.preventDefault();
      reveal();
    } else if (step.revealed && /^[1-4]$/.test(event.key)) {
      event.preventDefault();
      grade(Number(event.key) as ReviewGrade);
    } else if (step.revealed && (event.key === ' ' || event.key === 'Enter') && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      grade(3);
    }
  }

  const soonest = !current ? nextDue(entries, Date.now()) : undefined;
  return <dialog ref={dialog} style={!current ? { height: completedHeight } : undefined} className="review-dialog scroll-area" aria-labelledby="review-title"
    onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={onKeyDown}>
    <div className="review-progress" aria-hidden="true">
      <span style={{ transform: `scaleX(${total ? (total - remaining) / total : 1})` }} />
    </div>
    <header className="review-head">
      <h2 id="review-title">{t('review.title')}</h2>
      {context && <span className="cloze-icon" role="img" aria-label={t('review.cloze')}>
        <Cloze size={16} aria-hidden="true" />
      </span>}
      {current && <span className="review-count" aria-live="polite">{t('review.position', { position, total })}</span>}
      <IconButton label={t('review.undo')} disabled={!history.length} aria-keyshortcuts="Control+Z Meta+Z"
        onClick={undo}><Undo2 /></IconButton>
      <IconButton className="review-close" label={t('prefs.close')} onClick={onClose}><X /></IconButton>
    </header>

    <span className="visually-hidden" role="status">{step.suggestion && t(
      step.suggestion === 3 ? 'review.verdictRight' : step.suggestion === 2 ? 'review.verdictClose' : 'review.verdictMissed',
      { grade: t(grades[step.suggestion - 1].key) })}</span>
    {shown ? <>
      <div className="review-stack" ref={stack}>
        {!loading && queue.length >= 3 && <i data-depth="2" />}
        {!loading && queue.length >= 2 && <i data-depth="1" />}
        {layCards(leaving, shown).map((face) => face === shown
          ? <ReviewCard key={face.key} face={face} enter={enter} loading={loading} input={input} answer={answer}
            check={reveal} next={nextContext} jump={() => void jump()} />
          : <ReviewCard key={face.key} face={face} exit={(face as typeof leaving[number]).exit}
            check={reveal} next={nextContext} jump={() => void jump()} />)}
      </div>
      <footer className="review-actions" inert={loading || undefined} data-revealed={step.revealed || undefined}>
        {waits && <div className="review-grades" role="group" aria-label={t('review.gradeGroup')}
          aria-hidden={!step.revealed || undefined} inert={!step.revealed || undefined}>
          {grades.map(({ grade: value, key }) => <button key={value} type="button" className={step.suggestion === value ? 'review-grade cloze-verdict' : 'review-grade'}
            data-grade={value} aria-keyshortcuts={String(value)} onClick={() => grade(value)}>
            <span>{t(key)}</span>
            <small key={formatWait(waits[value], locale)} className="review-interval">{formatWait(waits[value], locale)}</small>
          </button>)}
        </div>}
        <button type="button" className="button primary review-show" ref={showAnswer} onClick={reveal}
          aria-hidden={step.revealed || undefined} inert={step.revealed || undefined} aria-keyshortcuts="Space Enter">
          {t('review.show')}<kbd>{t('review.spaceKey')}</kbd>
        </button>
      </footer>
    </> : <section className="review-done" aria-live="polite">
      {total > 0 ? <Ornament svg={finished} name="finished" />
        : soonest !== undefined ? <Ornament svg={spotHourglass} name="spot-hourglass" still />
        : <Ornament svg={spotVocabulary} name="spot-vocabulary" still />}
      <h3>{total ? t('review.doneTitle') : t('review.emptyTitle')}</h3>
      <p>{total ? (reviewed === 1 ? t('review.doneBodyOne') : t('review.doneBody', { count: reviewed })) : t('review.emptyBody')}</p>
      {soonest !== undefined && <p className="review-note">{t('review.nextDue', { wait: formatWait(soonest - Date.now(), locale) })}</p>}
      <button type="button" className="button primary" autoFocus onClick={onClose}>{t('onboarding.done')}</button>
    </section>}
  </dialog>;
}
