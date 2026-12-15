# WP3 · Catalogue and ranking

`src/core/search/query.ts` parses phrases and prefixes, scores matches with field-weighted BM25 and builds marked snippets.
`src/core/search/catalogue.ts` lazily indexes eight record kinds, applies store updates, ranks hits by document and releases idle maps after five minutes.
`tests/fixtures/library200.ts` supplies a deterministic bilingual library. `tests/phase23Query.test.ts` and `tests/phase23Catalogue.test.ts` pass, including the sticky-note and desk-wide cache cases.

## Deviations

None.

## Open questions

None.

## Contracts

WP1 contracts consumed are `CatalogueEngine`, `CatalogueKind`, `CatalogueRecord`, `DeskResult`, `SearchField`, `SearchToken`, `searchTokens` and `subscribeDocumentRemoved`. No changes were needed.

- `catalogue.ts` exports `catalogueEngine`, `createCatalogueEngine` and `connectCatalogueStores`.
- `query.ts` exports `FIELD_BOOSTS`, `parseQuery` (alias `parse`), `bm25Score`, `buildSnippet` (alias `snippet`), `phrasePatterns`, `matchesPhrases` and `matchesTerm`.
- `library200.ts` exports `createLibrary200` and the fixed clock value `libraryNow`.

## Sizes

| Entry | Before → after | Change |
| --- | ---: | ---: |
| JS | 224,167 B → 224,167 B | +0 B |
| CSS | 130,155 B → 130,155 B | +0 B |

No new chunks until WP5, WP6 or WP9 imports the catalogue. CORE_ASSETS unchanged: yes.

## Performance

One isolated run of `tests/phase23Catalogue.test.ts` on `library200` indexed 25,300 records. The test reports `postings` as allocated bytes (2,867,200 B across 35 blocks).

| Metric | Measured | Budget |
| --- | ---: | ---: |
| Build through `ready()` | 80.149091 ms | ≤ 200 ms |
| Slices | 15 | > 1 |
| Longest slice | 4.119436000000007 ms | ≤ 8 ms |
| Median of 50 queries | 0.6377890000000264 ms | ≤ 15 ms |
| p95 of 50 queries | 2.820028000000036 ms | — |
| Estimated map heap | 7,030,694 B (7.030694 MB, 6.71 MiB) | ≤ 8 MB (8,388,608 B in the test) |

Each query searched all eight kinds with a limit of 20. The median averages the 25th and 26th sorted times. The p95 uses the 48th.

`stats()` estimates map memory in bytes using the following formula.

```text
postings = blockCount × 4096 × 5 × 4
slots = ids.size + documents.size + annotations.size + vocab.size
      + bookmarks.size + glossary.size + outlines.size + cachedIds.size
mapBytes = postings + 48 × slots + 24 × rows.length
         + Σ(24 + 2 × id.length) over record IDs
         + Σ(160 + 2 × term.length) over occupied dictionary entries
```

String lengths count UTF-16 code units. The estimate covers index structures only.

## Layout shift

None. WP3 renders no UI.

## Tests

`npx tsc --noEmit` and `npx vite build --configLoader runner` passed. The targeted Vitest run passed 56 tests with 20 missing-file guards skipped. No older tests were edited.

`tests/phase23Query.test.ts`

- scores five records with field BM25
- applies all eight boosts to the same text
- weights exact forms over lemma and prefix expansions
- requires every quoted phrase contiguously, including Han and normalized whitespace
- cuts the densest plain window at boundaries and merges original offsets
- breaks score ties at 30 days then by edit time without overriding boosts

`tests/phase23Catalogue.test.ts`

- builds and searches library200 within the time and map budgets
- shares a lazy build, updates annotation kinds and deletes a document
- maps primary and legacy contexts, edits terms and flattens visible headings
- keeps the best hit per document and respects cancellation
- diffs only the ready document and detaches live handles
- cancels release on reuse and rebuilds after five minutes
- loads IndexedDB and follows committed removals

`tests/phase23Guards.test.ts`

- `checks Phase 23 source rules in ${path}` runs for each existing path, including `src/core/search/query.ts`, `src/core/search/catalogue.ts` and `tests/fixtures/library200.ts`.

Three consecutive full runs passed across 144 files, each with 1,853 passes and 20 skips. The first worktree attempt failed in `phase17Details` and `phase6Pwa` because their nested Vite builds could not write to the shared read-only `node_modules/.vite-temp`. The three green runs used a temporary copy with a writable local dependency directory linked to the same packages. Directory comparisons confirmed identical source and tests.

## Temporary edits for evidence

None.

## Evidence index

None. WP3 requires only `notes.md`.
