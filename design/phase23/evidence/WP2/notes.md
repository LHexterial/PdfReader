# WP2 · Full-text index and Settings › Search index
In `src/core/search/`, `textIndex.ts` encodes postings and capped page text, and `textIndexWorker.ts` runs the codec off the main thread.
`textIndexer.ts` schedules idle work, `src/components/library/IndexerRuntime.tsx` connects it to reader state, and `textIndexClient.ts` ranks pages and verifies phrases across whitespace while preserving snippet offsets.
In `src/components/layout/`, `AmbienceSettingsPanel.tsx` and `settings.css` provide index controls and progress. Targeted tests, production build, and headless Firefox browser evidence all passed.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Add Search index in `SettingsDialog.tsx` | Placed Reading › Search index in `src/components/layout/AmbienceSettingsPanel.tsx` with styles in lazy `src/components/layout/settings.css`. | `SettingsDialog.tsx` already mounts this lazy pane for `category === 'reading'`. Entry CSS grew by 0 B. |
| Bundle tokenization, postings and gzip in the module worker | `textIndexWorker.ts` dynamically imports the shared `textIndex` chunk via `codecUrl`. `textIndexer.ts` dynamically references `../text/lemmatizer`. | Vite separates the lemmatizer from the DOM-dependent entry chunk and avoids bundling the 47 kB gzip `segmenter` polyfill into the worker. The worker is 626 B raw and 359 B gzip, within the 10 kB gzip budget. |

## Open questions
None.

## Contracts
WP1 contracts consumed without changes.

- `FullTextEngine`, `FullTextHit` and `IndexProgress` define search, results and status.
- `TextIndexRecord` and `TEXT_INDEX_ALGORITHM` define the stored format and version. `searchTokens` tokenizes pages and queries.
- `textIndexStorage` stores indexes. `readerStorage` supplies cached documents.
- `subscribeDocumentRemoved` and `onKeptEvicted` signal removals and evictions. `ReaderPreferences.indexFullText` controls indexing.

## Sizes
Entry JS went from 224,167 B → 221,757 B (−2,410 B). Entry CSS stayed at 130,155 B → 130,155 B (+0 B).

| Chunk in the review build before the phrase fix | Raw | Gzip |
| --- | ---: | ---: |
| `lemmatizer-*.js` (shared split) | 2,690 B | 1,220 B |
| `textIndexWorker` | 626 B | 359 B |
| `textIndex` | 4,748 B | 2,286 B |
| `textIndexer` | 4,811 B | 2,261 B |
| `textIndexClient` | 4,841 B | 2,315 B |
| `DeskRuntime` | 2,252 B | 1,166 B |

`CORE_ASSETS` unchanged overall? No. The shared lemmatizer is preloaded in `dist/index.html` and listed in `dist/sw.js`. Neither the HTML nor `CORE_ASSETS` includes any of the five Phase 23 lazy or worker chunks above.

## Performance
The 200-document, 600-page fixture searched for `"label smoothing"` with a limit of 20 hits. Candidate selection took 3.20 ms (budget ≤ 60 ms) and snippets took 9.66 ms (budget ≤ 40 ms). Both passed.

In headless Firefox BiDi against the production build (`1440 × 900`), seeding 24 generated PDFs into IndexedDB and letting `IndexerRuntime` index all 24 documents in the background via the real module worker completed in **13,684 ms** (total index size **41.6 KB**) with **0 main-thread long tasks > 50 ms** (`PerformanceObserver({ type: 'longtask' })` reported `over50: []`).

## Layout shift
| Interaction | CLS total |
| --- | --- |
| Open Settings › Reading › Search index (Paper/Dark, en/zh) | 0 |
| Render `spot-text-index` (120 × 90) and load status | 0 |
| Show or hide the partial-index hint | 0 |

Measured in headless Firefox BiDi (`PerformanceObserver({ type: 'layout-shift' })` = `0` across all five captures). Hit-target check in Firefox confirmed the switch (`596 × 32 px`) and ghost *Remove index* button (`119 × 32 px` en, `82 × 32 px` zh) both meet `--hit-min` (32 px).

