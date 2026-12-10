# Phase 20 plan: a steady desk — stable layout, smooth light, and word review (v0.11.0)

> **Status: approved 2026-12-10, in implementation.** Decisions are recorded in §5. In short: W1, W2, W4 (without the R9 change), W5, W6 and W7 with O1 and O4 go ahead; the performance benchmark (W3) and O2 / O3 are deferred.
> **Where it comes from:** two issues reported after v0.10.0 (the reading lamp feels less smooth; some tools make the interface jump), plus a review of v0.10.0 on 2026-12-10 (dev server, the reader-edition fixture, Paper / Sepia / Dark, 1440 × 900 and 1280 × 800, English UI) and of the code and history behind each finding. §0 gives the evidence.
> **Scope: desktop first.** `android-port/` stays paused. The mobile web layout must not regress.
> **Constraints unchanged:** Local-First; main entry `< 500 kB`; entry CSS ≤ 132,960 B; zero extra `PdfPage` canvas redraws; en / zh-CN aligned with no Chinese full stops; `prefers-reduced-motion` and Settings › Motion respected; **no sound**; no built-in sample document; durations and curves only from `motion.css`, colours only from `tokens.css`, sizes from `--control-*`, gaps from `--space-*`, layers from `--z-*`.

---

## 0. Findings

### 0.1 The reading lamp lost its glide (reported issue 1)

**What changed.** Up to v0.7.0 the lamp moved between paragraphs with a 160 ms transition on `top`, `left`, `width` and `height`, and its shade faded with a 240 ms `background-color` transition (`src/styles/ambience.css` at `c2aae61`). Phase 17 PR F (`d477204`, the motion suite) removed both, because style guide §11 rule 1 allows only opacity and transform to animate. Nothing replaced them, and neither the Phase 17 plan nor its resolution mentions it. Since v0.8.0 the lit area therefore **jumps** from paragraph to paragraph, and the lamp switches on and off with a hard cut. That is the loss of smoothness you noticed.

**What did not change.** `ReadingLampLayer.tsx`, `lampTarget.ts` and `paragraphCache.ts` are byte-identical between v0.8.0 and v0.10.0. Phase 18 and 19 only renamed the lamp's `z-index` values to the stacking tokens.

**Is it a performance regression?** Not on what I could measure. With the fixture open at 1440 × 900 and the pane visible, 180-frame runs gave:

| Run | p50 frame | p95 frame | Long animation frames |
| --- | --- | --- | --- |
| Lamp off, scrolling | 6.1 ms | 6.4 ms | 0 blocking |
| Lamp *follow reading line*, scrolling | 6.1 ms | 6.3 ms | 0 blocking |
| Lamp *follow pointer*, pointer moving | 6.1 ms | 6.4 ms | 0 blocking |
| Lamp *follow pointer*, scrolling | 6.1 ms | 6.4–20.9 ms | 0 blocking (one 64 ms frame from pdf.js text extraction) |

**Limits of this measurement:** the fixture has only four pages, synthetic pointer events stand in for a real mouse, and rAF timing sees main-thread work only. Rasterising the four large semi-transparent shade slabs happens off the main thread and is not covered. A long paper on a slower GPU could still drop frames. W3 adds the large-document benchmark that would show it.

### 0.2 Placement tools shift the whole interface (reported issue 2)

*Draw area*, *Area AI* and *Place sticky note* show `.tool-mode-banner` (*Area · Continuous · Done*). It is inserted as a **new grid row** of the workspace (`app.css:631`, `.workspace:has(> .tool-mode-banner)`). Measured on activating *Draw area* at 1440 × 900:

| Effect | Before | After |
| --- | --- | --- |
| Desk, navigation and inspector top / height | 88 / 804 | 129 / 763 (41 px banner) |
| Fit-page zoom | 90 % | 85 % (every page canvas redraws) |
| Reading position | `scrollTop` 1080 | 1019 (the text moves under the reader) |
| Cumulative layout shift | — | **0.16** (above the 0.1 "poor" threshold); sources: desk, both panels, details footer |

The same happens in reverse when the tool ends. The reading lamp, ruler and gloss toggles were checked the same way and cause **no** shift.

### 0.3 Review of v0.10.0 (R)

