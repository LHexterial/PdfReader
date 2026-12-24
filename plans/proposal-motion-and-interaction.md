# Proposal: motion that follows the change, and three features worth adding

> **Status:** the owner accepted every recommendation in §8 on 2026-12-23. Wave A (M1, M2) is built and committed on `phase30-continuity`, not merged; its plan is [30-phase30-continuity.md](30-phase30-continuity.md). Wave B (M3–M6, I1) is planned in [30-phase30-wave-b-lists-and-markers.md](30-phase30-wave-b-lists-and-markers.md) and not built. Both plans win where they differ from this proposal.
> **Baseline:** v0.17.0, `main` at `73fcdd7`.
> **Scope:** desktop first. The existing rules stay: style guide §12, no sound or speech, no streaks, no sample document, and AI only through a configured service.

---

## 0. Summary

LexiPDF doesn't need *more* animation everywhere. Arrivals are already well covered: menus, cards, the shelf, ink, ornaments. What still jumps is **change to something already on screen**: the page when it's resized, a panel when it closes, a list when a row leaves, a marker when the selection moves.

I propose three things:

1. **Continuity** (§3): seven motion changes, built mostly from helpers the app already has. The most important is that the page glides to its new size instead of snapping.
2. **Two interaction refinements** (§4): notes and their passages light each other up, and the window keys get a readable hint.
3. **Three features** (§5): *Since last time*, *Linked panes* and a *Loupe*. All three are local and need no AI.

**Recommendation:** do the page and panel work first (Wave A), then lists and markers (Wave B), as one small release before Phase 25. Decide on the features separately.

---

## 1. What I found

I ran the app and recorded every animation, transition and view transition that started after each action. I then checked the results in the code. The preview pane was throttled, so this shows **whether** something animates, not how smoothly.

| # | Action | What happens today | Evidence |
| --- | --- | --- | --- |
| G1 | Hide the sidebar | The page goes from 388 to 596px wide in one step. The panel disappears with no exit | Recorded: only the button's icon animates |
| G2 | Hide the inspector | The page goes from 388 to 700px in one step, and the panel has no exit | Same |
| G3 | Zoom with the keys | The page resizes with no motion. Ctrl + wheel and pinch already follow the hand | Recorded: no animation events |
| G4 | Delete a bookmark, note or word | The row vanishes and the list closes the gap at once | Bookmarks recorded. `AnnotationsPanel` and `VocabPanel` use neither `PresenceList` nor `useFlipItems` |
| G5 | Close a document tab | The neighbours slide, but the closing tab just vanishes | Recorded, `DocumentTabs.tsx` |
| G6 | Change the current outline row, or a text switcher such as *Lookup · Page Bilingual* | The marker jumps | Recorded. Settings, the theme menu, the toolbar and the palette already slide theirs with `useSlidingIndicator` |
| G7 | Open *Document details* | The panel jumps from 33 to 378px, and the chevron flips with no turn | Recorded, `RightInspector.css:19` |
| G8 | Wait for a translation | A spinner shows, which style guide §10.11 rules out ("Never flash a spinner"). Streamed answers appear in raw chunks | `TranslationCard.tsx:233`, `StudyThread.tsx` |
| G9 | Point at a card in Notes | Nothing happens on the page. Margin notes already light their passage | `margin.css:5` has the lit state; the Notes panel never sets it |
| G10 | Press `Alt + W` | The hint reads `Window: v / s / h j k l / w / c / o / =` | `windows.chordHint` |

**Already good, so left alone:** Library ↔ reader transitions, the shelf, ink, the review stack, the lamp, tooltips, long jumps, the page counter and focus mode's lighting.

---

## 2. Principles

These add to style guide §12 and don't replace it.

1. **Animate the change, not the arrival of decoration.** Every item below answers "where did it go?" or "is this still the same thing?"
2. **The more often it happens, the shorter it is.** Zoom steps get 160ms, panels 240ms, and turning a page gets nothing new.
3. **Never wait for motion.** The new state is real at once and only its picture travels. Any press, scroll or key ends the motion.
4. **One mechanism per kind of change.** A shared helper, not a new keyframe per surface.
5. **Honest fallbacks.** Reduced motion is instant. *Delightful touches* turns off only the optional items, marked † below.

---

## 3. Continuity: seven motion changes

### M1 · The page settles into its new size (G1–G3)

The central piece. Today a zoom step, a fit command or a panel toggle replaces the page's size in one frame, and the eye has to find its line again.

