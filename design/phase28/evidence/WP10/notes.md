# WP10 · Ink removal, recolour, comment preview

Built from phase28-craft at 480dc11 (WP0 to WP8). A deleted mark lifts off the way it went on, a new colour cross-fades with the old one, and resting on a commented highlight previews the comment.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Keyframe animations (spec I1 to I5) | CSS transitions on an element the mark keeps while it is drawn, leaves, returns or fades. Only the group fade is a keyframe animation | A keyframe animation restarts from its first frame when interrupted. The spec asks an interrupted motion to go on from what is on screen. |
| Drawing new ink stays as it is (I6) | `ink.css` overrides the Phase 11 keyframes with transitions: same strokes, timing and stagger | Chromium does not start a transition from a running keyframe animation. A mark deleted within 600 ms of being made vanished in one frame. |
| Underline and strikethrough: `scaleX` | The same clip as the highlight | On a solid line it looks the same, and an interrupted line needs no change of origin. |
| Lift: opacity falls to .4 along with the wipe | It falls first (`--ease-enter`), while the wipe gathers speed | `--ease-exit` moves about 2% in the first 70 ms, so a delete seemed to do nothing. |
| Stagger of `--stagger` (40 ms), at most six | A quarter of it, 10 ms | Six lines at 40 ms end at 480 ms. The ghost lives 320 ms. |
| Recolour: old colour in `::after` over the new one | One element per colour, the old one fading out while the new one fades in | Old over new shows both inks at full strength at the start, and a second change halfway made the colour jump. |
| `data-prev-color` | `data-previous` on the old colour's element, `data-recoloured` on the new one | Follows from the row above. |
| The dot's ring *moves* | It closes on the old dot and opens on the new one, over `--dur-2` | The pressed fill and the bar under it do not slide either. |
| Past 200 rects: one group fade | For marks that leave together. Single deletes in quick succession past 200 rects go at once | Those have no group to fade with. |
| Comment's first two lines | Two lines as wrapped in the tip. *N more lines* counts the wrapped lines still hidden and shows from two up | Counting the comment's own lines gave "2 more" with three hidden. The string has no singular. |
| Files: the layer, `ink.css`, two tests | Also `useCommentPreview.ts`, `annotationGhosts.ts`, `useAnnotationStore.tsx`, `TooltipView.tsx`, `tooltip.css`, `phase28Contracts.ts`, `MarginNotesLayer.tsx` | See Contracts and Fixed on the way. |

## Fixed on the way

- A mark restored by a quick Undo kept its ghost, so it was drawn twice.
- Undo of a delete did not ink the mark back in.
- Ghosts arrived just after the mark had gone. They now come in the same render, so its element survives.
- Importing PDF annotations, and undoing the import, did not go through the ghost rules.
- Under reduced motion or with *Small touches* off, ghosts stood still for 320 ms. None are kept now.
- `MarginNotesLayer` found a note's marks by counting elements. Ghosts would have shifted the count, so it reads the mark's id. One fixture in `phase24MarginNotes.test.tsx` gained that id; no assertion changed.
- On turned pages new ink was drawn across the line instead of along it.
- The area frame's dashes were measured before the drawing was stretched, so on larger areas part of the frame was missing until the border took over. It is now drawn at its real size, on the border.

`phase3Interaction.test.tsx`: two tests expected a recoloured mark to be the same element and a deleted one to be gone at once. They now look for the live mark (`data-annotation-id`) and check the same outcomes.

## Approvals

None needed. First-load JS stays under the guard.

## Open questions

None.

## Contracts

- `TipSpec` gains an optional `previewMore(hiddenLines)`. Everything else is unchanged.
- `trackGhosts` keeps its signature. `recolouredAnnotations` can hold several entries for one mark, one per colour still fading.
- `groupedBatches(leaving, page)` says which deletes fade as a group.

## Sizes

First-load JS 761,943 → 762,102 B (guard 762,880, 778 left). Entry CSS 130,582 B, unchanged. The spacing audit counts 40 off-grid values, which is its limit: a later package that needs one has to remove one.

## Performance

Development build, offscreen at 60 Hz, a page with 150 extra highlights, 500 ms per step or longer. "Off" is *Small touches* off, so the same work without motion.

| Step | Worst frame, on | Worst frame, off | Frames over 20 ms, on / off |
| --- | ---: | ---: | ---: |
| Idle | 16.9 ms | 17.1 ms | 0 / 0 |
| Delete one | 16.9 ms | 16.9 ms | 0 / 0 |
| Recolour one | 17.6 ms | 17.0 ms | 0 / 0 |
| Ten recolours, 40 ms apart | 26.7 ms | 29.6 ms | 5 / 6 |
| Delete 100 at once | 18.6 ms | 24.3 ms | 0 / 1 |
| Delete 20 in a row | 25.1 ms | 28.9 ms | 3 / 4 |

One run each, before the last fix to the area frame, which these steps do not use. Canvas draw calls during every step: 0. Ghosts left in the page afterwards: 0. The production build was not measured.

The preview adds no pointer listener on a page without comments, and does one hit test per frame on the others.

## Interruptions, sampled every frame (Chromium)

- Delete, Undo about 0.2 s later: the wipe stood at 69% and 0.40 opacity, and went back from there to the full mark.
- Amber → sky at 0 ms, rose at 90 ms, amber at 180 ms: each colour's opacity turned round where it was, with no jump.

- Highlight deleted 60 ms and 450 ms after it was made, underline and sticky note at 60 ms, area at 100 ms: each goes on from what is on screen.
- *Small touches* off: new, recoloured and deleted marks change in one frame. Reduced motion: the same, checked for new highlights, recolours and deletes.

## Layout shift

Not measured. Marks, ghosts and the tooltip are all positioned absolutely.

## Tests

`phase28Ink.test.tsx` (10) and `phase28CommentPreview.test.tsx` (4).

## Test runs

Final code, 20 s of cooling between runs: 215 files, 3,034 passed, 7 skipped, three times (15.8, 16.0 and 15.9 s).

An earlier set of three failed twice per run in `phase3Interaction.test.tsx`, on the two expectations described under Fixed on the way.

## Not checked

Firefox, Safari and touch. They are item 9 of WP13's build list, with WP8's.

## Temporary edits for evidence

None in the source. The capture script paused the animations and held the ghost timer for the two mid-motion pictures.

## Evidence index

| File | Shows |
| --- | --- |
| `ink-lift--paper--en.png` | Highlight, underline, strikethrough and area at 170 ms of 240, sticky marker already gone |
| `recolour--sepia--en.png` | Highlight amber → sky, area sky → rose, underline rose → mint, at 45 ms |
| `ink--reduced.png` | Reduced motion: the first frame after deleting the highlight and recolouring the area |
| `comment-preview--{paper,dark}--en.png`, `comment-preview--paper--zh.png` | The comment preview |
