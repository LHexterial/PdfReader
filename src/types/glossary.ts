export interface GlossaryTerm {
  id: string;                  // stable: hash of normalized term
  term: string;                // "LLM", "attention"
  expansion?: string;          // "Large Language Model"
  translation?: string;        // reader's preferred translation
  firstPage?: number; firstTop?: number;
  source: 'detected' | 'reader';
}
export interface DocumentGlossary {
  algorithm: number;           // TERMS_ALGORITHM; a different value means detect again
  items: GlossaryTerm[];
  edits?: { changed?: Record<string, Partial<GlossaryTerm>>; changedAt?: Record<string, number>; removed?: string[] };
}
