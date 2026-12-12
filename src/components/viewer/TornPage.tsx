import { lazy, Suspense } from 'react';
import './TornPage.css';

const TornPageArt = lazy(() => import('./TornPageArt'));

/** Reserve the full drawing before fetching it so the failure message never moves. */
export function TornPage({ compact = false }: { compact?: boolean }) {
  return <span className="torn-page" aria-hidden="true">
    <Suspense fallback={null}><TornPageArt compact={compact} /></Suspense>
  </span>;
}
