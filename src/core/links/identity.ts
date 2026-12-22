import type { PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';
import type { PaperIdentity } from '../phase29Contracts';
import { detectCitation, type FirstPages } from '../pdf/citationMeta';
import { arxiv, contentWords, doi, title } from './normalize';

export function paperIdentity(fileName: string, pages: FirstPages, citation?: PdfDocumentMeta['citation'],
  uris: readonly string[] = []): PaperIdentity {
  const stored = isCitationRecord(citation) ? citation : undefined;
  const record = stored ?? detectCitation(pages, fileName).record;
  const display = record.title.trim();
  const norm = title(display);
  const family = record.authors[0]?.trim().split(/\s+/).at(-1);
  const first = (pages.lines[0] ?? []).map(line => line.text).join('\n')
    .split(/^(?:references|bibliography|works cited|literature cited|参考文献)\s*$/im)[0];
  const sources = [first, ...uris];
  const find = (field: 'doi' | 'arxiv', parse: typeof doi) => {
    if (record[field] || stored?.edited.includes(field)) return parse(record[field] ?? '');
    for (const source of sources) {
      const value = parse(source);
      if (value) return value;
    }
  };
  return {
    source: stored ? 'citation' : display ? 'detected' : 'name',
    title: display || fileName.replace(/\.pdf$/i, ''),
    titleNorm: norm.length >= 24 && contentWords(norm).length >= 4 ? norm : undefined,
    firstAuthor: family ? title(family) : undefined, year: record.year,
    doi: find('doi', doi), arxiv: find('arxiv', arxiv),
  };
}
