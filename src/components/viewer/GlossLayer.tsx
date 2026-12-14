import { useI18n } from '../../i18n';
import { useOptionalReaderSelector } from '../../store/useReaderStore';
import { useWordMarks } from '../../store/useWordMarks';
import type { MarkPage } from '../../store/useWordMarks';
import { emitSavedGlossSeen, getTermPeekHandler, subscribeKnownAnnouncements } from '../../store/wordMarkSources';
import { PEEK_HOVER_DELAY_MS } from '../../store/usePeekStore';
import { useReducedMotion } from '../../utils/motion';
import type { LocatedMark } from './wordGeometry';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { GLOSS_EXPOSURE_DWELL_MS, GLOSS_PEEK_OPACITY, glossOpacity } from '../../core/vocab/glossExposure';
import { noteGlossSeen, useGlossExposure } from '../../store/glossExposure';
import { useVocabActions } from '../../store/useVocabStore';
import type { NormalizedRect, VocabEntry } from '../../types';
import { rectStyle } from './overlayPosition';

export const LONG_PRESS_MS = 450;
export const PEEK_LINGER_MS = 1200;
/** A finger that moves further than this before the long press completes is scrolling, not pressing. */
export const LONG_PRESS_SLOP_PX = 8;

function glossLabel(text: string) {
  const characters = Array.from(text.trim().split(/\r?\n/, 1)[0]);
  return characters.length > 10 ? characters.slice(0, 10).join('') + '…' : characters.join('');
}

function contains(rect: NormalizedRect, x: number, y: number, slack = 0.004) {
  return x >= rect.x - slack && x <= rect.x + rect.width + slack && y >= rect.y - slack && y <= rect.y + rect.height + slack;
}

