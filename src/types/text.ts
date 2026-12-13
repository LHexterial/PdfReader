import type { NormalizedRect } from './translation';

export interface PageTextModel {
  pageNumber: number;
  /** Same order and rects as extractPageLayout's paragraphs. */
  paragraphs: TextParagraph[];
}
export interface TextParagraph {
  index: number;
  text: string;              // cleaned prose text (cleanPdfText), the same string the lamp and bilingual view use
  rect: NormalizedRect;
  sentences: TextSpan[];     // offsets into text
  tokens: TextToken[];       // word-like tokens only
}
export interface TextSpan { start: number; end: number }
export interface TextToken extends TextSpan {
  surface: string;           // as printed, NFKC
  normalized: string;        // normalizeVocabWord(surface)
  lemmas: string[];          // getLemmaCandidates(normalized), most likely first
  sentence: number;          // index into sentences
}

export interface PageTextSource {
  numPages: number;
  load(pageNumber: number, signal: AbortSignal): Promise<PageTextModel>;
}
