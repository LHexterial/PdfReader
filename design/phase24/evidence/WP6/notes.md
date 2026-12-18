# WP6 · Skim and abstract engines
Pure line geometry maps normalized prose offsets back to printed characters in src/core/text/spanRects.ts.
src/core/pdf/skimPlan.ts plans lit blocks and visits both columns above each full-width interruption.
src/core/pdf/abstract.ts extracts overview text and the first page of skim anchors. Ready for integration.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Plan §3.5 uses Range and heading inference | Matched visual lines and supplied outline tops only | R31 and R36 override the plan |
| WP6 uses a word boundary after 摘要 | Checked a Unicode letter or number boundary | JavaScript ASCII word boundaries fail on the standalone Chinese heading |
| Whole abstract across pages | Overview includes both pages. Skim anchors refer to the first page with abstract prose | Frozen contract has only one pageNumber |
| Abstract follows its heading and fallback follows author block | Removed a joined heading prefix. Allowed the second paragraph when it has sentence punctuation and passes the word limits | Fixture merges heading with body and title with authors. Models have no author or title metadata |

## Approvals
| Asked | Answered by | Answer |
| --- | --- | --- |
| Joined fixture headings, same-height tops and Chinese boundary | Integration lead | Strip abstract label, match distinct lines at repeated tops, retain joined first sentences and handle Chinese explicitly |
| Continuation across pages | Integration lead | Keep both pages of prose, anchor only the first |
| Headingless fixture with 57 words, merged front matter, word counts | Integration lead | Reject 57, test 60, use sentence punctuation for paragraph two and TextSegmenter for word-like counts |

## Open questions
None

## Contracts
Consumed WP1 SpanRects, PlanSkim, SkimOrder, SkimBlock, SkimKind, ExtractAbstract and ExtractedAbstract unchanged. Used pageColumns, isCaptionParagraph, splitSentences, TextSegmenter and WP0 paperLayout, outline, expectedAbstract and page3Skim. loadPageText retains original indices and filters noise. Vocabulary tokens omit short and non-Latin words.

## Sizes
WP2 baseline at branch cut → local production build, bytes. Entry JS 221989 → 221989, first-load JS 754111 → 754111 (excluding en and message), entry CSS 132025 → 132025. No new chunks until surface wiring. CORE_ASSETS unchanged, yes. Verified dist/index.html and dist/sw.js.

## Performance
LEXIPDF_PERF=1, nine planSkim calls per page including spanRects with prebuilt models. Strict budget(4) passed on all pages. Mask belongs to WP10.

| Page | Median ms | Maximum ms |
| --- | ---: | ---: |
| 1 | 0.205 | 0.271 |
| 2 | 0.160 | 0.199 |
| 3 | 0.158 | 0.193 |
| 4 | 0.089 | 0.319 |
| 5 | 0.095 | 0.126 |
| 6 | 0.107 | 0.142 |
| 7 | 0.108 | 0.151 |
| 8 | 0.222 | 0.712 |

## Layout shift
None. No UI or layout reads.

## Tests

tests/phase24SpanRects.test.ts
- cuts both ends across three lines and inside one
- rejects partial matches and invalid spans
- maps normalized punctuation and ligatures back to printed offsets
- matches every paragraph against interleaved fixture lines

tests/phase24SkimPlan.test.ts
- visits page three in reading order with stable ids and separate same-height headings
- restarts columns at each full-width interruption and sorts single columns by top
- lights the entire abstract and never infers missing heading tops
- plans each page including span geometry within budget
- adds a second sentence only below eight words and skips noise

tests/phase24Abstract.test.ts
- strips a joined heading and stops before the next section
- accepts 摘要 and follows continuation text through page two
- uses only 60–400 words after author lines on page one
- cuts at a sentence boundary
- recognizes eligible prose after merged title and authors

No older tests edited. Initial red tests failed on absent modules. Page 4's overlapping boxes exposed an unrelated line inside a caption. Ordered matching now skips unrelated candidates and requires full paragraph coverage. Capitalized the second sentence of the cutoff test so Intl.Segmenter recognizes the boundary. Moved the extra noise property into a fixture variable after TypeScript rejected the inline object. Typecheck, production build and 14 strict targeted tests passed.

Full unflagged suite attempts 1, 2, 4 and 5 passed. Attempt 3 failed phase22Perf, phase23Catalogue and shortcuts. Attempt 6 failed phase19SettingsAndThemes, phase11Delights and phase5Ui. These occurred under high load (worker startup on attempt 6 was 897 ms versus 406 ms on attempt 4). No flags, threshold changes or source edits between runs.

Attempts 7 and 8 passed. Attempt 9 failed phase23Catalogue and shortcuts (833 ms worker startup). With cooldowns between commands, attempts 10, 11 and 12 passed consecutively using npx vitest run with no flags. Each passed all 170 files with 2136 tests passed and 15 skipped.

## Temporary edits for evidence
None

## Evidence index
None. WP6 is engine-only and requires no screenshots.