- **Behaviour:** the reading line stays where it is and the page grows or shrinks around it.
- **How:** commit the layout exactly as today. Then place the page stack where it *was* with a transform, and release it to `none`. This is the FLIP technique `slidingIndicator.ts` already uses.
- **Timing:** `--dur-2` for zoom steps, `--dur-3` for fit and panels, `--ease-standard`. A held zoom key continues from what is on screen and doesn't restart.
- **Cost to the PDF:** no extra canvas work. Long jumps and pinch already transform this same element (`PdfViewer.tsx:1007`, `useTouchGestures.ts:171`).
- **Not included:** Ctrl + wheel and pinch, which are already continuous; dragging a panel's edge; rotation, which is rare and would need the old picture kept through the turn.

### M2 · Panels leave the way they came (G1, G2)

- The sidebar and inspector fade and move 12px towards their own edge, at `--dur-3` × `--exit-factor`.
- The grid gives up the space at once. The leaving panel floats above the desk, inert, while M1 moves the page. So nothing animates layout.
- Reopening mid-exit continues from the current position.

### M3 · Lists close up (G4)

- A removed row fades and moves 4px, then the rows below slide up over `--dur-2`. **Undo** opens the gap again and the row returns to its place.
- A highlight made while Notes is open adds its card with a short rise, and the card's colour edge draws from the top †.
- **Where:** Bookmarks, Notes, Vocabulary and Glossary.
- **Not while filtering.** Typing in a filter stays instant.
- **Long lists:** measure only the rows in view. `useFlipItems` measures every row, which is fine for tabs but not for 500 notes.

### M4 · Markers travel (G6)

- The underline slides in `TextSwitcher`. It's one shared component, so all five places that use it improve together.
- The current outline row's sheet and clay rail glide to the next heading as you read. If the target is out of view or under another branch, the marker fades across instead.
- The clay cap on the sidebar and inspector tabs slides, as it already does on document tabs.

### M5 · Sections unfold (G7)

- The space opens at once and the content is revealed downwards with `clip-path` and a fade, over `--dur-2`. The chevron turns with it.
- **Where:** Document details, the abstract, a word's contexts and outline branches.

### M6 · A closing tab slips away (G5)

- It fades and drops 4px behind the desk's edge over `--dur-1`, while the neighbours close the gap as they do now.
- Closing several tabs quickly never queues.

### M7 · Answers arrive as lines of type (G8)

> **On hold** since 2026-12-24, at the owner's request.

- **Waiting:** nothing for 300ms, then faint lines of type, using the pattern thumbnails already have. This replaces the spinner in the lookup card.
- **Streaming:** each finished paragraph, list or formula fades in over `--dur-2`, opacity only. The unfinished line shows plainly with the small `loop-writing` drawing after it. No typewriter effect, because it slows reading.
- Phase 25's Ask streams into the same component, so it benefits directly.

---

## 4. Two interaction refinements

### I1 · A note and its passage know each other (G9)

- Pointing at or focusing a card in **Notes** lights its highlight on the page. If the passage is off screen, its tick on the margin map lights instead. **The page never scrolls on hover.**
- Pointing at a highlight lights its card if the card is in view.
- It reuses the `data-linked` state from margin notes.

### I2 · Window keys you can read (G10)

- After `Alt + W`, show a small float with a drawing of the current split and a keycap beside each command, in place of the text string.
- It appears after 300ms, so a reader who knows the keys never sees it.
- It can build on `LayoutDiagram` from desk layouts.

---

## 5. Three features worth adding

I chose these for reading value, and checked that neither the code nor Phases 25–27 already has them.

### F1 · Since last time · cost S–M · **my first choice**

> Coming back to a paper after days away, you remember the page but not the thread.

- When you reopen a document after more than a day, a paper slip sits in the desk margin beside your place: **Last read Friday · 25 min · 3 highlights, 2 words**.
- One action, **Look back**, starts a second pass over only the marks from that last session. **Esc** returns you to your line.
- The slip leaves at the first scroll and shows once per return. It can be turned off in Settings.
- **Facts only:** no gap counting, no "you've been away", no goal.
- **Builds on:** `ReadingSession`, the `createdAt` on notes and words, placeholder slips, and the second pass, which today filters only by colour.
- **Motion:** the slip slides 8px out from the page's edge, exactly like a placeholder.

### F2 · Linked panes · cost M

> Reading a translation beside its original, or version 2 beside version 1, means scrolling twice.

