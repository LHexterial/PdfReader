# WP6 · Review deck, cloze and preview

Mature review cards rotate eligible sentences, accept optional typed answers and suggest grades.
The lazy review sheet also previews document words using local meanings and cached sentences.
Automated checks are recorded below. Browser evidence awaits architect capture.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Import Cloze from the shared icon barrel | Loaded the kit’s identical cloze.svg as raw SVG in ReviewDeck | Importing the barrel raised entry JS by 229 B. The local SVG keeps the icon in the lazy chunk. |
| The kit stylesheet adds gap padding and a three-character minimum and defines a separate full-width field | Removed those width additions and overlaid the field on the hidden word | WP6 requires the exact natural width for both variants. A label extends the typing hit area. |
| The kit uses a literal 1px radius on the 2px verdict rule | Used the existing full-radius token | The 2px rule retains round ends and satisfies the Phase 16 guard. |

## Open questions

None.

## Contracts

- WP1 supplies getReviewDeckOptions, clozeRotationStorage.get/put, entryContexts, vocabulary.clozeTyping and useOnceHint('cloze'). The rotation map retains the last graded context ID per entry. The next eligible ID follows it in circular order. The grade handler spends the hint and writes rotation. With only one ID, arbitrary manual switches cannot encode a full recency history.
- WP2 supplies dynamically imported peekPageText(pdfDoc, instance, page). Preview takes the earliest matching sentence in available models in page order. Uncached pages are skipped. With no match the card has no sentence. The available location is a paragraph rectangle. J passes the first saved rectangle to goToPage with pulse enabled, using openRecent first for another tab. Without a rectangle the existing marker falls back to the page.
- WP3 supplies useVocabActions().save and the saved-context conversion. Preview skips existing saved words on S. Scheduled review retains setReview and focus.
- WP4 supplies markKnown(lemma, 'reader') and dynamically loaded loadTierMeanings().get after customDictionary.lookup and the dynamic coreLexicon map. Preview accepts the caller’s lemma list and never schedules a review.
- The cloze face uses getLemmaCandidates, the existing grade and interval helpers, the kit ribbon and motion tokens. Only the prose spans count wrapped lines for ellipsis. No JavaScript reads the width of the word or gap.
- No frozen contracts changed.

## Sizes

Clean branch at 7af6456f compared with the WP6 build. Entry JS went from 216,023 B to 215,995 B (−28 B). Entry CSS stayed at 128,419 B (+0 B). Gzip sizes below use Node gzipSync.

| Output | Raw B | Gzip B | In CORE_ASSETS |
| --- | ---: | ---: | --- |
| ReviewDeck JS | 25,765 | 8,486 | No |
| ReviewDeck CSS | 10,697 | 2,710 | No |
| onceHints JS | 534 | 323 | Yes |
| wordTiers JS | 337 | 260 | No |
| tierMeanings JS | 211,609 | 90,462 | No |

CORE_ASSETS changed. The bundler split the shared synchronous onceHints helper, already used by First Steps, into a preloaded file. Neither dist/index.html nor dist/sw.js lists ReviewDeck, pageText, coreLexicon, wordTiers or tierMeanings.

## Performance

No new page rendering or extraction. The preview test spies on fetch and uses a page-text fixture with a missing first page and two occurrences. No browser timing claim.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Show answer | Pending architect browser capture |
| C, another sentence | Pending architect browser capture |
| Typed verdict | Pending architect browser capture |
| Preview intro, start, S, K, next, end and return | Pending architect browser capture |

The sheet keeps its 560px width token. The cloze face overlays sentences in one grid track and reserves answer space. Validate the gap at 100% and 200% zoom, keyboard focus, marker landing, hit targets with the Phase 18 audit, and CLS in the browser.

## Tests

- tests/phase22Cloze.test.tsx covers mature cadence and eligibility, the hidden word and blank label, reveal and cross-session rotation with a fixed clock, C and J, both reduced-motion paths, unlinked folios, selected-context persistence, grade override and undo, and eight typed verdict cases with live announcements. It checks that the first-use hint survives reveal and disappears after grading.
- tests/phase22Preview.test.tsx covers local filtering and priority, first cached sentence, S and K, saved context offsets, unchanged FSRS records, no fetch, singular intro, repeat visits, reduced motion and empty state.
- No existing tests changed. The first full run identified a literal radius and control heights. Replacing them with tokens fixed both regressions.
- TypeScript and the production build passed. Contrast passed all 47 pairs. The Phase 19 spacing audit stayed at 38 off-grid values and zero unmarked declarations.
- Three consecutive VITEST_MAX_WORKERS=8 npx vitest run passes. Each completed 129 files with 1,679 passed, 10 skipped and no failures. Durations were 18.16 s, 18.37 s and 18.55 s.

## Temporary edits for evidence

None. No commits made.

## Evidence index

All screenshots pending architect browser capture.

- cloze-front--{paper,sepia,dark}--{en,zh}.png and cloze-front--board-vs-app.png
- cloze-back--paper--en.png, cloze-typed-close--paper--en.png and cloze-back--reduced.png
- preview-intro--paper--en.png and preview-card--{paper,dark}--zh.png
- preview-end--paper--en.png and preview-end--reduced.png
