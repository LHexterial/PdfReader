# WP3 · Living contexts

Saved words now collect up to five sentences through save, lookup, gloss dwell and explicit addition.
The vocabulary store queues edits and keeps the primary sentence readable by older clients.
WP7 can consume the actions below. Browser evidence awaits architect capture.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Subscribe at store creation | Connect from the mounted provider effect and unsubscribe on disposal | Discarded React initializers and the fallback context never listen. |
| One new context per document per day | Apply the limit to incoming lookup and seen events only | Architect ruling. All kept sources count when checking the local day. |
| Record the PNG after WP2 | Deferred to architect browser capture | Requested sandbox handoff. |

## Open questions

None outstanding. The architect approved reusing WP1’s contextKey and the mounted lookup bridge. WP2 is already in the starting revision.

## Contracts

WP7 gets these methods from `useVocabActions()` in `src/store/useVocabStore.tsx`.

```ts
type ContextLocation = { documentId: string; pageNumber: number; rects?: NormalizedRect[] };
interface ContextActions {
  makeMainContext(entry: VocabEntry, contextId: string): Promise<boolean>;
  removeContext(entry: VocabEntry, contextId: string): Promise<boolean>;
  addManualContext(entry: VocabEntry, sentence: string, source: ContextLocation): Promise<boolean>;
}
export function notifyLookupContext(selection: SelectionPayload, documentId?: string): void;
```

The boolean reports queued operation success, including a no-op. Read the latest entry from the store. Explicit additions require a matching token. Duplicate sentences are silent. The store owns the added, full and undoable removal toasts. Removing the main sentence promotes the first survivor. Removing the last clears contextSentence. Undo restores the original ID and position while retaining later additions when capacity permits. If five protected sentences have since filled the card, history reports failure and keeps the undo step available.

The provider passes useOptionalReaderActions() to createVocabStore(history, reader) and calls connect() on mount and dispose() on cleanup. Lookup uses the active open document unless an ID is supplied. Document names come from the open document, tabs or recents. The shared translation file adds only the import and the call after noteGlossLookup.

Pure exports from `src/core/vocab/contexts.ts` follow. Load this module lazily. Offsets are UTF-16 units. A missing match has wordStart -1 and wordLength 0.

```ts
type Candidate = Omit<VocabContext, 'addedAt'>;
type Capture = { contexts: VocabContext[]; result: 'added' | 'replaced' | 'duplicate' | 'full' | 'daily-limit' };
export { contextKey } from './mergePhase22';
export function isDifferent(sentence: string, kept: readonly VocabContext[]): boolean;
export function locateWord(sentence: string, entry: Pick<VocabEntry, 'normalized' | 'lemma'>): { wordStart: number; wordLength: number };
export function trimSentence(sentence: string, wordStart: number, wordLength: number): { sentence: string; wordStart: number; wordLength: number };
export function captureContext(contexts: VocabContext[], candidate: Candidate, now: number): Capture;
export function addManual(contexts: VocabContext[], candidate: Omit<Candidate, 'source'>, now: number): Capture;
export function setPrimary(contexts: VocabContext[], id: string): VocabContext[];
export function removeContext(contexts: VocabContext[], id: string): VocabContext[];
export function restoreContext(contexts: VocabContext[], before: VocabContext[], id: string): VocabContext[];
```

Candidate and Capture are local type aliases. Callers supply IDs and epoch milliseconds. A token longer than the 400-unit storage cap cannot fit intact, so the helper truncates it and disables cloze.

Consumed WP1 VocabContext, entryContexts, withContexts, contextKey and subscribeSavedGlossSeen. WP2 supplies tokenSteps and SavedGlossSeen events with sentence-relative offsets and canonical rects. The existing observer owns G gating and the 1,500 ms dwell. The store uses localDay, cleanPdfText, normalizeVocabWord, createId, externalState.enqueue, vocabStorage, history.captureRecord and history.showToast. No frozen contract changed.

## Sizes

Compared a clean build of 5733bf6 in /tmp with the WP3 production build. Measured raw bytes on disk and gzip with Node gzipSync.

| Entry | Post-WP2 B | WP3 B | Change B |
| --- | ---: | ---: | ---: |
| index JS | 249,434 | 215,617 | −33,817 |
| index CSS | 128,419 | 128,419 | 0 |

CORE_ASSETS unchanged? No. The bundler split existing synchronous code into four additional preload files. The smaller index therefore overstates the savings. Total JavaScript referenced by index.html rose from 833,784 to 839,349 B (+5,565 B). The index file meets the brief’s 1,024 B growth limit. Neither the lazy context rules nor tokenization appears in index.html or sw.js.

| New chunk | Raw B | Gzip B | In CORE_ASSETS |
| --- | ---: | ---: | --- |
| contexts | 2,559 | 1,205 | No |
| tokens | 711 | 457 | No |
| glossExposure | 965 | 493 | Yes |
| i18n | 29,304 | 9,903 | Yes |
| search | 2,455 | 1,296 | Yes |
| useVocabStore | 7,585 | 3,228 | Yes |

## Performance

Not applicable. Capture runs on store events. WP3 adds no scroll handler, page observer or canvas work.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Background capture | Pending architect browser capture |

WP3 adds no layout or controls. The tests use jsdom and fake-indexeddb, which cannot measure CLS.

## Tests

TypeScript and the production build passed. Phase 22 contrast passed 47 pairs. The spacing audit reported 38 optical values and no unmarked declarations. No older tests edited.

**tests/phase22Contexts.test.ts**

- folds punctuation, digits and whitespace and rejects set similarity at exactly 0.8
- locates the first matching token or lemma in original UTF-16 coordinates
- trims on whole words at either end or both, retaining the selected occurrence
- limits automatic captures per document until local midnight and allows manual additions
- evicts only the oldest automatic context and refuses a sixth protected one
- changes main without reordering and promotes the first survivor on removal
- restores the original position, flags and id while preserving later captures

**tests/phase22ContextStore.test.tsx**

- captures through select and the seen bus once per mount without changing exposure counting
- allows same-day manual sentences, mirrors the main one and undoes exact removal and redo
- reads legacy entries without rewriting and keeps deleted-document text without links

Three consecutive full runs green? Yes. With VITEST_MAX_WORKERS=8, npx vitest run passed 121 files including phase22Guards each time, with 1,620 tests passed and 23 skipped in 17.98 s, 18.42 s and 18.45 s. Phase 16 and 17 contrast also passed 221 and 45 pairs respectively.

Earlier attempts at default concurrency failed in phase19Overflow and phase21RestReview, then phase15ColumnViewIntegration. The first two passed together in isolation after limiting the extra storage read to records with linked contexts. All three passed in each final run. No test timeouts or assertions changed.

## Temporary edits for evidence

None. Used fake clocks in tests, a translation router test double and a temporary clean archive of HEAD for size comparisons. Removed the temporary archive. No commit made.

## Evidence index

- `contexts-captured--paper--en.png` is pending architect browser capture. Show one IndexedDB record with saved, lookup and seen contexts from the 12-page fixture and a second PDF. The store test verifies the persisted sources through select and the seen bus. WP2’s GlossLayer tests cover the dwell and G-off behavior.
