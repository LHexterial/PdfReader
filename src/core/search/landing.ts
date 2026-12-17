import type { NormalizedRect, PageTextModel } from '../../types';
import { matchesPhrases, matchesTerm, parseQuery, phrasePatterns } from './query';
import { searchTokens } from './tokenize';

export function landingRect(model: PageTextModel, query: string): NormalizedRect | undefined {
  const parsed = parseQuery(query);
  if (!parsed.terms.length) return;
  const phrases = phrasePatterns(parsed);
  const han = query.match(/\p{Script=Han}+/gu) ?? [];
  for (const { text, rect } of model.paragraphs) {
    if (!matchesPhrases([text], phrases) || !han.every(run => text.includes(run))) continue;
    const tokens = searchTokens(text, 'text');
    if (parsed.terms.every(term => tokens.some(token => matchesTerm(token, term, parsed.prefix)))) return rect;
  }
}
