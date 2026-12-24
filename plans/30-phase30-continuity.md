# Phase 30 plan, Wave A: the page and panel glide (v0.18.0)

> **Status:** WP0 (the trial) is done, 2026-12-23; its result is under *The gate after WP0*. WP1 (zoom), WP2 (fits), WP3 (panels move the page), WP4 (panels leave), WP5 (Focus mode) and WP6 (the check) are done on `phase30-continuity`, committed there and merged into `main` as `5d75668` on 2026-12-24, not pushed. Wave A is complete; Wave B is planned in [30-phase30-wave-b-lists-and-markers.md](30-phase30-wave-b-lists-and-markers.md).
> **Where it comes from:** [proposal-motion-and-interaction.md](proposal-motion-and-interaction.md), M1 and M2. The owner accepted the recommendations in its §8 on 2026-12-23.
> **Baseline:** v0.17.0, `main` at `73fcdd7`.
> **Order:** Phase 30 comes before Phase 25. Waves A and B and the new answer loading (M7, on hold since 2026-12-24) were to ship together as v0.18.0; it was prepared on 2026-12-24 without M7. Phases 25, 26 and 27 become v0.19, v0.20 and v0.21, and their plans now say so. Wave B has [its own plan](30-phase30-wave-b-lists-and-markers.md).
> **Constraints:** style guide §12, desktop first, no new runtime dependency, no change to PDF content.

---

## 0. What the reader gets

- **Zooming:** the page grows or shrinks smoothly, and the line you're reading stays where it is.
- **Opening or closing a side panel:** the page glides to its new size and place, and the panel slides out towards its own edge.
- **Everything stays immediate.** Any press, key, scroll or wheel ends the motion at once and still does its job.

**In scope:** zoom by key, button or typed value; Fit width, Fit page and Fit column; the sidebar and inspector; Focus mode.
**Out of scope:** Ctrl + wheel and pinch, which already follow the hand; dragging a panel or split edge; resizing the window; rotation; two-page view; everything in Wave B.

---

## 1. How it works today

| # | Fact | Where | What it means |
| --- | --- | --- | --- |
| H1 | A zoom or fit changes `scale`. One layout effect then restores the reading position | `PdfViewer.tsx`, the effect at line 801 | There's one place to add the glide |
| H2 | That effect holds the point at the **top** of the view, not the reading line at 38% | `anchor.current`, `READING_LINE_RATIO` | "Your line stays put" needs a small change in behaviour (D1) |
| H3 | A panel toggle works in two steps. The grid resizes first, then a `ResizeObserver` updates `view`, and only then does the page rescale | `PdfViewer.tsx:663–698` | The browser may paint an in-between frame. Under a glide that would flash, so it must go (D3) |
| H4 | Long jumps already animate the page stack, and pinch already scales it | `PdfViewer.tsx:1007`, `useTouchGestures.ts:171` | The technique is proven here, though only at a scale near 1 or on touch |
| H5 | A page waits 60ms after a button zoom before redrawing, and longer while its pane is marked as jumping | `BUTTON_ZOOM_RENDER_DELAY`, `scrollActivity.ts` | Redraws can wait for the glide with an existing mechanism |
| H6 | The reading lamp and page tracking measure pages on screen | `ReadingLampLayer.tsx:148–180`, the `IntersectionObserver` at line 705 | They'd read moving values during a glide, so they must wait (§3.4) |
| H7 | Selection and note popovers already close when the scale or a panel changes | `popoverLayout`, `App.tsx:763` | Nothing to do. This removes one risk listed in the proposal |
| H8 | A closed panel unmounts at once. In Focus mode it stays mounted but `hidden` | `App.tsx:838`, `App.tsx:870` | Two ways out, so two small solutions (§4) |

---

## 2. Decisions

