import type { NormalizedRect } from '../types';
import { createExternalState } from './externalState';

interface Capture {
  documentId: string;
  finish: (area?: { page: number; rotation: number; rect: NormalizedRect }) => void;
}
export const chatCapture = createExternalState<{ current?: Capture }>({});
export function startCapture(request: Capture) {
  chatCapture.getSnapshot().current?.finish();
  function cancel(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    chatCapture.getSnapshot().current?.finish();
  }
  document.addEventListener('keydown', cancel, true);
  chatCapture.patch({ current: { ...request, finish(area) {
    document.removeEventListener('keydown', cancel, true);
    chatCapture.patch({ current: undefined });
    request.finish(area);
  } } });
}

type Draft = import('../core/assistant/proposal').Proposal['draft'];
/** Suggestions pencilled on the page. `draft` is the one being looked at; the rest of `marks` are drawn lighter. */
export const proposalPreview = createExternalState<{ draft?: Draft; marks?: Draft[] }>({});
