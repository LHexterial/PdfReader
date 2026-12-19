# WP11 · Paper overview

Document details keeps its footer toggle and summary line. Its body is now the lazy overview, from top to bottom:
- the title, authors, and venue and identifiers;
- an Abstract disclosure;
- counts that link to their views, and the reading time at the reader's pace;
- the reading level;
- Cite this paper and Skim this paper;
- the file line.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| No first-load growth after WP2 | +1,345 B integrated (755,293 → 756,638 B). +1,421 B when the branch was measured against WP9 alone | The overview's first real imports of the `citeView`, `pagesView`, `readingPace` and `skimView` seams make Rolldown emit their import and export glue in entry chunks. A control build with those four imports stubbed measured 755,175 B, so the seams account for about 1,364 B. `vite.config.ts` is frozen. The phase total stays under the 759,296 B guard. WP12 ratchets it |
| Files: `PaperOverview.tsx`, `overview.css` and tests | Added `src/core/pdf/detectedCitations.ts`, a one-line `Map` keyed by document id. `CiteDialog.tsx` now imports it in place of its local `cache` | Spec item 2: detection is shared with WP9's cache through a small module-level map. Exporting it from either lazy component would have merged the two chunks |
| A visible *About this document* heading | `overview.title` is the group's accessible name. The visible title is the paper's | R40 keeps the footer toggle and its summary line as the way in. A second heading would repeat it |
| Action icons | Text buttons with the `⇧S` keycap, no icons | W5's drawing has none. Saved 64 B gzip |
| Button size | `--control-md` (32px, 44px coarse), `--text-sm`, `--space-2` padding, in the actions row only | At full size the two buttons wrapped to two rows in the 272px inspector column (96px tall). They now fit one 40px row and still meet `--hit-min` |
| Abstract text from `extractAbstract` | The overview drops a leading `Abstract` / `摘要` label from the text | The engine's fallback path (no heading with a `top`) keeps the label, which the disclosure already names. Seen on the survey |
| Evidence on the generated paper | `overview-abstract` uses the local arXiv survey. `overview-no-metadata` uses a generated text-less, metadata-free two-page PDF | The generated paper's abstract is under the 60-word fallback minimum and its headings aren't inferred, so it has no abstract to show. On a plain-text PDF without metadata, WP5's detector takes the first body paragraph as the title (see Open questions), so R48's file-name fallback only shows when nothing is detected |

## Approvals

None.

## Open questions

- **Title on plain-text PDFs.** `detectCitation`'s front-matter fallback joins every line at the largest font size. On a page of uniform 10pt text with no metadata (`reading-group-notes.pdf`), the whole first paragraph becomes the title, capped at 500 characters. The overview and Cite both show it. A guard such as "no title when the title block runs past three lines" would let R48 apply. It's in WP5's engine, so I left it unchanged.
- **Reading level growth.** After the overview paints, the existing `ReadingLevelRow` grows from its 40px placeholder to 69px when its estimate arrives. The WP2 stub and v0.14 did the same. On a text-less PDF it stays at *Estimating…*.

## Contracts

Consumed the WP2 `PaperOverview` props and the `DocumentFacts` fallback, WP4 `getReferenceIndex` and `referenceKey`, WP5 `detectCitation`, `loadFirstPages` and `isCitationRecord`, WP6 `extractAbstract`, WP8 `openFigures({ filter })` and WP9 `openCite` through the seams, `toggleSkim`, `useReadingPace` / `MIN_PACE_SAMPLES`, `useGlossary`, `flattenSections`, `setOutlineMode`, `setLeftTab`, `goToPage`, `formatBytes` and the `library.duration*` strings. Added the `detectedCitations` map described above. No contract changed.

## Sizes

First-load JS 755,293 → 756,638 B. Entry CSS 132,025 → 132,025 B. CORE_ASSETS unchanged. No overview asset is preloaded. The overview loads when Document details first opens.

