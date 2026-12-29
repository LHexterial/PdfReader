# Phase 36 WP7 · Review against the overview's completion list

| Every phase is done when | Result |
| --- | --- |
| Its own acceptance passes, with the full suite, type check and build | Passed, see *Acceptance* and *Checks* |
| Phase 31's tests pass unchanged | Passed. `git diff 1902e0ec -- 'tests/phase31*'` is empty |
| Seen in three themes, two languages, three widths, reduced motion, 200% zoom, by keyboard alone | Passed, 144 cases in Electron 43 |
| With no AI service, nothing new shows except content already kept | Passed in both languages |
| Backup, restore and sync from the previous version still work | Passed with content written by Phase 35's own code |

## Acceptance

- Each solid line of the map opened its passage's page from elsewhere in the paper, and the dashed one opened nothing. A synthetic reply drew the map. No real model did.
- Removing a source from a link makes it dashed, an unknown value stays *Not reported*, and the guess is not in the next request. These are covered by the WP1, WP2 and WP5 tests, which pass.

## Fixed

- **Narrow plates were cut off.** At about 100 px, reached by a phone at 200% zoom or a squeezed sheet, *Show the answer*, the slider, *Cite selection* and the tools ran past the edge. They now wrap, and the slider takes its own row.
- **Guess points left their line.** Under 240 px the drawing shrank inside a box of its full height, so the points stood about 10 px off, with blank bands around the drawing. The height now follows the width.
- **Page references touched the text before them** in table cells, timelines and link details.
- **The model's instructions** missed a comma between two plate types, and had no whole example of a concept map, timeline or comparison, which the overview asks for. Each now has one. The approved text is [system-after.txt](system-after.txt).

## Budgets

| Measure | Result | Limit |
| --- | ---: | ---: |
| Finding linked words, per streamed frame, 20,246 characters, p95 of 600 in Node | 0.30 ms | 4 ms for all work |
| Slider, five curves, p95 of 60 | 1.0 ms | 4 ms |
| PDF pages redrawn while a sheet streams or a slider moves | 0 | 0 |
| Layout shifts outside the sheet while it streams | 0 | 0 |
| Phase 36 JS, sum of Vite's rounded gzip sizes | 11.57 kB | 12 kB |

The two zeros count from two seconds after the watch began. The sheet's own opening, at 0.3 to 0.6 s, narrows the reader once and redraws its pages. All main-thread work per frame was not measured, only the part this phase adds.

## Checks

- `electron43 design/phase36/tools/review.cjs <folder>` on the production build: chat and sheet, each with `ZH=1` too, 36 cases and about 30 s a run. Each case checks that nothing overlaps or runs past the plate, text and line contrast, no sideways page scroll, and points on their line. `NO_AI=1` and `PERF=1 SHEET=1` are the other two modes.
- Tab alone reached every control at 1440 px, and at 390 px with 200% zoom.
- [Three tests](../../../../tests/phase36Review.test.tsx) restore and sync [a page](1902e0ec.json) that Phase 35 kept as source text because it couldn't draw it. It now draws, offline, and the record stays as it was.
- The full suite passed 4,400 tests in 314 files, with two skipped. Type checking, the production build, the startup size guard and the reference checks passed.

## Known limits

- At about 100 px the last guess point is trimmed by a few pixels at the plate's edge. It still works.
- The legend shows under every map with links, not only under those with both kinds. The plan asks for the second. Kept, because one kind alone also needs its meaning.
- At 390 px and 200% zoom the app's top bar and bottom bar crowd. They are older surfaces, outside this phase.

## Open, and needs a person

- A live screen reader, a finger on a real device, and a real model's maps and linked words.
- The owner's wording for the three strings of WP5.

[Narrow sheet](narrow-sheet-guess.png) · [Timeline, sepia](timeline-sepia.png) · [Links at 390 px and 200%](links-390-200.png) · [Kept page without a service](kept-without-ai.png)
