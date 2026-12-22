import type { AnnotationColor, QuoteFormat } from '../../types';
import { QUOTE_MIME } from '../phase28Contracts';
import type { QuotePayload } from '../phase28Contracts';
import { formatQuote } from './quote';
import type { QuoteSource } from './quote';

/** Phase 28 W9 · what a dragged quote carries, and the card that follows the pointer. */
export interface DraggedQuote {
  /** Clean text: paragraphs apart by a blank line, display math line by line. */
  text: string;
  /** Missing while the document's details are still loading: the quote then travels without a credit (R26). */
  source?: QuoteSource;
  comment?: string;
  payload: QuotePayload;
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** PDF text is untrusted, so every character with a meaning in HTML is escaped. */
function escape(text: string) {
  return text.replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

function paragraphs(text: string) {
  return text.trim().split(/\n{2,}/).map((part) => `<p>${escape(part).replace(/\n/g, '<br>')}</p>`).join('');
}

export function quoteHtml({ text, source, comment }: Pick<DraggedQuote, 'text' | 'source' | 'comment'>) {
  let html = `<blockquote>${paragraphs(text)}</blockquote>`;
  if (source) {
    const work = [source.author, source.title].filter(Boolean).join(', ');
    html += `<p>— ${work ? `<cite>${escape(work)}</cite>, ` : ''}p. ${escape(source.page)}</p>`;
  }
  return comment?.trim() ? html + paragraphs(comment) : html;
}

export function writeQuote(data: DataTransfer, quote: DraggedQuote, format: QuoteFormat, locale: string) {
  data.effectAllowed = 'copy';
  // Whatever the browser prepared for the selection would otherwise travel along.
  data.clearData();
  data.setData('text/plain', quote.source ? formatQuote(quote.text, quote.source, format, locale) : quote.text);
  data.setData('text/html', quoteHtml(quote));
  data.setData(QUOTE_MIME, JSON.stringify(quote.payload));
}

/** The kit's `.drag-quote`: a rule in the mark's colour, three lines of the quote and its source. */
export function quoteCard(text: string, credit?: string, color?: AnnotationColor) {
  const card = document.createElement('div');
  card.className = 'drag-quote';
  card.setAttribute('aria-hidden', 'true');
  if (color) card.dataset.color = color;
  card.appendChild(document.createElement('q')).textContent = text;
  if (credit) card.appendChild(document.createElement('cite')).textContent = credit;
  return card;
}
