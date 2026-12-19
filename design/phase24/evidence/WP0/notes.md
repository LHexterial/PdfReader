# WP0 · Copy, guards, fixtures and baseline
Added the 130 approved rows to both catalogs and left the two release rows unchanged.
Captured the eight-page layout and hand-counted answers in tests/fixtures/paperLayout.ts.
Source guards and contrast checks cover the planned surfaces. No visible change.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| R14 mixes 45% annotation and 25% ink | Tested 45% annotation and 45% ink over the desk for the new tick edge only | Owner amendment for contrast. Existing margin map unchanged |
| No hex outside comments | Exempted four exact pre-phase lines in three files, once per line in its original file | The initial guard failed on existing document theme colors, a white comparison and two PDF canvas whites |
| Appendix A examples | Used the final bilingual tables including the single room switch, margin preference labels, no-room message and skim chip | Brief R1, R8, R15, R35 and §4.8 |

## Approvals
| Asked | Answered by | Answer |
| --- | --- | --- |
| R14 edge contrast | Owner via lead | Use 45% annotation and 45% ink, composited on desk for new ticks only |
| Existing hex at 95241f2 | Owner via lead | Allow the original App.tsx themeColors, pageFigures.ts white check and two peekRender.ts whites once each. Changed or repeated hex fails |

## Open questions
None

## Contracts
Consumed PageTextLayout, IndexPage, buildReferenceIndex and the two message catalogs. No signature changes.
Exports paperLayout, indexPages (column reading order), outline, expectedFigures, citationsPerReference, expectedAbstract and page3Skim.
The extractor joins headings to the first paragraphs and interleaves columns. On page 3 paragraphs 8 and 7 match isCaptionParagraph despite being body copy. The fixture preserves these behaviors.

## Sizes
Baseline 95241f2 matches §4.3 exactly. Entry JS 223,729 → 223,729 B. First-load JS 755,183 → 755,183 B. Entry CSS 132,025 → 132,025 B. No new chunks. CORE_ASSETS unchanged in scope, yes.
Excluded locale chunks in build output (raw / gzip, kB) grew from 57.02 / 17.08 to 62.44 / 18.65 for en and 56.93 / 19.48 to 62.30 / 21.14 for message.

Baseline dist/index.html preloads in order, under assets/

```
rolldown-runtime-XKyaHtl9.js
react-C1iE8mnY.js
createLucideIcon-BsSqXnx7.js
folder-open-CyksKrdX.js
motion-gVDMWO10.js
annotationStyles-BbklTKpI.js
segmenter-BYaQVBdN.js
cleanPdfText-hax5o2HU.js
normalizeVocabWord-CGRwoEOL.js
contextsRead-DG18sn8n.js
tombstones-BjaK1aEj.js
glossExposure-hDNQuZCm.js
zoom-JFhChFNY.js
pageFigures-DI_hi2P-.js
preload-helper-DclECHGd.js
db-D3kbyRNk.js
paragraphCache-waTUOu1V.js
pageRenderCache-D75lHgfc.js
search-D7GSUEmt.js
useReaderStore-QwVDqG-F.js
en-C0ELggT2.js
message-CiHnrqUj.js
download-hYBCRjYh.js
externalState-QuHxCKC4.js
useHistoryStore-COnKzs0m.js
id-Ba_bzfhC.js
wordMarkSources-BY8P-jj_.js
haptics-Bi2m4du3.js
useVocabStore-COmsJ4VW.js
check-Dw5uDCJO.js
arrow-right-C2r8tENr.js
providerHttp-BmJXdQOX.js
settings-DjBC3f6q.js
lemmatizer-jH6zPo0b.js
autoScrollState-DqQzX0QD.js
onceHints-aLCsLhcW.js
middleEllipsis-CD63BCIQ.js
```

## Performance
Timed only buildReferenceIndex in a temporary Vitest test. Mapped longPaper() once to 300 pages numbered from 1 with one line per paragraph using its text, rect.y as top and fontSize 0.012. Five sequential calls without warm-up measured with performance.now() in ms.

```
1.068485  0.590305  0.482046  0.394066  0.375456
median 0.482046 ms
105% 0.5061483 ms
```