| # | Finding | Evidence |
| --- | --- | --- |
| R1 | **No performance baseline.** Phases 12–19 claim "no extra canvas redraws" with draw-count tests in jsdom, but nothing measures frames, paint or memory on a real document. A regression like 0.1 can only be judged by feel | `tests/` has draw counters only; the fixture has 4 pages |
| R2 | **Transient state lives in the layout.** 0.2 is one case of a wider pattern: anything that appears for a while (mode banners, inline progress, notices) should float or occupy reserved space, never add a row. There's no rule or guard for this | `.tool-mode-banner`; style guide has no "stable layout" rule |
| R3 | **The Notes panel opens with three rows of controls.** Colour chips, type chips that wrap to a second line, and search plus three export buttons all come before the first note. The two "All" chips are clay-filled while their siblings are plain text, so the filters look like two different controls | Inspector › Notes, 1440 × 900, all themes |
| R4 | **Four heading levels before the inspector's input.** *INSPECTOR* (caps label) → index tabs → *Lookup / Page Bilingual* → *Look up or translate* (label) → field. The navigation panel has the same caps label over its tabs. The label repeats what the tabs already say | Inspector › Translate |
| R5 | **An empty Settings group.** In Paper and Sepia, *PDF page appearance* is a group heading whose only content is "options appear with the dark theme" | Settings › Reading |
| R6 | **First steps promise a review that doesn't exist.** Step 3 says "save new words … to review later", but the vocabulary has no review mode, only Anki/CSV export | `onboarding.keep.body`; `VocabPanel.tsx` |
| R7 | **The page pill sits 4 px off the page's centre.** It centres on the desk card, but the page centres on the desk minus its 8 px scrollbar gutter | pill 690, page 686 at 1440 × 900 |
| R8 | **Dead code from the sample.** `startOpen`'s `readFallback` option is no longer used by anything | `useReaderStore.tsx:539` |
| R9 | **The lamp and the toolbar fight over the bottom edge.** With the lamp on, the toolbar goes quiet and returns when the pointer nears the bottom. The page is still sized for the toolbar at fit-page, so its last 64 px sit in shade with nothing there | `AnnotationPill` `quiet`; Phase 19 V4 |

### 0.4 Larger opportunities (O)

These come from the two backlog documents and from the review. They are larger than the fixes above and need your decision (§5).

| # | Idea | Why |
| --- | --- | --- |
| O1 | **Word review in the app** (a small FSRS deck: due words, one card at a time, with the sentence they came from) | Closes the loop the app is built around (*read → save → remember*). Today, saved words can only leave the app. Specified in `backlog-learning-loop-and-library.md` §2.1–2.3 |
| O2 | **A bookshelf**: the welcome desk's recent list grows into a library with search across every saved note and word | People with more than about ten documents lose track of them. Backlog §2.6 |
| O3 | **Notes digest**: one page per document listing highlights and notes in page order, ready to copy or export as Markdown | Notes export exists, but there's nowhere to *read* your own notes |
| O4 | **One contextual hint** the first time someone selects text: a single line by the popover ("Press 1–5 to highlight"), shown once | Extends First steps without lengthening it; the most useful shortcut is otherwise only in the palette |

---

## 1. Direction: a steady desk

> **What you're reading never moves unless you move it. What you turn on fades in; nothing jumps.**

1. **Stable layout.** Turning a tool, mode or aid on or off never changes the size or position of the desk, the panels or the page. Transient chrome floats (L3) or uses space that was already reserved.
2. **Light moves like light.** The lamp glides and fades again, using only transform, opacity and `clip-path`, so it follows rule 1 of style guide §11.
3. **Measured, not felt.** Smoothness claims come with numbers from a large real document, so the next regression shows up before a reader notices it.

---

## 2. Workstreams

### W1 · Floating tool status (fixes 0.2, R2)

- The *tool-mode banner* becomes a **mode chip** floating at the top centre of the desk card (L3 glass, `--z-desk-chrome`). It is the same row of *tool name · Continuous · Done* at `--control-md`, sitting over the desk rather than inside the grid. It enters with the float-rise motion (opacity plus 4 px translate, `--dur-2`) and leaves with the exit factor.
- The `grid-template-rows` rule and `--reader-row: 2` for the banner are removed. The desk, panels, fit scale and scroll position are untouched.
- The chip sits in the **top desk margin** (the 24 px stage inset plus the page gap) and never covers the page at fit-page or fit-width. At higher zooms it may cover the top edge of a page while you scroll, the same as the page tag does today.
- On narrow windows (`≤ 950px`) the chip shrinks to *tool name · Done* and *Continuous* moves into its overflow.
- The active tool is also announced through the existing live region, so screen readers lose nothing when the banner stops being a landmark row.
- **Rule added to the style guide (§4, "Stable layout")**: transient UI never inserts rows or columns into the shell grid; it floats or uses reserved space. The rule names the guard below.

