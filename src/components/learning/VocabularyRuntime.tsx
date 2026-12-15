import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { isStale, scanReadingLevel } from '../../core/vocab/readingLevel';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { createTierSource, loadTierMeanings, loadWordTiers } from '../../core/vocab/wordTiers';
import { useHistoryActions } from '../../store/useHistoryStore';
import { attachKnownHistory, knownVersion, loadKnownWords, setKnownVocabulary, useKnownWords } from '../../store/useKnownWords';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabStore } from '../../store/useVocabStore';
import { getWordMarkInputs, setTierSource } from '../../store/wordMarkSources';
import type { PdfDocumentMeta, ReadingLevel, TierLevel, VocabularyPreferences } from '../../types';

export const READING_LEVEL_DELAY_MS = 10_000;
export const SUGGEST_NEEDS_G_KEY = 'lexipdf:hint:suggest-needs-g';

interface RuntimeContext {
  opened: { pdfDoc: PDFDocumentProxy; instance: number; docMeta: PdfDocumentMeta } | null;
  tier: TierLevel;
  comfortableFrom: number;
  easyFrom: number;
  showReadingLevel: boolean;
  known: ReadonlySet<string>;
  patchDocumentMeta: (documentId: string, patch: { level?: ReadingLevel | null }) => void;
}

let runtimeContext: RuntimeContext | null = null;
const inFlight = new Map<string, { promise: Promise<ReadingLevel | undefined>; controller: AbortController }>();
const computingListeners = new Set<() => void>();
let computingVersion = 0;

function emitComputing() {
  computingVersion++;
  for (const listener of computingListeners) listener();
}

export function subscribeReadingLevelComputing(listener: () => void) {
  computingListeners.add(listener);
  return () => { computingListeners.delete(listener); };
}

export function isReadingLevelComputing(documentId?: string): boolean {
  return Boolean(documentId && inFlight.has(documentId));
}

export function useReadingLevelComputing(documentId?: string): boolean {
  useSyncExternalStore(subscribeReadingLevelComputing, () => computingVersion, () => computingVersion);
  return isReadingLevelComputing(documentId);
}

function noteSuggestNeedsGHintShown(): boolean {
  try {
    if (window.localStorage.getItem(SUGGEST_NEEDS_G_KEY) === 'done') return false;
    window.localStorage.setItem(SUGGEST_NEEDS_G_KEY, 'done');
    return true;
  } catch {
    return false;
  }
}

async function runLevelScan(ctx: RuntimeContext, documentId: string): Promise<ReadingLevel | undefined> {
  const existing = inFlight.get(documentId);
  if (existing) return existing.promise;
  if (!ctx.opened || ctx.opened.docMeta.id !== documentId) return undefined;

  const { pdfDoc, instance } = ctx.opened;
  const controller = new AbortController();
  const promise = (async (): Promise<ReadingLevel | undefined> => {
    try {
      const [tiers, { createPageTextSource }] = await Promise.all([
        loadWordTiers(),
        import('../../core/pdf/pageText'),
      ]);
      if (controller.signal.aborted) return undefined;
      const source = createPageTextSource(pdfDoc, instance);
      const current = runtimeContext?.opened?.docMeta.id === documentId ? runtimeContext : ctx;
      const level = await scanReadingLevel(source, {
        known: current.known,
        tiers,
        tier: current.tier,
        comfortableFrom: current.comfortableFrom,
        easyFrom: current.easyFrom,
      }, controller.signal);
      if (controller.signal.aborted) return undefined;
      ctx.patchDocumentMeta(documentId, { level });
      return level;
    } catch {
      return undefined;
    } finally {
      if (inFlight.get(documentId)?.controller === controller) {
        inFlight.delete(documentId);
        emitComputing();
      }
    }
  })();

  inFlight.set(documentId, { promise, controller });
  emitComputing();
  return promise;
}

/** Ensures a fresh ReadingLevel for `documentId`, sharing any in-flight scan. */
export async function ensureReadingLevel(documentId: string, fallback?: {
  opened: NonNullable<RuntimeContext['opened']>;
  vocabulary?: Partial<VocabularyPreferences>;
  patchDocumentMeta: RuntimeContext['patchDocumentMeta'];
}): Promise<ReadingLevel | undefined> {
  let ctx = runtimeContext;
  if (ctx?.opened?.docMeta.id !== documentId) {
    if (fallback?.opened.docMeta.id !== documentId) return undefined;
    await loadKnownWords();
    const prefs = resolveVocabulary(fallback.vocabulary);
    ctx = {
      opened: fallback.opened,
      tier: prefs.glossTier ?? 'cet4',
      comfortableFrom: prefs.comfortableFrom,
      easyFrom: prefs.easyFrom,
      showReadingLevel: prefs.showReadingLevel,
      known: getWordMarkInputs(documentId).known,
      patchDocumentMeta: fallback.patchDocumentMeta,
    };
  }
  const existing = ctx.opened?.docMeta.level;
  if (existing && !isStale(existing, {
    knownVersion: knownVersion(),
    tier: ctx.tier,
    comfortableFrom: ctx.comfortableFrom,
    easyFrom: ctx.easyFrom,
  })) {
    return existing;
  }
  return runLevelScan(ctx, documentId);
}

