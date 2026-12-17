export const TEXT_INDEX_ALGORITHM = 1;
export type SearchField = 'name' | 'heading' | 'note' | 'quote' | 'word' | 'context' | 'term' | 'bookmark' | 'text';
export interface SearchToken { term: string; start: number; end: number; lemma?: string; han?: boolean }
export type CatalogueKind = 'note' | 'highlight' | 'word' | 'context' | 'term' | 'bookmark' | 'heading' | 'document';
export interface CatalogueRecord {
  id: string;                   // `${kind}:${source id}[:${n}]`, stable across rebuilds
  kind: CatalogueKind;
  documentId?: string;          // absent for desk-wide terms and words without a document
  page?: number;
  rect?: [number, number, number, number];   // page-relative 0–1, for the landing marker
  fields: Partial<Record<SearchField, string>>;
  colour?: string;              // highlight colour token name, for the row dot
  updatedAt: number;
}
export type DeskScope = 'commands' | 'everything' | 'document' | 'notes' | 'words' | 'full-text';
export interface DeskQuery { text: string; scope: DeskScope; activeDocumentId?: string; limitPerGroup?: number }
export interface DeskResult {
  key: string;
  kind: CatalogueKind | 'text' | 'match';    // 'match' = This document scope
  documentId?: string;
  documentName?: string;
  page?: number;
  rect?: [number, number, number, number];
  snippet: string;              // plain text, ≤ 160 characters
  marks: [number, number][];    // ranges in snippet to wrap in <mark>
  secondary?: string;           // a note's comment or a word's meaning
  colour?: string;
  cached: boolean;
  score: number;
}
export interface DeskGroup { id: 'notes' | 'words' | 'terms' | 'bookmarks' | 'headings' | 'documents' | 'full-text' | 'document'; total: number; results: DeskResult[] }
export interface FullTextHit { documentId: string; page: number; score: number; snippet: string; marks: [number, number][] }
export interface IndexProgress { done: number; total: number; running: boolean; enabled: boolean; partial: string[]; bytes: number }
export interface TextIndexRecord {      // exactly plan §3.3, plus `partial`
  documentId: string; algorithm: number; pdfHash: string; pages: number; builtAt: number;
  postings: Uint8Array; vocabulary: string[]; pageLengths: Uint16Array; texts: Blob;
  partial?: { indexedPages: number };
}
export interface CatalogueEngine {
  ready(): Promise<void>;                                            // builds on first call, in idle slices
  search(text: string, kinds: readonly CatalogueKind[], limit: number, signal?: AbortSignal): Promise<DeskResult[]>;
  byDocument(text: string, signal?: AbortSignal): Promise<Map<string, DeskResult>>;   // best hit per document (Library search)
  release(): void;                                                   // schedules the 5-minute release (plan §3.4)
}
export interface FullTextEngine {
  search(text: string, limit: number, signal?: AbortSignal): Promise<{ hits: FullTextHit[]; total: number; documents: number }>;
  pageText(documentId: string, page: number): Promise<string | undefined>;   // for the preview (R20)
  progress(): IndexProgress;
  subscribe(listener: () => void): () => void;
}
