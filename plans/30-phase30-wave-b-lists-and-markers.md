# Phase 30 plan, Wave B: lists, markers and sections (v0.18.0)

> **Status:** WP7a (the list motion, and Bookmarks), WP7b (the Glossary, and its bug) and WP8 (Notes, Vocabulary, a word's contexts, and their bug) and WP9 (the markers), WP10 (sections), WP11 (closing tabs, and a crash) and WP12 (note and passage) are built on `phase30-continuity`, 2026-12-23, and committed there as `969e388`; merged into `main` as `5d75668` on 2026-12-24, not pushed. WP13, the final check, is done (2026-12-24): five faults found and fixed, all of §5 met. Wave B is complete. Startup is 765,980 B; the guard stays at 766,208 B, because WP9 moved tabs and switchers out of the startup. Both bugs, and the tab row's crash (`design/phase30/evidence/WP11/notes.md` on the branch), are still on `main`.
> **Where it comes from:** [proposal-motion-and-interaction.md](proposal-motion-and-interaction.md), items M3, M4, M5, M6 and I1. The owner accepted its §8 on 2026-12-23. This plan wins where the two differ.
> **Builds on:** [30-phase30-continuity.md](30-phase30-continuity.md) (Wave A), branch `phase30-continuity` at `b06bc66`. Line numbers below are from that commit. Package numbers continue from Wave A's WP6.
> **Release:** v0.18.0, prepared on `main` on 2026-12-24 without M7. Record: [resolution](../resolutions/30-phase30-resolution.md).
> **Order:** Waves A and B belong to v0.18.0, before Phase 25. The new answer loading (M7) was planned for the same release; the owner put it on hold on 2026-12-24.
> **Constraints:** style guide §12, desktop first, no new runtime dependency, no change to stored data or PDF content.

---

## 0. What the reader gets

- **Deleting a row:** it fades, and the rows below slide up over it. Undo opens the gap again and the row returns to its place. In Bookmarks, Notes, Vocabulary, a word's contexts and the Glossary.
- **Changing tab or chapter:** the clay marker moves from the old place to the new one, instead of vanishing here and appearing there.
- **Opening a section:** what's below slides to make room, and slides back when it closes.
- **Closing a document tab:** the tab drops away while its neighbours close the gap.
- **Pointing at a note:** its passage lights up on the page. Pointing at a passage lights its note.
- **One bug fixed on the way:** a Glossary term or a word's context that you remove stays removed, even if you leave at once (§1).

Nothing waits for a motion to finish: deleting, switching and closing take effect at once, as Wave A's motion does.

## 1. How it works today

Watched frame by frame on the Wave A build in Chromium with software drawing (1,400 × 900 window), or read in the code.

| Fact | Where | What it means |
| --- | --- | --- |
| Deleting a bookmark or a note moves the rows below in one step, with no animation. So does Undo. | `LeftSidebar.tsx`, `AnnotationsPanel.tsx`, `VocabPanel.tsx` | The gap to close |
| **Bug, also on `main`:** the Glossary deletes a term only after its row has faded. Leaving the panel within that time cancels the deletion. I removed a term and changed tab at once: three terms before, three after. | `GlossaryPanel.tsx:117–143` | Delete first, animate afterwards |
| **The same bug** in a word's contexts: closing the section during the fade loses the removal. Reproduced in a throwaway test. | `ContextDetails.tsx:95–107` | Same fix. The test at `phase22VocabList.test.tsx:133` expects today's order and must change |
| Notes are grouped by page. Deleting a page's last note removes its heading and group as well. | `AnnotationsPanel.tsx:262–265` | Motion has to work across groups, not inside one list |
| Reading the position of 400 cards takes 1.8 ms. | measured | The proposal's worry about long lists doesn't hold for measuring. Only the *animations* need limiting |
| `useFlipItems` keeps a size observer on every row. | `slidingIndicator.ts:84–130` | Fine for tabs, wasteful for 400 cards. Lists get their own helper |
| Wave A already takes positions just before React changes the page. | `viewer/BeforeLayout.tsx` | The same technique gives the "before" positions without observers |
| Panels leave scroll anchoring on; only the page view turns it off. | `app.css:785` | When a row above the view goes, the browser corrects the scroll by itself. Motion there would move rows that didn't move |
| The switcher's underline is drawn per button. In Outline, Pages and Settings it grows from the middle; in Translate it just appears; the Cite dialog has its own border. | `controls.tsx:306`, `RightInspector.css:59`, `glossary.css:35`, `cite.css:45` | Three stylesheets to bring together |
| `IndexTabs` serves the sidebar, the inspector and Connections. Its clay bar is the selected tab's top border. | `controls.tsx:285`, `app.css:1022` | One change covers all three |
| The outline scrolls to the current row 180 ms after the chapter changes. | `LeftSidebar.tsx:331` | A 160 ms marker is finished before the list scrolls |
| Document details opens in **two** jumps the first time: 33 → 159 px at once, then 438 px about 350 ms later, when the overview has loaded. | `RightInspector.tsx:83–92` | "Space opens at once" isn't true here. The second growth needs the same motion |
| Its header moves with it: the section grows upwards from the panel's foot. | measured, 766 → 487 px | The whole section should rise, not unfold downwards |
| Closing a tab removes it at once; the neighbours already slide. | `DocumentTabs.tsx:50` | Only the closing tab itself is missing |
| Margin notes light their passage by writing `data-linked` straight onto the marks. Only highlights have a style for it, in a stylesheet that loads with margin notes. | `MarginNotesLayer.tsx:96–103`, `margin.css:5` | Notes can't reuse it as it is: two writers would erase each other, and underlines, strikethroughs and areas would show nothing |
| Marks close together on the margin map are drawn as one, keeping only the first one's identity. | `marginMarks.ts:53` | An off-screen note may have no tick of its own to light |
| The startup guard has 41 B free. Panels, lists and the page load on demand; `DocumentTabs`, `IndexTabs` and `slidingIndicator.ts` load at startup. | `phase6Pwa.test.ts:213` | Only WP9 and WP11 should cost startup bytes |

## 2. Decisions

| # | Decision | Why |
| --- | --- | --- |
| B1 | The change is saved first; motion only shows it. | Fixes the bug, and nothing is lost if a panel closes |
| B2 | The leaving row is the old element itself, taken out of the layout and laid over its old place, inert and hidden from screen readers. | Neighbours start at once, so it's one 160 ms movement instead of a fade followed by a slide. No list has to keep deleted records |
| B3 | Lists move only when a record is added or removed. Typing in a filter, sorting, changing scope or switching document stays instant. | The proposal's rule, made exact |
| B4 | If more than 8 rows change at once, nothing moves (importing a PDF's notes, a sync). | A crowd of moving rows explains nothing |
| B5 | Only rows in view, before or after, are animated. A change wholly outside the view causes no motion. | Cheap on long lists, and avoids the scroll-anchoring trap |
| B6 | For sections, the content below slides. The proposal only revealed the new content. | Same movement as in the lists, from the same helper, and the reveal's edge then follows the rows |
| B7 | Closing a section removes its content at once; what's below slides up. | No second copy of a branch that may hold hundreds of rows |
| B8 | Only the clay bar travels on index tabs. The tab's sheet and feet switch at once. | The same as document tabs today. The feet belong to one tab's shape |
| B9 | One small store holds "the note being pointed at"; the page, Notes, margin notes and margin map all read it. | One writer at a time, no erased states |
| B10 | Lighting waits 80 ms after the pointer arrives and goes at once when it leaves. | Crossing a page shouldn't make it flicker. 80 ms is an estimate to judge in WP12 |
| B11 | *Delightful touches* turns off one thing only: a new note's edge drawing from its top. | Everything else explains a change |

## 3. Design

### 3.1 The list helper (M3, and the rows in M5)

New file `src/utils/listMotion.tsx`, loaded with the panels, not at startup.

- **`<ListMotion order view>`** sits inside the scrolling list. `order` is the list of record ids, `view` everything else that decides what's shown (filter, sort, scope, document). Before React applies a new `order` it records where the rows are on screen; afterwards it plays the difference. It takes these positions itself and doesn't need `BeforeLayout`. If `view` changed in the same step, it plays nothing.
- **Rows** carry `data-row`. Notes' page headings and the letters in Glossary and Vocabulary carry it too, so they move with their group.
- **Positions are what the eye sees** (`getBoundingClientRect`, including any motion under way), relative to the scroller. A second deletion half-way therefore continues from where the rows are.
- **Moving rows:** from their old place to rest over `--dur-2`, `--ease-standard`, transform only.
- **The leaving row:** fades and drops 4 px over `--dur-2` × 0.7, `--ease-exit`. It's placed over its old position inside the scroller, `inert`, `aria-hidden`, without ids or `data-row`, and removed when done or after 600 ms at the latest.
- **An arriving row** (Undo, a new note, a new bookmark): fades in and rises 4 px over `--dur-2`, `--ease-enter`, while the rows below make room.
- **`slideRows(root, change)`** does the same around a change made by a click, for sections. It applies the change synchronously between the two measurements.
- **Scrolling:** the panel turns browser scroll anchoring off. When a change is out of view, the helper corrects the scroll itself, so what's in view stays put. It does this under reduced motion too.
- **Backgrounds:** rows need an opaque background, so the one closing the gap covers the one that's going.
- **Reduced motion, or no `animate`:** no animation, the same places.
- **An emptied list, or the first row in an empty one:** nothing plays.

A press lands on the row seen under the pointer, and 70 ms after a deletion that's already the next row. The leaving row can't be clicked.

### 3.2 Markers (M4)

All use the existing `useSlidingIndicator`, which already continues from mid-way and re-places without motion when the size changes.

- **Text switchers:** one underline per switcher. `glossary.css`'s growing underline and `cite.css`'s border go; spacing and colour stay as they are. The selected label is bolder and about 1 px wider, so the underline is measured after the change.
- **Index tabs:** one clay bar over the tabs, 2 px, where the border is. The border stays as the fallback until the bar is placed.
- **Outline:** one marker element behind the rows carries the raised sheet and the clay rail. It moves to the next heading over `--dur-2`.
  - If the old or new row is out of view, or the row sits in another chapter's branch three rows away or more, the marker fades in at its new place instead of flying across the list.
  - When a branch opens or a filter changes, the marker moves with its row and doesn't travel by itself.
  - If the current row's branch is closed by hand, the marker goes with it.
- **Bookmarks** keep a static marker: several bookmarks can be on the current page.

### 3.3 Sections (M5)

- **Outline branches, the abstract, a word's contexts:** `slideRows`. New content is revealed downwards with `clip-path` and a fade, over the same time and curve as the rows below, so its edge follows them.
- **Expand all / Collapse all:** instant (B4).
- **Chevrons:** the outline swaps between two icons today. It becomes one icon that turns, as in the abstract. Document details' chevron gets a transition.
- **Document details:** the section rises from the panel's foot, header first, over `--dur-2`, and sinks back when closed. It's clipped at the panel's edge.
  - The overview starts loading when the pointer or focus reaches the header, so the second growth usually disappears.
  - If the content still arrives late, that growth rises the same way from wherever the section is.
  - Resizing the window or the panel never triggers it.

### 3.4 Closing tabs (M6)

The closed tab becomes a leaving element as in B2: it fades and drops 4 px behind the desk's edge over `--dur-1`. It loses its selected look first, so there are never two clay caps. Each tab leaves by itself, so closing several quickly never queues. If the whole tab row goes (the last tab, or the row's own setting), nothing plays. Closing into the Library keeps its own motion.

### 3.5 Note and passage (I1)

- **Store:** `src/store/noteLink.ts`, `{ id, from: 'panel' | 'page' | 'margin' }`.
- **From a card in Notes** (pointer or keyboard focus): its marks on the page brighten. If none is in view, a clay tick shows at the note's own height on the margin map, whether or not its mark was merged with others. The page never scrolls.
- **From the page:** resting on a mark lights its card, if Notes is open and the card is in view. The panel never scrolls. It uses the hit test that already serves comment previews, once per frame, and adds no listener while Notes is closed and the page has no comments.
- **Look:** highlights as with margin notes today (0.08 more opacity). Underlines and strikethroughs get thicker, areas a stronger fill. A card gets the next shadow up and a 9% wash of its own colour (built so in WP12: the focused card's shadow without its ring is every card's shadow). These styles move to the stylesheet that loads with the page.
- **Never** while a button is held, text is selected, a drawing tool is active, during the second pass, or from touch.
- **Margin notes** switch to the store and look exactly as they do now.

## 4. Work packages

One per turn. Each ends with its checks, evidence in `design/phase30/evidence/WPn/notes.md` and a report; the next starts on your go-ahead.

| WP | What | You can judge |
| --- | --- | --- |
| **WP7a** (done) | The list helper; Bookmarks | Delete the second bookmark, then Undo |
| **WP7b** (done) | Glossary, and its bug | Remove a term and change tab at once: it stays removed |
| **WP8** (done) | Notes and Vocabulary, with groups and letters; a word's contexts, saved first; a new note's arrival | Delete a page's only note: heading and card go together. Highlight something with Notes open |
| **WP9** (done) | Switcher underline, index-tab bar, outline marker | Read across a chapter with Outline open. Change tabs quickly back and forth |
| **WP10** (done) | Outline branches, abstract, contexts, Document details | Open Document details in a paper you haven't opened yet: one rise, not two jumps |
| **WP11** (done) | Closing tabs | Close three tabs in quick succession, one of them the current one |
| **WP12** (done) | Note and passage | Run the pointer down Notes, then over a page full of highlights. Is it helpful or restless? |
| **WP13** (done) | The check: Chromium and Firefox, Paper, Sepia and Dark, reduced motion, sizes, style guide | The whole of v0.18.0 so far |

WP7 comes first because every later list and section uses its helper. WP9, WP11 and WP12 don't depend on each other. If WP12 feels restless, it can be dropped without touching the rest.

## 5. Acceptance

1. After any deletion in any list, however quickly the panel is closed, the record is gone. After Undo it's back in its place.
2. In the first frame after a change, no row in view jumps: each is within 1 px of where it was, then moves to its final place.
3. Two deletions 60 ms apart, and a deletion followed by Undo 60 ms later, continue from where the rows are.
4. Filtering, sorting, changing scope, importing notes and switching document cause no motion.
5. With 400 notes, deleting one adds no task over 50 ms, and at most the rows in view are animated.
6. Document details never moves in more than one direction per press, including the first time.
7. With several notes merged into one mark on the margin map, pointing at any of them shows its own tick.
8. Pointing never scrolls the page or the panel.
9. Reduced motion: no animation in any of the above, and the same final state.
10. Items 1–9 hold in Chromium and Firefox, and each motion is seen in Paper, Sepia and Dark.
11. Startup grows by at most 512 B over Wave A's 766,167 B, inside the 1,024 B allowed for the release. That leaves the rest for M7. Both figures are estimates until WP9 and WP11 measure them.

## 6. Tests

- **`tests/phase30Lists.test.tsx`:** saved before motion (Glossary, contexts, then the panel removed at once); Undo; groups; the 8-row limit; no motion on a changed view; leaving rows inert, hidden and without ids; reduced motion.
- **`tests/phase30Markers.test.tsx`:** one marker per switcher, tab row and outline; the fade cases; filter and collapse.
- **`tests/phase30Sections.test.tsx`:** one rise with late content; no motion on resize.
- **`tests/phase30NoteLink.test.tsx`:** both directions, merged ticks, margin notes unchanged, nothing while selecting or drawing.
- **Changed on purpose:** `phase22VocabList.test.tsx:133` ("removes with full motion"), which expects the removal to wait.
- **In real layouts:** `design/phase30/tools/list-check.cjs` for positions frame by frame (the script behind §1 is its start), and a Wave B part for `firefox-check.mjs`.

## 7. Risks

| Risk | Answer |
| --- | --- |
| Scroll anchoring shifts the list between measuring and painting, so rows slide for no reason | Settled in WP7a: anchoring is off in the panel and the helper holds the place. Checked in both browsers, with a half-hidden first row too |
| Deleting near the end of a list makes the scroller shorter, and everything moves down | Positions are measured on screen, so the shift is part of the motion. Checked in WP7a |
| React still knows the leaving element and could run its handlers | It's inert and takes no pointer events. A test clicks where it was |
| Text looks soft while the outline marker changes width between levels | The marker is behind the text and only it is scaled |
| `useFlipItems` and the new helper overlap | Tabs keep `useFlipItems`: it handles dragging and arriving tabs well. WP13: not worth merging, they share about twenty lines |
| Lighting passages is restless in heavily marked papers | B10, and you judge it in WP12 |
| Wave B sits on an unmerged branch | It needs Wave A's code. If Wave A changes after your own trial, WP7–WP13 are unaffected: they share only the panels' markup |

**If the lost removals should be fixed on `main` before v0.18.0,** that can go there by itself: delete at once and let the row disappear without its fade.

## 8. Not in this wave

How answers arrive (M7) is on hold since 2026-12-24. The window-key hint (I2) was to go with it and isn't scheduled. *Since last time*, *Linked panes* and *Loupe* need their own plans. Also left out: rows in the Buffers list, the Library's cards and shelf (they have their own motion), search results, and lists in Settings.
