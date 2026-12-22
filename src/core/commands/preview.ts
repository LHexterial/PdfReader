import { createScrubPreview } from '../pdf/scrubPreview';
import { placeholderPane } from './placeholders';
import { CommandError } from './types';
import type { Command } from './types';

/** `page_preview` · `{ page, band? }` → an ImageBitmap of that band (the whole page by default), which the caller closes. */
export const pagePreview: Command = {
  async run(args, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane?.source) throw new CommandError('no-document', 'no open document');
    const { page, band = { top: 0, height: 1 } } = (args ?? {}) as { page?: number; band?: { top: number; height: number } };
    if (!page || !Number.isInteger(page) || page < 1 || page > pane.count || !(band.top >= 0 && band.height > 0 && band.top + band.height <= 1 + 1e-6))
      throw new CommandError('invalid', 'page or band out of range');
    return createScrubPreview(pane.source).request(page, band);
  },
};
