import type { GlossaryTerm } from '../../types';

let lookup: (documentId: string) => readonly GlossaryTerm[] = () => [];

export function setGlossaryLookup(fn: (documentId: string) => readonly GlossaryTerm[]): void {
  lookup = fn;
}

function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(36);
}

export function termId(term: string): string {
  return hash(term.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase());
}

export function isAcronym(term: string): boolean {
  return /^[A-Z]{2,8}$/.test(term);
}

// Keep fields on one line. Never interpolate expansions or surrounding PDF prose.
function field(text: string): string {
  return text.slice(0, 80).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
}

function translated(terms: readonly GlossaryTerm[]): GlossaryTerm[] {
  return terms.filter(({ term, translation }) => field(term) && translation && field(translation));
}

export function termsInText(text: string, terms: readonly GlossaryTerm[]): GlossaryTerm[] {
  const passage = text.normalize('NFKC').replace(/\s+/g, ' ');
  return translated(terms).filter(({ term }) => {
    const literal = field(term).normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundary = '[\\p{Script=Latin}\\d_]';
    return new RegExp(`(?<!${boundary})${literal}(?!${boundary})`, isAcronym(term) ? 'u' : 'iu').test(passage);
  });
}

function data(value: string) {
  const clean = field(value);
  return /^[\p{L}\p{M}\p{N} '’-]+$/u.test(clean) ? clean : JSON.stringify(clean);
}

export function glossaryBlock(terms: readonly GlossaryTerm[]): string {
  const pairs = translated(terms).slice(0, 40).map(t => `${data(t.term)} → ${data(t.translation!)}`);
  return pairs.length ? `Use these term translations exactly: ${pairs.join('; ')}.` : '';
}

export function glossaryHash(pairs: readonly GlossaryTerm[]): string {
  const keys = translated(pairs).map(t => JSON.stringify([field(t.term), field(t.translation!)])).sort();
  return keys.length ? hash(JSON.stringify(keys)) : '';
}

export function passageGlossary(documentId: string | undefined, text: string) {
  const pairs = documentId ? termsInText(text, lookup(documentId)) : [];
  const used = pairs.slice(0, 40);
  return { hash: glossaryHash(pairs), block: glossaryBlock(used), ids: used.map(t => t.id) };
}
