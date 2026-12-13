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
  contexts?: VocabContext[];
  documentId?: string;
  documentName?: string;
  pageNumber?: number;
  rects?: NormalizedRect[];
  createdAt: number;
  updatedAt: number;
  /** Phase 20 · O1: spaced-review state; absent until the word is first reviewed. */
  review?: ReviewState;
}

/** 1 Again · 2 Hard · 3 Good · 4 Easy. */
export type ReviewGrade = 1 | 2 | 3 | 4;

export interface ReviewState {
  state: 'new' | 'learning' | 'review' | 'relearning';
  /** Days until recall falls to 90 %. */
  stability: number;
  /** 1 (easy) to 10 (hard). */
  difficulty: number;
  /** Epoch milliseconds. */
  due: number;
  lastReview?: number;
  reps: number;
  lapses: number;
  /** Index into the learning steps while learning. */
  step: number;
}

export type TierLevel = 'cet4' | 'cet6' | 'ielts' | 'toefl' | 'gre';
export interface VocabularyPreferences {
  clozeTyping: boolean;          // default false
  suggestGlosses: boolean;       // default false
  glossTier?: TierLevel;         // the reader's level; undefined = never chosen (treated as 'cet4' for levels)
  matureAsKnown: boolean;        // default true; FSRS stability ≥ 90 days counts as known
  showReadingLevel: boolean;     // default true
  comfortableFrom: number;       // default 95, range 90–99
  easyFrom: number;              // default 98, range 95–100, always > comfortableFrom
  describeGlosses: boolean;      // default false; aria-description on text-layer words
}
export interface ReadingLevel {
  coverage: number;              // 0–1
  band: 'easy' | 'comfortable' | 'demanding';
  computedAt: number;
  knownVersion: number;          // size of the effective known set when computed (R13)
  tier: TierLevel;               // the tier used (R13)
  sampled: boolean;
  /** Up to 20 lemmas, most frequent in the document first. Empty when fewer than 300 words were recognised. */
  hardWords: string[];
  recognised: number;            // counted tokens; < 300 → no marker, dotted rule
}

export interface VocabContext {
  id: string;
  sentence: string;            // cleaned, at most 400 characters (cut at word boundaries with "…")
  /** Where the word sits inside sentence, for the cloze. */
  wordStart: number; wordLength: number;
  documentId?: string;         // absent once the document is deleted (D6)
  documentName: string;
  pageNumber: number;
  rects?: NormalizedRect[];
  addedAt: number;
  source: 'saved' | 'seen' | 'lookup' | 'manual';
  /** The reader chose this context as the main one. */
  primary?: boolean;
}

export interface KnownWordRecord { lemma: string; source: 'reader' | 'import'; at: number; removedAt?: number }
