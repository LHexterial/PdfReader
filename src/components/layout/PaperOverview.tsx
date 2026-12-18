import { lazy, Suspense } from 'react';
import type { OpenDocument } from '../../store/readerState';
import { DocumentFacts } from './RightInspector';

const ReadingLevelRow = lazy(() => import('./ReadingLevel').then(({ ReadingLevelRow: Component }) => ({ default: Component })));

export default function PaperOverview({ opened }: { opened: OpenDocument }) {
  return <>
    <DocumentFacts opened={opened} />
    <Suspense fallback={
      <div className="level-row-placeholder" aria-hidden="true" style={{ minHeight: 'var(--control-lg)' }} />
    }>
      <ReadingLevelRow opened={opened} open />
    </Suspense>
  </>;
}
