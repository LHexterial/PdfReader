import type { NormalizedRect } from './translation';

export interface VocabEntry {
  id: string;
  word: string;
  normalized: string;
  lemma?: string;
  phonetic?: string;
  audioUrl?: string;
  summaryZh: string;
  contextualNote?: string;
  contextSentence?: string;
  documentId?: string;
  documentName?: string;
  pageNumber?: number;
  rects?: NormalizedRect[];
  createdAt: number;
  updatedAt: number;
}