### W2 · The lamp glides again (fixes 0.1)

Restore the v0.7 feel within §11 rule 1:

- **Position** moves by `transform: translate()` on `.reading-lamp` instead of `left` / `top`.
- **Size** changes through a FLIP: the new box is set at once, then a 160 ms `element.animate()` runs from the old box, expressed as translate and scale, back to identity. Only the shade slabs scale. The feathered hole is counter-scaled so its 24 px edge stays crisp during the move. D2 has the simpler alternative.
- **Switching on and off** fades the whole lamp with opacity (`--dur-3`), replacing the removed `background-color` transition. Changes to the *Shade* slider stay immediate.
- **Reduced motion**, or Settings › Motion › Reduced: the lamp moves and toggles at once, as it does today.
- **Rapid moves** (follow-pointer across lines): a new target cancels the running animation and starts from its current position, never from a stale box, so the light never lags more than one 160 ms step behind the pointer.
- The canvas draw-count tests stay at zero. A new test checks that only `transform` and `opacity` are animated on lamp elements.

### W3 · A performance baseline (R1) — **deferred (D3)**

Kept here for a later phase; nothing in this section is built in Phase 20.

- **A long fixture**: `tests/fixtures/longPaper.ts` generates a 300-page, two-column paper with figures, an outline and references using pdf-lib. It stays deterministic and test-only, and is never shipped.
- **`design/phase20/tools/perf-bench.mjs`**: same approach as the Phase 19 snapshot script (Firefox BiDi, no new dependency). It opens the long fixture and records frame times (p50, p95, max), long animation frames and JS heap for these scenarios:
  1. scroll through 50 pages at fit-width, lamp off;
  2. the same with the lamp following the reading line;
  3. the lamp following the pointer for 10 s;
  4. switching each placement tool on and off;
  5. zooming in five steps;
  6. switching theme.
- It writes a JSON and an HTML report to `design/phase20/perf/<date>/`. It runs before and after W1 and W2, and the result goes into the resolution record.
- **Budget, informational for now**: p95 frame time under 16.7 ms on scenarios 1–3 at 1440 × 900. A failing gate can come later, once runs are stable (same approach as the Phase 19 snapshots, D9).
- **Shade cost**: if scenario 2 or 3 misses the budget, the four 240vw shade slabs are replaced by one pane-sized shade whose hole is cut with `clip-path: polygon(evenodd, …)`. That paints about a fifth of the area. It's only done if the numbers call for it.

### W4 · Panel and Settings refinements (R3–R5, R7, R9)

- **Notes filters on one row** (R3): a colour menu (a single swatch button whose popover lists *All* and the five colours) and a type menu (*All types ▾*) sit beside the search field. The export actions move into a single *Export ▾* menu. Result: one control row, consistent chips, and the first note at about the height where *Search notes* sits today.
- **One heading per panel** (R4): the caps *NAVIGATION* / *INSPECTOR* labels are removed; the index tabs are the panel's visible title, and the `aside` keeps its `aria-label`. In the inspector, the *Look up or translate* label becomes the field's placeholder and accessible name, and the settings icon moves into the field's trailing slot. That saves about 64 px of height, and the panel tops line up with the tab row of the desk.
- **No empty groups** (R5): *PDF page appearance* renders only in Dark. In other themes, one line under *Theme* in Settings › General says where the option lives.
- **Pill centring** (R7): centre the pill on the desk's **content box**, which excludes the scrollbar gutter. Acceptance: within 1 px of the page's centre.
- **Lamp and toolbar** (R9): **not changed (D5)**. The toolbar reserve stays as it is, so toggling the lamp never redraws a canvas.

### W5 · First steps and copy (R6, O4)

- Change step 3's copy to what the app does today: *Highlight passages, write notes, and save new words to your vocabulary.* With O1 approved, step 3 mentions review again, because it now exists.
- **One contextual hint** (O4, approved): the first time someone selects text, show one quiet line under the selection popover, *Press 1–5 to highlight*. It is dismissed by any action and never shown again. The flag sits beside the First steps flag, and the palette's *Show first steps again* resets both.

### W6 · Clean-up (R8)

Remove `readFallback` from `startOpen` and its options type.

### W7 · New features: O1 approved; O2 and O3 move to Phase 21 (D6)

