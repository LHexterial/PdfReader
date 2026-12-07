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

export const GlossLayer = memo(function GlossLayer({ documentId, pageNumber, rotation, fading = false }: {
  documentId: string; pageNumber: number; rotation: number;
  /** Fade each saved word's gloss as it is seen without being looked up again. */
  fading?: boolean;
}) {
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
  const placed = useMemo(() => visible ? entries.flatMap((entry) => {
    const rect = entry.rects?.[0];
    return rect ? [{ entry, rect: denormalizeRect(rect, rotation) }] : [];
  }) : [], [entries, visible, rotation]);
  const opacities = useMemo(() => new Map(placed.map(({ entry }) => [
    entry.id, tracking ? glossOpacity(exposure[entry.normalized]) : 1,
  ])), [placed, tracking, exposure]);
  const hidden = placed.filter(({ entry }) => opacities.get(entry.id) === 0);
  const hiddenKey = hidden.map(({ entry }) => entry.id).join('|');

  // An exposure is a chip fully on screen for 1.5s while the tab is visible; the store counts it once a day.
  useEffect(() => {
    const node = layer.current;
    if (!tracking || !node || typeof IntersectionObserver !== 'function') return;
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const stop = (element: Element) => {
      clearTimeout(timers.get(element));
      timers.delete(element);
    };
    const observer = new IntersectionObserver((records) => {
      for (const record of records) {
        const word = (record.target as HTMLElement).dataset.glossWord;
        if (word && record.isIntersecting && record.intersectionRatio >= 0.99 && document.visibilityState === 'visible') {
          if (!timers.has(record.target)) {
            timers.set(record.target, setTimeout(() => {
              timers.delete(record.target);
              noteGlossSeen(word);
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
  }, [tracking, placed, hiddenKey]);

  // Hidden glosses peek through at 0.6 while the mouse rests on the word, or after a long press on touch.
  useEffect(() => {
    const page = layer.current?.parentElement;
    if (!tracking || !hiddenKey || !page) {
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

  if (!visible) return null;
  return <div className="gloss-layer" ref={layer}>
    {placed.map(({ entry, rect }) => {
      const label = showInlineGloss && glossLabel(entry.summaryZh);
      const opacity = opacities.get(entry.id) ?? 1;
      const shown = opacity === 0 && peek === entry.id ? GLOSS_PEEK_OPACITY : opacity;
      return <div key={entry.id} className="gloss-anchor" style={rectStyle(rect)}>
        {label && <span className="gloss-chip" aria-label={entry.summaryZh} dir="auto"
          data-gloss-word={tracking && opacity > 0 ? entry.normalized : undefined}
          data-gloss-hidden={opacity === 0 || undefined} aria-hidden={shown === 0 || undefined}
          style={tracking ? { '--gloss-opacity': shown } as CSSProperties : undefined}>{label}</span>}
        {entry.id === focusedEntryId && <div className="overlay-pulse" key={focusSequence} aria-hidden="true" />}
      </div>;
    })}
  </div>;
});
