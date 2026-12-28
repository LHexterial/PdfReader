import { navigationPage } from './tools/policy';
import type { OpenDocument } from '../../store/readerState';
import type { NormalizedRect, OutlineItem, ResolvedLocale } from '../../types';
import { scanPageLayout } from '../pdf/paragraphCache';
import { searchTokens } from '../search/tokenize';
import { glossed, readingOrder, sectionReader } from './sections';

export interface Source {
  page: number;
  rect?: NormalizedRect;
  text: string;
  rotation?: number;
  paragraph?: number;
  // Indexes into this result, converted to request-wide source IDs by the prompt builder.
  context?: { heading?: number; before?: number; after?: number };
  selection?: NormalizedRect[];
}
export interface Attachment extends Source { image?: string }
export interface Reading {
  doc: OpenDocument;
  current: number;
  jump: (page: number) => void;
  isCurrent?: () => boolean;
  isSamePage?: () => boolean;
  navigationOnly?: boolean;
  // Allowed, but the question doesn't plainly need the PDF: nothing is sent until the model reads.
  lazy?: boolean;
  controlView?: import('./tools/view').ViewControl;
  locale?: ResolvedLocale;
}

const pagePattern = /(?:\bpage\s*|第?\s*(?=\d+\s*页))(\d+)/i;
// "This page" may be about the page's size or its content, so only the model can
// tell. Naming the paper itself is a request to read it.
export function namesPaper(question: string) {
  return mentionsPaper(question.replace(new RegExp(pagePattern, 'gi'), '').replace(/本页|这一?页|当前页|\b(?:this|the|current) page\b/gi, ''));
}

export function mentionsPaper(question: string) {
  return pagePattern.test(question) || /这篇|本文|文章中|本书|本页|这一?页|当前页|原文|作者|文中|本章|这一?章|第.{1,6}章|这份(?:文档|报告|资料|PDF)|整篇|该研究|这项研究|这本书|\b(?:this|the|current) (?:paper|study|document|article|pdf|page|book|chapter|author[s]?)\b|\bchapter \d+/i.test(question);
}

function chapterPages(outline: OutlineItem[], current: number, query: string, count: number) {
  const headings = outline.filter(o => o.pageNumber);
  const number = query.match(/(?:第\s*(?=\d+\s*章)|chapter\s+)(\d+)/i)?.[1];
  const index = number ? Number(number) - 1 : headings.findLastIndex(o => o.pageNumber! <= current);
  if (!headings[index]) return [current, current];
  return [headings[index].pageNumber!, (headings[index + 1]?.pageNumber ?? count + 1) - 1];
}

// Only the fuzzy quote repair path uses short excerpts.
const EXCERPT = 4000;

export function requestedPage(query: string, current: number) {
  const explicit = query.match(pagePattern)?.[1];
  return (explicit ? Number(explicit) : /本页|这一?页|当前页|(?:this|current) page/i.test(query) ? current : undefined);
}

