import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { QuoteFormat } from '../../types';
import { getPageLabels } from '../pdf/pageLabels';

/** Phase 15 · "Copy as quote": the cleaned selection with author, year and the page as the PDF labels it. */

export interface QuoteSource {
  author?: string;
  year?: string;
  title?: string;
  /** The printed page label ("xii", "S3"), or the physical page number. */
  page: string;
}

/** "D:20240115093000Z" (or an ISO date) to "2024". */
export function pdfDateYear(date: unknown) {
  if (typeof date !== 'string') return;
  const year = /^(?:D:)?(\d{4})/.exec(date.trim())?.[1];
  return year && Number(year) >= 1900 && Number(year) <= 2200 ? year : undefined;
}

/** Shortens lists of three or more authors while preserving surname-first credits. */
export function shortAuthor(author: unknown, locale: string) {
  if (typeof author !== 'string') return;
  const trimmed = author.replace(/\s+/g, ' ').trim();
  if (!trimmed) return;
  const groups = trimmed.split(/\s*(?:;|；|，|、|\band\b|&)\s*/i)
    .map((part) => part.replace(/(?:,\s*)+$/, '').trimEnd()).filter(Boolean);
  const commaParts = groups.map((part) => part.split(/\s*,\s*/).filter(Boolean));
  const surnameFirst = commaParts.every((parts) => parts.length === 2 && /^[\p{L}'’.-]+$/u.test(parts[0])
    && !/\p{Script=Han}/u.test(parts[0]));
  const names = surnameFirst ? groups : commaParts.flat();
  if (names.length <= 2) return names.join(locale === 'zh-CN' ? '、' : ' and ');
  return locale === 'zh-CN' ? `${names[0]} 等` : `${names[0]} et al.`;
}

export function formatQuote(text: string, source: QuoteSource, format: QuoteFormat, locale: string) {
  const zh = locale === 'zh-CN';
  const page = `p. ${source.page}`;
  if (format === 'markdown') {
    const body = text.split(/\r\n?|\n/).map((line) => line ? `> ${line}` : '>').join('\n');
    const title = source.title?.replace(/\s+/g, ' ').trim().replace(/[\\*_]/g, '\\$&');
    const credit = [source.author, title && `*${title}*`, page].filter(Boolean).join(', ');
    return `${body}\n>\n> — ${credit}`;
  }
  const credit = [source.author ?? source.title, source.year, page].filter(Boolean).join(', ');
  return zh ? `“${text}”（${credit}）` : `"${text}" (${credit})`;
}

interface QuoteDetails { labels: string[] | null; info: Record<string, unknown> }
const details = new WeakMap<PDFDocumentProxy, Promise<QuoteDetails>>();
const loaded = new WeakMap<PDFDocumentProxy, QuoteDetails>();

function loadQuoteDetails(doc: PDFDocumentProxy) {
  let pending = details.get(doc);
  if (!pending) {
    pending = Promise.all([getPageLabels(doc), doc.getMetadata().catch(() => undefined)]).then(([labels, metadata]) => {
      const found = { labels, info: (metadata?.info ?? {}) as Record<string, unknown> };
      loaded.set(doc, found);
      return found;
    });
    details.set(doc, pending);
  }
  return pending;
}

function sourceOf({ labels, info }: QuoteDetails, pageNumber: number, fallbackTitle: string, locale: string): QuoteSource {
  const title = typeof info.Title === 'string' && info.Title.trim() ? info.Title.trim() : fallbackTitle.replace(/\.pdf$/i, '');
  return {
    author: shortAuthor(info.Author, locale),
    year: pdfDateYear(info.CreationDate),
    title: title || undefined,
    page: labels?.[pageNumber - 1]?.trim() || String(pageNumber),
  };
}

/** Author, year, title and page label for a page of a document. Missing details are left out. */
export async function loadQuoteSource(doc: PDFDocumentProxy, pageNumber: number, fallbackTitle: string, locale: string): Promise<QuoteSource> {
  return sourceOf(await loadQuoteDetails(doc), pageNumber, fallbackTitle, locale);
}

/** R26 · the same source from memory, for `dragstart`, which can't wait. Undefined until a load has finished. */
export function peekQuoteSource(doc: PDFDocumentProxy, pageNumber: number, fallbackTitle: string, locale: string) {
  const found = loaded.get(doc);
  return found && sourceOf(found, pageNumber, fallbackTitle, locale);
}
