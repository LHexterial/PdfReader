import type { KnownWordRecord, VocabEntry } from '../../types';
import type { WordTiers } from './wordTiers';

export function effectiveKnown(records: readonly KnownWordRecord[], entries: readonly VocabEntry[], matureAsKnown: boolean): Set<string> {
  const known = new Set(records.filter(r => r.removedAt === undefined).map(r => r.lemma));
  if (matureAsKnown) {
    for (const entry of entries) {
      if ((entry.review?.stability ?? 0) >= 90) known.add(entry.lemma || entry.normalized);
    }
  }
  return known;
}

export function validLemma(word: string): boolean {
  return word.length >= 2 && word.length <= 48 && /^[a-z]+(?:['-][a-z]+)*$/.test(word);
}

// Consume quoted continuations even in ignored columns so they cannot become words.
function* firstColumns(text: string) {
  let field = '', first = true, quoted = false, start = true;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n';
    if (quoted && ch === '"' && text[i + 1] === '"') {
      if (first) field += '"';
      i++;
    } else if (ch === '"' && (quoted || start)) {
      quoted = !quoted;
      start = false;
    } else if (!quoted && (ch === '\n' || ch === '\r' || ch === ',')) {
      if (ch !== ',') {
        if (!first || field.trim()) yield field.trim();
        first = true;
        field = '';
      } else first = false;
      start = true;
    } else {
      if (first) field += ch;
      if (!/\s/.test(ch)) start = false;
    }
  }
  if (quoted) yield '';
}

export function parseKnownList(text: string, tiers?: Pick<WordTiers, 'lemmaFor'>) {
  const unique = new Set<string>();
  let recognised = 0, skipped = 0;
  for (const field of firstColumns(text.replace(/^\uFEFF/, ''))) {
    if (field.startsWith('#')) continue;
    const word = field.toLowerCase().replace(/’/g, "'");
    if (!validLemma(word)) {
      skipped++;
      continue;
    }
    unique.add(tiers?.lemmaFor(word) ?? word);
    recognised++;
  }
  return { lemmas: [...unique], recognised, skipped };
}

export function formatKnownList(records: readonly KnownWordRecord[]): string {
  return [...effectiveKnown(records, [], false)].sort().map(word => word + '\n').join('');
}
