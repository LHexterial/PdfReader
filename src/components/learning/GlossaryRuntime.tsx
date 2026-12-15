import { useEffect, useRef } from 'react';
import { applyDetection, restoreDefinitionPositions, useGlossaryRuntime } from '../../store/useGlossary';
import { setOutlineMode, useGlossaryRequest } from '../../store/glossaryView';
import { preloadPeekCard } from '../viewer/PeekHost';
import { schedulePeekClose, showPeek } from '../../store/usePeekStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { registerTermPeekHandler } from '../../store/wordMarkSources';
import type { OutlineItem } from '../../types';

export const GLOSSARY_SCAN_DELAY_MS = 5_000;
const REFERENCES_HEADING = /references|bibliography|参考文献/i;
const TERMS_ALGORITHM = 1;

export function findReferencesPage(items: readonly OutlineItem[] | undefined): { page: number } | undefined {
  if (!items?.length) return undefined;
  let found: number | undefined;
  const walk = (list: readonly OutlineItem[]) => {
    for (const item of list) {
      if (item.pageNumber && REFERENCES_HEADING.test(item.title)) {
        found = found === undefined ? item.pageNumber : Math.min(found, item.pageNumber);
      }
      if (item.items?.length) walk(item.items);
    }
  };
  walk(items);
  return found === undefined ? undefined : { page: found };
}

export default function GlossaryRuntime() {
  useGlossaryRuntime();
  const { setLeftTab, setPreferences, getReaderState } = useReaderActions();
  const glossaryRequest = useGlossaryRequest();
  const { opened, activeWindowId } = useReaderSelector(({ state }) => ({
    opened: state.deskOpen ? null : state.opened,
    activeWindowId: state.activeWindowId,
  }), shallowEqual);

  // Open the left sidebar on Outline › Glossary whenever openGlossary() is requested.
  const handledSeq = useRef(0);
  useEffect(() => {
    if (!glossaryRequest || glossaryRequest.sequence === handledSeq.current) return;
    handledSeq.current = glossaryRequest.sequence;
    const docId = glossaryRequest.documentId ?? getReaderState().opened?.docMeta.id;
    if (docId) setOutlineMode(docId, 'glossary');
    setLeftTab('outline');
    setPreferences({ leftSidebarOpen: true });
  }, [glossaryRequest, getReaderState, setLeftTab, setPreferences]);

  // Register the term peek handler so WP2 term marks open TermPeek on hover (when G is on).
  const activeRef = useRef({ opened, activeWindowId });
  activeRef.current = { opened, activeWindowId };
  useEffect(() => {
    registerTermPeekHandler({
      open(termId, documentId, anchor, trigger) {
        const current = activeRef.current.opened;
        if (!current || current.docMeta.id !== documentId) return;
        const windowId = activeRef.current.activeWindowId ?? 'main';
        preloadPeekCard();
        showPeek({
          windowId,
          docInstance: current.instance,
          subject: { kind: 'term', termId, documentId },
          anchor: {
            top: anchor.top, left: anchor.left, right: anchor.right, bottom: anchor.bottom,
            width: anchor.width, height: anchor.height,
          },
          trigger,
        });
      },
      close() {
        schedulePeekClose();
      },
    });
    return () => { registerTermPeekHandler(undefined); };
  }, []);

  // Term scan scheduler: 5 s after document open, scan if algorithm !== 1 else restore definedAt positions.
  const docId = opened?.docMeta.id;
  const docInstance = opened?.instance;
  const glossaryAlgorithm = opened?.docMeta.glossary?.algorithm;
  useEffect(() => {
    if (!docId || docInstance === undefined) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const opened = activeRef.current.opened;
      if (!opened) return;
      void (async () => {
        try {
          const { createPageTextSource } = await import('../../core/pdf/pageText');
          if (controller.signal.aborted) return;
          const source = createPageTextSource(opened.pdfDoc, docInstance);
          if (glossaryAlgorithm !== TERMS_ALGORITHM) {
            const { scanDocumentTerms } = await import('../../core/text/terms');
            if (controller.signal.aborted) return;
            const outline = opened.outline.length ? opened.outline : opened.docMeta.inferredOutline?.items;
            const references = findReferencesPage(outline);
            const detected = await scanDocumentTerms(source, references, controller.signal);
            if (!controller.signal.aborted) applyDetection(docId, detected);
          } else {
            await restoreDefinitionPositions(docId, source, controller.signal);
          }
        } catch {
          // Aborted or unavailable; keep existing glossary state.
        }
      })();
    }, GLOSSARY_SCAN_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [docId, docInstance, glossaryAlgorithm]);

  return null;
}
