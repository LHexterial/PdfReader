import type { SelectionPayload } from '../../types/translation';
import { normalizeRowCites } from './comparison';
import { mapCites, mapPlateFences } from './fences';
import type { Anchor } from '../notebook/model';

/*
 * One rule for citations. A source is an excerpt this request supplied: page, region and exact words. The model cites its
 * id, `[s3]`. An id that wasn't supplied is dropped, because a page that merely exists isn't evidence. A block numbers its
 * own anchors from `[s1]`, so the same page of two papers stays two sources.
 */
const CITE = /(`{3,}[^]*?(?:`{3,}|$)|`[^`\n]*`)|[ \t]?\[(?:(s\d+(?:\s*[,;，；、]\s*s\d+)*)|p\. ?(\d+))\]/g;
/** The notebook's QUOTE_LIMIT. This file takes types from there and nothing else. */
const LIMIT = 1400;

function plateCites(text: string, supplied: number, move: (id: string) => string | undefined) {
  return mapPlateFences(text, (whole, open, body, close) => {
    if (close === undefined) return whole;
    if (body.length <= 16000 && body.includes('"compare"') && body.includes('[s')) {
      try {
        const raw = JSON.parse(body);
        if (normalizeRowCites(raw, supplied)) body = JSON.stringify(raw) + '\n';
      } catch { /* Keep malformed text available for manual repair. */ }
    }
    return open + mapCites(body, move) + close;
  });
}

const numbers = (ids: string) => [...new Set(ids.match(/\d+/g)!.map(Number))];

/** `[s3]` in half-received text is never shown. */
export const withoutOpenCite = (text: string) => text.replace(/[ \t]?\[s[\ds,;，；、 ]*$/, '');

const same = (a: Anchor, b: Anchor) => a.documentId === b.documentId && a.page === b.page && a.quote === b.quote
  && JSON.stringify(a.rect) === JSON.stringify(b.rect);

export const toAnchor = ({ page, rect, rotation, text }: { page: number; rect?: Anchor['rect']; rotation?: number; text: string },
  paper: { documentId: string; name: string }): Anchor =>
  ({ ...paper, page, rect, rotation, ...(text && { quote: text.slice(0, LIMIT).replace(/[\uD800-\uDBFF]$/, '') }) });

export function selectedPassage(doc: { id: string; name: string } | undefined, selection?: SelectionPayload, paper?: string) {
  if (!doc || (paper && doc.id !== paper) || !selection) return;
  const text = (selection.copyText || selection.cleanedText).trim();
  if (!text || selection.pageNumber < 1) return;
  return toAnchor({ page: selection.pageNumber, text, rect: selection.normalizedRects[0] },
    { documentId: doc.id, name: doc.name });
}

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
  const byPage = (n: number) => only(own, n) ?? only(supplied, n) ?? only(sheet, n);
  const bound = plateCites(text, supplied.length, id => {
    const page = /^p\. ?(\d{1,6})$/.exec(id);
    const source = page ? byPage(+page[1]) : /^s\d{1,4}$/.test(id) ? supplied[+id.slice(1) - 1] : undefined;
    return source && cite(source).slice(1, -1);
  }).replace(CITE, (match, code: string, ids: string, page: string) => {
    if (code) return match;
    const n = Number(page);
    const found = ids ? numbers(ids).map(id => supplied[id - 1]) : [byPage(n)];
    const cited = found.flatMap(source => source ? [cite(source)] : []);
    return cited.length ? (/^[ \t]/.exec(match)?.[0] ?? '') + cited.join(' ') : '';
  });
  return { text: bound, anchors };
}

/**
 * The same citations, ready for one more source at the end of the list: an id that names nothing goes, before the new
 * source can give it a meaning, and in a plate a page with one source becomes that source, before a second one shares it.
 */
export function settleCites(text: string, anchors: readonly Anchor[]) {
  return plateCites(text, anchors.length, id => {
    const page = /^p\. ?(\d{1,6})$/.exec(id);
    if (!page) return /^s\d{1,4}$/.test(id) && anchors[+id.slice(1) - 1] ? id : undefined;
    const found = anchors.flatMap((a, i) => a.page === +page[1] ? 's' + (i + 1) : []);
    return found.length > 1 ? id : found[0];
  }).replace(CITE, (match, _code, ids?: string) => {
    if (!ids || numbers(ids).every(n => anchors[n - 1])) return match;
    const left = numbers(ids).filter(n => anchors[n - 1]);
    return left.length ? (/^[ \t]/.exec(match)?.[0] ?? '') + '[' + left.map(n => 's' + n).join(', ') + ']' : '';
  });
}

/** The same text with pages for ids: for the clipboard, the notebook and later requests, where the ids mean nothing. */
export function citePages(text: string, sources: readonly { page: number }[] = []) {
  if (!sources.length) return text;
  return plateCites(text, sources.length, id => {
    if (/^p\. ?\d{1,6}$/.test(id)) return sources.some(s => s.page === +id.slice(2)) ? id : undefined;
    const source = /^s\d{1,4}$/.test(id) && sources[+id.slice(1) - 1];
    return source ? 'p. ' + source.page : undefined;
  }).replace(CITE, (match, _code, ids?: string) => {
    if (!ids) return match;
    const pages = [...new Set(numbers(ids).flatMap(id => sources[id - 1]?.page ?? []))];
    return pages.length ? (/^[ \t]/.exec(match)?.[0] ?? '') + pages.map(page => `[p. ${page}]`).join(' ') : '';
  });
}
