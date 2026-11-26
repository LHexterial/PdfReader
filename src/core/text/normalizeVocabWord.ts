import { cleanPdfText, wordQuery } from './cleanPdfText';

export function normalizeVocabWord(word: string) {
  return wordQuery(cleanPdfText(word)).toLowerCase();
}
