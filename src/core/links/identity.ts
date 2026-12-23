import type { PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';
import type { PaperIdentity } from '../phase29Contracts';
import { detectCitation, type FirstPages } from '../pdf/citationMeta';
import { arxiv, arxivs, contentWords, doi, dois, title } from './normalize';

export function paperIdentity(fileName: string, pages: FirstPages, citation?: PdfDocumentMeta['citation'],
  uris: readonly string[] = []): PaperIdentity {
  const stored = isCitationRecord(citation) ? citation : undefined;
  const record = stored ?? detectCitation(pages, fileName).record;
  const display = record.title.trim();
  const norm = title(display);
  const family = record.authors[0]?.trim().split(/\s+/).at(-1);
  const first = (pages.lines[0] ?? []).map(line => line.text).join('\n')
    .split(/^(?:references|bibliography|works cited|literature cited|参考文献)\s*$/im)[0];
  // The page's own text comes before its links. A page naming several papers doesn't say which one it is.
  const sources = [first, uris.join('\n')];
  const find = (field: 'doi' | 'arxiv', parse: typeof doi, all: typeof dois) => {
    if (record[field] || stored?.edited.includes(field)) return parse(record[field] ?? '');
    for (const source of sources) {
      const values = all(source);
      if (values.length) return values.length === 1 ? values[0] : undefined;
    }
  };
  return {
    source: stored ? 'citation' : display ? 'detected' : 'name',
    title: display || fileName.replace(/\.pdf$/i, ''),
    titleNorm: norm.length >= 24 && contentWords(norm).length >= 4 ? norm : undefined,
    firstAuthor: family ? title(family) : undefined, author: family || undefined, year: record.year,
    doi: find('doi', doi, dois), arxiv: find('arxiv', arxiv, arxivs),
  };
}