| # | Decision | Reason |
| --- | --- | --- |
| D1 | Zoom, Fit width and panel changes hold the **reading line**. At the very top of a document they hold the top, as the app's saved positions already do | This is what the approved proposal promises. It changes where the page lands, not only how it gets there |
| D2 | **Fit page and Fit column land exactly where they do today**, with the glide added | Fit page is for seeing a whole page, and holding a line could leave it showing two halves. Fit column already chooses its own point |
| D3 | On a panel toggle, the resize and the rescale happen in the same frame | Removes the in-between frame. Only for panel toggles, so window resizing costs nothing extra |
| D4 | Zoom takes `--dur-2` (160ms). Fit, panels and Focus mode take `--dur-3` (240ms). All use `--ease-standard` | Frequent actions are shorter |
| D5 | Page redraws wait until the glide ends | Drawing during motion risks dropped frames. The page is at most 240ms later to sharpen |
| D6 | Changes beyond 2.5× or below 0.4× don't glide. Fit column, by command or double tap, may go up to 4× (WP2), or Fit column would rarely glide | A 50% → 400% jump would only show a large blur |
| D7 | The glide follows the *Motion* setting, not *Delightful touches* | It explains a change and isn't decoration |

---

## 3. The page glide

### 3.1 Files

| File | Change |
| --- | --- |
| `src/components/viewer/pageSettle.ts` *(new)* | The geometry as pure functions, plus a small controller: `start`, `cancel`, `running` |
| `src/components/viewer/PdfViewer.tsx` | Remembers the last settled layout, starts and cancels the glide, holds the reading line, and arms panel changes |
| `src/components/viewer/scrollActivity.ts` | One new pane state, *settling*, beside *scrolling*, *zooming* and *jumping* |
| `src/components/viewer/PdfPage.tsx`, `usePageWarmup.ts`, `ReadingLampLayer.tsx`, `ReadingRuler.tsx` | Wait while the pane is settling |
| `src/styles/app.css` | One rule for `[data-settling]` (§3.5) |

The viewer loads on demand, so almost none of this counts towards startup size.

### 3.2 The steps

1. After each layout, remember the scale, the scroll position and where the held page really is on screen. Measure it; don't compute it, because browsers round each row and the error reached 6px by page 500.
2. When a zoom, fit or panel change arrives, commit the new layout and scroll exactly as now, with D1 and D2 applied.
3. Work out where the current page **was on screen** from the remembered values. If a glide is still running, include its current transform, so a second zoom continues from what the reader sees.
4. Place the rows in view over that old position with `translate` and `scale`, using the held point as the origin, and animate to `none`.
5. When it ends, or is cancelled, clear the *settling* state. Waiting redraws, the lamp and page tracking then run once.

```ts
// pageSettle.ts
export interface Box { left: number; top: number; width: number; height: number }

/** The transform that puts a page now at `after` back where it was, or undefined when nothing should glide. */
export function settleFrom(before: Box, after: Box, held: { x: number; y: number }):
  { x: number; y: number; scale: number } | undefined;
```

**A known approximation:** the gap between pages doesn't scale. The page being read lines up exactly, and its neighbours can start a few pixels off. On the largest panel change I measured (388 → 596px) that is about a third of one page gap.

### 3.3 When it doesn't glide

Reduced motion; a jump, a search result or a restored position; the first layout; the desk; Ctrl + wheel and pinch; a split or panel edge being dragged; a window resize; a rotation or view-mode change; a change under 1px; and D6.

A window resize and a panel toggle look the same to the viewer. So the viewer watches the panel state and **arms** one glide when it changes. An unarmed resize never glides.

### 3.4 What waits, and what cancels

- **Waits for the end:** page redraws, warm-up, the lamp, the ruler, and which page counts as current.
- **Cancels at once:** pointer press, wheel, touch, any reader key except another zoom, a jump, a tab or window change, or motion being turned off. The page is then simply at its final place.
- **Moves with the page, with no extra work:** highlights, search marks, glosses, margin notes, placeholders and bookmarks, because they're inside the page rows.
- **The end-of-document mark** sits below the stack. It fades in over the glide.

### 3.5 Scrollbars

When the page shrinks, it starts *larger* than its final size and could briefly widen the scroll area. A horizontal scrollbar would then appear, change the reader's height and trigger another fit. While settling, `[data-settling]` hides horizontal overflow, unless the final layout really scrolls sideways.

---

## 4. The panels

