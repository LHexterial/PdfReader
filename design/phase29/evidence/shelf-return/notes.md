# Closing into the Library, and a shelf that settles each time

Branch `phase29/shelf-return`, from `main` at `5788a59` (v0.17.0), 2026-12-23. Asked for by the reader after the release.

## What changed

- **Closing the last document** leads back to the Library when the document was opened there: same view, tab, search, filters and place,
  with the page landing in its book or card (plan W7.3). Opened from the desk, it leads to the desk as before. The latest opening counts.
  `noteOpened` and `returnToLibrary` in `libraryView.ts`; `App.tsx` asks for the Library before it prepares the motion.
- **Unchanged:** with other tabs open, closing shows the next tab. *Back to reading desk* leads to the desk. After a restart of the app
  nothing is remembered, so the last document closes to the desk.
- **The shelf settles each time it opens** (motion H3, amended): 160ms per book, 8ms apart, done within 320ms. The first visit keeps its
  slower settle. The first press on the shelf ends it, so a book can be opened during it. Off with reduced motion and without delights.
- **A fault fixed on the way:** returning to List or Grid could put the paper 5–6px off, because the cards were measured while they grew
  in. This was in v0.17.0 already, on every way back.

## Checked

Production build, Chromium, real pointer input, twelve papers; Firefox and WebKit on the dev server with four papers.

| Opened from | Closing the last document | Card before → after | Page morph |
| --- | --- | --- | --- |
| Shelf | Shelf, same scroll, book focused | 416 → 416px | yes |
| Grid | Grid, same scroll, card focused | 358 → 358px | yes |
| List | List, same scroll, card focused | 518 → 518px | yes |
| Shelf, reduced motion | Shelf, same scroll | 416 → 416px | none, as asked |
| Shelf, then desk and back through the tab | Shelf, same scroll | 416 → 416px | yes |
| Desk (recent documents) | Desk | — | yes |

- No layout shift on opening, closing or settling.
- The repeated settle took 231ms with twelve books, from List and from the desk. It did not run while a page was landing.
- A book clicked during the settle opened at once, with its morph.
- Firefox 162 and WebKitGTK 2.54 return to the same book on the shelf, focused, and settle the shelf each time. Firefox ran the morph;
  the WebKit test window has no view transitions, so it switched at once.

Not checked: Safari itself, a real touchscreen, a screen reader.

## Sizes

First-load JavaScript 765,789 B (+112 B over v0.17.0). The guard in `phase6Pwa.test.ts` went up one 256 B step to 765,952 B.

## Tests

New: `phase29CloseToLibrary.test.tsx` (through the whole app), plus cases in `phase29Shelf` and `phase29LibraryReturn`. Two shelf tests that
could fail on a busy computer, in v0.17.0 too, now wait for what they check (48 of 48 runs under load).