O1's specification is in Appendix A. O2 and O3 stay listed for Phase 21:

- **O1 Word review**: `src/core/vocab/fsrs.ts` (pure functions), plus a lazy `ReviewDeck` in the Vocabulary tab: *Review 12 due words*, one card at a time with the source sentence, and four grades. The schedule is stored in IndexedDB beside the words and included in the backup (the format version goes up).
- **O2 Bookshelf**: the welcome list gains *All documents*, a lazy view with sort, filter, and search across every note and word. It uses the existing stores, with no new store.
- **O3 Notes digest**: *Notes › Read as a page* opens a sheet-styled view of one document's notes in page order, with *Copy as Markdown*.

---

## 3. Design assets (`design/phase20/`, prepared before implementation)

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Review board: mode chip vs. banner (before / after, three themes), the Notes row, inspector without caps labels, the lamp's motion as a frame strip |
| `tools/perf-bench.mjs` | W3 |
| `perf/<date>/` | Before / after reports |

---

## 4. Order of work

| PR | Contents | Depends on |
| --- | --- | --- |
| A | ~~Baseline~~ (deferred, D3) | — |
| B | **Floating tool status** (W1) plus the stable-layout rule and guard | — |
| C | **Lamp glide** (W2) | — |
| D | **Panels and Settings** (W4), First steps copy and the selection hint (W5), clean-up (W6) | B |
| E | **Word review** (O1, Appendix A) | D |
| F | Snapshots, `0.11.0`, What's New, style guide v1.4 (*Stable layout*, lamp motion, review deck), `resolutions/20-*.md` | All |

---

## 5. Decisions (recorded 2026-12-10)

| Decision | Outcome |
| --- | --- |
| D1 | **Approved**: floating mode chip |
| D2 | **Approved**: transform FLIP with a counter-scaled feather |
| D3 | **Deferred**: no benchmark this phase |
| D4 | **Approved**: remove the caps panel labels |
| D5 | **Keep the toolbar reserve unchanged**: no extra canvas redraws |
| D6 | **O1 and O4 in Phase 20**; O2 and O3 move to Phase 21 |
| D7 | **Approved**: `0.11.0`, What's New updated |

The proposal's original questions and recommendations, for reference:

| # | Question | Recommendation at the time |
| --- | --- | --- |
| D1 | Tool status as a floating chip over the desk (W1)? | **Yes.** Alternative: a permanent, always-reserved 40 px strip, which costs space all the time to fix a moment |
| D2 | How should the lamp glide? | **Transform FLIP with a counter-scaled feather (W2).** Simpler alternative: an explicit §11 exception that brings back the v0.7 `top/left/width/height` transition on this one small element with `contain: layout`. It's fine in practice, but it breaks a rule we just enforced |
| D3 | Build the performance benchmark (W3)? | **Yes**, before W2, so the glide is judged on numbers |
| D4 | Remove the caps panel labels (W4, R4)? | **Yes**. The index tabs already name the panel |
| D5 | Let fit-page use the toolbar's reserve while the lamp is on (R9)? | **No** for now. One redraw per lamp toggle isn't worth 64 px; revisit after W3 |
| D6 | Which new features (O1–O4) should Phase 20 include? | **O4 and O1.** O4 is small and completes onboarding. O1 makes the vocabulary worth keeping. O2 and O3 can be Phase 21 |
| D7 | Version | `0.11.0`, What's New updated if O1 or O2 ship |

---

## 6. Acceptance criteria

1. Typecheck, all tests and build pass; main entry `< 500 kB`; entry CSS ≤ 132,960 B;
2. Switching any tool, mode or reading aid on or off moves no desk, panel or page edge by more than 0 px, keeps the fit scale and `scrollTop`, and records **CLS 0** in the browser check;
3. The lamp glides between targets in 160 ms and fades on toggle using only `transform` / `opacity`; reduced motion moves it instantly; `PdfPage` draw counts unchanged;
4. ~~Benchmark reports~~ (deferred, D3); lamp and tool switching are checked in the browser for frame stability by hand;
5. Notes shows one control row; the inspector has one heading level above the field; no Settings group renders empty;
6. Page pill within 1 px of the page centre;
7. Word review works end to end (Appendix A), is reachable from the Vocabulary tab and the palette, round-trips through backup, and follows the house materials; the selection hint appears once;
8. First steps copy matches shipped features; en / zh-CN aligned; no `android-port/` changes; no sound; no sample document.

## 7. Tests

