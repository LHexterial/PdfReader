# Phase 36 WP4 · Linked words, both ways

## From the words to the plate

`[true effect](#treated)` is a button with a dotted clay line when the part it names is drawn in the same answer or sheet section. Parts are curves, series, steps, ideas, and events counted from the earliest (`t0`). Comparisons and SVG illustrations have no named parts. Hover and keyboard focus light the part and the others step back. A press or Enter holds it and brings the plate into view. Pointing never scrolls. A second press or Escape lets go. The first Escape is kept from the surrounding pane, the next one isn't.

## From the plate to the words

Pressing a curve, bar, step, name in the key or event marks its words, scrolls to the first and focuses it. Steps, key names and events are reachable by keyboard when a word names them. A concept or cited step keeps its own action, so its words are marked and focus stays. The enlarged drawing covers the text, so it doesn't lead to words.

## Which plate is meant

- **Unknown ids** stay plain text, as do ids of a plate that is unfinished or can't be drawn. An id that only exists in another section counts as unknown.
- **Two plates with the same id:** a word means one. A plate in the word's own block comes first, then the next one that has the part, then the last before it. The prototype lit every match. Models often reuse ids such as `a`, so that could light an unrelated idea. This is an implementation choice.
- A heading starts a section on sheets and notebook pages. A chat answer is one section. The first six linked words are buttons, the rest plain.

[linkWords](../../../../src/core/plates/words.ts) decides this from the text alone. [The controller](../../../../src/components/plates/words.ts) changes attributes only, and a test confirms that no React render follows. The [updated model instructions](system-after.txt) explain the form and ask for different ids in different plates.

## Checks

- [Seven tests](../../../../tests/phase36Words.test.tsx) cover the rules above, forged places, code examples, and both directions by pointer and keyboard.
- Electron 43 ran the production build in English (light) and Chinese (dark) at 1440 and 390 pixels with real pointer and key input. Each run passed 25 checks on a sheet and in a chat answer whose two plates share an id.
- That run found two faults, both fixed. The value guide came up under the pointer and took the press meant for the curve. A pointer leaving one word cleared the light of another that had keyboard focus.
- [Held in the chat](en-1440-chat-held.png) · [From the curve, narrow, Chinese](zh-CN-390-sheet-curve.png)
- The full suite passed 4,388 tests in 312 files, with two skipped. Type checking and the production build passed.
- Not covered: touch on a device, sepia, a live screen reader, and whether a real model writes these links well.

## Sizes

Startup JS measured 766,443 B (+27 B) against 766,464 B. The sum of Vite's rounded gzip JS sizes is 4.14 kB above WP3 and **9.56 kB above Phase 35 WP6, over the 6 kB allowance**. Part of the rise is the bundler moving shared code between chunks. No test guards this figure. The owner raised the allowance to 12 kB the same day, which leaves about 2.4 kB for WP5.

## Left for later

- Copy and Markdown export keep the link form, like the plate source beside it.
- The style guide row for linked words belongs to the WP7 review.
