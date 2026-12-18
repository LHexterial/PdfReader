import { lazy, Suspense } from 'react';
import { closeCite, useCiteRequest } from '../../store/citeView';

const CiteDialog = lazy(() => import('./CiteDialog'));

export function CiteHost() {
  const request = useCiteRequest();
  return request && <Suspense fallback={null}>
    <CiteDialog key={request.nonce} documentId={request.documentId} onClose={closeCite} />
  </Suspense>;
}
