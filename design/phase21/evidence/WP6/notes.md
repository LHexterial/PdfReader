# WP6 · Rest and review

The eye-rest window replaces the ring. A 2 px timer steps every 250 ms.
Review shows a finished sheet, hourglass or vocabulary drawing according to session state.
The covered answer reserves its full size. Ruled lines disappear before text rises.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Use the existing art box | Set the existing ornament to 132 × 99 explicitly | The deck had no fixed dimensions across drawings |
| Keep reveal stable | Reserve hidden, inert answer and grade controls and transfer focus between prompt and dialog | Preserve size for long answers and keyboard shortcuts after a click |
| Show finished after grading | Retain the last dialog height through completion | The centered dialog otherwise shifted by 0.009998 including recent input |

## Open questions

None.

## Sizes

Raw bytes against a46803f. Entry JS 216351 → 216345, CSS 124938 → 124938. CORE_ASSETS unchanged at 36. No new chunks.
EyeRestCard JS 2254 → 2796, reading CSS 6559 → 6438, ReviewDeck JS 6264 → 8495, ReviewDeck CSS 4464 → 5981, ornaments CSS 8756 → 8756.

## Layout shift

Chromium 1440 × 900 at 1× including recent input.

| Interaction | CLS total |
| --- | --- |
| Reveal ordinary and long answers | 0 |
| Repeat with grade 1 and Space | 0 |
| Grade 4 to completion, direct and after repeat | 0 |

Cards stayed 510 × 248 and 510 × 412. Frame sampling showed the ruling gone before visible answer text. Forced colors hid the lines. Eye-rest was 440 × 164 in all six captures. The 250 ms timer stayed visible under both reduced settings and reached scaleX(0) before removal. Both reduced paths stopped the finished drawing. Contrast check passed 45/45. Existing eye close and review undo targets measured 28 × 28. No new controls.

## Tests

New file `tests/phase21RestReview.test.tsx`

- keeps the eye-rest status and steps a hairline from full to zero
- keeps grading shortcuts active after a pointer reveal and refocuses the next prompt
- shows the finished drawing after grading the last card
- shows a still hourglass when saved words are waiting
- keeps the still vocabulary drawing when no words are saved
- removes the ruled-lines layer as the covered answer is revealed

Updated phase14RhythmUi for the 120 px art column replacing the ring. Updated phase20 to check the covered answer is absent from the accessibility tree while its layout is reserved. Typecheck and build passed. Three consecutive full runs with five workers passed, each with 104 files and 1453 tests.

## Temporary edits for evidence

External Chromium scripts used a generated PDF, seeded preferences and vocabulary, triggered the reminder through the reading store and advanced the clock near expiry. No temporary edits committed.

## Evidence index

- `eye-rest--dark--en.png` — Eye rest, dark, en
- `eye-rest--dark--zh.png` — Eye rest, dark, zh
- `eye-rest--light--en.png` — Eye rest, light, en
- `eye-rest--light--zh.png` — Eye rest, light, zh
- `eye-rest--reduced.png` — Eye rest, reduced
- `eye-rest--sepia--en.png` — Eye rest, sepia, en
- `eye-rest--sepia--zh.png` — Eye rest, sepia, zh
- `review-card-lines--dark--en.png` — Review card lines, dark, en
- `review-card-lines--light--en.png` — Review card lines, light, en
- `review-card-revealed--light--en.png` — Review card revealed, light, en
- `review-done-empty--sepia--en.png` — Review done empty, sepia, en
- `review-done-finished--light--en.png` — Review done finished, light, en
- `review-done-finished--reduced.png` — Review done finished, reduced
- `review-done-waiting--dark--zh.png` — Review done waiting, dark, zh