/** Test helper to cancel any in-flight reading-level scans. */
export function resetVocabularyRuntimeForTests() {
  for (const job of inFlight.values()) job.controller.abort();
  inFlight.clear();
  runtimeContext = null;
  emitComputing();
}

export default function VocabularyRuntime() {
  const history = useHistoryActions();
  const { patchDocumentMeta } = useReaderActions();
  const { entries, showInlineGloss } = useVocabStore();
  const { known, ready: knownReady } = useKnownWords();
  const { opened, rawVocabulary } = useReaderSelector(({ state }) => ({
    opened: state.deskOpen ? null : state.opened,
    rawVocabulary: state.preferences.vocabulary,
  }), shallowEqual);
  const vocab = resolveVocabulary(rawVocabulary);
  const effectiveTier: TierLevel = vocab.glossTier ?? 'cet4';

  useEffect(() => attachKnownHistory(history), [history]);
  useEffect(() => {
    setKnownVocabulary(entries, vocab.matureAsKnown);
  }, [entries, vocab.matureAsKnown]);

  // Keep imperative context fresh for ensureReadingLevel().
  runtimeContext = {
    opened: opened ? { pdfDoc: opened.pdfDoc, instance: opened.instance, docMeta: opened.docMeta } : null,
    tier: effectiveTier,
    comfortableFrom: vocab.comfortableFrom,
    easyFrom: vocab.easyFrom,
    showReadingLevel: vocab.showReadingLevel,
    known,
    patchDocumentMeta,
  };

  useEffect(() => () => {
    runtimeContext = null;
    for (const job of inFlight.values()) job.controller.abort();
    inFlight.clear();
    setTierSource(undefined);
  }, []);

  // Load tier bits and short meanings lazily ONLY when suggestions are turned on.
  useEffect(() => {
    if (!vocab.suggestGlosses) {
      setTierSource(undefined);
      return;
    }
    let cancelled = false;
    const tier: TierLevel = vocab.glossTier ?? 'cet6';
    void Promise.all([loadWordTiers(), loadTierMeanings()]).then(([tiers, meanings]) => {
      if (!cancelled) setTierSource(createTierSource(tier, tiers, meanings));
    }).catch(() => {
      if (!cancelled) setTierSource(undefined);
    });
    return () => { cancelled = true; };
  }, [vocab.suggestGlosses, vocab.glossTier]);

  // One-time hint toast when turning suggestions on while inline glosses (G) are off.
  const prevSuggest = useRef(vocab.suggestGlosses);
  useEffect(() => {
    const turnedOn = vocab.suggestGlosses && !prevSuggest.current;
    prevSuggest.current = vocab.suggestGlosses;
    if (turnedOn && !showInlineGloss && noteSuggestNeedsGHintShown()) {
      history.showToast({ key: 'gloss.suggestNeedsG' });
    }
  }, [vocab.suggestGlosses, showInlineGloss, history]);

  // Schedule idle reading-level scan 10s after document open when missing or stale (R13).
  const docId = opened?.docMeta.id;
  const docInstance = opened?.instance;
  const currentLevel = opened?.docMeta.level;
  useEffect(() => {
    if (!vocab.showReadingLevel || !opened || !docId || !knownReady) return;
    const stale = !currentLevel || isStale(currentLevel, {
      knownVersion: knownVersion(),
      tier: effectiveTier,
      comfortableFrom: vocab.comfortableFrom,
      easyFrom: vocab.easyFrom,
    });
    if (!stale) return;
    const timer = window.setTimeout(() => {
      const ctx = runtimeContext;
      if (ctx?.opened && ctx.opened.instance === docInstance && ctx.opened.docMeta.id === docId) {
        void runLevelScan(ctx, docId);
      }
    }, READING_LEVEL_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      const job = inFlight.get(docId);
      if (job) {
        job.controller.abort();
        inFlight.delete(docId);
        emitComputing();
      }
    };
    // Intentionally excludes `known` so mid-session imports recompute on next open (plan W3).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, docInstance, vocab.showReadingLevel, effectiveTier, vocab.comfortableFrom, vocab.easyFrom, knownReady]);

  return null;
}
