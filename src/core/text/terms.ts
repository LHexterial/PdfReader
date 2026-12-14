import type { GlossaryTerm, PageTextSource, TextParagraph } from '../../types';
import { termId } from '../glossary/glossaryPrompt';
import { readerIdle } from '../pdf/paragraphCache';

export const TERMS_ALGORITHM = 1;

export interface DetectedTerm extends GlossaryTerm {
  definedAt: { page: number; paragraph: number; sentence: number };
}

const stops = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

function matches(term: string, expansion: string): boolean {
  const parts = expansion.split(/[\s-]+/);
  if (stops.has(parts[0].toLowerCase())) return false;
  const initials = parts.map(word => word[0]?.toUpperCase()).join('');
  if (initials === term) return true;
  return parts.length === term.length + 1 && parts.some((word, i) =>
    i > 0 && i < parts.length - 1 && stops.has(word.toLowerCase())
      && initials.slice(0, i) + initials.slice(i + 1) === term);
}

function preceding(prefix: string, term: string): string | undefined {
  const chinese = prefix.match(/(?:^|[^\p{Script=Han}])([\p{Script=Han}]{2,32})\s*$/u);
  if (chinese) return chinese[1];
  const words = [...prefix.matchAll(/[A-Za-z]+/g)];
  for (let i = words.length - term.length; i >= 0 && i >= words.length - term.length - 1; i--) {
    const candidate = prefix.slice(words[i].index).trim();
    if (/^[a-z]+(?:[\s-]+[a-z]+)+$/i.test(candidate) && matches(term, candidate)) return candidate;
  }
}

export function detectTerms(paragraph: TextParagraph, page: number): DetectedTerm[] {
  const found = new Map<string, DetectedTerm>();
  const { text, index, rect, sentences } = paragraph;
  // Match in reading order. A lowercase plural suffix belongs to the sentence,
  // so the singular acronym also matches later uses.
  const pattern = /[(（]\s*([A-Z]{2,8})s?\s*[)）]|\b([A-Z]{2,8})s?\s*(?:[(（]\s*([a-zA-Z\s-]{3,160})[)）]|,\s*(?:or\s+|i\.e\.\s*,?\s*)([a-zA-Z\s-]{3,160})(?=[,.;:!?]|$))/g;
  let sentence = 0;
  for (const match of text.matchAll(pattern)) {
    const term = match[1] || match[2];
    const id = termId(term);
    if (found.has(id)) continue;
    while (sentence + 1 < sentences.length && match.index >= sentences[sentence].end) sentence++;
    const expansion = match[1]
      ? preceding(text.slice(Math.max(sentences[sentence]?.start ?? 0, match.index - 162), match.index), term)
      : (match[3] || match[4]).trim();
    if (!expansion || expansion.length > 160 || (!match[1] && !matches(term, expansion))) continue;
    found.set(id, {
      id, term, expansion, source: 'detected', firstPage: page, firstTop: rect.y,
      definedAt: { page, paragraph: index, sentence },
    });
  }
  return [...found.values()];
}

export async function scanDocumentTerms(
  source: PageTextSource, references: { page: number } | undefined, signal: AbortSignal,
): Promise<DetectedTerm[]> {
  const found = new Map<string, DetectedTerm>();
  signal.throwIfAborted();
  for (let page = 1; page <= source.numPages && page < (references?.page ?? Infinity); page++) {
    await readerIdle(signal);
    signal.throwIfAborted();
    const model = await source.load(page, signal);
    let deadline = 0;
    for (const paragraph of model.paragraphs) {
      if (performance.now() >= deadline) {
        await readerIdle(signal);
        signal.throwIfAborted();
        deadline = performance.now() + 8;
      }
      for (const item of detectTerms(paragraph, page)) {
        if (!found.has(item.id)) found.set(item.id, item);
      }
    }
    signal.throwIfAborted();
  }
  return [...found.values()];
}
