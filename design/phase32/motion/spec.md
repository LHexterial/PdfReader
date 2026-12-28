# Motion · study sheet and plates

Styles: [phase32.next.css](phase32.next.css). Tokens from `src/styles/motion.css`. Every row is interruptible: a second action starts from where the first has got to.

| Moment | What moves | Time and easing | Reduced motion |
| --- | --- | --- | --- |
| Sheet opens | The sheet comes 24px from the dock's edge and fades in. The PDF glides once to its new place | `--dur-3`, enter | Appears; the page jumps to its place |
| Sheet closes or is put aside | The same way back. The slip slides in 12px at that edge | `--dur-3` × `--exit-factor`, exit; slip `--dur-2` | Swap |
| Restore | The slip goes, then the opening above. Scroll position and slider values are as they were | as opening | Swap |
| Study sheet ↔ Notebook | Nothing slides. The clay bar moves between tabs | `--dur-2`, standard | Swap |
| Text arrives | The line being written doesn't animate. A finished block settles 4px, once | `--dur-3`, enter | Appears |
| A lookup interrupts the writing | The draft dims to 55%. The next round’s blocks replace it in one step and settle as new | `--dur-2`, standard | Swap |
| Sheet waits to be opened | Nothing moves but the slip appearing in the chat | existing chat entrance | Appears |
| The pen | A 44px clay rule under the last line draws, holds and fades | 2 × `--dur-spin`, loop | Still rule |
| Plate on its way | Axes with a line being written (`loop-drafting.svg`) at the plate's final width | existing `m-loop-write` | Still drawing |
| Plate printed | Lines draw in order, 3 staggers apart; nodes, bars and names fade in, at most 8 staggers | `--dur-4` / `--dur-3`, enter | Appears |
| Slider moves | Path data only, in the same frame. No easing: the hand is the easing | none | Same |
| Plate revised | The new lines draw over a dashed pencil ghost of the old ones, then the ghost fades | `--dur-4`, ghost fades after `--dur-4` | Swap |
| What's below a revised plate | Moves once to its new place | `--dur-2`, standard | Jumps |
| Word points at a part | Everything else in the plate fades to 25% | `--dur-2`, standard | Swap |
| Kept in notebook | *Kept in your notebook* rises 6px in the footer. Show in notebook replaces Keep | `--dur-3`, enter | Appears |
| Guess first, revealed | The reader's guess stays as the pencil ghost; the answer draws over it | as revised | Swap |

## Rules

1. **Layout changes once, then glides.** Set the final layout, measure, animate `transform` from the old place. Never animate width, height or `flex-basis`.
2. **The PDF canvas isn't redrawn during a glide.** It is scaled, then redrawn once at rest by the existing page glide (`pageSettle.ts`).
3. **Reading isn't chased.** The sheet follows the writing only while the reader is within 260px of the end. Scrolling up stops the following.
4. **One loop at a time.** While a plate's loop runs, the pen is hidden.
5. **Nothing plays twice.** Restoring, switching tabs or scrolling back replays nothing.
6. **The page moves only when the approved rules let a sheet open itself.** In read-only mode it never does.
7. **M7 "answer loading"** was on hold. This request asks for streaming and loading design, so the pen and the plate loop are in scope for the sheet only. The chat's own waiting state doesn't change.
