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
