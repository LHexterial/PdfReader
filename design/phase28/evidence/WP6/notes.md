# WP6 · Margin map: scrub, ticks and notches

Built from 54c6c20 plus the review fixes in de75603. Pressing the margin map and dragging previews where the reader would land, and letting go lands there with Back available. Search ticks settle in and leave, one current mark glides between matches, and placeholders show as notches.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Files listed for WP6 | Also `peekRender.ts` (optional rotation, priority and pixel limit; high-quality downscaling), `marginMarks.ts` (a `placeholder` kind, `key`, `text`), one branch in `PdfViewer.tsx`'s `jumpToMark`, `source` on the placeholder pane adapter, and a re-export in `commands/placeholders.ts` | The scrub renderer is the peek renderer with other limits, so nothing is written twice. A spot on the rail needs `anchorY` to land on the reading line. `page_preview` needs the open PDF. The re-export avoids a shared chunk whose name would sit in the entry script. |
| Card centred on the pointer | Centred on the picture, folio and section title. Marks extend below | The picture would jump every time a mark came or went. |
| The viewport block follows the pointer | The pointer sits at the block's 38% line, and the block waits at the released spot until the jump lands | That line is where the jump puts the spot, so the block doesn't move on landing (409.1 → 409.2 px). |
| Reuse a Pages thumbnail when one exists | Page bitmaps from `pageRenderCache` only | Work order item 3 asks only for those. Thumbnails are private to their component and cover pages the cache usually has. |
| `box-shadow` rings in the kit | `outline` | `phase17Depth` allows only semantic shadow tokens. Same look. |
| Section title 2 px below the folio | 4 px | The off-grid count stays at 39. |
| Reduced motion keeps a `--dur-1` fade | The card's two reduced rules are `!important` | The app-wide rule in `ambience.css` and `app.css` stops every animation with `!important`. It also suppresses the fades WP2 and WP5 specify. |
| R14: new only if the key wasn't in the previous render | Also not new when the same results come back | Focusing the other split pane empties and refills `matches`, which would replay the animation on every focus change. |
| `scrub.hint` | Tooltip of the viewport block | The strings file names no place for it, and the block is what one drags. |

## Fixed on the way

Hovering a mark scaled it about the top of the rail, so its `translateY` grew too and the mark left the pointer (Phase 13). Marks now scale in place through `--y`.

## Approvals

None requested. No new strings, tokens or dependencies.

## Open questions

- `scrub.loading` has no user: the card is `aria-hidden` and shows lines of type. WP13 can drop it.
- 85 B of first-load budget remain for WP7 to WP12. Each new lazy chunk costs about 40 to 60 B, because the entry script lists its name.
- `MarginMap` takes `passStop` (an annotation id). WP9 passes it; until then second pass dims the rail without a current stop.
- The card reads `get_color_meanings` through `runCommand` and shows meanings if the answer is a `ColorMeanings` record. WP8 should check the row once the command exists.
- All matches on a page share one tick at the page's centre, as before, so the current mark glides only between pages.

## Contracts

`ScrubPreview`, `SCRUB_RENDER_PRIORITY`, `ColorMeanings`, `Placeholder` and the command types, unchanged. `createScrubPreview` adds `cancel()`, which stops the render in flight and keeps the cache. `page_preview` takes `{ page, band? }`; the caller closes the bitmap.

## Sizes

First-load JS 758,499 → 758,699 B (guard 758,784). Entry CSS 130,566 → 130,566 B. No WP6 chunk is preloaded or in `CORE_ASSETS`.

| Asset | Before raw | After raw | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| PdfViewer JS | 137289 | 143609 | 47198 | 49257 |
| PdfViewer CSS | 7456 | 9289 | 2023 | 2375 |
| ScrubCard JS | — | 4348 | — | 1980 |
| ScrubCard CSS | — | 4092 | — | 1417 |
| scrubPreview JS | — | 1060 | — | 600 |
| peekRender JS | 4091 | 4188 | 1743 | 1809 |
| preview command | 83 | 483 | 98 | 346 |

## Performance

`scrub-trace.png`: production build, Electron 43, a generated 300-page PDF, down the rail and back in 5 s with real mouse input. 302 frames at 60 fps, median 16.7 ms, longest 16.8 ms, no long tasks. 256 different pages appeared on the card, nothing changed inside a page slot, and the preview drew once the pointer rested. The trace predates the last CSS and cache-key edits, which don't touch the drag path. While the pointer keeps moving quickly the band mostly shows lines of type, because each new page cancels the render before it.

## Layout shift

| Interaction | Entries | CLS |
| --- | ---: | ---: |
| Scrub through the document | 0 | 0 |
| Cancel | 1 | 0.00006 |
| Release and jump | 1 | 0.00025 |
| Back | 0 | 0 |

The two entries name no element, so the cause isn't confirmed. An outline jump over a similar distance records none.

## Tests

- `phase28Scrub.test.tsx`: 4 px and 48 px thresholds, landing, the held block, Esc, sideways and lost-pointer cancels, touch, Shift + click, nearby marks, clamping, a pointer that moves on while the card loads, the single slot within and across panes, priority, the 16-page and 8 MB limits, reuse, rotation, closing, a broken page, and `page_preview`.
- `phase28SearchTicks.test.tsx`: new keys, zoom and resize, returning results, leaving ticks, the stagger cap, reduced motion, the glide, notches, and second-pass dimming with its stop.
- `phase28Commands.test.tsx`: `page_preview` leaves the list of stubs.
- Type-check, build, `contrast.py` and the spacing audit passed.

## Test runs

| Run | Result | Cause | Recheck |
| --- | --- | --- | --- |
| Initial full | 2,958 passed, 3 failed, 14 skipped | A raw pixel radius, three off-grid values, a changed peek cache key | Tokens and grid values used, key restored |
| Final 1 | 210 files, 2,961 passed, 14 skipped, 15.75 s | — | — |
| Final 2 | 210 files, 2,961 passed, 14 skipped, 15.92 s | — | — |
| Final 3 | 210 files, 2,961 passed, 14 skipped, 16.02 s | — | — |

## Temporary edits for evidence

A separate offscreen Electron 43 profile with focus emulation and real mouse and key events. Locale, theme and motion preferences, four highlights and three placeholders were written in that profile. The skeleton capture replaces `createImageBitmap` with a promise that never settles, and the settle capture runs animations at a quarter speed. No harness, profile or PDF was committed.

## Evidence index

- `scrub--paper--en.png`, `scrub--sepia--en.png`, `scrub--dark--en.png`, `scrub--paper--zh.png`: mid-drag on page 7 with two highlights and a placeholder.
- `scrub-skeleton--paper--en.png`: lines of type before the bitmap.
- `scrub--reduced.png`: the card under reduced motion.
- `ticks-settle--paper--en.png`: 14 ticks mid-settle, top to bottom.
- `tick-current--dark--en.png`: match 7 of 56, 3 px with its clay outline.
- `notches--paper--en.png`: three placeholders on the rail.
- `scrub-trace.png`: frame intervals of the 300-page scrub.
- `scrub--board-vs-app.png`: board at left, app at right, both 1×.
