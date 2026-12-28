import { extractAbstract } from '../pdf/abstract';
import { parseNumbering } from '../pdf/inferOutline';
import type { PageTextLayout } from '../pdf/extractParagraphs';
import type { OutlineItem, PageParagraph, PageTextModel } from '../../types';

// A section is asked for by name, often in another language than the paper's.
const names: [ask: RegExp, heading: string][] = [
  [/摘\s*要|\babstract\b/i, 'abstract|summary|摘\\s*要'],
  [/引言|绪论|前言|\bintroduction\b/i, 'introduction|引\\s*言|绪\\s*论|前\\s*言'],
  [/相关工作|\brelated work\b/i, 'related work|background|相关工作'],
  [/研究方法|方法(?:部分|章节|一节)|\bmethods? section\b|\bmethodology\b/i, 'methods?|methodology|approach|(?:研究)?方\\s*法'],
  [/实验(?:部分|章节|一节)|\bexperiments? section\b/i, 'experiments?|experimental (?:setup|results)|evaluation|实\\s*验'],
  [/结果(?:部分|章节|一节)|\bresults? section\b/i, 'results?|(?:实验)?结\\s*果'],
  [/讨论(?:部分|章节|一节)|\bdiscussion\b/i, 'discussion|讨\\s*论'],
  [/结论|\bconclusions?\b/i, 'conclusions?|concluding remarks|结\\s*论|总\\s*结'],
  [/局限|\blimitations?\b/i, 'limitations?|局限(?:性)?'],
];
const heading = new RegExp('^(?:' + names.map(n => n[1]).join('|')
  + '|references|bibliography|acknowledge?ments?|appendix|参考文献|致\\s*谢|附\\s*录)(?:\\s+and\\s+.{1,40})?[:：.]?$', 'i');
// The extractor sometimes sets a heading and its first paragraph as one: "1 Introduction Reading systems…".
const lead = new RegExp('^(?:(?:\\d{1,2}|[IVX]{1,5})\\.?\\s+(?:' + names.map(n => n[1]).join('|') + ')|abstract|摘\\s*要)(?:\\s*[-:：.—–]\\s*|\\s+)', 'i');
const runsIn = (text: string) => { const label = lead.exec(text); return !!label && /^[\p{Lu}\p{Script=Han}"]/u.test(text.slice(label[0].length)); };
const after = /^(?:index terms|key\s?words|关键词|关键字|ccs concepts)/i;

// Words a question may use for things an English paper says differently.
const glossary: [RegExp, string[]][] = [
  [/样本/, ['sample']], [/方法/, ['method']], [/贡献|创新/, ['contribution', 'we propose', 'we introduce', 'we present', 'novel']],
  [/结论/, ['conclusion', 'conclude']], [/局限|不足/, ['limitation']], [/结果|发现/, ['result', 'finding', 'we find', 'we show']],
  [/实验/, ['experiment']], [/数据集/, ['dataset', 'benchmark']], [/假设/, ['hypothes', 'assum']], [/未来/, ['future work']],
];
export const glossed = (query: string) => glossary.flatMap(([ask, words]) => ask.test(query) ? words : []);

/** Down one column, then the next. Page order alone would weave the columns together. */
export function readingOrder({ paragraphs, columnGutters = [] }: PageTextLayout) {
  if (!columnGutters.length) return paragraphs;
  const place = ({ rect }: Omit<PageParagraph, 'id'>) => {
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    const band = columnGutters.findIndex(g => y >= g.top && y <= g.bottom);
    const above = columnGutters.filter(g => g.bottom < y).length;
    return band < 0 ? [above * 2, 0, y] : [band * 2 + 1, x > (columnGutters[band].left + columnGutters[band].right) / 2 ? 1 : 0, y];
  };
  return paragraphs.map(p => ({ p, at: place(p) }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.at[2] - b.at[2]).map(({ p }) => p);
}

export interface Passage { page: number; paragraph: Omit<PageParagraph, 'id'> }

/** Collects the sections a query names while the caller walks the pages in order. */
export function sectionReader(query: string, outline: readonly OutlineItem[]) {
  const wanted = names.filter(([ask]) => ask.test(query));
  const titles = new Set<string>();
  const visit = (items: readonly OutlineItem[]) => items.forEach(i => { titles.add(i.title.trim().toLowerCase()); visit(i.items); });
  visit(outline ?? []);
  const abstract = wanted.some(([, name]) => name.startsWith('abstract'));
  const label = new RegExp('^(?:' + wanted.map(n => n[1]).join('|') + ')(?![\\p{L}\\p{N}])', 'iu');
  const isHeading = (text: string) => {
    if (runsIn(text)) return true;
    if (text.length > 90 || /[。!?！？;；,，]$/.test(text)) return false;
    const rest = parseNumbering(text)?.rest;
    return titles.has(text.toLowerCase()) || heading.test(text) || (!!rest && /^[\p{Lu}\p{Script=Han}]/u.test(rest));
  };
  const found: Passage[] = [];
  const front: { pageNumber: number; paragraphs: Omit<PageParagraph, 'id'>[] }[] = [];
  let open = false;
  let size = 0;
  return {
    isHeading,
    visit(page: number, paragraphs: Omit<PageParagraph, 'id'>[]) {
      if (!wanted.length) return;
      if (page <= 2) front.push({ pageNumber: page, paragraphs });
      for (const paragraph of paragraphs) {
        const text = paragraph.text.trim();
        const title = parseNumbering(text)?.rest ?? text;
        const starts = label.test(title) && isHeading(text);
        if (starts) open = true;
        else if (open && (isHeading(text) || after.test(text))) open = false;
        if (!open || size > 12_000) continue;
        size += text.length;
        found.push({ page, paragraph });
      }
    },
    result() {
      // Many papers leave the label out.
      if (abstract && !found.some(({ paragraph }) => paragraph.text.length > 120)) {
        const guess = extractAbstract(front as unknown as PageTextModel[], []);
        const all = front.find(f => f.pageNumber === guess?.pageNumber)?.paragraphs ?? [];
        const from = guess ? all.findIndex(p => guess.paragraphs.includes(p.index)) : -1;
        // It may go on in another box. The next heading ends it.
        for (let i = from; i >= 0 && i < all.length && i < from + 6 && (i === from || !isHeading(all[i].text.trim())); i++)
          found.push({ page: guess!.pageNumber, paragraph: all[i] });
      }
      return found;
    },
  };
}
