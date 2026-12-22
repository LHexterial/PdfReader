import { createTranslator } from '../../i18n/message';
import { fuzzyMatch } from '../../utils/fuzzyMatch';
import { parsePageQuery } from '../text/pageQuery';
import type { LocationCandidate, LocationContext, ResolveLocation } from '../phase28Contracts';
import type { Command } from './types';

export const resolveLocation: ResolveLocation = async (query, ctx, signal) => {
  const t = createTranslator(ctx.locale === 'zh-CN' ? 'zh-CN' : 'en');
  const rows: LocationCandidate[] = [];
  function add(kind: LocationCandidate['kind'], page: number, label: string, score: number, top?: number) {
    if (page >= 1 && page <= ctx.numPages) rows.push({ kind, page, label, score, top });
  }
  const readings = parsePageQuery(query);
  const printed = readings.find(reading => reading.kind === 'label');
  for (const r of readings) {
    if (signal?.aborted) return [];
    switch (r.kind) {
      case 'number': {
        const other = ctx.labels?.findIndex((label, i) => label === printed?.value && i + 1 !== r.value);
        add('page', r.value, t(other != null && other >= 0 ? 'pageFinder.file' : 'pageFinder.page', { page: r.value }), 1);
        break;
      }
      case 'label':
        ctx.labels?.forEach((label, i) => {
          if (label.toLowerCase() === r.value.toLowerCase() && !rows.some(row => row.page === i + 1))
            add('label', i + 1, t('pageFinder.printed', { label }), .99);
        });
        break;
      case 'relative':
        add('relative', ctx.currentPage + r.delta, t('pageFinder.relative', { delta: query.trim() }), 1);
        break;
      case 'percent':
        if (r.value <= 100) add('percent', Math.max(1, Math.round(r.value * ctx.numPages / 100)),
          t('pageFinder.percent', { percent: query.trim() }), 1);
        break;
      case 'end':
        add('end', ctx.numPages, t('pageFinder.end'), 1);
        break;
      case 'object': {
        const index = await ctx.references();
        if (signal?.aborted) return [];
        const entry = index.entries.get(`${r.object}:${r.label.toLowerCase()}`);
        if (entry) add(r.object, entry.pageNumber, t(`pageFinder.${r.object}`, { label: r.label }), 1, entry.top);
        break;
      }
      case 'section':
      case 'text': {
        // A numeral that named a page or section isn't also a heading search.
        if (r.kind === 'text' && readings.some(reading => reading.kind === 'section') && rows.length) break;
        const match = (kind: LocationCandidate['kind'], page: number, label: string, top?: number) => {
          const result = fuzzyMatch(label, query);
          if (result) add(kind, page, label, .5 + Math.max(0, result.score) / 1000, top);
        };
        const visit = (items: LocationContext['outline']) => {
          for (const item of items) {
            if (item.pageNumber && r.kind === 'section') {
              const section = /^§?\s*(\d+(?:\.\d+)*|[ivxlcdm]+)(?:[.)、:]?\s+|$|(?=\p{Script=Han}))/iu.exec(item.title);
              if (section && section[1].toLowerCase() === r.number.toLowerCase())
                add('section', item.pageNumber, t('pageFinder.section', {
                  number: section[1], title: item.title.slice(section[0].length),
                }).trim(), .95, item.top);
            } else if (item.pageNumber) match('heading', item.pageNumber, item.title, item.top);
            visit(item.items);
          }
        };
        visit(ctx.outline);
        if (r.kind === 'text') {
          for (const b of ctx.bookmarks) match('bookmark', b.pageNumber, b.title);
          for (const p of ctx.placeholders) match('placeholder', p.page, t('placeholder.tip', { n: p.slot, page: p.page }), p.y);
        }
      }
    }
  }
  return rows.sort((a, b) => b.score - a.score).slice(0, 6);
};

export const locationCommand: Command = {
  async run(args, ctx) {
    if (args && typeof args === 'object' && 'query' in args && 'context' in args && typeof args.query === 'string')
      return resolveLocation(args.query, args.context as LocationContext, ctx.signal);
    if (ctx.signal?.aborted || typeof document === 'undefined') return;
    const input = document.querySelector<HTMLInputElement>('#reader-page-number');
    input?.focus();
    input?.select();
  },
};
