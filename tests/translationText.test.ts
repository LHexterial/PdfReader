import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  cleanPdfText, compoundPrefixes, compoundSuffixes, extractContextSentence, hyphenatedCompounds,
  isSingleWord, joinedPrefixOrSuffixWords, selectionMatches,
} from '../src/core/text/cleanPdfText';
import { getLemmaCandidates } from '../src/core/text/lemmatizer';
import { coreLexicon, lookupCoreWord } from '../src/core/translation/coreLexicon';

describe('PDF reading text', () => {
  it('normalizes ligatures, smart punctuation, whitespace, and paragraph breaks', () => {
    const raw = '  “Ofﬁce ﬂow — ﬀ ﬃ ﬄ”\r\n  reader’s  notes.\r\n \r\n  Another  paragraph. ';
    expect(cleanPdfText(raw)).toBe('"Office flow - ff ffi ffl" reader\'s notes.\n\nAnother paragraph.');
  });

  it('repairs hard and soft wraps while preserving meaningful compound hyphens', () => {
    expect(cleanPdfText('algo-\n  rithm, pre-\nserve, non-\nlinear, inter-\noper-\nability, con\u00ad\ntext'))
      .toBe('algorithm, preserve, nonlinear, interoperability, context');
    expect(cleanPdfText('real-\n time; well-\nknown; evidence-\nbased; self‑contained'))
      .toBe('real-time; well-known; evidence-based; self-contained');
    expect(cleanPdfText('A dashed-\n\nNew paragraph')).toBe('A dashed-\n\nNew paragraph');
  });

  it('keeps the wrap exceptions and their behavior in sync with the built-in lexicon', () => {
    const hyphenated = new Set<string>();
    const joined = new Set<string>();

    for (const word of coreLexicon.keys()) {
      if (word.includes('-')) {
        hyphenated.add(word);
        expect(cleanPdfText(word.replaceAll('-', '-\n '))).toBe(word);
      } else {
        for (let split = 1; split < word.length; split++) {
          const left = word.slice(0, split);
          const right = word.slice(split);
          if (compoundPrefixes.has(left) || compoundSuffixes.has(right)) {
            joined.add(word);
            expect(cleanPdfText(`${left}-\n ${right}`)).toBe(word);
          }
        }
      }
    }

    expect(hyphenatedCompounds).toEqual(hyphenated);
    expect(joinedPrefixOrSuffixWords).toEqual(joined);
  });

  it('distinguishes words and compounds from punctuation, numbers, and passages', () => {
    for (const word of ['architecture', 'well-known', "reader's", "don't"]) expect(isSingleWord(word)).toBe(true);
    for (const text of ['I read.', '3D', 'Fig. 2', 'one--two', 'architecture.', '']) expect(isSingleWord(text)).toBe(false);
  });

  it('finds a complete sentence with abbreviations and a normalized selection', () => {
    const page = 'Section title\n\nDr. Chen tested the algo-\nrithm at 3.5 GHz. A second test followed.';
    expect(extractContextSentence(page, 'algo-\nrithm')).toBe('Dr. Chen tested the algorithm at 3.5 GHz.');
    expect(extractContextSentence(page, 'test')).toBe('A second test followed.');
    expect(extractContextSentence(page, 'missing')).toBe('');
  });

  it('uses the selection offset to disambiguate repeated words and supports spanning sentences', () => {
    const page = 'The term context is introduced. Later, context changes. The reader notices.';
    expect(extractContextSentence(page, 'CONTEXT')).toBe('The term context is introduced.');
    expect(extractContextSentence(page, 'context', page.lastIndexOf('context'))).toBe('Later, context changes.');
    expect(extractContextSentence(page, 'changes. The reader')).toBe('Later, context changes. The reader notices.');
    expect(extractContextSentence(page, 'ext', page.lastIndexOf('context') + 4)).toBe('Later, context changes.');
  });

  it('clips long context around the selection and treats search punctuation literally', () => {
    const page = `Before, ${'a long preamble '.repeat(26)}the key term${' and a long conclusion'.repeat(20)}.`;
    const context = extractContextSentence(page, 'key term');
    expect(context.length).toBeLessThanOrEqual(280);
    expect(context).toMatch(/^….*key term.*…$/);
    expect(selectionMatches('architecture, ARCHITECTURE. microarchitecture and (x + y)', 'architecture')).toHaveLength(2);
    expect(selectionMatches('Consider (x + y) and (xxy).', '(x + y)')).toHaveLength(1);
  });
});

describe('English lemmatization and the built-in lexicon', () => {
  it.each([
    ['ran', 'run'], ['written', 'write'], ['criteria', 'criterion'], ['indices', 'index'],
    ['analyses', 'analysis'], ['phenomena', 'phenomenon'], ['queries', 'query'], ['boxes', 'box'], ['statuses', 'status'], ['quizzes', 'quiz'],
    ['tried', 'try'], ['stopped', 'stop'], ['running', 'run'], ['making', 'make'],
    ['lying', 'lie'], ['happiest', 'happy'], ['larger', 'large'], ['scientifically', 'scientific'],
    ['happily', 'happy'], ['truly', 'true'], ['simply', 'simple'], ['heuristics', 'heuristic'], ["Reader’s", 'reader'],
  ])('includes %s → %s while preserving a unique literal candidate first', (form, lemma) => {
    const candidates = getLemmaCandidates(form);
    expect(candidates[0]).toBe(form.toLowerCase().replace('’', "'"));
    expect(candidates).toContain(lemma);
    expect(new Set(candidates).size).toBe(candidates.length);
  });

  it('contains over 500 complete bilingual entries and the reading sample’s key terms', () => {
    expect(coreLexicon.size).toBeGreaterThan(500);
    for (const entry of coreLexicon.values()) {
      expect(entry.phonetic).toMatch(/^\/.+\/$/);
      expect(entry.zh).toMatch(/\p{Script=Han}/u);
      expect(entry.en).toBeTruthy();
      expect(entry.pos).toBeTruthy();
    }
    const sample = readFileSync(new URL('../src/core/pdf/samplePdf.ts', import.meta.url), 'utf8');
    for (const form of [
      'architecture', 'typography', 'marginal', 'interpretation', 'glyphs', 'inference', 'raster',
      'geometry', 'semantics', 'optical', 'recognition', 'whitespace', 'gutter', 'provisional', 'pipeline',
      'typographic', 'linguistic', 'footnotes', 'equations', 'interleave', 'retrieval', 'lexical', 'semantic',
      'hybrid', 'granularity', 'caveat', 'provenance', 'contextual', 'excerpt', 'validate', 'conflicting',
      'judgment', 'reflection', 'anticipates', 'obscure', 'observable', 'accumulate', 'computation',
      'uncertainty', 'legible', 'annotation',
    ]) {
      expect(sample.toLowerCase()).toContain(form);
      expect(getLemmaCandidates(form).some((word) => coreLexicon.has(word))).toBe(true);
    }
    for (const word of ['UBIQUITOUS', 'architecture', 'ephemeral', 'heuristic']) {
      expect(lookupCoreWord(word)?.zh).toMatch(/\p{Script=Han}/u);
    }
  });
});
