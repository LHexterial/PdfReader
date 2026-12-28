import type { Anchor } from '../notebook/model';

/*
 * One rule for citations. A source is an excerpt this request supplied: page, region and exact words. The model cites its
 * id, `[s3]`. An id that wasn't supplied is dropped, because a page that merely exists isn't evidence. A block numbers its
 * own anchors from `[s1]`, so the same page of two papers stays two sources.
 */
const CITE = /(`{3,}[^]*?(?:`{3,}|$)|`[^`\n]*`)|[ \t]?\[(?:(s\d+(?:\s*[,;，；、]\s*s\d+)*)|p\. ?(\d+))\]/g;
/** The notebook's QUOTE_LIMIT. This file takes types from there and nothing else. */
const LIMIT = 1400;

const numbers = (ids: string) => [...new Set(ids.match(/\d+/g)!.map(Number))];

/** `[s3]` in half-received text is never shown. */
export const withoutOpenCite = (text: string) => text.replace(/[ \t]?\[s[\ds,;，；、 ]*$/, '');

const same = (a: Anchor, b: Anchor) => a.documentId === b.documentId && a.page === b.page && a.quote === b.quote
  && JSON.stringify(a.rect) === JSON.stringify(b.rect);

export const toAnchor = ({ page, rect, rotation, text }: { page: number; rect?: Anchor['rect']; rotation?: number; text: string },
  paper: { documentId: string; name: string }): Anchor =>
  ({ ...paper, page, rect, rotation, ...(text && { quote: text.slice(0, LIMIT).replace(/[\uD800-\uDBFF]$/, '') }) });

/**
 * Ties the citations of one block to the sources behind them. `[p. 6]` counts when it can only mean one: a source of the
 * block this text replaces, the one supplied source on that page, or the one the sheet already cites there.
 */
export function bindCites(text: string, supplied: readonly Anchor[], own: readonly Anchor[] = [], sheet: readonly Anchor[] = []) {
  const anchors: Anchor[] = [];
  const cite = (source: Anchor) => {
    let at = anchors.findIndex(a => same(a, source));
    if (at < 0) at = anchors.push(source) - 1;
    return '[s' + (at + 1) + ']';
  };
  const only = (list: readonly Anchor[], page: number) => {
    const found = list.filter((a, i) => a.page === page && list.findIndex(b => same(a, b)) === i);
    return found.length === 1 ? found[0] : undefined;
  };
  const bound = text.replace(CITE, (match, code: string, ids: string, page: string) => {
    if (code) return match;
    const n = Number(page);
    const found = ids ? numbers(ids).map(id => supplied[id - 1]) : [only(own, n) ?? only(supplied, n) ?? only(sheet, n)];
    const cited = found.flatMap(source => source ? [cite(source)] : []);
    return cited.length ? (/^[ \t]/.exec(match)?.[0] ?? '') + cited.join(' ') : '';
  });
  return { text: bound, anchors };
}

/** The same text with pages for ids: for the clipboard, the notebook and later requests, where the ids mean nothing. */
export function citePages(text: string, sources: readonly { page: number }[] = []) {
  if (!sources.length) return text;
  return text.replace(CITE, (match, _code, ids?: string) => {
    if (!ids) return match;
    const pages = [...new Set(numbers(ids).flatMap(id => sources[id - 1]?.page ?? []))];
    return pages.length ? (/^[ \t]/.exec(match)?.[0] ?? '') + pages.map(page => `[p. ${page}]`).join(' ') : '';
  });
}