- **Closing:** the panel fades and moves 12px towards its own edge over `--dur-3` × `--exit-factor`, with `--ease-exit`. The desk takes the space at once, and the leaving panel floats over it at its last width, inert.
- **Opening:** the same movement in reverse, with `--dur-3` and `--ease-enter`. The sidebar changes from a 3px rise to a 12px slide, so the two panels match.
- **Transitions, not keyframes** (style guide §12.2), with `@starting-style`. Reopening halfway continues from where the panel is.
- **How:** wrap each panel in the existing `<Presence>` in `App.tsx`. Key it by document, so closing or switching a document removes the panel at once and never keeps a closed PDF alive.
- **The icon rail** fades in as the sidebar leaves.
- **Narrow windows:** panels are already overlays there. They get the same exit, and the backdrop fades with them. The page doesn't move.
- **Focus mode:** panels stay mounted, as today, so their scroll position survives. Their exit uses a `display` transition where the browser supports it, and is instant elsewhere.
- **Styles** go in `LeftSidebar.css` and `RightInspector.css`, which load on demand.

---

## 5. Work packages

One at a time. After each I verify, report, and wait for your go-ahead.

| WP | Contents | Size | You can judge |
| --- | --- | --- | --- |
| **0 · Trial** | A throwaway version of the zoom glide on a branch, measured on a 100+ page paper and one long scanned file. Baseline measurements for the later packages | S | Whether it feels right, and at 160ms |
| **1 · Zoom** | `pageSettle.ts`, the *settling* state, the reading-line hold, cancelling, scrollbars | M | Zoom by key, button and typed value |
| **2 · Fit** | Fit width, Fit page and Fit column | S | The three fit commands |
| **3 · Panels move the page** | Arming, and the single-frame resize (D3) | M | Toggling each panel, also with split windows |
| **4 · Panels leave** | Exits, matching entrances, rail and backdrop | S | Opening, closing and quick reversals |
| **5 · Focus mode** | Panel exits there, and the page glide. The top bar leaves later than the panels, so the page changes size twice and must read as one movement | S–M | Entering and leaving Focus mode |
| **6 · Check** | Three themes, reduced motion, Chromium and Firefox, sizes, style guide §12 rows | S | The whole wave |

Work happens on `phase30-continuity`, with evidence in `design/phase30/evidence/WPn/notes.md`. Nothing merges to `main` without your approval, and the version changes only at release.

### The gate after WP0

The trial compares three builds on the same papers: today's instant zoom, the glide on the whole page stack, and the glide on only the pages in view.

- **Go on** with the whole stack if it adds no main-thread task over 50ms and its frame times are no worse than today's Ctrl + wheel zoom.
- **Switch** to the pages in view if the whole stack fails and that passes.
- **Stop and ask you** if both fail. WP4 doesn't depend on the glide and could still go ahead.

I'll use `scripts/reading-bench.cjs`, extended with a zoom mode, plus a normal browser window. The benchmark runs without a GPU, so it can't settle the question alone.

---

**Result, 2026-12-23: switch to the pages in view.**

- The whole stack fails: 3 of 72 ten-step bursts had a task over 50ms, and at 1,000 pages it had 37 in 20 steps, against 15 today.
- The pages in view had 1 in 72 bursts (63ms, software rendering) and none in 116 single steps. Today's Ctrl + wheel zoom had 3 in 36 gestures, up to 98ms. I count that as a pass, though not a perfect one, and WP1 measures it again.
- On a real GPU, in one short run, they were about as smooth as today's zoom or smoother.
- The reading line moved at most 0.5px, against 8px per step and 73px over ten quick steps today.

Details and what WP1 and WP3 must know: `design/phase30/evidence/WP0/notes.md` on branch `phase30/wp0-trial`. That branch is never merged.

### WP1 as built

Three things are simpler than planned, and later packages build on them:

- The existing *zooming* state does the waiting; there's no *settling* state.
- The page column always clips sideways, so §3.5 needs no `[data-settling]` rule. Switching overflow on and off cost time.
- Page positions are measured once, just before each zoom, through a small React class component (`BeforeLayout.tsx`).

The end-of-document mark moves with the last page instead of fading in. Details: `design/phase30/evidence/WP1/notes.md` on `phase30-continuity`.

### WP2 as built

The fits follow D2 and D4. The only change is D6's wider limit for Fit column. Details: `design/phase30/evidence/WP2/notes.md` on `phase30-continuity`.

### WP3 as built

The viewer measures the pane in the commit that toggles a panel, so the resize and rescale share one frame (D3). When a panel leaves a fitted page its size, the page also keeps its place. The page visibly moves after about 123ms, where it used to jump after 45ms (140 pages, software rendering); WP6 checks this on a real GPU. Details: `design/phase30/evidence/WP3/notes.md` on `phase30-continuity`.