| Lazy asset (integrated build) | Raw B | Node gzipSync B |
| --- | ---: | ---: |
| PaperOverview JS | 7,744 | 3,562 |
| PaperOverview CSS (`overview.css`) | 2,790 | 802 |
| `abstract` chunk | 1,312 | 699 |
| Overview total against the 8 kB cap | 11,846 | 5,063 |
| Citation engine chunk shared with Cite (emitted as `detectedCitations-*.js`) | 5,112 | 2,706 |

Counting the shared citation engine too gives 7,769 / 8,000 B.

## Performance

Measured in Electron 43 offscreen Chromium at 1440 × 900, 1×. Opening Document details on the generated paper: 0 PdfPage draws, zoom 1.6536 unchanged, `scrollTop` 2,742 unchanged, 12 canvas nodes unchanged. The overview reads pages 1–2's text, the first-pages detection once per document (reused by Cite), and the metadata. Each part catches its own failure. No external requests: the resource list held only same-origin entries.

Seeded pace: 90 s a page, 6 samples. Page 3 of 8 showed *About 9 min left at your pace*. In Chinese it showed 按你的速度还需约 9 分钟.

## Layout shift

| Interaction | Browser | Entries | CLS (all entries) | CLS without recent input |
| --- | --- | ---: | ---: | ---: |
| Open Document details, generated paper | Chromium | 3 | 0.0270 | 0 |
| Expand the abstract, survey | Chromium | 1 | 0.0186 | 0 |

Opening, sampled every frame, body heights in px:
1. 33 (closed);
2. 159, the existing facts and level placeholder, at +29 ms;
3. the loaded overview, at +392 ms;
4. the reading level row arrives, 40 → 69, at +468 ms.

All three shifts are of the inspector content above the footer, which is pushed up as the body grows. All came within 500 ms of the click. The counts row holds its reserved 41px from first paint. Before the fix it grew 32 → 41 when the index arrived. Expanding the abstract moved only the content below the disclosure (counts top 621 → 1,129). The toggle stayed at 455.

## Tests

`tests/phase24Overview.test.tsx`, 14 tests (9 cases, one with 6 pace rows):
- title, authors, venue line and the closed abstract disclosure;
- a leading label dropped from the fallback abstract;
- the author cut after three, and R48's file-name fallback without metadata;
- a stored citation preferred, and detection shared with Cite this paper;
- the counts row reserved (`aria-busy`) until the index is ready, then every count linked to its view: Outline, Figures with its filter, the first reference with a pulse, Glossary;
- zero counts left out;
- the reading time only with a settled pace (none, total before page 2, left after), and long estimates rounded to five minutes;
- the file line with and without a PDF version;
- Cite this paper and Skim this paper from the actions row.

No older tests changed. Typecheck and production build passed. Hit audit with the overview open flagged only the existing 30 × 28 page-number field.

Full unflagged `npx vitest run` on the branch: runs 1 and 2 passed (184 files, 2,270 passed, 2 skipped). Run 3 failed phase11Delights' exact jump persistence (timeout) and phase23Catalogue's library200 budget, the same load flakes the WP9 merge-base control showed. WP12 records the integrated runs.

## Temporary edits for evidence

Same isolated Vite server and Electron driver as WP10. Before reloading, the reading pace was seeded through `readingStatsStorage.writePace`. `reading-group-scan.pdf` was generated with pdf-lib (grey bars, `updateMetadata: false`). The survey came from the user's local test folder. No scripts, probes or PDFs committed.

## Evidence index

| Screenshot | State |
| --- | --- |
| overview--paper--en.png | Generated paper, page 3: title, authors, venue, linked counts, time left, level, actions, file line |
| overview--sepia--en.png | Sepia |
| overview--dark--en.png | Dark |
| overview--paper--zh.png | Chinese: 、 between authors, counts, time and date |
| overview-abstract--paper--en.png | Survey: `and 19 more`, open abstract without its label |
| overview-no-metadata--sepia--en.png | Text-less PDF: file name as title, pages only, total time |
