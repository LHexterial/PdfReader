# WP12 · Review stack

Built from phase28-craft at e0e0ce1 (WP0 to WP8, WP10 and WP11). The review card lies on a visible pile. Again sinks it back in, the other grades move it to the done side, and Undo brings it back.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Keyframes (motion spec R1 to R4) | Transitions with `@starting-style`. A leaving card stays the same element | A keyframe restarts when interrupted. With transitions a quick Undo or the next grade picks the card up from where it is, as in WP10. |
| Exit easing on opacity and movement | Movement on `--ease-standard`, opacity on `--ease-exit` | Both on `--ease-exit` moved the card 1px in the first 56 ms. |
| Next card starts with the exit | Two staggers (80 ms) later | It had finished rising while the graded card still covered it. |
| Undo always returns from the left | A card graded Again comes back up out of the pile | The plan also says "the reverse of its exit", and Again's exit is into the pile. |
| Not specified: the current card on Undo | It sinks to the first sheet under the returning card | Without it the pile was bare until the returning card had faded in. |
| Sheets and cards scale around their centre | Around their bottom edge | Scaled at the centre, the sheets shrink behind a tall card. At the bottom edge they show 4 and 8 px at any height. |
| Sheets: `--elev-2` | Also a hairline border in `--strong-line` | In dark the sheets have the dialog's own colour and were invisible. |
| `.review-card-sheet` | The existing `.review-card` | It already is the sheet. |
| Reduced motion: opacity only | Cards swap at once; the pile stays | The app-wide rule cancels all transitions, as for WP2 and WP5. |
| Small touches off: next card fades in | The graded card fades out over the next one, which is already there | Fading both shows the pile through them halfway. |
| Interval labels cross-fade | The new label fades in over `--dur-1` | The labels are hidden when the card changes. Only Undo changes them in view. |
| `reviewDeckState.ts` | The helpers are in the new `reviewStack.ts` | `reviewDeckState.ts` loads at startup; they added 169 B there. |

## Fixed on the way

- The *speech unavailable* note stayed on for the following cards. It now belongs to its card.

## Approvals

None needed. First-load JS is unchanged.

## Open questions

- The last card of a session is replaced by the finished page without an exit, as before. Nothing was specified.

## Contracts

- `ClozeCard` takes `titleId`; `input` and `answer` are optional. A leaving card has no ids, so none is doubled.
- `.review-card` no longer animates by itself. The preview deck has its own animation and is unchanged.

## The buttons stay put

The stack keeps the tallest height it has had in the session, until the window changes size. Revealing never moves the card: measured on five cards, front and back.

One case is left. A card taller than any before it (over 248 px, so a long sentence) makes the dialog grow once, when it arrives. In the test the buttons moved 19 px, and the layout shift was 0.011. Every other step was 0. Avoiding it would take measuring all cards at the start, and every card would then be as tall as the longest.

## Sizes

First-load JS 762,855 B, unchanged (guard 762,880). Entry CSS unchanged. Spacing audit 40, its limit. `ReviewDeck` about 25.0 kB (8.1 kB gzip) and 13.1 kB of CSS (3.1 kB gzip), lazy.

## Performance

Development build, offscreen at 60 Hz, 500 ms per step.

| Step | Worst frame | Frames over 20 ms |
| --- | ---: | ---: |
| Idle | 16.9 ms | 0 |
| Grade | 16.9 ms | 0 |
| Undo | 26.9 ms | 1 |
| Three grades, 120 ms apart | 20.3 ms | 1 |

One run each on the final code. An earlier run, before the timing was adjusted, had 17.1, 16.9 and 25.4 ms (0, 0 and 3 frames over 20 ms). The production build was not measured. Only opacity and transform move. Leaving cards are removed after 320 ms; none was left over.

## Interruptions, sampled every other frame (Chromium)

- Again, Undo at 120 ms: the card stood at about 6.5 px and came back from there.
- Good, Undo after it had left: back from the left, over the card that sinks away.
- Good, then Ctrl + Z about 60 ms later by keyboard on a cloze card: the same card returns, with focus on its answer.

## Tests

`phase28ReviewStack.test.tsx` (16).

One existing test was edited, `phase28Lookups` (WP11), "removes one and clears all". It read the clock once per record, 1 ms apart. When the
clock ticked in between, both records had the same time, sorted by name, and the test removed the other word. Forcing the tick gives the same failure every
time. With one clock reading it passed 48 of 48 repeats, four at a time (before: 2 of 24 failed). The app was not at fault.

## Test runs

Three full runs on the final code, 20 s apart: all passed (217 files, 3,076 passed, 4 skipped; 18.1, 16.6 and 17.2 s).

Three runs before them failed, and led to two fixes: the sheet's edge was drawn as a shadow, which `phase17Depth` forbids (all three), and the clock
reading in `phase28Lookups` (one of three).

## Not checked

Firefox, Safari and a real touch device. They are in item 9 of WP13's build list. Phone width (390 px) was checked in Chromium.

## Temporary edits for evidence

None in the source. The mid-exit picture pauses the transitions at 165 ms.

## Evidence index

| File | Shows |
| --- | --- |
| `review-stack--{paper,sepia,dark}--en.png`, `review-stack--paper--zh.png` | The pile with five cards left, answer shown |
| `review-again--paper--en.png` | Again, 165 ms in |
| `review--reduced.png` | Reduced motion, just after Again |
| `review--board-vs-app.png` | The board at left, the app at right |
