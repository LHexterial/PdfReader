# WP9 · Citation ledger row and Cite this paper

The lazy row counts, pins, steps and copies a bibliography entry. Its plain links derive only from that entry.
The modal detects metadata in an open or cached PDF and previews BibTeX and RIS.
Edits save through patchDocumentMeta. Reset writes a sync tombstone.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| No first-load growth after WP2 | +171 B | Vite expands the existing CiteHost dynamic import's dependency map. A control build substituting the two empty stubs reproduced the previous entry size. No new feature chunk is preloaded. |
| Settings commands and browser interactions | Used an isolated Vite API dev server with Electron 43 offscreen Chromium at 1440 × 900, 1× | Repeatable local capture with a store probe and draw counter. |
| Each step lands on a distinct sentence | Passed the exact WP4 citingRect result through on every step | Some nearby occurrences resolve to the same rectangle. For example generated positions 1 and 2, and survey positions 1 and 2, share a pulse rectangle. |
| Reference and metadata checks on both real papers | The Chinese paper had no indexed bibliography entries, and detected author and DOI need reader corrections | Upstream WP4 and WP5 results below. No PDF or engine changes. |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| Include the named screenshots despite the notes-only file list | Lead | Commit all 11 |
| Retain the extra 171 bytes | Lead | Keep the current guard unchanged and record the measured growth |

## Open questions

None. Reported engine limitations to the lead.

## Contracts

Consumed WP2 LedgerRow and CiteDialog props, reader actions and cite host, WP4 peekReferenceIndex, getCitationLedger and citingRect, WP5 detectCitation, loadFirstPages, citationKey, toBibTeX and toRis, WP1 citation records and tombstones. Also used page text and visual lines, copy confirmation, modal presence, TextSwitcher, clipboard, getDocumentBytes and the indexer's task/proxy cleanup pattern. No contracts changed.

## Sizes

First-load JS 754,947 → 755,118 B. Entry JS 222,403 → 222,574 B. Entry CSS 132,025 → 132,025 B. CORE_ASSETS unchanged. No Cite, ledger or shared citation stylesheet in the initial HTML.

| Lazy asset | Raw B | Node gzipSync B |
| --- | ---: | ---: |
| LedgerRow including engine and links | 8,212 | 3,898 |
| CiteDialog including detection and writers | 10,199 | 4,792 |
| Shared cite.css | 2,547 | 878 |

Counting the whole shared stylesheet against both caps gives 4,776 / 5,000 B and 5,670 / 12,000 B.

## Performance

No engine changes. WP4 recorded a 7.65% ledger/index ratio on the repeated budget fixture and populated ledger slices of at most 1.3 ms on the generated paper and 0.3 ms on the survey. The row requests the ledger only on mount. It loads sentence geometry on step. No additional PdfPage draws on opening either surface. Chromium's HTTPS request listener counted zero requests across the pre-click checks. No external link was followed.

- Local generated attention-over-long-inputs.pdf, 8 pages. Opened Cite via Ctrl+K and the palette option. Title Attention Over Long Inputs, Ada Lovelace, Alan Turing and Grace Hopper, 2024, arXiv 2401.01234v2. From the Library card menu with zero tabs the cached file produced the same fields. Editing the title to “Edited study”, pressing Done and reloading preserved that exact title. First bibliography entry on page 8, 28 citations per the hand-counted fixture, starting at 2 of 28. Clicked Next then dispatched periods inside the card for a complete 28-step cycle. Pages 1–8 had 4, 4, 4, 2, 4, 4, 4, 2 steps respectively. Every step had a paragraph pulse and pinned bounds left 680, top 238, width 360. Exact query “A study of topic 1”.
- Local A-Survey-of-Large-Language-Models-2303.18223.pdf, 144 pages. Detected A Survey of Large Language Models, Wayne Xin Zhao first, 2023, arXiv 2303.18223v19. Index showed 1,081 reference entries. Entry 1 on page 99 showed four occurrences matching WP4's manual count. Starting at 1 of 4, steps reached pages 1, 2, 56, 1 with marker tops 79.5901%, 61.5206%, 40.917%, 79.5901%. Same fixed pinned bounds. Exact query “A neural probabilistic language model”.
- Local 大模型在软件缺陷检测与修复的应用发展综述.pdf, 41 pages, Journal of Software, source https://rjxb.alljournals.cn/jos/article/pdf/7268. Detected the Chinese title and 2025, journal article, venue “软件学报 ISSN 1000-9825, CODEN RUXUEW”. The engine returned “SoWise” and “10.13328/j.cnki.jos.007268]” (correct DOI 10.13328/j.cnki.jos.007268). Zero reference keys, so no citation card or stepping was possible. No synthetic entry was added.

## Layout shift

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| Palette → Cite, generated | Chromium | 0 | 0 |
| Hover card through completed ledger, generated | Chromium | 0 | 0 |
| Open Cite and ledger, survey | Chromium | 0 | 0 |
| Open Cite, Chinese paper | Chromium | 0 | 0 |

