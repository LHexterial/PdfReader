# WP5 · Desk search engine

`src/core/search` groups desk results, bounds snippets and keeps eight local searches.
`src/store/useDeskSearch.ts` provides the controller and React hook for WP9.
Phase B loads WP3 and WP2 dynamically. The real engines found a cross-document note comment, a saved context, a glossary term and a quoted phrase on `library200`. Everything returned all seven groups in order.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Report catalogue totals | Counted up to 50 per catalogue request, as allowed in the Phase A work order | The frozen API returns rows without a separate count. Words scope fetches up to 50 per partition to preserve saved-word priority. Full text uses the engine total and This document counts every occurrence. |

## Open questions

None.

## Contracts

- Consumed WP1 `DeskScope`, `DeskQuery`, `DeskGroup`, `DeskResult`, `CatalogueKind`, `CatalogueEngine`, `FullTextEngine`, `FullTextHit` and `IndexProgress`. No contract changes.
- The hook reads `state.opened` and `state.preferences.indexFullText` via `useOptionalReaderSelector`. It exposes `documentAvailable`. This document needs a live PDF and uses `searchDocument` and `IndexedMatch` (R23). The standalone facade has no reader context.
- `readerStorage.listCachedDocumentIds` and `listDocuments` supply cache status and names. The standalone facade reads the persisted full-text preference for Everything and Full text. The hook uses live reader snapshots for names and cache status when available.
- WP9 should call `remember(text, scope)` only on open or copy (R25). The controller never writes searches. Render snippets as text with marks from ranges.
- `defaultEngines` loads `catalogueEngine` and `fullTextEngine` via dynamic imports. Injected loaders still take precedence. The controller connects the shared catalogue to the optional reader API and the annotation, vocabulary and bookmark stores on first use. Close disconnects them and calls `release()`.
- WP9 can pair `group.total` with `DeskSearchState.fullTextDocuments` for `search.fullTextCount`. The count comes from `FullTextEngine.search().documents` via `onFullTextDocuments`, even when only three rows are visible. New queries and close reset it to zero. The frozen `DeskGroup` is unchanged.

## Sizes

Measured before and after Phase B on merged base `371e531` with `npx vite build --configLoader runner`.

| Asset | Before (B) | After (B) | Growth (B) |
| --- | ---: | ---: | ---: |
| Entry JS | 221,757 | 221,757 | 0 |
| Entry CSS | 130,155 | 130,155 | 0 |

WP9 has yet to import the hook, so this build emits no WP5 chunks. CORE_ASSETS unchanged — yes. Neither the HTML nor the precache references a Phase 23 lazy chunk or worker. The existing `search-CeI2y9j0.js` handles PDF text extraction. SHA-256 digests matched for both entries, `dist/index.html` and `dist/sw.js`.

## Performance

The jsdom test used Node 26.13.1, `createLibrary200()`, `libraryNow` and active document `doc-0`. It added “ablation” to selected fields in the test copy so one query exercised all seven groups without changing the 25,300-record count. “Replicate” occurs only in the comment in `doc-5`. Its quote has no marks for that query. Adding “ablation” also marks the quote. The saved context is in `doc-6`. LLM comes from the original glossary.

For `doc-0` through `doc-23`, `pageTokensFromText` and `buildIndex` produced real postings and gzip blobs in memory. Each document has two synthetic pages. Only the first contains the contiguous phrase. All 24 returned snippets had exact marks, at most 160 characters, no HTML and the expected cache status. Everything showed the note before full text and reported 24 matching documents for three visible hits.

One run of the requested Vitest selection with `--silent=false --reporter=verbose` produced these wall times in milliseconds. The test logs unrounded values with `console.table`. A dash means the scope skipped that engine.

| Scope | Query | Catalogue | Candidates | Verification and snippets | Full text total | Desk total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Notes | replicate | 0.275849 | — | — | — | 0.343089 |
| Notes | replicate ablation | 0.225480 | — | — | — | 0.239337 |
| Words | ablation | 0.376459 | — | — | — | 0.393371 |
| Everything | LLM | 0.659782 | 1.295865 | 0.007192 | 1.303057 | 1.397482 |
| Full text | "label smoothing" | — | 0.197748 | 3.479069 | 3.676817 | 3.736786 |
| Everything | ablation | 0.891432 | 0.986542 | 1.250379 | 2.236921 | 2.290362 |

Timing starts after index construction and catalogue readiness. Fake timers cover the 120 ms debounce separately. Catalogue time spans the first through last catalogue search for each query. WP2’s `onCandidates` splits full-text time. Engine intervals overlap, so the desk total measures the entire facade call independently. Each query passed the 15 ms catalogue, 60 ms candidate, 40 ms verification and 100 ms full-text assertions. This measures the 24-index WP5 workload. The brief’s 200-index benchmark is outside this test.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None. WP5 adds no UI. | Not applicable |

## Tests

`npx tsc --noEmit` passed with zero errors. The production build passed.
The requested three-file Vitest selection passed twice with `--configLoader runner --no-cache`, including the verbose timing run. Each run passed 74 checks. Eight guards skipped absent Library and desk-results UI files. The full repository suite was not run. No older tests changed.

`tests/phase23DeskSearchEngine.test.ts`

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
- loads the shared WP3 and WP2 engines by default
- connects live stores on the first catalogue query and disconnects on close
- searches library200 and 24 compressed indexes from doc-0 within the desk budgets

`tests/phase23RecentSearches.test.ts`

- persists trimmed desk searches and clears only the desk key
- keeps eight newest entries and promotes a repeat with its new casing
- never writes commands or blank queries
- validates and bounds stored data
- survives quota errors and unavailable storage

## Temporary edits for evidence

None.

## Evidence index

The timing table above covers the real engine test. WP5 has no visual surface.
