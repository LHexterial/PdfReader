import type { OpenDocument } from '../../store/readerState';
import type { PeekSubject } from '../../store/usePeekStore';

export default function LedgerRow(_props: { opened: OpenDocument; subject: Extract<PeekSubject, { kind: 'internal' }>; windowId: string;
  pinnedId?: string; onPin(): void }) {
  return null;
}
