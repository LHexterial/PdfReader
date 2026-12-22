import type { CommandContext, Placeholder } from '../core/phase28Contracts';
import type { ScrubSource } from '../core/pdf/scrubPreview';
import type { ReadingAnchor } from '../types';
import type { HistoryActions } from './useHistoryStore';

interface PlaceholderPane {
  documentId: string;
  count: number;
  /** File name, the title of last resort for `format_quote`. */
  name?: string;
  /** The open PDF as this pane shows it, for `page_preview`. */
  source?: ScrubSource;
  read(): ReadingAnchor | undefined;
  height(page: number): number;
  jump(item: Placeholder): void;
  back(): void;
  history?: HistoryActions | null;
}

// Commands are loaded asynchronously. Never redirect one to a different document after a tab switch.
type PaneReader = (paneId?: string) => PlaceholderPane | undefined;
const readers = new Set<PaneReader>();

export function registerPlaceholderPane(read: PaneReader) {
  readers.add(read);
  return () => { readers.delete(read); };
}

export function placeholderPane(ctx: CommandContext) {
  if (ctx.signal?.aborted || !ctx.documentId) return;
  for (const read of readers) {
    const pane = read(ctx.paneId);
    if (pane?.documentId === ctx.documentId) return pane;
  }
}
