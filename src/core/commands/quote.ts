import type { QuoteFormat } from '../../types';
import { annotationStorage } from '../storage/db';
import { cleanCopiedText, linesFromText } from '../text/cleanCopy';
import { formatQuote as format, loadQuoteSource } from '../text/quote';
import { placeholderPane } from './placeholders';
import { CommandError } from './types';
import type { Command } from './types';

interface QuoteQuery { annotationId?: string; quote?: string; page?: number; format?: QuoteFormat }

/** `format_quote` · a highlight's id, or a passage and its page → the text *Copy as quote* would give. */
export const formatQuote: Command = {
  async run(args, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane?.source) throw new CommandError('no-document', 'no open document');
    const query = (args ?? {}) as QuoteQuery;
    const note = query.annotationId === undefined ? undefined
      : (await annotationStorage.list(pane.documentId)).find(({ id }) => id === query.annotationId);
    if (query.annotationId !== undefined && !note) throw new CommandError('not-found', 'no such highlight');
    const page = note?.pageNumber ?? query.page;
    const quote = note?.quote ?? query.quote;
    if (typeof quote !== 'string' || !page || !Number.isInteger(page) || page < 1 || page > pane.count)
      throw new CommandError('invalid', 'quote or page missing');
    const { text } = cleanCopiedText(linesFromText(quote, page));
    if (!text) throw new CommandError('invalid', 'nothing to quote');
    const source = await loadQuoteSource(pane.source.doc, page, pane.name ?? '', ctx.locale);
    if (ctx.signal?.aborted) throw new CommandError('aborted');
    return format(text, source, query.format ?? 'plain', ctx.locale);
  },
};
