# WP5 · Desk search engine

`src/core/search` groups desk results, bounds snippets and keeps eight local searches.
`src/store/useDeskSearch.ts` provides the controller and React hook for WP9.
Phase A passed against fakes. Phase B awaits WP2 and WP3.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Load the catalogue and full-text engines lazily | Left the two optional loaders in `defaultEngines` unset and injected fakes in tests | The modules are absent in Phase A. Phase B will add the two import callbacks there. |
| Report catalogue totals | Counted up to 50 per catalogue request, as allowed in the Phase A work order | The frozen API returns rows without a separate count. Words scope fetches up to 50 per partition to preserve saved-word priority. Full text uses the engine total and This document counts every occurrence. |

## Open questions

None.

## Contracts

- Consumed WP1 `DeskScope`, `DeskQuery`, `DeskGroup`, `DeskResult`, `CatalogueKind`, `CatalogueEngine`, `FullTextEngine`, `FullTextHit` and `IndexProgress`. No contract changes.
- The hook reads `state.opened` and `state.preferences.indexFullText` via `useOptionalReaderSelector`. It exposes `documentAvailable`. This document needs a live PDF and uses `searchDocument` and `IndexedMatch` (R23). The standalone facade has no reader context.
- `readerStorage.listCachedDocumentIds` and `listDocuments` supply cache status and names. The standalone facade consults `readPreferences` when the full-text loader is installed.
- WP9 should call `remember(text, scope)` only on open or copy (R25). The controller never writes searches. Render snippets as text with marks from ranges.
- Phase B will load `catalogueEngine` from `./catalogue` and `fullTextEngine` from `./textIndexClient`. Until then the default facade omits unavailable engines.

## Sizes

Measured before and after WP5 on worktree base `d310163` with `npx vite build --configLoader runner`.

| Asset | Before (B) | After (B) | Growth (B) |
| --- | ---: | ---: | ---: |
| Entry JS | 224,167 | 224,167 | 0 |
| Entry CSS | 130,155 | 130,155 | 0 |

New chunks — none. WP9 has yet to import the hook. CORE_ASSETS unchanged — yes. SHA-256 digests matched for both entries, `dist/index.html` and `dist/sw.js`.

## Performance

Fake timers verified the 120 ms debounce and cancellation. The Phase B end-to-end timing table is pending the WP2 and WP3 merge. Use `library200` with 24 indexed documents for the cross-document note comment, saved-word context, glossary term and full-text phrase. Compare against brief §4.4. No engine latency claims from fakes.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None. Phase A adds no UI. | Not applicable |

## Tests

`npx tsc --noEmit` passed with zero errors. The production build passed.
Three consecutive runs of the requested Vitest selection with `--configLoader runner --no-cache` each passed 59 checks. The 20 skips are existing `phase23Guards.test.ts` checks for absent files.
Three full repository runs green — no, only the requested selection ran. Older tests edited — none.

New file `tests/phase23DeskSearchEngine.test.ts`

- orders Everything, previews three per group and preserves totals, cache flags and bounded text ranges
- caps individual scopes at fifty and keeps ranked words ahead of contexts
- skips disabled full text and omits empty groups, commands and blank searches
- requires a loaded active PDF and maps This document occurrences in page order
- stops before work and after a cancelled readiness wait
- debounces for 120 ms and ignores a slow result after the next query finishes
- expands only the requested group in place and discards stale expansions
- tracks progress once and releases the catalogue and subscription on close
- guards the document chip and cancels hook work on close and unmount
- closes safely while lazy engines are still loading
- exposes disabled progress without loading the index

New file `tests/phase23RecentSearches.test.ts`

- persists trimmed desk searches and clears only the desk key
- keeps eight newest entries and promotes a repeat with its new casing
- never writes commands or blank queries
- validates and bounds stored data
- survives quota errors and unavailable storage

## Temporary edits for evidence

None.

## Evidence index

None. Unit tests and a jsdom hook test cover the nonvisual behavior.