- With two panes open, **Link panes** keeps them in step. Line them up by hand, link them, and that alignment holds page by page.
- A small clip on the divider shows the link and removes it. Holding **Alt** while scrolling moves one pane alone and re-aligns the pair. Some Linux desktops reserve Alt + wheel, so the plan must check this key.
- **First version:** aligned by page and position. Matching by section could follow if this proves useful.
- **Saved with desk layouts** as an optional field, so older versions ignore it.
- **Suggested key:** `Alt + W`, then `Y`. It's free in the current chord table.
- **Motion:** the clip draws once on linking †. The following pane moves without easing, because any lag would feel broken.

### F3 · Loupe · cost M

> Subscripts, axis labels and dense tables are too small at a comfortable reading zoom, and zooming in loses your place.

- Hold **Z** and a lens follows the pointer, showing the page at 2×. The wheel changes it from 1.5× to 4×. Release and it's gone.
- It draws a sharp crop from the PDF through the existing preview renderer, at a lower priority than visible pages. The page canvas isn't touched.
- Paper modes and kept figure colours must match the page beneath.
- **Look:** a round lens with a hairline rim on L3. The magnifier is already one of the style guide's motifs.
- **Motion:** fades and scales from .96 over `--dur-2`, then follows the pointer with no easing.

### Considered, not recommended now

| Idea | Why not now |
| --- | --- |
| Comparing two versions of a paper by text | Useful but large. Linked panes cover much of the need |
| Row and column guide in tables | The code finds table *captions*, not cells. It needs a trial first |
| A reading queue | Pins and collections already do most of this |
| Page curls, parallax, tilting cards, celebration effects | Against the style guide, and tiring in daily reading |

---

## 6. Order of work

| Wave | Contents | Size | Why here |
| --- | --- | --- | --- |
| **A · The page** | M1, M2 | M | Largest visible gain and the only real technical risk, so it's tested first |
| **B · The panels** | M3–M6, I1 | M | Mostly existing helpers applied to more places |
| **C · Words** | M7, I2 | S | M7 could also open Phase 25 |
| **Features** | F1, then F2, then F3 | S–M each | Independent of each other. Each needs its own short plan |

Each wave splits into small work packages, one at a time, each verified and reported before the next.

---

## 7. Budgets, acceptance and risks

**Startup size is the tightest limit.** The guard is 765,952 B, and its own notes put the last combined measurement at 765,928 B, so **24 B are left**. The viewer, sidebar and inspector load on demand, so most of this work falls outside the guard. M2 touches the app shell and will probably need a small agreed raise. I'd ask for up to 1,024 B; that is an estimate, to be measured in Wave A.

**Done means:**

- The reading line moves by at most 1px between the start and end of a zoom step or panel toggle.
- No page canvas is redrawn because of motion, beyond the redraw a new size already needs.
- On a paper of 100+ pages at 2× pixel density, M1 adds no main-thread task over 50ms.
- A press, key or scroll during any motion takes effect at once.
- Unexpected layout shift stays at 0 for panel toggles, sections and lists.
- Reduced motion and *Delightful touches* off are checked for every item, in Paper, Sepia and Dark.
- Chromium and Firefox are both checked by hand.

| Risk | Response |
| --- | --- |
| M1 is heavy on long papers, because the page stack is one very tall element | Measure this first. If it's too slow, move only the pages in view. If that fails, drop M1 for large size changes and keep M2 |
| Popovers and margin notes drift from the page during M1 | Checked while planning: popovers already close when the layout changes, and margin notes move with the page |
| Old page pictures look soft while they scale | Already true for pinch and wheel zoom. The motion lasts at most 240ms |
| Too much movement overall | Principle 2, and nothing new on page turns, scrolling or typing |

---

## 8. Decisions for you

| # | Question | My recommendation |
| --- | --- | --- |
| D1 | Do Waves A and B go ahead of Phase 25? | Yes, as one small release. Phase 25 would then move back one version |
| D2 | Should zoom steps glide, or only panels and fit? | All of them, with zoom at 160ms. You can judge it in the first work package |
| D3 | Does M7 ship here or with Phase 25? | Here. The spinner is already out of step with the style guide |
| D4 | Which features go ahead? | F1 first, then F2. F3 if small print bothers you in practice |
| D5 | Can the startup limit rise by up to 1,024 B? | Yes, locked to the measured size at release |

**Accepted as recommended, 2026-12-23.** Wave A starts with a trial of M1 on a long paper.