export async function readSources({ doc, current }: Reading, query: string, signal: AbortSignal, page?: number | 'search') {
  const count = doc.pdfDoc.numPages;
  const target = typeof page === 'number' ? page : requestedPage(query, current);
  const [start, end] = target !== undefined ? [target, target]
    : /本章|这一?章|第.{1,6}章|chapter/i.test(query) ? chapterPages(doc.outline, current, query, count) : [1, count];
  if (start < 1 || end > count || !Number.isInteger(start)) return [];
  const terms = new Set(searchTokens(query.slice(0, 512), 'text').map(t => t.term)
    .filter(s => s.length > 1 && !/^(this|the|paper|what|how|article|are|and|does|page|chapter)$/.test(s)));
  for (const word of glossed(query)) terms.add(word);
  const sections = sectionReader(query, doc.outline);
  let yieldAt = performance.now() + 16;
  type Hit = { source: Source; score: number; heading?: Source; before?: Source; after?: Source };
  const best: Hit[] = [];
  let heading: Source | undefined;
  let previous: Hit | undefined;
  for (let n = start; n <= end; n++) {
    signal.throwIfAborted();
    if (performance.now() > yieldAt) {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      yieldAt = performance.now() + 16;
    }
    const paragraphs = readingOrder(await scanPageLayout(doc.pdfDoc, doc.instance, n));
    signal.throwIfAborted();
    const sources = paragraphs.map(({ index, text, rect }): Source => ({ page: n, paragraph: index, text, rect }));
    if (start === end && (page !== 'search' || target !== undefined)) return sources;
    sections.visit(n, paragraphs);
    for (const [i, source] of sources.entries()) {
      if (previous) previous.after = source;
      if (sections.isHeading(source.text.trim())) heading = source;
      const lower = source.text.toLowerCase();
      let score = (i === 0 ? 0.2 : 0) + (n === start || n === end ? 0.3 : n === current ? 0.1 : 0);
      for (const term of terms) if (lower.includes(term)) score++;
      previous = { source, score, heading, before: previous?.source };
      // Retain only the best 12 anchors and their immediate context, even on long papers.
      if (best.length < 12 || score > best[11].score) {
        best.push(previous);
        best.sort((a, b) => b.score - a.score).splice(12);
      }
    }
  }
  // Keep named sections first, with one source ID per paragraph even where windows overlap.
  const result: Source[] = [];
  const ids = new Map<string, number>();
  const include = (source?: Source) => {
    if (!source) return;
    const key = source.page + ':' + source.paragraph;
    const known = ids.get(key);
    if (known !== undefined) return known;
    ids.set(key, result.length);
    return result.push(source) - 1;
  };
  for (const { page, paragraph } of sections.result())
    include({ page, text: paragraph.text, rect: paragraph.rect, paragraph: paragraph.index });
  // If no words match (e.g. a translated query), retain the positional fallback.
  const hits = best[0]?.score >= 1 ? best.filter(hit => hit.score >= 1) : best;
  for (const hit of hits) include(hit.source);
  for (const hit of hits) {
    const anchor = result[include(hit.source)!];
    anchor.context = { heading: include(hit.heading), before: include(hit.before), after: include(hit.after) };
  }
  return result;
}

/** The passages around a page that share the most words with a quote that did not match. */
export async function nearPassages({ doc }: Reading, quote: string, page: number, signal: AbortSignal) {
  const wanted = new Set(searchTokens(quote.slice(0, 1000), 'text').map(t => t.term));
  const near: (Source & { score: number })[] = [];
  for (const n of [page - 1, page, page + 1]) {
    if (n < 1 || n > doc.pdfDoc.numPages) continue;
    const { paragraphs } = await scanPageLayout(doc.pdfDoc, doc.instance, n);
    signal.throwIfAborted();
    for (const { text, rect, index } of paragraphs) {
      const terms = new Set(searchTokens(text.slice(0, EXCERPT), 'text').map(t => t.term));
      const score = [...wanted].filter(t => terms.has(t)).length / (wanted.size || 1);
      if (score >= .5) near.push({ page: n, rect, text: text.slice(0, EXCERPT), paragraph: index, score });
    }
  }
  return near.sort((a, b) => b.score - a.score).slice(0, 2).map(({ score: _, ...source }): Source => source);
}

export const tools = ['search_document', 'read_page', 'go_to'].map(name => {
  const search = name === 'search_document';
  return { type: 'function', function: { name, description: name === 'go_to'
    ? 'Navigate only when expressly requested by the user.' : search ? 'Search the whole PDF. Returns the best matching excerpts with sourceIds. Name a section, such as abstract or conclusion, to get all of it. Otherwise use words in the language of the PDF.' : 'Read one page of the PDF from top to bottom, with a sourceId per paragraph.',
  parameters: { type: 'object', additionalProperties: false,
    properties: search ? { query: { type: 'string', minLength: 1, maxLength: 200 } } : { page: { type: 'integer', minimum: 1 } },
    required: [search ? 'query' : 'page'] } } };
});

export async function invoke(reading: Reading, name: string, args: string, question: string, signal: AbortSignal) {
  signal.throwIfAborted();
  let input;
  try { input = JSON.parse(args); } catch { return; }
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1) return;
  if (reading.navigationOnly && name !== 'go_to') return;
  if (name === 'search_document' && typeof input.query === 'string' && input.query.trim() && input.query.length <= 200)
    return readSources(reading, input.query, signal, 'search');
  const { page } = input;
  if (!Number.isInteger(page) || page < 1 || page > reading.doc.pdfDoc.numPages) return;
  if (name === 'read_page') return readSources(reading, question, signal, page);
  if (name === 'go_to' && navigationPage(question) === page) {
    reading.jump(page);
    return [];
  }
}
