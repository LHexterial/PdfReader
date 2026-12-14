# WP2 · Page text model and word marks

The lazy page model reuses cleaned layout paragraphs and provides a source for document scans.
GlossLayer renders saved spots, first occurrences, tier suggestions, glossary terms and known ticks.
The automated checks cover the text model, DOM geometry, exposure, motion and canvas draws. Browser evidence awaits architect capture.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Plan W0 uses real paper excerpts | Wrote 200 original paragraphs | WP2 requires original material. |
| Pass a ready text layer from PdfPage | Passed doc, docInstance, windowId and isVisible as props. The hook observes the existing PDF.js completion sentinel under the same page and reads its text spans. | The ready TextLayer instance is private to PageTextLayer. This keeps the canvas, scheduling and text rendering untouched. |
| Four positional arguments for useWordMarks | Grouped page identity and rotation in MarkPage and passed the overlay ref, G state, page entries and description setting separately. | The hook needs the mounted page, saved spots and document ID even before text is ready. Its result is still { marks, termsOn }. |
| Kit glyph file | Used its exact path inline with currentColor and pathLength="1" | The shipped static glyph lacks the unit path length required by m-draw. |
| Browser evidence with the work order | Deferred live measurements and PNGs to the architect | Requested sandbox handoff. |

## Open questions

None.

## Contracts

WP8 and WP9 can dynamically import these exports from `src/core/pdf/pageText.ts` in idle work.

```ts
export function loadPageText(doc: PDFDocumentProxy, docInstance: number, page: number, signal?: AbortSignal): Promise<PageTextModel>;
export function peekPageText(doc: PDFDocumentProxy, docInstance: number, page: number): PageTextModel | undefined;
export function createPageTextSource(doc: PDFDocumentProxy, docInstance: number): PageTextSource;
```

Pages are one-based. A peek never starts work. The proxy, instance and page identify each of 24 LRU entries. Concurrent callers share extraction and can abort independently. The source exposes doc.numPages and load(pageNumber, signal). Paragraph indices, text and rects come from loadPageLayout. Noise is already excluded from prose by extractPageLayout. Sentence and token spans use half-open UTF-16 offsets. The optional registerPageTextClear hook ties both clear operations to the lazy cache.

Consumed WP1 PageTextModel, TextParagraph, TextSpan, TextToken, PageTextSource, VocabEntry, NormalizedRect and vocabulary.describeGlosses. No frozen type changes. The page reads getWordMarkInputs through subscribeWordMarkInputs, including known, tier and document terms. WP8 controls suggestions by publishing or clearing TierSource. MarkTerm.definedAt uses page number, paragraph index and zero-based sentence index. The viewer subscribes to known announcements, uses getTermPeekHandler after PEEK_HOVER_DELAY_MS, and calls emitSavedGlossSeen with sentence-relative offsets and canonical rects. The same observer counts fading exposure only when enabled. The two description keys use the meaning parameter.

## Sizes

| Asset | Wave 1 B | WP2 B | Growth B |
| --- | ---: | ---: | ---: |
| Entry JS | 249,140 | 249,434 | 294 |
| Entry CSS | 126,591 | 128,419 | 1,828 |

| Lazy chunk | Raw B | Gzip B |
| --- | ---: | ---: |
| pageText including sentences and tokens | 2,828 | 1,416 |
| wordGeometry | 2,442 | 1,286 |
| referenceIndex shared with the viewer | 5,747 | 2,687 |

Measured production files with byte counts and Node gzipSync. CORE_ASSETS membership unchanged for WP2 features. Neither dist/index.html nor dist/sw.js lists these chunks. The viewer loads pageText and wordGeometry by dynamic import after readerIdle. The word-mark hook and computation ship with the existing lazy PdfViewer.

## Performance

- The synthetic fixture has 300 layouts, ten paragraphs each. The benchmark times computeWordMarks separately from extraction and indexing. It supplies a 5,000-entry saved map, 5,000 known words, the preselected page spots, a tier source and an acronym. Each page produces a saved, term and suggested mark.
- A development run peaked at 2.446 ms. After separating term matching, saved lookups and known checks to avoid per-token closures, the focused run measured 0.051 ms mean, 0.095 ms p95 and 1.971 ms maximum across 300 pages. The CI test allows a 4 ms p95 margin.
- The fake clock advances 1 ms per read and verifies at most 8 ms per slice, including within a paragraph. The 300-page run used one slice at p95. The activity test holds work across overlapping scroll and zoom. G off produced zero layout loads.
- The PdfPage integration test recorded one initial render and one total after G, tier and term changes, for zero extra draws. Layout loaded once. The geometry tests cap measurement at 30 ranges across updates to a single render.
- Firefox long tasks over 50 ms and latency from ready text to marks against the 500 ms target await the architect's 300-page profile.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Toggle G with saved, suggested and term marks | Pending architect browser capture |

The overlay uses absolute positions. jsdom verifies unchanged canvas draws and saved markup but cannot measure layout shift.

## Tests

Three consecutive final runs of `npx vitest run` passed. Each ran 119 files with 1,609 passed and 24 skipped (12.27 s, 12.35 s and 12.30 s).

The eight original rotation and fading snapshots are byte-identical to commit 69a53d2. SHA-256 remains `931d71fc6d223790bbfc03b606d5feb20c7dd94a51ad6ae0cdcca248c996ce6d`. Only the Step 1 GlossLayer test file was extended. Existing render-count and geometry tests are untouched.

- phase22Sentences.test.ts covers exact whole paragraphs (200/200), abbreviations, initials, decimals, citations, mixed text, Latin filtering, compounds and NFKC offsets.
- phase22PageText.test.ts covers shared extraction, independent cancellation, noise, proxy identity, both clear operations, 24-page eviction, the slice deadline and simultaneous pane activity.
- phase22Geometry.test.tsx covers four rotations, same-line merge, joined words on multiple lines, missing prose, the range cap and search replacing DOM children.
- phase22WordMarks.test.ts covers home spots, other pages and documents, lemma matching, hidden known saves, definition exclusion, repeated term runs, exact acronym case, missing meanings and the 25/60 limits.
- phase22GlossLayer.test.tsx adds G-off, source changes, canvas isolation, descriptions, hover delay, tick completion, undo, reduced motion and continuous dwell with and without fading.
- phase22Perf.test.ts exercises all 300 pages with both 5,000-word inputs.

Two earlier full-suite attempts intermittently rendered English in the Phase 19 zh-CN Settings test. That file passed in isolation. No Settings code or tests were changed.

TypeScript and production build passed. Phase 22 contrast passed 47/47, Phase 16 passed 221/221 and Phase 17 passed 45/45. The spacing audit reported 38 optical values and zero unmarked declarations.

## Temporary edits for evidence

None. Tests use source setters, stubbed ranges and a PDF.js test double. No browser overrides, performance marks or console snippets were installed.

## Evidence index

All entries below are pending architect browser capture.

- `glosses-saved-spot--paper--en.png` shows the original saved spot on page 2.
- `glosses-saved-spot--board-vs-app.png` compares v0.12 and v0.13 crops at 100% and 150%.
- `glosses-first-occurrence--{paper,sepia,dark}--en.png` shows page 3 with G on. Also check pages 1 and 4 and a second cached document.
- `marks-all-kinds--{paper,sepia,dark}--en.png` shows all three mark types on a real paper at 100%.
- `marks-all-kinds--hc.png` shows forced colours.
- `known-sequence--reduced.png` shows the immediate end state after K.
- Live checks still needed include the hit-target audit, CLS, long-task log and mark latency samples.
