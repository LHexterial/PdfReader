import { LINKS_ALGORITHM, type LinksRequest, type PaperLinksRecord, type ReferenceEntry29 } from '../phase29Contracts';
import { BRACKET_ENTRY, DOTTED_ENTRY, END_REFERENCES_HEADING, REFERENCES_HEADING } from '../pdf/referencePatterns';
import { arxiv, doi, entry } from './normalize';
import { cappedRecord } from './record';

type ExtractRequest = Extract<LinksRequest, { kind: 'extract' }>;
export type LinkLine = ExtractRequest['lines'][number];

export function hasBibliographyHeading(text: string) {
  return text.split(/\r?\n/).some(line => REFERENCES_HEADING.test(line));
}

export function bibliographyStart(pages: readonly string[]) {
  const last = pages.findLastIndex(hasBibliographyHeading);
  return last >= 0 ? last + 1 : Math.floor(pages.length * .75) + 1;
}

const author = /^([\p{Lu}][\p{L}'’-]+),\s*\p{Lu}/u;
const ended = /(?:[.!?。]|\b(?:19|20)\d{2}[a-z]?\)?|\d+[-–]\d+)$/;
const marker = (line: string) => BRACKET_ENTRY.exec(line)?.[1] ?? DOTTED_ENTRY.exec(line)?.[1]
  ?? /^\((\d{1,4})\)\s*\S/.exec(line)?.[1];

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
  const ordered = readingOrder(lines);
  const start = ordered.findLastIndex(line => REFERENCES_HEADING.test(line.text));
  const refs: ReferenceEntry29[] = [];
  let current: LinkLine | undefined;
  let number: string | undefined;
  let text = '';
  let previous: LinkLine | undefined;
  function finish() {
    if (!current) return;
    const yearText = text.replace(/10\.\d{4,9}\/\S+|\d{4}\.\d{4,5}(?:v\d+)?/gi, '');
    const year = Number(yearText.match(/\b((?:19|20)\d{2})[a-z]?\b/i)?.[1]) || undefined;
    const surname = author.exec(text)?.[1];
    refs.push({ label: number ?? (surname && year ? surname + ', ' + year : undefined),
      page: current.page, top: current.top, norm: entry(text), year, doi: doi(text), arxiv: arxiv(text) });
    current = undefined;
  }
  for (let i = start + 1; i < ordered.length; i++) {
    const line = ordered[i];
    const value = line.text.normalize('NFKC').trim();
    if (!value || /^\d+$/.test(value)) continue;
    if (END_REFERENCES_HEADING.test(value)) break;
    const label = marker(value);
    const unindented = current && previous && previous.page === line.page
      && previous.left > line.left + Math.max(.005, line.height / 2)
      && Math.abs(line.left - current.left) < .012;
    const byAuthor = author.test(value) && (!current || ended.test(text));
    if (label || byAuthor || unindented || (!current && start >= 0)) {
      finish();
      if (refs.length === 400) break;
      current = line;
      number = label && String(Number(label));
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