### WP4 as built

As §4 describes. The sidebar's content now rises only when its tab changes, not when the panel opens. Startup is 167 B larger, and the limit went up one 256 B step to 766,208 B. Details: `design/phase30/evidence/WP4/notes.md` on `phase30-continuity`.

### WP5 as built

The page changes size once, not twice: the leaving top bar already floats. The text being read stays put on screen, not only within the pane. In software rendering the page moves after 128ms at 140 pages and 252ms at 1,000 pages (before: 59 and 88ms), so **WP6 also looks into the long-document delay**. Details: `design/phase30/evidence/WP5/notes.md` on `phase30-continuity`.

### WP6 as done

The late start in long papers came mostly from restyling every page: the shell's changing values now stop at `.page-stack`. At 1,000 pages the page moves after 160–190ms instead of 200–220ms (before phase 30: 72–88ms). Firefox skipped the panels' exit in Focus mode, which is fixed. Themes, reduced motion, landing places and sizes hold. Still open: a real GPU, real scanned papers, and touch by hand. Details: `design/phase30/evidence/WP6/notes.md` on `phase30-continuity`.

---

## 6. Acceptance

1. The held point moves by at most 1px on screen between the first and last frame of a zoom, Fit width or panel toggle. Exception: near the start or end of a document, where the page can't scroll far enough.
2. Fit page and Fit column end at the same scroll position as v0.17.0.
3. Toggling a panel paints no frame with the new desk width and the old page scale.
4. Ten quick zoom steps give one continuous movement and the same final scale and position as ten slow ones.
5. A press, wheel or key during a glide takes effect on that event, not after it.
6. Each visible page redraws once per finished zoom or toggle, as today, and starts within 100ms of the glide's end.
7. No horizontal scrollbar appears during a glide unless the final layout has one.
8. The lamp, ruler, page number and saved position are correct after a glide, including a cancelled one.
9. Closing a document with panels open plays no panel exit and reports no error.
10. With reduced motion, everything is instant and lands in the same place.
11. The startup limit rises by at most 1,024 B over today's 765,952 B, and is then locked to the measured size.

---

## 7. Tests

- **`tests/phase30Settle.test.ts`:** the geometry for growing, shrinking, sideways moves, spreads and a retargeted glide; the skip rules; the D6 limits.
- **`tests/phase30Viewer.test.tsx`:** the reading-line hold, D2's unchanged positions, arming, cancelling, one redraw per change, no glide on a window resize.
- **`tests/phase30Panels.test.tsx`:** exit and reversal, immediate removal when the document changes, Focus mode keeping its scroll position, reduced motion.
- **Existing suites that must stay green without weakening:** `phase13SpatialNavigation`, `phase15ColumnViewIntegration`, `phase12LampAndRuler`, `phase16Shell`, `phase24MarginViewer`, `phase9MobileUi`, `pageRenderCacheAndWarmup`, `phase15MotionTokens`, `phase6Pwa`. A test that asserts the old top-of-view position after a zoom may change, and each such change is listed in the WP1 report.
- **In a real browser:** criteria 1, 3 and 7 are measured frame by frame, because the test environment has no layout.

---

## 8. Risks

| Risk | Response |
| --- | --- |
| The page stack is one very tall layer in long papers | Settled by WP0: only the rows in view move |
| The two-step resize still paints an extra frame in one browser | Criterion 3 is checked in Chromium and Firefox. If one can't pass, panel toggles there stay instant |
| Holding the reading line surprises readers used to the top staying put | You can compare both in WP0. The change is one condition, so it's easy to reverse |
| Something measures a page during the glide and stores a wrong position | One *settling* state that every measurer checks, and criterion 8 |
| Split windows each glide and compete for time | WP3 measures two panes. If it's slow, only the active pane glides |

---

## 9. Not in this wave

List rows, moving markers, unfolding sections, closing tabs and note–passage hover are [Wave B](30-phase30-wave-b-lists-and-markers.md). How answers arrive (M7) follows in the same release, and the window-key hint (I2) can go with it. *Since last time* gets its own plan first, then *Linked panes*. The *Loupe* waits until you find small print a problem in practice.
