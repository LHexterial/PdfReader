# WP12 · Close-out and cross-check

v0.15.0: version, release-note gate and What's New in both languages. Shortcuts lists the margin note and skim keys.
The first-load guard is ratcheted and the budget files are in `test:perf`. The Phase 24 guards no longer skip.
Style guide v1.8 and the Chinese resolution are written. I walked the integrated branch in Chromium against plan §8 and the rulings.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| `whatsNew.body` (zh-CN) exactly as `strings.md` | Replaced its internal `。` with `；` in `zh-CN.ts` and in the `strings.md` row | `phase18Ornaments` forbids `。` anywhere in the What's New strings, and style guide §13.3 says to use `，` or `；` inside Chinese strings. Phase 23's body used `；`. Changing one character of copy was smaller than weakening an older test |
| Files: the guard and asset tests (skips) | Also edited `tests/phase23Assets.test.ts` (skip Phase 23's two `*(WP11)*` release rows), `phase16Welcome`, `phase14ReadingSession` and `phase7Ui` (version strings), and added `tests/phase24Release.test.tsx` | Releasing changes the values those tests pin. Phase 23's WP11 made the same edits to the Phase 22 test and the same version tests |
| `test:perf` gets "Phase 24's budget files" | Added `phase24MarginLayout` and `phase24SkimPlan` | These are the only Phase 24 files that use `tests/budget.ts` |
| Fix defects found in the walk on `phase24-think` | WP11's two layout fixes and the abstract label fix landed on WP11's branch and merged again | They're in WP11's files. Listed under *Fixes* |

## Approvals

None.

## Open questions

- **Brief §9, "1280 × 800 (notes with the sidebars open)".** With both sidebars open the single-page pane is 692px and the gutter is about 70px, so R3 gives ticks. WP7 measured 1280 with the sidebars closed (gutter 324px, notes). Is "with the sidebars open" meant to be one sidebar?
- **Plain-text PDFs without metadata get a body paragraph as their title** (WP5's front-matter fallback). See WP11's notes. Left unchanged.
- **The generated paper has no outline** (Phase 15 inference finds none), so skim coverage and the overview's section count can only be shown on real papers. See WP10's notes.

## Contracts

No contract changed. The release reads `WHATS_NEW_VERSION` (`0.15`). Shortcuts rows use existing `shortcuts.*` keys from WP0.

## Sizes

Final integrated build, Node `gzipSync` for gzip.

| Measure | Phase start (95241f2) | v0.15.0 | Change | Limit |
| --- | ---: | ---: | ---: | ---: |
| First-load JS (entry and preloads, no dictionaries) | 755,183 | 756,638 | +1,455 | +4,096 allowance |
| Entry JS | 223,729 | 219,821 | −3,908 | `< 500 kB` |
| Entry CSS | 132,025 | 132,025 | 0 | 132,960 |

`tests/phase6Pwa.test.ts` now locks **756,736 B** (the next 256 B step, 98 B above the build). The 2,641 B left in the allowance doesn't carry over.

First-load by work order: WP1 +1,283, WP2 −2,355, WP7 +414, WP8 +422, WP9 +171, WP10 +175, WP11 +1,345. The others had 0.

| Lazy chunk | Raw B | gzip B | Cap |
| --- | ---: | ---: | --- |
| MarginNotesLayer JS | 14,192 | 5,560 | |
| MarginNotesLayer CSS (`margin.css`) | 4,902 | 1,573 | |
| FiguresPanel JS | 6,936 | 3,220 | |
| FollowTick JS | 2,143 | 1,168 | |
| FollowTick CSS (shared figures and follow styles) | 4,030 | 1,326 | |
| LedgerRow JS (with ledger engine and links) | 7,492 | 3,575 | 5 kB with `cite.css` (4,453) |
| CiteDialog JS | 5,233 | 2,397 | |
| `cite.css` (ledger and dialog) | 2,547 | 878 | |
| Citation engine shared by Cite and the overview | 5,112 | 2,706 | |
| `referenceIndex` (existing, extended by WP4) | 7,764 | 3,514 | |
| `spanRects` | 810 | 495 | |
| SkimLayer JS | 10,598 | 4,600 | 6 kB with chip and CSS (5,524) |
| SkimLayer CSS (`skim.css`) | 834 | 387 | |
| SkimChip JS | 999 | 537 | |
| PaperOverview JS | 7,744 | 3,559 | 8 kB with CSS and `abstract` (5,062; 7,768 with the shared engine) |
| PaperOverview CSS (`overview.css`) | 2,790 | 804 | |
| `abstract` | 1,312 | 699 | |
| Preloaded seams: `citeView`, `pagesView`, `skimView`, `marginNotesView` | 312 + 507 + 495 + 1,194 | 232 + 349 + 327 + 667 | part of first-load |

No Phase 24 surface is in CORE_ASSETS or the initial HTML. Only the four seam chunks are preloaded.

## Performance

`npm run test:perf` (single worker, real limits) passed: 7 files, 68 tests, including Phase 24's margin layout and skim plan budgets. The long-task check on a 40-page paper is WP8's: zero tasks above 50 ms in 30 s of grid scrolling after its fix. Draw counts below count writes to the `width` of canvases inside `.reader-scroll`, which both PdfPage's render and its bitmap blit do.

## Layout shift

Chromium (Electron 43 offscreen), 1440 × 900 at 1×, generated paper, page 3, fit page, 12 commented highlights from brief §9.

| Interaction | Entries | CLS | Draws | Zoom and scrollTop |
| --- | ---: | ---: | ---: | --- |
| N: margin notes off | 0 | 0 | 0 | 0.904, 1,472 unchanged |
| N: margin notes on | 0 | 0 | 0 | unchanged |
| Room for notes on (fit already within the reserve) | 0 | 0 | 0 | unchanged |
| Open Pages › Figures | 0 | 0 | 0 | unchanged |
| Skim on, off, Esc, step, leave (WP10) | 0 | 0 | 0, except pages scrolling into view | unchanged when toggling |
| Open Document details (WP11) | 3, all within 500 ms of the click | 0 without recent input | 0 | unchanged |
| Expand the abstract (WP11) | 1, the content below the disclosure | 0 without recent input | 0 | unchanged |

## Cross-check walk

Plan §8, as amended by the rulings:

| # | Criterion | Verified | Result |
| --- | --- | --- | --- |
| 1 | Typecheck, tests, build, entry `< 500 kB`, entry CSS ≤ 132,960, lazy chunks in budget | This walk, *Sizes*, *Tests* | Holds |
| 2 | Marginalia, mode, Figures, skim: CLS 0, zoom and scrollTop kept, no extra draws | Walk table above, WP7, WP8, WP10. `phase24MarginViewer` draw assertions unedited | Holds |
| 3 | 1440 fit page: 12 notes beside anchors or stacked, no overlap, never on the page. Ticks at 1024. Editing moves notes by transform | Walk: 10 notes + 2 stacks, 0 overlaps, 0 on the page. 1024 with Navigation gives ticks (WP7). Both sidebars closed gives notes. Transform-only growth in WP7 | Holds |
| 4 | Keyboard create, edit, recolour, delete, Alt + ↓ / ↑, Undo | `phase24MarginNotes.test.tsx`, WP7 | Holds |
| 5 | Figures in document order with pages. Follow tick within one scroll idle | Walk: Figure 1 p. 2, Figure 2 p. 4, Table 1 p. 5. `phase24Figures`, WP8 | Holds |
| 6 | *Cited N times* matches a hand count. Steps land on citing sentences | WP9: 28 of 28 on the generated paper with a pulse at each. Survey entry [1] matched WP4's count of 4. `phase24CitationLedger` | Holds. Author–year citations are out of scope (R19) |
| 7 | Cite: title, first author, year on ≥ 25 of 30. BibTeX parses. Edits persist and sync | WP5: 30 of 30 on `papers30.ts`. `phase24CitationWriters` round trip. `phase24CiteDialog`, `phase24Storage` merge. Walk: title, three authors, 2024. Review: an edit is kept after a reload, and a second edit keeps the first (`phase24CitationReopen`) | Holds after the review fix below |
| 8 | Skim lights headings, first sentences, captions. Space in reading order. Click ends there. Lamp restored | `phase24Skim`, WP10 evidence. Walk: lamp on → hidden while skimming → back after Esc, preference `follow-scroll` unchanged | Holds |
| 9 | Overview: title, authors, abstract, linked counts, time with a pace | WP11 evidence and `phase24Overview` | Holds |
| 10 | Contrast (margin text ≥ 4.5:1, ticks and rules ≥ 3:1), locales aligned, no `android-port/` change, no sound or speech | Contrast tools, `phase24Assets`, `phase24Guards` | Holds |

Rulings:

| Rulings | Where verified |
| --- | --- |
| R1 `notesRoom`, R3 gutter, R4 folio, R6 stacks | `phase24Gutter`, `phase24MarginLayout`, `phase24Storage`. Walk at 1440, 1280, 1024, 760 |
| R2 sibling layer, R5 active document, R7 hidden markers | `phase24MarginViewer`, WP7 |
| R8 global mode and N, R9 Add note, R10 editor, R11 Undo | `phase24MarginNotes`, `phase24ShellWiring`, WP7 |
| R12 `StickyNote`, R43 aid previews, R44 icons | `phase24MarginNotes`, `phase24ShellWiring`, `phase24Guards`. Style guide §7.2 |
| R13 lamp dimming, R14 tick edge, R15 no-room toast | WP7 evidence, `phase24MarginNotes`, contrast tool |
| R16–R18 index text, lazy regions, separate ledger | `phase24ReferenceIndex`, `phase24FigureRegion`, `phase24CitationLedger` |
| R19–R21 counted citations, citation cards, plain links | `phase24CitationLedger`, `phase24Ledger`, `phase24ReferenceLinks`. WP9: no requests before a click |
| R22–R25 progress, Pages switcher, current figure, Follow | `phase24Figures`, WP8 |
| R26–R30 stored edits, detection, Library entry, parser, corpus | `phase24Storage`, `phase24CitationReopen`, `phase24CitationMeta`, `phase24CitationWriters`, `phase24CiteDialog` |
| R31–R39 skim | `phase24SpanRects`, `phase24SkimPlan`, `phase24Skim`, `phase24ShellWiring`. WP10 evidence. Walk lamp check |
| R40–R42, R48 overview | `phase24Overview`, WP11 evidence |
| R45 hints | `phase24Skim`, `phase24MarginNotes` |
| R46 v1.8, R47 v0.15.0 | `design/STYLE_GUIDE.md`, `phase24Release` |

Widths and modes on page 3, fit page:

| Window | Panels | Pane | Mode | Shown |
| --- | --- | ---: | --- | --- |
| 1440 × 900 | none | 1,372 | notes | 10 notes, 2 stacks |
| 1280 × 800 | both open | 692 | ticks | 12 ticks |
| 1024 × 768 | none | 956 | notes | 7 notes, 1 stack |
| 760 × 900 | none | 752 | ticks | 12 ticks |

Themes, language and modes: margin notes in Paper, Sepia, Dark, Chinese and forced colours were captured during the walk (not committed). Skim and the overview are in WP10 and WP11's evidence. All notes, rules and labels stayed legible.

## Fixes

| Found | Lane | Fix |
| --- | --- | --- |
| Overview counts row grew 32 → 41px when the index arrived | WP11 | `box-sizing: content-box` on the reserved two lines (86a1c41) |
| Overview actions wrapped to two rows (96px) in the 272px column | WP11 | `--control-md` buttons on one 40px row (86a1c41) |
| The fallback abstract repeated its own "Abstract —" label | WP11 | Strip a leading label in the overview, with a test (6ee8b43) |
| Chinese release note contained `。`, failing `phase18Ornaments` | WP12 | `；`, matching §13.3 (deviation above) |
| **Release review:** opening a document dropped its stored citation from memory, though IndexedDB kept it. After a reopen, Cite and Document details showed detected values, Reset was missing, and the next edit in Cite overwrote the earlier ones | WP5's record, fixed on `phase24-think` | The document's metadata now carries `citation` when it opens, as it does `glossary` and `level`. New `tests/phase24CitationReopen.test.tsx` fails without the fix. Checked in Electron: an edit survives a reload, and a second edit keeps the first (`edited: title, year`) |

The first version of this checklist marked criterion 7 as holding on the strength of storage tests alone. The walk never reopened a document, which is how the release review found the citation bug above.

Also found in the review and left for a later phase: arXiv IDs in the old `archive/YYMMNNN` form give the year `20YY`, so `hep-th/9901001` reads as 2099.

## Tests

- New `tests/phase24CitationReopen.test.tsx`, 2 tests: reopening keeps an edited citation and a reset, in the tab and in the recents.
- New `tests/phase24Release.test.tsx`, 4 tests: version and What's New gate, the five Shortcuts rows on Apple and other keyboards, and the reader binding behind each row.
- `phase24Assets` now checks all 132 rows, including the release notes. `phase24Guards` no longer skips missing files.
- `npm run typecheck` and `npm run build` passed. `npm run test:perf` passed 68.
- Full unflagged `npx vitest run`, 186 files, 2,288 tests, no flags or thresholds changed:
  - **Runs 1–3, before the Chinese copy fix:** `phase18Ornaments` failed every time (fixed above). `phase19SettingsAndThemes` also failed once.
  - **Runs 4–6, during the screenshot capture:** run 4 passed. Runs 5 and 6 failed older app tests (phase11Delights, phase19*, phase21*, phase5*, phase24ShellWiring, a different set each time).
  - **Runs 7–14, back to back with no other work:** passed, passed, failed (5 older tests), passed, passed, failed (14 older app tests), passed, passed. The machine's load average reached 24.
  - **Runs 15–20, with 30 s cooldowns:** passed, passed, failed (`phase19Overflow` at 1920 × 1080), then **18, 19 and 20 passed consecutively**.
- **After the release-review fix, with 30 s cooldowns:** 187 files and 2,290 tests passed in runs 1, 2 and 3, consecutively.
- The failing tests change from run to run, and none fails alone. They match the WP9 merge-base control (13d34ee): runs 1 and 2 passed, run 3 failed phase11Delights, phase19SettingsAndThemes ×2, phase23Catalogue and phase24ShellWiring. WP4, WP6, WP7, WP8 and WP9 recorded the same load flakes.

## Temporary edits for evidence

Same isolated Vite server and Electron 43 driver as WP10 and WP11, with a fresh profile per run. The walk resized the window with `setContentSize` and created the 12 highlights through the dev-only `window.__lexipdf.annotations` with brief §9's snippet. It opened Figures and Cite through their seams, and set `lexipdf-whats-new` to `0.14` to show the card. No scripts, probes or PDFs committed.

## Evidence index

| Screenshot | State |
| --- | --- |
| whats-new--paper--en.png | Desk after upgrading from 0.14: *Think on the page* |
| whats-new--paper--zh.png | 在页面上思考, with `；` |
| shortcuts--paper--en.png | Settings › Shortcuts around *Skim on or off* and *While skimming* |