Observers included recent input. ScrollTop remained 0, scale 0.9040404 on generated and survey, 0.8503563 on Chinese. Measurements cover opening, not intentional navigation.

## Tests

- phase24ReferenceLinks.test.ts checks 14 hand-written styles (12 title results, one Nature fallback, one too short), punctuation, Han, encoding, sanitization and the word-boundary cap.
- phase24Ledger.test.tsx checks lazy counting, pin, keys, band and pulse, copy, no requests, anchor attributes, singular and empty states.
- phase24CiteDialog.test.tsx checks tags, live previews, copying, no writes before editing, Escape, reopening and two-profile serialization and merge, resetting, cached cleanup including pending unmount, missing and failed PDFs, Done and reduced motion.
- No older tests changed. Focused WP9 and guards passed 95 with 3 skips. Typecheck and production build passed. Contrast tools passed including 221/221 and 45/45. Spacing audit 37 optical values and 0 unmarked. Hit audit initially caught a 20px RIS button. After correction the generated-paper reports flagged only existing page number, Jump and Pin controls. Real files also have small PDF link hotspots.

Unflagged npx vitest run log, with the original thresholds and tests unchanged.

1. phase17Depth rejected the switcher inset shadow and phase19Scales required scroll-area on the preview. Fixed both with a border and a named scroller. In focused tests the additional reduced-motion case initially assumed RIS “Grace Hopper”. Corrected it to the writer's “Hopper, Grace”.
2. Passed 2,256, skipped 3.
3. Passed 2,256, skipped 3.
4. Ten failures. phase11Delights exact jump persistence and phase22VocabList A–Z timed out. phase19Labels menu, phase21AidPreview hover and phase24ShellWiring selection could not find PDF pages. phase19SettingsAndThemes dark appearance, phase21About eighth tab, phase24ShellWiring ticks and phase5I18n language switch could not find General. phase19SettingsAndThemes Chinese disabled controls could not find the motion button.
5. Passed 2,256, skipped 3.
6. Passed 2,256, skipped 3.
7. Eight failures. phase11Delights exact jump persistence timed out. phase16CommandPalette Chinese initials and phase5Ui annotation import could not find PDF pages. phase19Labels palette Focus state and phase19SettingsAndThemes English aria-disabled mismatched. phase23Catalogue library200 took 975.59 ms against 800. phase24ShellWiring ticks and phase5Ui backup could not find their dialogs.
8. phase19Overflow at 1920 × 1080 received 821.212 instead of 945.28.
9. Passed 2,256, skipped 3.
10. Shell exited with signal 15 mid-run before Vitest results, excluded from the count.
11. Passed 2,256, skipped 3.
12. Passed 2,256, skipped 3.
13. Six failures. phase11Delights split-pane anchor could not find the palette and exact jump persistence timed out. phase19Labels Focus test missed the palette. phase23Catalogue library200 took 1,403.76 ms against 800. phase24ShellWiring selection and phase5Ui annotation import could not find PDF pages.
14. Passed 2,256, skipped 3.
15. Passed 2,256, skipped 3.
16. Passed 2,256, skipped 3.

Three consecutive full runs passed (14–16), each with 183 files, 2,256 passing tests and 3 skips. Paused the launcher between runs while capturing evidence. No changes to suite flags or thresholds.

## Temporary edits for evidence

The isolated Vite server exposed the current reader store and counted PdfPage draw completions via in-memory transforms. Opened local files through the existing file input. Called showPeek at a fixed anchor with the first real indexed reference, switched preferences via the store, and delayed ledger computation 2.2 seconds for the counting capture. The first capture had missed the short counting state. Offscreen capture excluded the native tooltip. Discarded an early title-mirror experiment and an incomplete Gamescope capture. For the committed screenshot ran headed Electron on an isolated 1440 × 900 Xvfb display, moved the pointer onto the anchor, verified :hover, waited for the native tooltip and captured the virtual display directly. Xvfb came from a signature-checked Arch package temporarily extracted under /tmp. No system install or image compositing. The first Library automation reached the Welcome desk rather than Library and could not find the menu. Reran via openLibrary and clicked the real card item. After reloading, invoked openCite on the same recent id to check the saved value. The control build replaced both lazy components with empty stubs via a temporary build plugin. No probes, scripts, delays, control builds or PDFs committed.

## Evidence index

| Screenshot | State |
| --- | --- |
| ledger--paper--en.png | 2 of 28, Copy, DOI and Google Scholar |
| ledger-scholar-title--paper--en.png | Native Chromium tooltip under actual pointer hover |
| ledger--dark--zh.png | Chinese controls and count |
| ledger-counting--sepia--en.png | Counting with the links already visible |
| cite--paper--en.png | Palette entry, detected fields and BibTeX |
| cite--sepia--en.png | Sepia materials |
| cite--dark--en.png | Dark materials |
| cite--paper--zh.png | Chinese labels and detected tags |
| cite-ris--paper--en.png | Selected RIS and multiline output |
| cite-library--paper--en.png | Cached Library document with no open tab |
| cite--reduced.png | Reduced-motion end state |
