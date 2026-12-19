export type CitationType = 'article' | 'inproceedings' | 'misc' | 'thesis' | 'book';
export type CitationField = 'type' | 'title' | 'authors' | 'year' | 'venue' | 'volume' | 'pages' | 'doi' | 'arxiv' | 'url' | 'key';
export interface CitationRecord {
  type: CitationType;
  title: string;
  authors: string[];          // "Given Family" each, in order
  year?: number;              // 1800–2200
  venue?: string; volume?: string; pages?: string; doi?: string; arxiv?: string; url?: string;
  key: string;                // [a-z0-9_:-]{1,64}
  edited: CitationField[];    // fields the reader changed (no "detected" tag)
  updatedAt: number;          // merge key
}
export interface CitationTombstone { cleared: true; updatedAt: number }
export interface DetectedCitation {
  record: Omit<CitationRecord, 'edited' | 'updatedAt'>;
  found: CitationField[];     // fields detection actually filled ("detected" tags)
}
export function isCitationRecord(value: CitationRecord | CitationTombstone | undefined): value is CitationRecord {
  return value !== undefined && !('cleared' in value);
}