export const GlossLayer = memo(function GlossLayer(props: MarkPage & { fading?: boolean }) {
  const { documentId, pageNumber, rotation, fading = false } = props;
  const { t } = useI18n();
  const describe = useOptionalReaderSelector(reader => reader?.state.preferences.vocabulary?.describeGlosses);
  const vocab = useVocabActions();
  const getPageSnapshot = useMemo(() => {
    let previousEntries: VocabEntry[] | undefined;
    let selection: {
      entries: VocabEntry[];
      showInlineGloss: boolean;
      focusedEntryId?: string;
      focusSequence?: number;
    } | undefined;
    return () => {
      const snapshot = vocab.getSnapshot();
      let entries = selection?.entries ?? [];
      if (snapshot.entries !== previousEntries) {
        previousEntries = snapshot.entries;
        const pageEntries = snapshot.entries.filter((entry) => entry.documentId === documentId && entry.pageNumber === pageNumber);
        if (pageEntries.length !== entries.length || pageEntries.some((entry, index) => entry !== entries[index])) {
          entries = pageEntries;
        }
      }
      const focusedEntryId = snapshot.focusedEntryId && entries.some((entry) => entry.id === snapshot.focusedEntryId)
        ? snapshot.focusedEntryId : undefined;
      const focusSequence = focusedEntryId ? snapshot.focusSequence : undefined;
      if (!selection || selection.entries !== entries || selection.showInlineGloss !== snapshot.showInlineGloss
        || selection.focusedEntryId !== focusedEntryId || selection.focusSequence !== focusSequence) {
        selection = { entries, showInlineGloss: snapshot.showInlineGloss, focusedEntryId, focusSequence };
      }
      return selection;
    };
  }, [vocab, documentId, pageNumber]);
  const { entries, showInlineGloss, focusedEntryId, focusSequence } = useSyncExternalStore(vocab.subscribe, getPageSnapshot, getPageSnapshot);
  const visible = showInlineGloss || Boolean(focusedEntryId);
  const tracking = fading && showInlineGloss;
  const exposure = useGlossExposure(tracking);
  const layer = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<string>();
  const { marks, termsOn } = useWordMarks(props, layer, showInlineGloss, entries, Boolean(describe));
  const placed = useMemo(() => visible ? marks.flatMap(({ entry, rects, hidden, seen }) =>
    entry ? [{ entry, rect: denormalizeRect(rects[0], rotation), hidden, seen }] : []) : [], [marks, visible, rotation]);
  const opacities = useMemo(() => new Map(placed.map(({ entry, hidden }) => [
    entry.id, hidden ? 0 : tracking ? glossOpacity(exposure[entry.normalized]) : 1,
  ])), [placed, tracking, exposure]);
  const hidden = placed.filter(({ entry }) => opacities.get(entry.id) === 0);
  const hiddenKey = hidden.map(({ entry }) => entry.id).join('|');

  // An exposure is a chip fully on screen for 1.5s while the tab is visible; the store counts it once a day.
  useEffect(() => {
    const node = layer.current;
    if (!showInlineGloss || !node || typeof IntersectionObserver !== 'function') return;
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const stop = (element: Element) => {
      clearTimeout(timers.get(element));
      timers.delete(element);
    };
    const observer = new IntersectionObserver((records) => {
      for (const record of records) {
        const word = (record.target as HTMLElement).dataset.glossWord;
        if (word && record.isIntersecting && record.intersectionRatio >= 1 && document.visibilityState === 'visible') {
          if (!timers.has(record.target)) {
            timers.set(record.target, setTimeout(() => {
              timers.delete(record.target);
              if (document.visibilityState !== 'visible') return;
              if (tracking) noteGlossSeen(word);
              const seen = placed.find(item => item.entry.normalized === word)?.seen;
              if (seen) emitSavedGlossSeen(seen);
            }, GLOSS_EXPOSURE_DWELL_MS));
          }
        } else stop(record.target);
      }
    }, { threshold: [0, 0.99, 1] });
    const observeAll = () => {
      for (const chip of node.querySelectorAll('.gloss-chip[data-gloss-word]')) observer.observe(chip);
    };
    const onVisibility = () => {
      for (const element of [...timers.keys()]) stop(element);
      // Re-observing delivers fresh records, so visible chips start a new dwell when the tab returns.
      observer.disconnect();
      if (document.visibilityState === 'visible') observeAll();
    };
    observeAll();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [tracking, placed, hiddenKey, showInlineGloss]);

  // Hidden glosses peek through at 0.6 while the mouse rests on the word, or after a long press on touch.
  useEffect(() => {
    const page = layer.current?.parentElement;
    if (!hiddenKey || !page) {
      setPeek(undefined);
      return;
    }
    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let lingerTimer: ReturnType<typeof setTimeout> | undefined;
    let pressStart: { x: number; y: number } | undefined;
    const hitTest = (clientX: number, clientY: number) => {
      const box = page.getBoundingClientRect();
      if (!box.width || !box.height) return undefined;
      const x = (clientX - box.left) / box.width;
      const y = (clientY - box.top) / box.height;
      return hidden.find(({ rect }) => contains(rect, x, y))?.entry.id;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        setPeek(hitTest(event.clientX, event.clientY));
      } else if (pressStart && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > LONG_PRESS_SLOP_PX) {
        // The finger is scrolling the page: this is not a long press.
        clearTimeout(pressTimer);
        pressStart = undefined;
      }
    };
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      clearTimeout(pressTimer);
      clearTimeout(lingerTimer);
      const { clientX, clientY } = event;
      pressStart = { x: clientX, y: clientY };
      pressTimer = setTimeout(() => {
        pressStart = undefined;
        setPeek(hitTest(clientX, clientY));
      }, LONG_PRESS_MS);
    };
    const onUp = (event: PointerEvent) => {
      // A mouse click on a hovered word keeps its peek; only touch and pen peeks linger and fade.
      if (event.pointerType === 'mouse') return;
      clearTimeout(pressTimer);
      pressStart = undefined;
      lingerTimer = setTimeout(() => setPeek(undefined), PEEK_LINGER_MS);
    };
    const onLeave = () => setPeek(undefined);
    page.addEventListener('pointermove', onMove, { passive: true });
    page.addEventListener('pointerdown', onDown, { passive: true });
    page.addEventListener('pointerup', onUp, { passive: true });
    page.addEventListener('pointercancel', onUp, { passive: true });
    page.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      clearTimeout(pressTimer);
      clearTimeout(lingerTimer);
      page.removeEventListener('pointermove', onMove);
      page.removeEventListener('pointerdown', onDown);
      page.removeEventListener('pointerup', onUp);
      page.removeEventListener('pointercancel', onUp);
      page.removeEventListener('pointerleave', onLeave);
    };
    // `hidden` is derived from hiddenKey and placed.
  }, [tracking, hiddenKey, placed]);

  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState(new Map<string, { mark?: LocatedMark; tick?: NormalizedRect }>());
  useEffect(() => {
    if (!showInlineGloss) {
      setLeaving(old => old.size ? new Map() : old);
      return;
    }
    // A completed exit suppresses a stale suggestion until the known source
    // catches up. Once gone, marking the word unknown can suggest it again.
    setLeaving(old => {
      if (!old.size) return old;
      const next = new Map(old);
      for (const [key, exit] of old) {
        if (reduced) next.set(key, {});
        if ((reduced || (!exit.mark && !exit.tick)) && !marks.some(m => m.kind === 'suggested' && m.key === key)) next.delete(key);
      }
      return next;
    });
    return subscribeKnownAnnouncements(event => {
      const mark = marks.find(m => m.kind === 'suggested' && m.key === event.lemma);
      const tick = event.documentId === documentId && event.pageNumber === pageNumber ? event.rects?.[0] : undefined;
      if (mark || tick) setLeaving(old => new Map(old).set(event.lemma, reduced ? {} : { mark, tick }));
    });
  }, [marks, documentId, pageNumber, showInlineGloss, reduced]);
  useEffect(() => {
    const node = layer.current;
    if (!node || !leaving.size) return;
    const finish = (event: AnimationEvent) => {
      const key = (event.target as HTMLElement).dataset.exitLemma;
      if (!key || (event.animationName && event.animationName !== 'p22-fade-out')) return;
      setLeaving(old => {
        const next = new Map(old);
        if (marks.some(m => m.kind === 'suggested' && m.key === key)) next.set(key, {});
        else next.delete(key);
        return next;
      });
    };
    node.addEventListener('animationend', finish);
    return () => node.removeEventListener('animationend', finish);
  }, [leaving, marks]);
  useEffect(() => {
    if (!describe) return;
    const descriptions = new Map<HTMLElement, string[]>();
    for (const { span, label, kind, key } of marks) {
      if (!span || !label || (kind === 'suggested' && leaving.has(key))) continue;
      const list = descriptions.get(span) ?? [];
      list.push(t(kind === 'saved' ? 'gloss.describeSaved' : 'gloss.describeSuggested', { meaning: label }));
      descriptions.set(span, list);
    }
    for (const [span, list] of descriptions) span.setAttribute('aria-description', list.join(', '));
    return () => { for (const span of descriptions.keys()) span.removeAttribute('aria-description'); };
  }, [describe, marks, t, leaving]);

  if (!visible) return null;
  const suggestions = marks.filter(m => m.kind === 'suggested' && !leaving.has(m.key));
  const ticks = [];
  if (!reduced && showInlineGloss) for (const [key, { mark, tick }] of leaving) {
    if (mark) suggestions.push(mark);
    if (tick) {
      const r = denormalizeRect(tick, rotation);
      ticks.push(<svg key={key} className="known-tick" aria-hidden="true" viewBox="0 0 16 12"
        style={{ left: `calc(${(r.x + r.width) * 100}% + 2px)`, top: `calc(${(r.y + r.height / 2) * 100}% - 6px)` }}
        fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
        data-exit-lemma={key}>
        <path pathLength="1" d="M2.5 6.75c1.2.9 2.2 2 3 3.25 1.9-3.3 4.4-6 8-8.25"/>
      </svg>);
    }
  }
  return <div className="gloss-layer" ref={layer} data-terms={termsOn ? 'on' : undefined}>
    {placed.map(({ entry, rect, seen, hidden }) => {
      const label = showInlineGloss && glossLabel(entry.summaryZh);
      const opacity = opacities.get(entry.id) ?? 1;
      const shown = opacity === 0 && peek === entry.id ? GLOSS_PEEK_OPACITY : opacity;
      return <div key={entry.id} className="gloss-anchor" style={rectStyle(rect)}>
        {label && <span className="gloss-chip" aria-label={entry.summaryZh} dir="auto"
          data-gloss-word={(tracking || seen) && opacity > 0 ? entry.normalized : undefined}
          data-gloss-hidden={opacity === 0 || undefined} aria-hidden={shown === 0 || undefined}
          style={tracking || hidden ? { '--gloss-opacity': shown } as CSSProperties : undefined}>{label}</span>}
        {entry.id === focusedEntryId && <div className="overlay-pulse" key={focusSequence} aria-hidden="true" />}
      </div>;
    })}
    {suggestions.map(({ key, label, rects }) => {
      const state = leaving.has(key) ? 'known' : 'entering';
      return <div key={'suggest:' + key} aria-hidden="true">
        {rects.map((rect, i) => <div key={i} className="word-mark" data-kind="suggest" data-state={state}
          aria-hidden="true" style={rectStyle(denormalizeRect(rect, rotation))}
          data-exit-lemma={state === 'known' ? key : undefined}>
          {!i && <span className="gloss-chip gloss-suggest" data-exit-lemma={state === 'known' ? key : undefined} aria-hidden="true" data-state={state} dir="auto">{label}</span>}
        </div>)}
      </div>;
    })}
    {termsOn && marks.flatMap(m => m.kind === 'term' ? m.rects.map((rect, i) =>
      <Term key={m.key + ':' + i} id={m.key} documentId={documentId} rect={denormalizeRect(rect, rotation)} />) : [])}
    {ticks}
  </div>;
});

function Term({ id, documentId, rect }: { id: string; documentId: string; rect: NormalizedRect }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function leave() {
    if (timer.current !== undefined) getTermPeekHandler()?.close();
    clearTimeout(timer.current);
    timer.current = undefined;
  }
  useEffect(() => leave, []);
  return <div className="term-mark" data-term-id={id} aria-hidden="true" data-state="entering" style={rectStyle(rect)}
    onPointerEnter={({ currentTarget }) => {
      timer.current = setTimeout(() => getTermPeekHandler()?.open(id, documentId, currentTarget.getBoundingClientRect(), 'pointer'), PEEK_HOVER_DELAY_MS);
    }} onPointerLeave={leave} />;
}
