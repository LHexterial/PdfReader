# WP12: a note and its passage

2026-12-24, on `phase30-continuity` after `b06bc66` and WP7a–WP11.

- **One store** (`noteLink.ts`) holds the note being pointed at. Lighting waits 80 ms; going dark doesn't wait. A place can only put out what
  it lit itself.
- **From Notes** (`CardLink.tsx`; pointer or keyboard focus): the passage gets a little more of its own ink. Highlights +0.08 opacity,
  underlines and strikethroughs twice as thick, areas .16 → .24, and a sticky note's marker its hover fill. Out of view: a clay tick,
  14 × 3 px, at the note's own height on the margin map.
- **From the page:** the passage and its card light. It shares the comment preview's test, once a frame, with no listener unless the page has
  comments or something beside it shows notes.
- **Margin notes and ticks** read and write the same store, so they light with Notes too.

## Different from the plan

- **The card's look.** The plan gave it the focused card's shadow without its ring, but that's every card's shadow, so nothing would have
  shown. It gets the next shadow up and a 9% wash of its own colour.
- **Pointing at a passage also brightens the passage,** as it already did beside margin notes. The pair then reads as a pair.
- **From the page to a margin note** now waits the 80 ms too; it used to be instant. A sticky note's marker counts as its passage.

## Seen in a real layout

`tools/link-check.cjs` with the paper from `tools/make-link-paper.mjs`, software drawing; Chromium (Electron 43) and Firefox 162.

| Case | Chromium | Firefox |
| --- | --- | --- |
| Card → passage, all five kinds | lit in 84–95 ms, dark at once | 93–95 ms, dark at once |
| Passage → its own card | 87–95 ms | 87–96 ms |
| Page and list scroll positions | unchanged | unchanged |
| Crossing 24 cards, or 24 marks, 30 ms each | nothing lights | nothing lights |
| Passage 35 pages away | tick on its mark's height, 0 px off | same |
| Button held, touch, text selected, second pass, Notes closed | dark | dark |
| Margin ticks (1,280 px) and margin notes (1,900 px) | light both ways (ticks) | light both ways |
| 24 lit in turn, 406 notes | no long task, longest frame 23 ms | not run |
| Reduced motion | not run | same lighting, no fade |

- With the browser's own pointer in Chromium: the passage and card light, and the comment preview still follows after its usual wait.
- At 1,900 px "Notes closed" isn't dark, rightly: the margin notes show the note there.

## Tests and size

- New: eight tests in `phase30NoteLink.test.tsx`. One in `phase24MarginNotes.test.tsx` now uses real marks instead of a stand-in. Whole suite:
  254 files, 3,611 passed, 2 skipped.
- Startup 765,980 B (limit 766,208 B): no change to speak of from WP11 (765,988 B).

**Not checked:** a graphics card in a window, a real touch screen, a screen reader, forced colours, night and dim paper by eye, split windows.
