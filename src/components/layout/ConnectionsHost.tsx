import { useEffect, useState } from 'react';
import { closeConnections, useConnectionsRequest } from '../../store/connectionsView';
import { useReaderSelector } from '../../store/useReaderStore';
import { Presence } from '../../utils/presence';

// Not lazy(): React holds a Suspense reveal back for 300 ms, and a click should open the float at once.
let Float: typeof import('../library/ConnectionsFloat').default | undefined;
const load = () => import('../library/ConnectionsFloat').then(module => { Float = module.default; });

/** The Connections float belongs to the document on screen, and goes when that changes. */
export function ConnectionsHost() {
  const request = useConnectionsRequest();
  const current = useReaderSelector(({ state }) => !state.deskOpen && state.opened?.docMeta.id === request?.documentId);
  const [, loaded] = useState(0);
  const wanted = !!request && current;
  useEffect(() => { if (!current) closeConnections(); }, [current]);
  useEffect(() => {
    if (!wanted || Float) return;
    let live = true;
    void load().then(() => { if (live) loaded(n => n + 1); }, () => { if (live) closeConnections(); });
    return () => { live = false; };
  }, [wanted]);
  return <Presence show={wanted && !!Float}>
    {wanted && Float && <Float key={request.nonce} {...request} onClose={closeConnections} />}
  </Presence>;
}
