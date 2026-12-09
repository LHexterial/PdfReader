import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { QuoteFormat } from '../../types';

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

const labels = new WeakMap<PDFDocumentProxy, Promise<string[] | null>>();

/** Author, year, title and page label for a page of a document. Missing details are left out. */
export async function loadQuoteSource(doc: PDFDocumentProxy, pageNumber: number, fallbackTitle: string, locale: string): Promise<QuoteSource> {
  let pageLabels = labels.get(doc);
  if (!pageLabels) labels.set(doc, pageLabels = doc.getPageLabels().catch(() => null));
  const [list, metadata] = await Promise.all([
    pageLabels,
    doc.getMetadata().catch(() => undefined),
  ]);
  const info = (metadata?.info ?? {}) as Record<string, unknown>;
  const label = list?.[pageNumber - 1]?.trim();
  const title = typeof info.Title === 'string' && info.Title.trim() ? info.Title.trim() : fallbackTitle.replace(/\.pdf$/i, '');
  return {
    author: shortAuthor(info.Author, locale),
    year: pdfDateYear(info.CreationDate),
    title: title || undefined,
    page: label || String(pageNumber),
  };
}
