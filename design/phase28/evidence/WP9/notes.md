# WP9 · Second pass

Built from phase28-craft at 7388db5 (WP0 to WP8 and WP10 to WP12). Shift + H dims the page except the reader's own marks. Space walks them in reading order across columns and pages. Esc goes back to reading there.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| `SkimLayer` takes `holesFor(page)` | The shade is `skim/PageShade.tsx`, which takes `holes`. Skim and second pass each draw it | Skim loads its plan per page, second pass has one plan for the document. The shade, its fade and its mask are the same code. |
| `usePassKeys.ts` holds the keys | It also plans the pass, once per pane. Pages read the plan from `passSession.ts` | One subscriber to the annotations, instead of one per page. |
| `PassStop` order from `columnsOf(page)` as `{left, right}` | `top` and `bottom` are optional extras | A mark in a full-width title or footer keeps its place. |
| Ring: `box-shadow`, `transition: transform` | An SVG outline around all of the mark's lines. It glides with a Web Animation | One ring per line would cut through paragraphs. From page to page it is another element, so it appears there. |
| Not specified: Space with no mark left below | After scrolling past the last mark, it starts from the first. On the last mark itself it stays | A finished paper is where a second pass begins. |
| Not specified: filtering out the current mark | The pass finds its place again: the first mark in view, or the ones around the reading line | The old number points at another mark in the shorter list. |
| Empty toast's text | `aids.preview.secondPass`, with the drawing | `pass.emptyTitle` in ASSETS.md has no string. |
| Files listed in the order | Also `App.tsx`, `PdfViewer.tsx`, `useColumnView.ts`, `passView.ts`, `onceHints.ts`, `ToastHost.tsx`, `useHistoryStore.tsx`, `catalogue.ts` | The chip's slot, leaving with the pane, the lamp and ruler, page keys, the once-only hint, and a toast with a drawing. |
| Plan W4: a Notes button | Added to the search row in Notes, shown once there are marks | The plan lists it, the order does not. |
| Lazy code of 4 kB gzip | 6.2 kB gzip | See Sizes. |

## Fixed on the way (all in this package's own code)

- Started from a button or the palette, the button kept the focus, so Space pressed it again and ended the pass.
- A commented highlight's marker is hidden while notes stand in the margin. Its opening in the shade showed as a bright, empty circle.
- A sticky note's invisible anchor was lit beside its marker.

## Approvals

The first-load guard rises by 2,048 B (see Sizes).

## Open questions

- There is no way to step on a touch screen without a keyboard. The marks are lit and can be scrolled to, and a tap on one goes back to reading. Skim has the same limit.
- With the pointer resting on a button that shows its tooltip, the first Esc closes the tooltip and the second leaves the pass. That is WP2's rule.

## Contracts

- `startPass` and `endPass` are unchanged. `Pass` has an optional `stop`; `passView` adds `setPassStop`, `usePassStop`, `showPassEmpty` and `usePassEmpty`.
- `ToastMessage` has an optional `art`, a drawing in place of the check.
- `notImplemented` is gone from the registry: no stub is left.

## Sizes

- First-load JS 764,504 B (+1,649 B, 0.2%). App ends the pass with skim and shows its chip, so the small pass store moved to the startup, and six lazy files add their names. The guard goes from 762,880 to 764,928 B, which leaves 424 B. WP13 tightens it.
- Entry CSS 130,576 B, unchanged. Spacing audit 40, its limit.
- Lazy, gzip: `PassLayer` with the controller 3.7 kB, `PassChip` 1.6 kB, `passPlan` 0.7 kB, `passSession` 0.2 kB. Together 6.2 kB, over the order's 4 kB. The controller is most of it (columns, filters, deletions, reading line, focus). It loads with the first pass, never at startup.

## Performance

Development build, offscreen at 60 Hz, 16-page paper with 7 marks.

| What | Measured | Budget |
| --- | ---: | ---: |
| Plan, 200 marks on one page | 0.2 ms | 4 ms per page |
| Plan, 3,000 marks on 300 pages | 0.7 ms | |
| Columns of one page, first read | 1.0 to 5.4 ms, median about 1.5 ms (10 pages) | |
| Canvas draws in pages on start, on a step within a page, on leaving | 0, 0, 0 | 0 |
| The same counter on a zoom (control) | 14 | |
| Frames over four steps | median 16.7 ms, worst 16.8 ms (217 frames) | |

Columns are read in the background, only for pages with two or more marks, and only near the current mark. Two of the ten reads took 4.7 and 5.4 ms, above the 4 ms of the plan's budget if they are counted in. Masks exist only for pages in the render window. The production build was not measured.

## Tests

- New: `tests/phase28PassPlan.test.ts` (9) and `tests/phase28SecondPass.test.tsx` (20).
- Skim's tests pass unedited.
- Edited: `phase28Commands` (the tests that Second pass is still a stub are gone, as the order says) and `phase6Pwa` (the guard).

## Test runs

Three full runs on the final code, 20 s apart, with nothing else running: 219 files and 3,115 tests passed each time, none skipped (18.8, 18.2 and 16.7 s). `tsc` and the build are clean.

## Checked live (Chromium 1440 × 900)

Both columns and pages in order, and back · start from Shift + H, the Notes button, the palette and Reading aids · Enter, Esc, a click on a mark and beside one · filter with one and two colours · deleting the current mark, then Undo · the empty case · a page wider than the pane · split panes: only the active one dims, and a click in the other ends the pass · the lamp goes and comes back, with the stored preferences identical · light, sepia, dark, Chinese · reduced motion: no running animation · a 390 px window.

## Not checked

- Firefox, Safari and touch screens. They are on WP13's list.
- Rotated pages and three-column papers live. The plan's test covers three columns.

## Evidence

Shots are 1440 × 900 at 1× unless cropped. `pass-comment` and `pass-map` are crops of one window. The board and the app are at different zooms in `pass--board-vs-app`. In `pass-filter--paper--zh` the meanings are the reader's own English names.

- `pass--{paper,sepia,dark}--en.png`, `pass--reduced.png`
- `pass-filter--paper--zh.png`, `pass-comment--paper--en.png`, `pass-map--paper--en.png`, `pass-empty--paper--en.png`
- `pass--board-vs-app.png`