## Tests
`npx tsc --noEmit` passed. The four Phase 23 suites passed with 64 tests green and 19 source guards skipped for absent files. The ornament and motion suites passed all 21 tests. `design/phase19/tools/spacing-audit.mjs` reported 38 optical adjustments and 0 unmarked declarations.

Three full runs green? No. Only targeted suites ran for this review. The first three test files are new. No older tests were edited.

**`tests/phase23TextIndex.test.ts`**

- round trips seeded random postings with duplicate terms and empty pages
- writes LEB128 byte lengths followed by one-based deltas and finds prefixes
- indexes lemmas without counting them twice and clamps page lengths
- round trips application/gzip texts
- round trips application/json texts
- persists the longest fitting prefix and distinguishes cap from other failures

**`tests/phase23Indexer.test.ts`**

- waits 10 seconds and reads one open page per idle slice without destroying the live proxy
- indexes 24 cached PDFs newest first on the desk, cleaning every page and destroying each document
- waits for 30 seconds of reader inactivity and destroys a PDF even on extraction failure
- pauses within a slice on pointerdown until quiet and scrolling stops
- pauses within a slice on keydown until quiet and scrolling stops
- pauses within a slice on wheel until quiet and scrolling stops
- pauses within a slice on scroll until quiet and scrolling stops
- aborts an outstanding worker request and destroys the PDF immediately on disable
- shows still art, count and partial hint, switches off, removes the index and rebuilds on enable

**`tests/phase23FullText.test.ts`**

- verifies contiguous phrases, Han runs, lemmas and the trailing prefix on 200 documents
- matches quoted phrases across line breaks and repeated spaces
- uses corpus df, binary tf, indexed lengths and a literal bonus
- cuts a dense plain-text window, preserves original offsets and merges overlapping Han marks
- retains only the 24 most recently used documents and supports cancellation and disable

**`tests/phase23Guards.test.ts`**

- `checks Phase 23 source rules in ${path}` for each declared path (44 passed, 19 skipped).

**`tests/phase18Ornaments.test.tsx`**

- defines the sizing tokens, 44 on touch
- extends small controls invisibly with ::before, leaving ::after to the clay "on" bar
- applies the P1 fixes from the audit
- brings the P2 and P3 controls to 32 tall
- gives every theme its motif inks and removes motifs in high contrast and forced colours
- keeps the motif tiles out of the entry stylesheets and paints only tiles that exist
- exports inline art that takes every colour from the container
- animates only from hidden states with tokens, and stops for both reduced-motion paths
- scopes gradient ids per instance so copies never share them
- renders ornaments hidden from assistive technology, with a still mode
- reads a chapter number for the medallion without guessing one
- ends the document with a colophon that unfurls once the end is in view
- keeps the new copy bilingual, with no full stop in Chinese

**`tests/phase15MotionTokens.test.ts`**

- keeps the TypeScript mirror in step with motion.css
- allows easing curves only in motion.css and motionTokens.ts
- allows sub-second CSS durations only as tokens
- allows color literals only in tokens.css
- defines every theme color once per theme in tokens.css
- returns token durations for full motion and zero for reduced motion, including the system setting
- disables dialog backdrop transitions under system and explicit reduced motion
- keeps English and Chinese keys aligned and uses the existing Chinese fit labels

## Temporary edits for evidence
None in source files. To capture `settings-index-partial--paper--en.png`, the Firefox BiDi script updated one `textIndex` record in the ephemeral browser profile’s IndexedDB with `partial: { indexedPages: 4 }` before opening Settings › Reading.

## Evidence index
All five 1440 × 900 PNGs were captured in headless Firefox BiDi against the production build and visually inspected.

| PNG | State |
| --- | --- |
| `settings-index--paper--en.png` | Reading › Search index (24 docs · 41.6 KB, 120 × 90 still art), paper theme, English |
| `settings-index--paper--zh.png` | Reading › Search index (24 docs · 41.6 KB), paper theme, Chinese |
| `settings-index--dark--en.png` | Reading › Search index (24 docs · 41.6 KB), dark theme, English |
| `settings-index--dark--zh.png` | Reading › Search index (24 docs · 41.6 KB), dark theme, Chinese |
| `settings-index-partial--paper--en.png` | Partial-index hint visible (1 partial record), paper theme, English |
