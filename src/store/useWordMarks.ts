import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { readerIdle } from '../core/pdf/paragraphCache';
import { computeWordMarks } from '../core/vocab/wordMarks';
import type { LocatedMark, wordGeometry } from '../components/viewer/wordGeometry';
import type { VocabEntry } from '../types';
import { getWordMarkInputs, subscribeWordMarkInputs } from './wordMarkSources';
import { useVocabActions } from './useVocabStore';

export interface MarkPage {
  doc?: PDFDocumentProxy;
  docInstance?: number;
  windowId?: string;
  documentId: string;
  pageNumber: number;
  rotation: number;
  isVisible?: boolean;
}

interface Result { marks: LocatedMark[]; termsOn: boolean }
const empty: Result = { marks: [], termsOn: false };
const geometry = new WeakMap<Element, ReturnType<typeof wordGeometry>>();
const indexes = new WeakMap<VocabEntry[], Map<string, VocabEntry>>();

function indexEntries(entries: VocabEntry[]) {
  let saved = indexes.get(entries);
  if (!saved) {
    saved = new Map();
    for (const entry of entries) if (entry.lemma) saved.set(entry.lemma, entry);
    for (const entry of entries) saved.set(entry.normalized, entry);
    indexes.set(entries, saved);
  }
  return saved;
}

function sameMarks(a: LocatedMark[], b: LocatedMark[]) {
  return a.length === b.length && a.every((m, i) => {
    const old = b[i];
    return old.key === m.key && old.kind === m.kind && old.entry === m.entry && old.hidden === m.hidden
      && old.label === m.label && old.span === m.span && old.rects[0] === m.rects[0];
  });
}

export function useWordMarks({ windowId, doc, docInstance, pageNumber, rotation, documentId, isVisible = true }: MarkPage,
  layer: RefObject<HTMLDivElement | null>, enabled: boolean, entries: VocabEntry[], describe: boolean): Result {
  const vocab = useVocabActions();
  // Saved spots and focus pulses must be available before the text layer.
  const knownSpots = useSyncExternalStore(subscribeWordMarkInputs, () => {
    const { known } = getWordMarkInputs(documentId);
    return entries.map(entry => Number(known.has(entry.lemma ?? entry.normalized))).join('');
  });
  const spots = useMemo(() => {
    const known = new Set(entries.filter((_, i) => knownSpots[i] === '1').map(e => e.lemma ?? e.normalized));
    return computeWordMarks({ pageNumber, paragraphs: [] }, {
      documentId, saved: new Map(), spots: entries, terms: [], known,
    }).map(mark => ({ ...mark, rects: [mark.entry!.rects![0]] }));
  }, [entries, knownSpots, documentId, pageNumber]);
  const localInputs = useRef({ entries, describe, refresh: () => {} });
  useEffect(() => {
    localInputs.current.entries = entries;
    localInputs.current.describe = describe;
    localInputs.current.refresh();
  }, [entries, describe]);
  const [result, setResult] = useState(empty);
  useEffect(() => {
    setResult(empty);
    const page = layer.current?.parentElement;
    if (!enabled || !isVisible || !doc || docInstance === undefined || !page) return;
    const controller = new AbortController();
    const { signal } = controller;
    let dispose: (() => void) | undefined;
    const start = async () => {
      await readerIdle(signal);
      if (signal.aborted) return;
      const [{ loadPageText }, { wordGeometry }] = await Promise.all([
        import('../core/pdf/pageText'), import('../components/viewer/wordGeometry'),
      ]);
      if (signal.aborted) return;
      const model = await loadPageText(doc, docInstance, pageNumber, signal);
      if (signal.aborted) return;
      for (const number of [pageNumber - 1, pageNumber + 1]) {
        if (number > 0 && number <= doc.numPages) void loadPageText(doc, docInstance, number, signal).catch(() => {});
      }
      let marker: Element | null = null;
      let scheduled = false;
      let previous = empty;
      const refresh = async () => {
        if (scheduled || signal.aborted) return;
        scheduled = true;
        await readerIdle(signal);
        scheduled = false;
        if (signal.aborted) return;
        marker = page.querySelector('.textLayer .end-of-content');
        if (!marker) {
          if (previous !== empty) setResult(previous = empty);
          return;
        }
        const all = vocab.getSnapshot().entries;
        const inputs = getWordMarkInputs(documentId);
        // The page-scoped selection already identified every original spot.
        // Avoid walking the entire vocabulary for each cached page.
        const { entries: spots, describe } = localInputs.current;
        const candidates = computeWordMarks(model, { ...inputs, saved: indexEntries(all), spots, documentId });
        const termsOn = Boolean(inputs.terms.length);
        let marks: LocatedMark[] = [];
        const requested = candidates.filter(m => !m.spot || describe);
        if (requested.length) {
          let locate = geometry.get(marker);
          if (!locate) {
            const spans = marker.closest('.textLayer')!.querySelectorAll<HTMLElement>('span:not(.markedContent)');
            locate = wordGeometry(model, page, [...spans], rotation);
            geometry.set(marker, locate);
          }
          marks = locate(requested, documentId);
        }
        if (previous.termsOn !== termsOn || !sameMarks(previous.marks, marks)) setResult(previous = { marks, termsOn });
      };
      localInputs.current.refresh = refresh;
      const observer = new MutationObserver(() => {
        if (marker !== page.querySelector('.textLayer .end-of-content')) void refresh();
      });
      observer.observe(page, { childList: true, subtree: true });
      const unsubscribe = subscribeWordMarkInputs(refresh);
      const unwatch = vocab.subscribe(refresh);
      dispose = () => {
        localInputs.current.refresh = () => {};
        observer.disconnect();
        unsubscribe();
        unwatch();
      };
      await refresh();
    };
    void start().catch(() => { /* A malformed page still shows saved spots. */ });
    return () => { controller.abort(); dispose?.(); };
  }, [windowId, doc, docInstance, documentId, pageNumber, rotation, enabled, isVisible, layer, vocab]);
  return useMemo(() => {
    const { marks, termsOn } = enabled && isVisible ? result : empty;
    const local = spots.map(spot => marks.find(m => m.spot && m.entry === spot.entry) ?? spot);
    return { marks: [...local, ...marks.filter(m => !m.spot && !entries.some(e => e.id === m.entry?.id))].slice(0, 60), termsOn };
  }, [enabled, isVisible, result, spots, entries]);
}
