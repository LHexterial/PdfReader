import { useEffect, useState } from 'react';
import { normalizeRotation } from '../../core/pdf/zoom';
import type { OpenDocument } from '../../store/readerState';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderActions } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { loadSkimPlan, refreshWithFigures } from './skim/plans';
import type { SkimPlan, SkimSource } from './skim/plans';
import { PageShade } from './skim/PageShade';
import { markNoText } from './skim/session';
import { useSkimKeys } from './skim/useSkimKeys';

type Props = { opened: OpenDocument; pageNumber: number; rotation: number; paneId: string; active: boolean };

const sources = new WeakMap<OpenDocument, SkimSource>();
function sourceOf(opened: OpenDocument): SkimSource {
  let source = sources.get(opened);
  if (!source) sources.set(opened, source = {
    pdfDoc: opened.pdfDoc, instance: opened.instance, outline: opened.outline, pageCount: opened.pages.length,
  });
  return source;
}

/**
 * Phase 24 W4 · skim's shade for one page: everything but the lit blocks (R37). A sibling of the page, never a
 * child, so the canvas never redraws. Every page's layer shares the pane's key and click controller (R34, R38).
 */
export default function SkimLayer({ opened, pageNumber, rotation, paneId, active }: Props) {
  const source = sourceOf(opened);
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const { goToPage } = useReaderActions();
  // The view rotation is the page's displayed rotation without its own.
  const view = rotation - (opened.pages[pageNumber - 1]?.rotation ?? 0);
  useSkimKeys(paneId, {
    source, goToPage,
    rotationOf: page => normalizeRotation((opened.pages[page - 1]?.rotation ?? 0) + view),
    popoverOpen: () => Boolean(annotations.getSnapshot().activePopover || translations?.getSnapshot().popoverOpen),
  });
  return active ? <SkimShade source={source} pageNumber={pageNumber} rotation={rotation} /> : null;
}

function SkimShade({ source, pageNumber, rotation }: { source: SkimSource; pageNumber: number; rotation: number }) {
  const [plan, setPlan] = useState<SkimPlan>();
  useEffect(() => {
    let live = true;
    void (async () => {
      const first = await loadSkimPlan(source, pageNumber);
      if (!live) return;
      setPlan(first);
      if (!first) {
        markNoText();
        return;
      }
      // Figures join the holes once their drawings arrive at idle. Nothing moves: only the mask changes.
      if (await refreshWithFigures(source, pageNumber) && live) {
        const next = await loadSkimPlan(source, pageNumber);
        if (live) setPlan(next);
      }
    })();
    return () => { live = false; };
  }, [source, pageNumber]);

  return <PageShade holes={plan} rotation={rotation} />;
}
