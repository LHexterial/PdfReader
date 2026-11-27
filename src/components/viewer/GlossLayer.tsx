import { memo, useMemo } from 'react';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { useVocabStore } from '../../store/useVocabStore';
import { rectStyle } from './overlayPosition';

function glossLabel(text: string) {
  const characters = Array.from(text.trim().split(/\r?\n/, 1)[0]);
  return characters.length > 10 ? characters.slice(0, 10).join('') + '…' : characters.join('');
}

export const GlossLayer = memo(function GlossLayer({ documentId, pageNumber, rotation }: {
  documentId: string; pageNumber: number; rotation: number;
}) {
  const { entries, showInlineGloss, focusedEntryId, focusSequence } = useVocabStore();
  const visible = showInlineGloss || Boolean(focusedEntryId);
  const placed = useMemo(() => visible ? entries.filter((entry) => entry.documentId === documentId
    && entry.pageNumber === pageNumber && entry.rects?.[0]) : [], [entries, documentId, pageNumber, visible]);
  if (!visible) return null;
  return <div className="gloss-layer">
    {placed.map((entry) => {
      const rect = denormalizeRect(entry.rects![0], rotation);
      const label = showInlineGloss && glossLabel(entry.summaryZh);
      return <div key={entry.id} className="gloss-anchor" style={rectStyle(rect)}>
        {label && <span className="gloss-chip" aria-label={entry.summaryZh} dir="auto">{label}</span>}
        {entry.id === focusedEntryId && <div className="overlay-pulse" key={focusSequence} aria-hidden="true" />}
      </div>;
    })}
  </div>;
});