- `phase20StableLayout.test.tsx`: the workspace grid has no conditional rows; the tool status renders outside the grid flow with its live-region announcement; Escape and *Done* still end the tool.
- `phase20Lamp.test.tsx`: `element.animate` is called with `transform` / `opacity` keyframes only; it is cancelled and restarted from the current box on a new target; there is no animation under reduced motion; draw counts stay unchanged.
- `phase20Panels.test.tsx`: the Notes control row; no caps label; the empty group is hidden outside Dark.
- `firstSteps.test.tsx`: updated copy; the one-time selection hint (if O4).
- **Browser check** (added to the snapshot script): measure layout shifts while switching each tool and aid on and off, and fail on any shift above 0.
- `fsrs.test.ts`: scheduling maths against reference values; `phase20Review.test.tsx`: the deck flow, keyboard grades, empty and done states, persistence, backup round-trip.

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| A floating chip covers the top of a page at high zoom | It sits in the desk margin and fades to 60% opacity while you scroll; *Done* stays reachable with Escape |
| The FLIP scale blurs the feather during a move | Counter-scale the hole; 160 ms is short; the fallback is D2's alternative |
| Benchmark timings vary between runs | Report medians of 3 runs; no failing gate this phase |
| Removing panel labels hurts orientation for new readers | The tabs carry the names; First steps already shows the inspector |
| O1 grows the backup format | Version bump with a migration test, as in Phase 10 |

## 9. Non-goals

- New ornament or illustration;
- Android and a new mobile design;
- Reworking the lamp's targeting (which paragraph it picks). This phase is only about how it moves;
- Cloud sync changes.

---

## Appendix A · O1 word review (approved)

**Goal.** Saved words come back at the right moment, in the sentence where you met them, without leaving the desk.

**Scheduling** — `src/core/vocab/fsrs.ts`, pure functions with no DOM:
- FSRS-4.5 with the published default weights: `stability`, `difficulty`, `due`, `lastReview`, `reps`, `lapses`, `state` (`new` · `learning` · `review` · `relearning`) per word.
- `schedule(card, grade, now)` returns the next card for grades 1–4 (*Again · Hard · Good · Easy*). Target retention is 0.9. Learning steps are 1 and 10 minutes; intervals are capped at 365 days and fuzzed by ±5 % from a seeded hash of the word id, so a test run is deterministic.
- `isDue(card, now)` and `dueCount(cards, now)`.

**Storage.** The review state lives on the vocabulary entry as an optional `review` field, so no new store and no IndexedDB migration are needed. A word without `review` is `new` and due now. Backup carries the field; restoring an older backup simply means everything is new.

**Where it lives.**
- **Vocabulary tab**: under the search row, a single quiet line, *12 words to review · Review*, which counts words due across all documents. It is hidden when nothing is due and none is new, and shows *All caught up* after a session.
- **Command palette**: *Review words* (with the due count as a state tag).
- **The deck** opens as a **sheet over the desk** (an L4 modal, the Settings dialog's material and radius), 560 px wide, centred, so the page stays visible behind the scrim like a book under an index card. It uses the existing dialog behaviour (`useModalDialog`, Escape to close, focus trap, presence exit).

**One card** (L2 sheet inside the modal):
- Front: the word in serif `--text-2xl`, its phonetic, and *Show answer* (Space).
- Back: the meaning, the context sentence it was saved with (highlighted word, serif body), *p. 12 · Document name* as a quiet link that closes the deck and jumps there, and pronunciation.
- Grades: four segment-like buttons at `--control-lg` with the next interval under each label (*Again · 1m*, *Good · 3d*), keys 1–4. *Good* is the default (Enter).
- Progress: *4 of 12* and a thin progress line along the sheet's top edge, the same line style as the reading progress.
- Motion: the card flips by **cross-fade plus a 6 px rise** (`--dur-3`) — no 3D flip; the next card slides in from 12 px right with the First steps easing. Reduced motion: cross-fade only.
- End: *All caught up* with the `spot-vocabulary` drawing, the number reviewed and the next due time, and *Done*.

**Sessions.** At most 20 cards per session (new words capped at 10), ordered by due time. Grading writes through the vocabulary store immediately (an undo toast covers the last grade).

**Accessibility.** The card is a `region` with a live heading; the grade buttons are a labelled group with `aria-keyshortcuts`; the interval text is part of each button's name.

**i18n.** All strings are in en and zh-CN; intervals use `Intl.RelativeTimeFormat` short units.
