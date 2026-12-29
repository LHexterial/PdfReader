# Phase 36 · Study plates: maps, timelines, comparisons, and guessing first

Revision 2 · [Overview](32-37-ai-workspace.md) · Seven packages · Needs 34 and 35

**2026-12-29 · Engineering complete on `codex/phase36-study-plates`.** [Comparison and timeline checks](../design/phase36/evidence/WP1/notes.md). [Concept map checks](../design/phase36/evidence/WP2/notes.md). [Link editing checks](../design/phase36/evidence/WP3/notes.md). Live screen-reader review remains open. [Linked word checks](../design/phase36/evidence/WP4/notes.md). [Guess first checks](../design/phase36/evidence/WP5/notes.md). The phase measures 11.57 kB of the 12 kB allowance in §5. WP6 was [skipped](../design/phase36/evidence/WP6/notes.md), because 31-H and 31-M aren't built. Its contract tests move to the changes that deliver them. [WP7 review](../design/phase36/evidence/WP7/notes.md) checked the overview's completion list.

## 1. What it does

- **Concept map**: ideas and named links. Solid lines are stated in the paper and carry a supplied source. Dashed lines are the AI's inference.
- **Timeline**: up to 24 events in order.
- **Comparison**: up to 6 columns and 12 rows. What a paper doesn't report says *Not reported*.
- **Linked words**: a dotted word in the text lights its part of the plate, and pressing a part finds its words.
- **Guess first**: the reader draws or picks their expectation before the answer appears. Works on function and line plates.

## 2. Interface

- Concept maps use the diagram drawing. *Solid: stated in the paper. Dashed: inferred.* appears under every map that has both.
- Pressing a node shows its quote, page and links as text under the plate. The reader can turn a dashed link solid by selecting the passage that states it, or delete it.
- Timelines run down the page: date, dot, event. Spacing is even. The source line says *Not to scale* when gaps differ widely.
- Comparisons are printed tables. In narrow space they scroll sideways with the row names held.
- Linked words are buttons. Hover and focus preview, press holds, `Esc` releases.
- *Guess first* hides the main line. The reader drags 5 points, by pointer or arrow keys, then selects *Show the answer*. Both stay visible. There is no score: the difference is the lesson.

## 3. Architecture

- Three more types in `schema.ts`, already in the [reference](../design/phase32/reference/plate.mjs). Concept uses the flow layout; timeline and comparison need no library.
- Linked words are `[true effect](#treated)`. The id must exist in the same answer or sheet section, otherwise the words are plain text.
- Sources carry their document, so a map or comparison can span two papers once 31-D authorizes both. Until then, one paper.
- A guess is kept with the plate in view and isn't saved, sent or tracked.
- **With 31-M3**: M3 owns the sourced graph across papers, merging of synonyms and permissions. It hands this phase a concept plate.
- **With 31-J2**: evidence tables use the comparison plate. J2's per-claim verdicts need a source on each cell, so WP1 accepts `{ "text", "cites" }` as a cell as well as plain text.
- **With 31-H2**: an extracted table becomes a comparison or a chart without asking the model for the numbers again.

## 4. Assets and motion

`GuessFirst` icon. Pointing and revealing, from the motion spec.

## 5. Budgets

12 kB gzip on top of 34 and 35, raised from 6 kB by the owner on 2026-12-29 after WP4 measured 9.56 kB. The code loads on demand, and the startup guard is unchanged. Lighting a part: one attribute on the plate, no React render.

## 6. Work packages

| WP | Work | Check |
| --- | --- | --- |
| 1 | Comparison and timeline, with optional sources per cell | Prototype match; screen reader reads rows with headers |
| 2 | Concept map with stated and inferred links | A link without a supplied source is always dashed |
| 3 | Editing links by hand | Undo; survives notebook round trip |
| 4 | Linked words, both ways | Keyboard; unknown ids; two plates with the same id |
| 5 | Guess first | Pointer, touch, arrow keys; reduced motion |
| 6 | Hand-over from 31-H and 31-M where they exist | Contract tests; skipped if they aren't built |
| 7 | Review | The overview's completion list |

## 7. Acceptance and tests

- "Map how these ideas relate" gives a map where every solid line opens its passage.
- Removing the source from a link makes it dashed.
- A comparison with an unknown value never invents one: the fixture's empty cell stays *Not reported*.
- Guessing works with no pointer, and nothing about the guess is in the next request.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| Maps look more certain than they are | Solid and dashed, a quote behind every solid line, and the legend |
| The quote doesn't support the link | The app can't tell. The reader is one press from the quote. 31-J's evidence check can later verify it |
| Too many linked words make text noisy | At most 6 per section; the rest are plain |
| Guessing feels like a test | It is offered in the plate's tools, never started for the reader |
