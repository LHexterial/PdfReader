import type { PDFDocumentProxy } from 'pdfjs-dist';
import { extractAbstract } from '../../../core/pdf/abstract';
import { detectPageFigures } from '../../../core/pdf/pageFigures';
import { loadPageText } from '../../../core/pdf/pageText';
import { loadPageDrawings, loadPageLayout, peekPageDrawings, readerIdle } from '../../../core/pdf/paragraphCache';
import { planSkim } from '../../../core/pdf/skimPlan';
import type { SkimBlock } from '../../../core/pdf/skimPlan';
import type { OutlineItem } from '../../../types';

export interface SkimSource {
  pdfDoc: PDFDocumentProxy;
  instance: number;
  outline: readonly OutlineItem[];
  pageCount: number;
}

/** A page's lit blocks in reading order, or null when the page has no text to skim. */
export type SkimPlan = readonly SkimBlock[] | null;

interface DocPlans {
  outline: readonly OutlineItem[];
  pages: Map<number, Promise<SkimPlan>>;
  abstract?: Promise<{ pageNumber: number; paragraphs: number[] } | undefined>;
}

const cache = new WeakMap<PDFDocumentProxy, Map<number, DocPlans>>();

/** Outline entries with a `top` (R36). Entries without one contribute no hole. */
export function headingTops(outline: readonly OutlineItem[]) {
  const result: { id: string; pageNumber: number; top: number; title: string }[] = [];
  const visit = (items: readonly OutlineItem[]) => {
    for (const item of items) {
      if (item.pageNumber !== null && item.top !== undefined && Number.isFinite(item.top)) {
        result.push({ id: item.id, pageNumber: item.pageNumber, top: item.top, title: item.title });
      }
      visit(item.items);
    }
  };
  visit(outline);
  return result;
}

function plansFor(source: SkimSource): DocPlans {
  let byInstance = cache.get(source.pdfDoc);
  if (!byInstance) cache.set(source.pdfDoc, byInstance = new Map());
  let plans = byInstance.get(source.instance);
  // A stored inferred outline can arrive after the first plan. Plans follow the outline the reader sees.
  if (!plans || plans.outline !== source.outline) byInstance.set(source.instance, plans = { outline: source.outline, pages: new Map() });
  return plans;
}

function loadAbstract(source: SkimSource, plans: DocPlans) {
  plans.abstract ??= (async () => {
    const pages = await Promise.all([1, 2].filter(page => page <= source.pageCount)
      .map(page => loadPageText(source.pdfDoc, source.instance, page)));
    const found = extractAbstract(pages, headingTops(source.outline));
    return found && { pageNumber: found.pageNumber, paragraphs: found.paragraphs };
  })().catch(() => { plans.abstract = undefined; return undefined; });
  return plans.abstract;
}

/** Figures come from cached drawings only. Missing drawings are requested at idle for the next plan. */
function cachedFigures(source: SkimSource, pageNumber: number, paragraphs: readonly { text: string; rect: { x: number; y: number; width: number; height: number } }[]) {
  const drawings = peekPageDrawings(source.pdfDoc, source.instance, pageNumber);
  if (drawings) return detectPageFigures(drawings, paragraphs);
  void loadPageDrawings(source.pdfDoc, source.instance, pageNumber, { idle: true }).catch(() => undefined);
  return [];
}

async function build(source: SkimSource, plans: DocPlans, pageNumber: number): Promise<SkimPlan> {
  const [model, layout] = await Promise.all([
    loadPageText(source.pdfDoc, source.instance, pageNumber),
    loadPageLayout(source.pdfDoc, source.instance, pageNumber, { idle: true }),
  ]);
  if (!model.paragraphs.length) return null;
  const abstract = pageNumber <= 2 ? await loadAbstract(source, plans) : undefined;
  // The plan itself is one short slice (≤ 4 ms per page), run when the reader is idle.
  const idle = new AbortController();
  await readerIdle(idle.signal);
  const headings = headingTops(source.outline).filter(h => h.pageNumber === pageNumber).map(h => h.top);
  const figures = cachedFigures(source, pageNumber, layout.paragraphs);
  return planSkim({ model, layout, headingsTop: headings, figures, abstract });
}

/** Builds (or returns) one page's plan. Retry transient failures on the next request. */
export function loadSkimPlan(source: SkimSource, pageNumber: number): Promise<SkimPlan> {
  const plans = plansFor(source);
  let plan = plans.pages.get(pageNumber);
  if (!plan) {
    plan = build(source, plans, pageNumber).catch(() => {
      if (plans.pages.get(pageNumber) === plan) plans.pages.delete(pageNumber);
      return null;
    });
    plans.pages.set(pageNumber, plan);
  }
  return plan;
}

/** A page's figures can arrive after its first plan. Drop that plan so the next request includes them. */
export async function refreshWithFigures(source: SkimSource, pageNumber: number): Promise<boolean> {
  if (peekPageDrawings(source.pdfDoc, source.instance, pageNumber)) return false;
  await loadPageDrawings(source.pdfDoc, source.instance, pageNumber, { idle: true }).catch(() => undefined);
  if (!peekPageDrawings(source.pdfDoc, source.instance, pageNumber)) return false;
  plansFor(source).pages.delete(pageNumber);
  return true;
}
