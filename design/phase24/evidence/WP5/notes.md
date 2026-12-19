# WP5 · Citation metadata and BibTeX / RIS

The citation engine reads metadata and up to two pages on demand.
It detects fields, generates ASCII keys and exports BibTeX or RIS in src/core/pdf/citationMeta.ts.
All 30 synthetic layouts passed title, first author family and year together.

## Deviations

None. R29 and R30 govern the parser and synthetic corpus.

## Approvals

None.

## Open questions

None.

## Contracts

Consumed WP1 FirstPages, DetectCitation, CitationKey, ToBibTeX, ToRis and LoadFirstPages from phase24Contracts, CitationField and the underlying CitationRecord and DetectedCitation shapes. Re-exported FirstPages. No signature changes. Uses IndexLine, linesFromTextItems, pdfDateYear and shortAuthor. The latter checks surname-first pairs individually because it abbreviates longer lists. Cancellation checks run before reading and after each PDF.js await. An in-flight PDF.js call can finish before cancellation takes effect.

## Sizes

WP4 baseline → production build in bytes. First-load JS 754,111 → 754,111. Entry JS 221,989 → 221,989. Entry CSS 132,025 → 132,025. CORE_ASSETS unchanged. No new production chunks until the lazy consumers import this engine.

## Performance

Not applicable. No WP5 timing budget.

## Layout shift

None. No UI.

## Tests

- tests/phase24CitationMeta.test.ts checks each named layout without mutation, identifiers across two pages and page-one venue, empty fields and author limit, two-page loading and cancellation, and title search ending at the byline.
- tests/phase24CitationWriters.test.ts checks round trips with capital protection and TeX escapes, deterministic bounded ASCII keys, ordered RIS fields with arXiv fallback, and blank omission with single-line RIS values. The initial parser rejected whitespace before the closing brace. Corrected the parser and reran.
- No older tests edited. The two focused files passed all 38 tests. npx tsc --noEmit and npm run build passed.
- Earlier unflagged full runs (12 skipped each), failures in order across 15 runs were 0, 0, 5, 0, 0, 5, 0, 0, 1, 1, 1, 1, 0, 0, 6. The first failed output was truncated to its tail, showing phase9MobileUi. Other failing files were phase11Delights, phase17Motion, phase22Perf, phase22VocabList, phase5Ui, phase19Overflow, phase19SettingsAndThemes, phase16CommandPalette and phase24ShellWiring. Each passed on other runs. The three runs with at least five failures took 25–26 seconds compared with 14–16 seconds on successful runs.
- Three consecutive unflagged npx vitest run invocations passed with 15 seconds idle between commands. Each passed 178 files and 2,200 tests with 12 skipped. Durations were 14.27, 14.14 and 14.19 seconds. No code changes between runs.

## Temporary edits for evidence

None.

## Evidence index

No screenshots. Only synthetic papers in tests/fixtures/papers30.ts and a three-page pdf-lib document created in memory were used. Each row compares exact title, first family name and year. For Han names the test checks the first character as the family name. The results measure this corpus only.

| Paper | Title | First family | Year | Reason |
| --- | --- | --- | --- | --- |
| NeurIPS · Sparse Maps for Small Rooms | ✓ | ✓ | ✓ | Joined lines, byline and proceedings year |
| ICML · Counting Painted Tiles | ✓ | ✓ | ✓ | Rejected placeholder, byline and proceedings year |
| ICLR · Learning Short Paths | ✓ | ✓ | ✓ | XMP overrides Info |
| ACL · Dialects of the Valley | ✓ | ✓ | ✓ | Rejected Word title, byline and proceedings year |
| EMNLP · Reading Across Scripts | ✓ | ✓ | ✓ | Rejected Document title, byline and proceedings year |
| CVPR · Shadow Fields | ✓ | ✓ | ✓ | Rejected path and used copyright |
| IEEE journal · Folding Antennas | ✓ | ✓ | ✓ | Info surname pair and transactions header |
| IEEE conference · Radio Dust | ✓ | ✓ | ✓ | Byline and conference header |
| ACM · Letters in Motion | ✓ | ✓ | ✓ | Info title and author, copyright |
| Springer LNCS · Labelled Paths | ✓ | ✓ | ✓ | Byline and copyright |
| Elsevier · Lakes at Dawn | ✓ | ✓ | ✓ | Superscript letters removed, journal header |
| Nature style · Cold Plumes | ✓ | ✓ | ✓ | XMP fields |
| arXiv · Cycles in Honeycomb Graphs | ✓ | ✓ | ✓ | Modern arXiv year overrides creation date |
| Thesis · The Sound of Ice | ✓ | ✓ | ✓ | Byline and Info date |
| 学报 A · 城市热岛与风向 | ✓ | ✓ | ✓ | Han byline and journal year |
| 学报 B · 古桥结构分析 | ✓ | ✓ | ✓ | Han byline with markers and journal year |
| 学报 C · 盐湖水位监测 | ✓ | ✓ | ✓ | Han Info authors and Info date |
| Legacy physics · Thin Films | ✓ | ✓ | ✓ | Old arXiv year |
| Legacy geometry · Ribbon Surfaces | ✓ | ✓ | ✓ | Bare old arXiv year |
| Workshop · Small Signs | ✓ | ✓ | ✓ | Byline and workshop footer |
| Symposium · Designing for Rain | ✓ | ✓ | ✓ | Byline and symposium header |
| Physics letters · Reflection at Noon | ✓ | ✓ | ✓ | Byline and letters header |
| Short report · Paths to Water | ✓ | ✓ | ✓ | Byline and Info date |
| Preprint v3 · On Quiet Trees | ✓ | ✓ | ✓ | Versioned arXiv year |
| Editorial · New Shores | ✓ | ✓ | ✓ | XMP date overrides journal header |
| Proceedings · Sand and Stone | ✓ | ✓ | ✓ | Byline and proceedings footer |
| Technical note · BERT for Archives | ✓ | ✓ | ✓ | Byline and copyright |
| Dissertation · The Ecology of Moss | ✓ | ✓ | ✓ | Joined title and Info date |
| Journal supplement · Fine Ash | ✓ | ✓ | ✓ | Surname pairs and journal year |
| Field guide · The Northern Shore | ✓ | ✓ | ✓ | Byline and copyright |
