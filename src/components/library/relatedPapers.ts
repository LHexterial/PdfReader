import { useMemo } from 'react';
import { onePerPaper, useConnections } from '../../core/links/useConnections';
import type { Connection } from '../../core/phase29Contracts';
import { useReaderSelector } from '../../store/useReaderStore';
import type { PdfDocumentMeta } from '../../types';

export interface RelatedPaper { meta: PdfDocumentMeta; connection: Connection }

/** The papers in the Library that a document cites, in its bibliography's order, and those that cite it. */
export function useRelatedPapers(documentId: string) {
  const { cites, citedBy, ready } = useConnections(documentId);
  const recents = useReaderSelector(store => store.recents);
  return useMemo(() => {
    const papers = (connections: readonly Connection[], side: 'from' | 'to'): RelatedPaper[] =>
      onePerPaper(connections, side).flatMap(connection => {
        const meta = recents.find(({ id }) => id === connection[side]);
        return meta ? [{ meta, connection }] : [];
      });
    return { ready, cites: papers(cites, 'to'), citedBy: papers(citedBy, 'from') };
  }, [cites, citedBy, ready, recents]);
}
