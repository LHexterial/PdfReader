import type { MarkTerm, TierSource } from '../../store/wordMarkSources';
import type { PageTextModel, TextParagraph, TextToken, VocabEntry } from '../../types';

export type WordMarkKind = 'saved' | 'suggested' | 'term';
export interface WordMark {
  kind: WordMarkKind;
  key: string;
  paragraph: number;
  token: number;
  length?: number;
  label?: string;
  entry?: VocabEntry;
  spot?: boolean;
  hidden?: boolean;
}
interface Inputs {
  documentId: string;
  saved: ReadonlyMap<string, VocabEntry>;
  spots?: readonly VocabEntry[];
  known: ReadonlySet<string>;
  tier?: TierSource;
  terms: readonly MarkTerm[];
}

function savedSpot(entry: VocabEntry, known: ReadonlySet<string>): WordMark {
  return { kind: 'saved', key: entry.normalized, entry, spot: true, label: entry.summaryZh,
    hidden: known.has(entry.lemma ?? entry.normalized), paragraph: -1, token: -1 };
}

function lookup<T>(index: ReadonlyMap<string, T>, word: TextToken) {
  const exact = index.get(word.normalized);
  if (exact) return exact;
  for (const lemma of word.lemmas) {
    if (lemma === word.normalized) continue;
    const value = index.get(lemma);
    if (value) return value;
  }
}

function isKnown(word: TextToken, known: ReadonlySet<string>) {
  for (const lemma of word.lemmas) if (known.has(lemma)) return true;
  return false;
}

function termAt(index: Map<string, MarkTerm[]>, page: number, block: TextParagraph, token: number) {
  const { tokens, text } = block;
  const word = tokens[token];
  for (let i = -1; i < word.lemmas.length; i++) {
    const form = i < 0 ? word.normalized : word.lemmas[i];
    if (i >= 0 && form === word.normalized) continue;
    const candidates = index.get(form);
    if (!candidates) continue;
    for (const term of candidates) {
      const def = term.definedAt;
      if (def?.page === page && def.paragraph === block.index && def.sentence === word.sentence) continue;
      if (term.tokens.every((part, offset) => {
        const current = tokens[token + offset];
        if (!current || current.sentence !== word.sentence) return false;
        if (offset && !/^[\s-]+$/.test(text.slice(tokens[token + offset - 1].end, current.start))) return false;
        if (term.caseSensitive) return part === current.surface;
        const normalized = part.toLowerCase();
        return current.normalized === normalized || current.lemmas.includes(normalized);
      })) return term;
    }
  }
}

export function computeWordMarks(page: PageTextModel, inputs: Inputs): WordMark[] {
  const { documentId, known, saved, tier, terms } = inputs;
  const local = (entry: VocabEntry) => entry.documentId === documentId && entry.pageNumber === page.pageNumber;
  const marks: WordMark[] = [];
  const seen = new Set<string>();
  for (const entry of inputs.spots ?? saved.values()) {
    if (!local(entry) || !entry.rects?.length || seen.has(entry.normalized)) continue;
    marks.push(savedSpot(entry, known));
    seen.add(entry.normalized);
    if (marks.length === 60) return marks;
  }

  const byFirst = new Map<string, MarkTerm[]>();
  for (const term of terms) {
    if (!term.tokens.length || term.tokens.length > 4) continue;
    const first = term.tokens[0].toLowerCase();
    const group = byFirst.get(first) ?? [];
    group.push(term);
    byFirst.set(first, group);
  }
  for (const group of byFirst.values()) group.sort((a, b) => b.tokens.length - a.tokens.length);

  const suggested = new Set<string>();
  const markedTerms = new Set<string>();
  let savedCount = marks.length;
  for (const block of page.paragraphs) {
    const { index: paragraph, tokens } = block;
    for (let token = 0; token < tokens.length; token++) {
      const word = tokens[token];
      const match = terms.length ? termAt(byFirst, page.pageNumber, block, token) : undefined;
      const entry = lookup(saved, word);
      if (match) {
        if (match.tokens.length === 1 && entry && local(entry) && seen.has(entry.normalized)) continue;
        if (!markedTerms.has(match.id)) {
          marks.push({ kind: 'term', key: match.id, paragraph, token, length: match.tokens.length });
          markedTerms.add(match.id);
        }
        token += match.tokens.length - 1;
        continue;
      }
      if (entry) {
        if (!local(entry) && !seen.has(entry.normalized)) {
          marks.push({ kind: 'saved', key: entry.normalized, paragraph, token, entry, label: entry.summaryZh,
            hidden: known.has(entry.lemma ?? entry.normalized) });
          seen.add(entry.normalized);
          if (++savedCount === 60) break;
        }
        continue;
      }
      if (!tier || marks.length > 25 || isKnown(word, known)) continue;
      let lemma: string | undefined;
      let label: string | undefined;
      if (tier.lemmaFor) {
        lemma = tier.lemmaFor(word.normalized);
        if (known.has(lemma) || !tier.above(lemma)) continue;
        label = tier.meaning(lemma);
      } else {
        for (const candidate of word.lemmas) {
          if (!tier.above(candidate)) continue;
          label = tier.meaning(candidate);
          if (label) {
            lemma = candidate;
            break;
          }
        }
      }
      if (lemma && label && !suggested.has(lemma)) {
        marks.push({ kind: 'suggested', key: lemma, paragraph, token, label });
        suggested.add(lemma);
      }
    }
    if (savedCount === 60) break;
  }
  return marks.length > 25 ? marks.filter(mark => mark.kind === 'saved') : marks;
}