## Layout shift
None. No new interactions.

## Tests
- tests/phase24Assets.test.ts checks every non-release table row and locale key parity with Chinese endings.
- tests/phase24Guards.test.ts runs guards per source path and checks the Android diff against 95241f2. WP12 removes the missing-file skips.
- No older tests edited. The focused run including phase5I18n passed 46 tests with 34 planned paths skipped.
- npx tsc --noEmit and npm run build passed. Phase 16 and 17 contrast checks passed. Phase 19 spacing reported 37 optical values, zero unmarked.
- Three consecutive full runs green, yes. Unflagged npx vitest run passed runs 1 and 2. Run 3 failed only phase19SettingsAndThemes.test.tsx:136 (zh-CN dependent controls expected 点缀动效 while the dialog still showed English). No edits. Runs 4, 5 and 6 passed in 24.25, 13.77 and 13.89 seconds. Each passed 163 files and 2,074 tests with 34 planned skips.
- Electron 43 opened the generated PDF through loadPdf on the running Vite app. Compared all 91 paragraph and 335 visual line texts and rectangles from loadPageLayout against the imported fixture with normalized coordinate tolerance 1e-8. All matched. Independently checked the hand counts against visual lines excluding bibliography entries. Found 30 [3] and 28 each of [1, 2], [5–7], [4] and [8].

python3 design/phase24/tools/contrast.py

```
paper normal muted   6.42 / 4.5 OK
paper normal quiet   4.60 / 4.5 OK
paper normal ink    15.29 / 4.5 OK
paper normal amber   3.81 / 3.0 OK
paper normal mint    4.32 / 3.0 OK
paper normal sky     4.65 / 3.0 OK
paper normal rose    4.97 / 3.0 OK
paper normal violet  5.08 / 3.0 OK
paper high   muted   9.21 / 4.5 OK
paper high   quiet   9.21 / 4.5 OK
paper high   ink    15.29 / 4.5 OK
paper high   amber   3.81 / 3.0 OK
paper high   mint    4.32 / 3.0 OK
paper high   sky     4.65 / 3.0 OK
paper high   rose    4.97 / 3.0 OK
paper high   violet  5.08 / 3.0 OK
sepia normal muted   5.99 / 4.5 OK
sepia normal quiet   4.82 / 4.5 OK
sepia normal ink    11.74 / 4.5 OK
sepia normal amber   3.17 / 3.0 OK
sepia normal mint    3.62 / 3.0 OK
sepia normal sky     3.89 / 3.0 OK
sepia normal rose    4.12 / 3.0 OK
sepia normal violet  4.23 / 3.0 OK
sepia high   muted   8.83 / 4.5 OK
sepia high   quiet   8.83 / 4.5 OK
sepia high   ink    11.74 / 4.5 OK
sepia high   amber   3.17 / 3.0 OK
sepia high   mint    3.62 / 3.0 OK
sepia high   sky     3.89 / 3.0 OK
sepia high   rose    4.12 / 3.0 OK
sepia high   violet  4.23 / 3.0 OK
dark  normal muted   7.72 / 4.5 OK
dark  normal quiet   5.39 / 4.5 OK
dark  normal ink    13.74 / 4.5 OK
dark  normal amber   9.31 / 3.0 OK
dark  normal mint    8.46 / 3.0 OK
dark  normal sky     8.01 / 3.0 OK
dark  normal rose    7.58 / 3.0 OK
dark  normal violet  7.50 / 3.0 OK
dark  high   muted  10.96 / 4.5 OK
dark  high   quiet  10.96 / 4.5 OK
dark  high   ink    13.74 / 4.5 OK
dark  high   amber   9.31 / 3.0 OK
dark  high   mint    8.46 / 3.0 OK
dark  high   sky     8.01 / 3.0 OK
dark  high   rose    7.58 / 3.0 OK
dark  high   violet  7.50 / 3.0 OK
```

## Temporary edits for evidence
Removed the timing test body and local Electron console harness, generated PDF, dumps and build logs. No app edits or temporary files committed.

## Evidence index
None. WP0 requires no screenshots.
