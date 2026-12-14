import { loadHashedPageParagraphs } from '../core/pdf/paragraphCache';
import { isAiConfigured } from '../core/translation/aiProvider';
import type { PageParagraph, ParagraphTranslation, TranslationSettings } from '../types';
import type { OpenDocument } from './readerState';

export interface BilingualState {
  inspectorMode: 'lookup' | 'bilingual';
  bilingualPageKey?: string;
  paragraphs: PageParagraph[];
  paragraphTranslations: Record<string, ParagraphTranslation>;
  bilingualRunning: boolean;
  bilingualLoading: boolean;
  bilingualError?: boolean;
}

export const initialBilingualState: BilingualState = {
  inspectorMode: 'lookup', paragraphs: [], paragraphTranslations: {}, bilingualRunning: false, bilingualLoading: false,
};

export function createBilingualActions(
  getState: () => BilingualState & { settings: TranslationSettings },
  patch: (change: Partial<BilingualState>) => void,
  loadSettings: () => Promise<void>,
) {
  let pageRequest = 0;
  let cacheRevision = 0;
  let documentId: string | undefined;
  let run: {
    controller: AbortController;
    queue: { paragraph: PageParagraph; refresh: boolean }[];
    active?: string;
    promise?: Promise<void>;
  } | undefined;

  const setTranslation = (value: ParagraphTranslation) => patch({
    paragraphTranslations: { ...getState().paragraphTranslations, [value.paragraphId]: value },
  });

  function stopBilingual() {
    if (!run) return;
    const active = run.active ? getState().paragraphTranslations[run.active] : undefined;
    run.controller.abort();
    run = undefined;
    if (active?.pending) setTranslation({ ...active, pending: false, error: 'stopped' });
    patch({ bilingualRunning: false });
  }

  function resetPage() {
    stopBilingual();
    pageRequest++;
    documentId = undefined;
    patch({ bilingualPageKey: undefined, paragraphs: [], paragraphTranslations: {},
      bilingualLoading: false, bilingualError: undefined });
  }

  function resetTranslations() {
    cacheRevision++;
    stopBilingual();
    patch({ paragraphTranslations: {} });
  }

  function enqueue(paragraphs: PageParagraph[], refresh = false) {
    const current = getState();
    const id = documentId;
    if (!id || current.bilingualLoading) return;
    const next = paragraphs.filter((paragraph) => current.paragraphs.includes(paragraph) && (
      refresh || !current.paragraphTranslations[paragraph.id] || current.paragraphTranslations[paragraph.id].error
    ) && run?.active !== paragraph.id && !run?.queue.some((item) => item.paragraph === paragraph))
      .map((paragraph) => ({ paragraph, refresh }));
    if (!next.length) return run?.promise;
    if (run) {
      run.queue.push(...next);
      return run.promise;
    }

    const job = { controller: new AbortController(), queue: next, active: undefined as string | undefined,
      promise: undefined as Promise<void> | undefined };
    run = job;
    const { signal } = job.controller;
    patch({ bilingualRunning: true });
    job.promise = (async () => {
      await loadSettings();
      while (!signal.aborted && job.queue.length) {
        const { paragraph, refresh: forceRefresh } = job.queue.shift()!;
        const { settings, paragraphTranslations } = getState();
        const existing = paragraphTranslations[paragraph.id];
        const source = settings.ai.enabled && isAiConfigured(settings.ai) ? 'ai' : 'online-mt';
        job.active = paragraph.id;
        // On retranslate, keep the previous translation visible until new text streams in.
        const preservedText = forceRefresh ? (existing?.translatedText ?? '') : '';
        const pending: ParagraphTranslation = {
          paragraphId: paragraph.id, source, translatedText: preservedText, pending: true,
          ...(forceRefresh && existing?.glossaryTerms ? { glossaryTerms: existing.glossaryTerms } : {}),
        };
        setTranslation(pending);
        try {
          const { translatePageParagraph } = await import('../core/translation/paragraphTranslation');
          if (signal.aborted) break;
          const translation = await translatePageParagraph(paragraph, id, settings, (translatedText) => {
            if (!signal.aborted) setTranslation({ ...pending, translatedText });
          }, signal, forceRefresh ? { refresh: true } : undefined);
          if (!signal.aborted) setTranslation(translation);
        } catch {
          if (!signal.aborted) setTranslation({
            ...getState().paragraphTranslations[paragraph.id], pending: false, error: 'failed',
          });
        }
        job.active = undefined;
      }
    })().finally(() => {
      if (run === job) {
        run = undefined;
        patch({ bilingualRunning: false });
      }
    });
    return job.promise;
  }

  return {
    resetPage,
    resetTranslations,
    setInspectorMode(inspectorMode: BilingualState['inspectorMode']) {
      if (inspectorMode === getState().inspectorMode) return;
      if (inspectorMode === 'lookup') stopBilingual();
      patch({ inspectorMode });
    },
    async loadPageParagraphs(opened: OpenDocument, pageNumber: number) {
      const id = opened.docMeta.id;
      const pageKey = JSON.stringify([id, pageNumber]);
      if (getState().bilingualPageKey === pageKey && !getState().bilingualError) return;
      stopBilingual();
      const request = ++pageRequest;
      documentId = id;
      patch({ bilingualPageKey: pageKey, paragraphs: [], paragraphTranslations: {}, bilingualLoading: true,
        bilingualError: undefined });
      const extraction = loadHashedPageParagraphs(opened.pdfDoc, opened.instance, pageNumber);
      try {
        const [paragraphs, , { readCachedParagraphTranslation }] = await Promise.all([
          extraction, loadSettings(), import('../core/translation/paragraphTranslation'),
        ]);
        if (request !== pageRequest) return;
        const { settings } = getState();
        const revision = cacheRevision;
        const cached = await Promise.all(paragraphs.map((paragraph) => readCachedParagraphTranslation(paragraph, id, settings)));
        if (request !== pageRequest) return;
        const paragraphTranslations: BilingualState['paragraphTranslations'] = {};
        if (revision === cacheRevision) {
          for (const hit of cached) {
            if (hit) paragraphTranslations[hit.paragraphId] = hit;
          }
        }
        patch({ paragraphs, paragraphTranslations, bilingualLoading: false });
      } catch {
        if (request === pageRequest) patch({ bilingualLoading: false, bilingualError: true });
      }
    },
    translateParagraph(paragraph: PageParagraph, refresh = false) {
      return enqueue([paragraph], refresh);
    },
    translateAllParagraphs() {
      return enqueue(getState().paragraphs);
    },
    patchParagraphTranslation(paragraphId: string, change: Partial<ParagraphTranslation>) {
      const existing = getState().paragraphTranslations[paragraphId];
      if (!existing || existing.pending || existing.error) return;
      setTranslation({ ...existing, ...change });
    },
    stopBilingual,
  };
}
