import { LINKS_ALGORITHM, type LinksRequest, type PaperLinksRecord, type ReferenceEntry29 } from '../phase29Contracts';
import { BRACKET_ENTRY, DOTTED_ENTRY, END_REFERENCES_HEADING, REFERENCES_HEADING } from '../pdf/referencePatterns';
import { arxivs, breaks, dois, entry } from './normalize';
import { cappedRecord } from './record';

type ExtractRequest = Extract<LinksRequest, { kind: 'extract' }>;
export type LinkLine = ExtractRequest['lines'][number];

const author = /^([\p{Lu}][\p{L}'’-]+),\s*\p{Lu}/u;
const ended = /(?:[.!?。]|\b(?:19|20)\d{2}[a-z]?\)?|\d+[-–]\d+)$/;
const brokenDoi = /\b10\.\d{4,9}\/\S*[-./_]$/;
type Style = 'bracket' | 'dotted' | 'paren';
const markers: [Style, RegExp][] = [['bracket', BRACKET_ENTRY], ['dotted', DOTTED_ENTRY], ['paren', /^\((\d{1,3})\)\s*\S/]];
function marker(line: string) {
  for (const [style, pattern] of markers) {
    const value = pattern.exec(line)?.[1];
    if (value) return { style, value: Number(value) };
  }
}

// A wrapped line sits right of its entry's first line. A larger step is the next column.
const indented = (line: LinkLine, entry: LinkLine) =>
  line.page === entry.page && line.left > entry.left + .012 && line.left < entry.left + .2;

// Some PDF producers emit rows across columns. Split only when both columns
// have a body of text and a wide empty band separates their line starts.
function readingOrder(lines: readonly LinkLine[]) {
  const pages = new Map<number, LinkLine[]>();
  for (const line of lines) {
    if (!pages.has(line.page)) pages.set(line.page, []);
    pages.get(line.page)!.push(line);
  }
  return [...pages.values()].flatMap(page => {
    const left = page.filter(line => line.left < .45);
    const right = page.filter(line => line.left >= .45);
    if (left.length < 2 || right.length < 2 || left.some(line => line.left > .32)) return page;
    return [...left, ...right];
  });
}

export function extractReferences(lines: readonly LinkLine[]): ReferenceEntry29[] {
  const start = lines.findLastIndex(line => REFERENCES_HEADING.test(line.text));
  const ordered = readingOrder(lines.slice(start + 1));
  const refs: ReferenceEntry29[] = [];
  let current: LinkLine | undefined;
  let number: number | undefined;
  let style: Style | undefined;
  let text = '';
  let previous: LinkLine | undefined;
  function finish() {
    if (!current) return;
    // Identifiers and page ranges can look like years.
    const yearText = text.replace(/10\.\d{4,9}\/\S+|\d{4}\.\d{4,5}(?:v\d+)?|\d+\s*[-–—]\s*\d+/gi, '');
    const year = Number(yearText.match(/\b((?:19|20)\d{2})[a-z]?\b/i)?.[1]) || undefined;
    const surname = author.exec(text)?.[1];
    // Two different identifiers mean two papers, or two entries read as one. Neither says which this is.
    const only = (values: string[]) => values.length === 1 ? values[0] : undefined;
    // A DOI broken across lines can read as a shorter one, such as the whole proceedings'.
    const cut = text.split(/\n(?=\d)/).slice(0, -1).some(line => brokenDoi.test(line));
    refs.push({ label: number !== undefined ? String(number) : (surname && year ? surname + ', ' + year : undefined),
      page: current.page, top: current.top, norm: entry(text), breaks: breaks(text), year, doi: cut ? undefined : only(dois(text)), arxiv: only(arxivs(text)) });
    current = undefined;
  }
  for (const line of ordered) {
    const value = line.text.normalize('NFKC').trim();
    // A bare number is a page number, unless a DOI just broke off and it is long enough to be the rest.
    if (!value || /^\d+$/.test(value) && !(value.length > 4 && brokenDoi.test(text))) continue;
    if (END_REFERENCES_HEADING.test(value)) break;
    const wrapped = !!current && indented(line, current);
    const mark = marker(value);
    // As in buildReferenceIndex, the first entry fixes the numbering. ACM entries can wrap before "2017. Title".
    const label = mark && !wrapped && (!style || mark.style === style)
      && !(mark.style === 'dotted' && /^(?:19|20)\d{2}$/.test(String(mark.value)) && number !== mark.value - 1);
    const unindented = current && previous && previous.page === line.page
      && previous.left > line.left + Math.max(.005, line.height / 2)
      && Math.abs(line.left - current.left) < .012;
    // In a numbered list "Springer, New York" continues the entry.
    const byAuthor = !style && !wrapped && author.test(value) && (!current || ended.test(text));
    if (label || byAuthor || unindented || (!current && start >= 0)) {
      finish();
      if (refs.length === 400) break;
      current = line;
      number = label ? mark.value : undefined;
      if (label) style = mark.style;
      text = value;
    } else if (current && text.length < 4096) text += '\n' + value;
    previous = line;
  }
  finish();
  return refs;
}

export function extractRecord({ documentId, identity, lines }: ExtractRequest): PaperLinksRecord {
  return cappedRecord({ documentId, identity, refs: extractReferences(lines), algorithm: LINKS_ALGORITHM, builtAt: Date.now() });
}
