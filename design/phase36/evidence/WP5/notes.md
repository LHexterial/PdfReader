# Phase 36 WP5 · Guess first

## What it does

*Guess first* is a tool on function plots and on line charts whose main line has two or more points in the frame. It hides the main line, or the first where none is marked main, and gives the reader a level pencil line with up to five points. *Show the answer* plots the answer over the guess. Both stay, with no score. *Guess again* goes back to the same points, and the tool ends it.

- **The answer is left out, not covered.** [guessScene](../../../../src/core/plates/guess.ts) removes it from the drawing, the reading line and the hidden table. Its name stays in the key, because it is what the reader is guessing. *Show source* and *Save as image* still give the plate as it is.
- **After the answer** the reading line and the hidden table carry both values, so the difference can also be read or heard.
- **Points** stand evenly on a function plot. In a chart they stand on the line's own data, at least 44 px apart, so uneven data can give fewer than five.
- **Pointer and touch:** a point keeps its distance from the hand, so it doesn't jump. Only the points stop a finger from scrolling the page.
- **Keyboard:** each point is a native slider with arrows, Page Up and Down, Home and End. From the keyboard the tool goes to the first point, and focus stays on the button when the answer appears.
- **Reduced motion:** the answer appears without being plotted.
- **The guess lives with the plate in view.** It outlasts a slider and a look at the source, and goes when the plate is rewritten or leaves the page. It isn't saved, sent or tracked.

## Strings

Three are from Phase 32. Three are new and await the owner's wording: *The thin dashed line is your guess.*, *Guess again* and *{name}, your guess*.

## Checks

- [Nine tests](../../../../tests/phase36Guess.test.tsx) cover the rules above on every fixture, by key, mouse and touch events.
- Electron 43 ran the production build with real key, mouse and touch input in English (light) and Chinese (dark) at 1440 and 390 pixels, two of the four with reduced motion. Each run passed 23 checks. The next request and every database were searched for the guess and its values.
- These runs found that showing the answer could move the plate, because the key gained a name and the message changed length. Both now keep their room.
- [Drawn, narrow](en-390-drawn.png) · [The answer, narrow, Chinese](zh-CN-390-answer.png)
- The full suite passed 4,397 tests in 313 files, with two skipped. Type checking and the production build passed. An earlier run, four shards with unlimited workers on 20 cores, had 106 failures. The same code passed with four workers per shard.
- Not covered: a finger on a real device, sepia, and a live screen reader. The app runs used a function plot. Line charts are covered by the tests only.

## Sizes

Startup JS measured 766443 B against 766,464 B. The sum of Vite's rounded gzip JS sizes is 1.69 kB above WP4 and **11.25 kB above Phase 35 WP6, of the 12 kB allowance**.

## Left for later

- The style guide rows for linked words and guess first belong to the WP7 review.
