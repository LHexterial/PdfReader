import type { OpenDocument } from '../../store/readerState';
import type { NormalizedRect } from '../../types';
import { scanPageLayout } from '../pdf/paragraphCache';
import { spanRects } from '../text/spanRects';
import type { Source } from './document';
import { readingOrder } from './sections';

export type Miss = 'missing' | 'repeated' | 'unplaced';
export interface Grounded { source: Source; quote: string; rects: NormalizedRect[] }

const letter = /[\p{L}\p{N}]/u;
const latin = /[\p{Script=Latin}\p{N}]/u;

// Every letter, digit and symbol must match, in order and in the same case. Only
// what typesetting changes is set aside: spacing, quote and dash shapes, and a
// hyphen between letters, which a line break can add or remove.
function skeleton(text: string) {
  const chars: string[] = [];
  const at: number[] = [];
  let i = 0;
  for (const char of text) {
    for (const c of char.normalize('NFKC').replace(/[\s\u00ad]/g, '').replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, '"').replace(/[‐‑–—]/g, '-')) {
      chars.push(c);
      at.push(i);
    }
    i += char.length;
  }
  const keep = chars.map((c, n) => c !== '-' || !/\p{L}/u.test(chars[n - 1] ?? '') || !/\p{L}/u.test(chars[n + 1] ?? ''));
  return { chars: chars.filter((_, n) => keep[n]), at: at.filter((_, n) => keep[n]) };
}

/** Where the quote stands in the text: once, or not at all, or too often to tell. */
export function findQuote(text: string, quote: string): { start: number; end: number } | Miss {
  if (!quote.trim()) return 'missing';
  const exact = text.indexOf(quote);
  if (exact >= 0) return exact === text.lastIndexOf(quote) ? { start: exact, end: exact + quote.length } : 'repeated';
  const { chars, at } = skeleton(text);
  const needle = skeleton(quote).chars;
  if (!needle.some(c => letter.test(c))) return 'missing';
  const hits: { start: number; end: number }[] = [];
  for (let i = 0; i + needle.length <= chars.length; i++) {
    if (!needle.every((c, n) => chars[i + n] === c)) continue;
    const start = at[i];
    const last = at[i + needle.length - 1];
    const end = last + (text.codePointAt(last)! > 0xffff ? 2 : 1);
    // Without spaces a match could begin inside a word.
    if ((latin.test(text[start]) && latin.test(text[start - 1] ?? '')) || (latin.test(text[last]) && latin.test(text[end] ?? ''))) continue;
    hits.push({ start, end });
  }
  return hits.length === 1 ? hits[0] : hits.length ? 'repeated' : 'missing';
}

const isMiss = (value: unknown): value is Miss => typeof value === 'string';

async function within(doc: OpenDocument, source: Source, quote: string): Promise<Grounded | Miss> {
  if (source.selection) {
    const hit = findQuote(source.text, quote);
    return !isMiss(hit) && hit.start === 0 && hit.end === source.text.length ? { source, quote: source.text, rects: source.selection } : 'missing';
  }
  const hit = findQuote(source.text, quote);
  if (isMiss(hit)) return hit;
  if (source.paragraph === undefined) return 'missing';
  const layout = await scanPageLayout(doc.pdfDoc, doc.instance, source.page);
  const paragraph = layout.paragraphs.find(p => p.index === source.paragraph);
  if (!paragraph || !paragraph.text.startsWith(source.text)) return 'missing';
  const rects = spanRects(paragraph, hit.start, hit.end, layout.visualLines ?? []);
  return rects.length ? { source, quote: source.text.slice(hit.start, hit.end), rects } : 'unplaced';
}

// A sentence can run on into the next paragraph box, over a column or around a figure.
async function across(doc: OpenDocument, source: Source, quote: string): Promise<Grounded | Miss> {
  if (source.selection || source.paragraph === undefined) return 'missing';
  const layout = await scanPageLayout(doc.pdfDoc, doc.instance, source.page);
  const parts = readingOrder(layout);
  if (!parts.some(p => p.index === source.paragraph && p.text.startsWith(source.text))) return 'missing';
  // A line-end hyphen between two boxes is still in the text. The skeleton drops it.
  const hit = findQuote(parts.map(p => p.text).join(' '), quote);
  if (isMiss(hit)) return hit;
  const rects: NormalizedRect[] = [];
  const text: string[] = [];
  let offset = 0;
  for (const part of parts) {
    const start = Math.max(0, hit.start - offset);
    const end = Math.min(part.text.length, hit.end - offset);
    offset += part.text.length + 1;
    if (start >= end) continue;
    const found = spanRects(part, start, end, layout.visualLines ?? []);
    if (!found.length) return 'unplaced';
    rects.push(...found);
    text.push(part.text.slice(start, end));
  }
  return { source, quote: text.join(' '), rects };
}

/**
 * Ties a quote to the words printed on the page. The result always carries the PDF's own text, never the model's.
 * `others` are passages already sent to the model: a true quote with the wrong sourceId still finds its place.
 */
export async function groundQuote(doc: OpenDocument, source: Source, quote: string, others: readonly Source[] = []): Promise<Grounded | Miss> {
  if (!Number.isInteger(source.page) || source.page < 1 || source.page > doc.pdfDoc.numPages) return 'missing';
  if (!source.text) return !quote && source.rect ? { source, quote, rects: [source.rect] } : 'missing';
  const own = await within(doc, source, quote);
  if (!isMiss(own) || own !== 'missing') return own;
  const page = await across(doc, source, quote);
  if (!isMiss(page) || page !== 'missing') return page;
  const seen = new Set([source.page + ' ' + source.paragraph]);
  const hits: Grounded[] = [];
  for (const other of others) {
    const key = other.page + ' ' + other.paragraph;
    if (other.paragraph === undefined || other.selection || seen.has(key)) continue;
    seen.add(key);
    const hit = await within(doc, other, quote);
    if (!isMiss(hit)) hits.push(hit);
    else if (hit !== 'missing') return hit;
  }
  return hits.length === 1 ? hits[0] : hits.length ? 'repeated' : 'missing';
}
