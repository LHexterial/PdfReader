# Phase 28 implementation brief: reading craft (v0.16.0)

**Status:** ready for delegation. The owner confirmed every roadmap decision and every ruling marked ◆ on
2026-12-20, so this brief is final: an agent who follows the plan where a ruling differs has made a deviation. Nothing is built. Phase 24 is closed: it was merged to `main` at `f0ac99a`. The
reading-performance work that followed it continued to `eeebc03`, where `phase28-craft` starts. Between `cb0c72d` and
`eeebc03` it changed page preloading in `PdfViewer.tsx`, `PdfPage.tsx`, `forwardPreload.ts` and `usePageWarmup.ts`,
and added tracing to `renderScheduler.ts`. None of that touches a Phase 28 seam (WP6's scrub previews still go
through the scheduler at priority 110), so every ruling holds. WP6 must re-read those files before starting.
At `eeebc03` the lead measured the same sizes as §4.3 gives for `cb0c72d`, and the type check and build pass.
**Target release:** v0.16.0 (roadmap R6).
**Author role:** design and technical lead. Agents implement the work, and the lead then reviews the result against
this brief.
**Companion files:**
- [`work-orders.md`](work-orders.md): one self-contained work order (WP) per agent.
- [`delegation.md`](delegation.md): the rulings to confirm, the hand-out order, the branches, the merge rules and
  the prompt for each agent.
- [`copy/strings.md`](copy/strings.md): every new en / zh-CN string, already written. Agents don't write copy.
- [`README.md`](README.md): the visual kit (board, icons, art, component CSS, motion) and where each file goes.
  [`ASSETS.md`](ASSETS.md) is the asset catalogue, and [`motion/spec.md`](motion/spec.md) the animation
  specifications. [`manifest.json`](manifest.json) is the machine-readable list.
- [`plans/28-phase28-reading-craft.md`](../../plans/28-phase28-reading-craft.md): the feature plan. This brief
  turns it into work orders.
- [`plans/28-29-reading-first-roadmap.md`](../../plans/28-29-reading-first-roadmap.md): why Phase 28 comes before
  the AI phases, and the command layer (§4.1) that Phase 25 will build on.

> **Agents: read in this order.**
> 1. This brief, all of it. §2 settles where the plan and the code disagree. §4 has the rules every work order must
>    follow.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus the work orders you depend on.
> 3. The plan sections your work order cites. Read the plan for **what** a feature does. Where the plan and this
>    brief disagree, **this brief wins** (§2).
> 4. The kit: the board scene, the component CSS block and the motion rows your work order names
>    ([`README.md`](README.md) §2, [`motion/spec.md`](motion/spec.md)).
> 5. The [style guide](../STYLE_GUIDE.md): §0 (quick rules), §4.5 (stable layout), §6.3 (stacking), §7 (icons),
>    §9 (illustration), §10.4 (popovers), §10.12 (tooltips, rewritten by this phase), §12 (motion), §13 (copy),
>    §14 (accessibility) and §17 (definition of done).
>
> When this brief and the code disagree, the code wins for **token values and existing APIs**, and this brief wins
> for **placement, behaviour and copy**. Report every disagreement in your evidence notes (§7). Don't guess.

---

## 1. Purpose and scope

Phase 28 makes the gestures a reader already uses understand reading. It adds no AI, and every new action is a
plain command that Phase 25 can later expose as a tool.

| Feature | In one sentence | Plan |
| --- | --- | --- |
| **Tooltips** | One drawn tooltip with keycaps replaces the browser's `title` everywhere | W1 |
| **Sentence selection** | Three clicks select a sentence, four a paragraph, and **Alt + Shift + → / ←** grow and shrink | W2 |
| **Margin-map scrub** | Dragging the margin map shows a preview card of where you'll land | W3 |
| **Second pass** | **Shift + H** dims everything except your own marks and walks you through them | W4 |
| **Colour meanings** | The five highlight colours can carry your names (*Claim*, *Method*…) everywhere they appear | W5 |
| **Lookup history** | Words you look up are kept on this device, grouped by day, with Save and Jump | W6 |
| **Placeholders** | **M** keeps your place with a paper slip at the page edge, up to three per document | W7 |
| **Smart page input** | The page field takes printed labels, sections, figures, `+5` and `60%` | W8 |
| **Drag out as a quote** | Dragging a passage into another app drops a formatted quote with its source | W9 |
| **Ink removal and recolour** | A deleted highlight erases the way it was drawn, and a recolour cross-fades | W10 |
| **Review stack** | The review card sits on a visible pile, and grades send it back or onto the done side | W11 |
| **Search ticks** | Margin-map search ticks settle in, and the current match glides | W12 |
| Release | Version 0.16.0, What's New, shortcuts, style guide v1.9 | plan WP13 |

**Direction** (plan §1). *The page responds to how you read, not to which button you find.*
- **Better gestures over new buttons.**
- **Your marks mean something.**
- **Motion tells the truth:** ink comes off the way it went on, and a preview shows where you'll land.
- **Everything is reachable without the mouse, and nothing only by keyboard.**

**Owner decisions that bind this phase** (don't reopen them):
- No sound, ambience or speech features of any kind. Nothing reads text aloud.
- Android is on hold. Nothing touches `android-port/`. Design for desktop: keyboard, pointer, wide and split
  windows. The mobile web layout must not regress: at ≤ 760px and on coarse pointers each feature falls back as its
  work order says.
- No built-in sample document, no streaks and no gamification. Onboarding stays the short First steps card.
- No PDF content editing. `/Subj` on exported annotations is annotation metadata, written only on export.
- No local AI models, embeddings or offline AI. Phase 28 calls no AI code (§4.1 rule 6).
- The plan's decisions D1–D13 stand, as refined by the rulings below. Roadmap decisions R1 (drawn tooltips) and R2
  (multi-click selection) are confirmed with the rulings ◆ in `delegation.md`.

**Non-goals** (plan §11): touch scrub, touch placeholders and pen input; per-document colour meanings or more than
five colours; syncing lookup history or placeholders; any AI behaviour; changing PDF page content.

## 2. Rulings: where the plan and the code disagree

The plan was written on 2026-12-19 from memory of the code. These rulings come from a survey of the code at
`cb0c72d`, rechecked at `eeebc03`. The owner confirmed the ◆ ones on 2026-12-20, so they are final. **An agent who follows the plan where
a ruling says otherwise has made a deviation.**

### 2.1 Tooltips (W1)

- **R1 ◆ The host is split in two.** The plan put the whole tooltip host in the entry. First-load JS has only 110 B
  of headroom under its guard, and the tooltip CSS alone is larger than the entry-CSS allowance. So:
  - `src/components/layout/tooltipHost.ts` is in the entry. It holds the delegated listeners, the timers, the warm
    window, the hide rules and the `TipSpec` parsing. It renders nothing and imports no React.
  - `src/components/layout/TooltipView.tsx` and `tooltip.css` are one lazy chunk. The host imports it on the first
    `pointerover` of a `[data-tip]` element, and prefetches it on idle 2 s after the first paint.
  - The first tooltip of a session waits for the chunk. The 500 ms show delay covers it on a warm cache. If the
    chunk isn't there when the delay ends, the tooltip shows as soon as it arrives, and never after the pointer has
    left.
  Nothing changes for the reader. Entry CSS growth for tooltips is **0 B**.
- **R2 No tooltip tokens exist.** Phase 16 proposed `--tooltip-bg` and `--tooltip-ink`, but they never shipped. Use
  the kit's `--raised`, `--ink`, `--muted`, `--elev-3` and keycap tokens. Add no token.
- **R3 The `title=` ratchet matches DOM attributes, not props.** There are **57** `title=` sites today (the plan
  said 56), and some of them are props named `title` on our own components, not DOM attributes. The guard test
  (`tests/phase28Guards.test.ts`, WP0) parses `src/**/*.tsx` with the TypeScript compiler API (JSX can span lines,
  so a regex isn't enough). It fails on a `title` attribute on an **intrinsic** element (a JSX tag starting with a
  lowercase letter) and on `IconButton`, which spreads its props onto a `<button>`
  (`AnnotationTools.tsx` passes one today). It allows `<title>` elements inside SVG and the `title` of an
  `<iframe>`. WP0 records the starting count. WP2 brings it to zero for every site it owns. The test then locks it
  at zero.
- **R4 The margin map stays `aria-hidden`.** It's a visual overview of what the outline, Notes and search panels
  already list accessibly. Its container `title` is removed. Its marks carry `data-tip` with
  `data-tip-placement="left"` for pointer users. The keyboard path to the same places is the panels and the page
  finder (W8).
- **R5 Shortcut hints come from one place.** `IconButton` derives both `aria-keyshortcuts` and `data-tip-keys`
  from its existing `shortcutHint` through `utils/platformKeys.ts`, so the tooltip, the accessible name and the
  shortcuts dialog never disagree.

### 2.2 Selection units (W2)

- **R6 ◆ Units come from the page text model, not a re-parse of the DOM.** The plan's `reconstructText` and
  `columnGutters` don't exist under those names. Phase 22's `PageTextModel` (`core/pdf/pageText.ts`) already
  holds every paragraph's cleaned text, its rect, and its sentences as offsets (`TextParagraph.sentences`).
  Phase 24's `spanRects` turns offsets into rects. So `selectionUnits.ts`:
  1. finds the paragraph whose rect contains the normalized click point;
  2. finds the sentence whose `spanRects` contain the point (the nearest one on that line, if the point falls in a
     gap);
  3. builds the DOM `Range` from the text-layer runs whose centres fall inside the unit's rects, in DOM order. The
     start and end offsets inside the first and last run come from matching the unit's first and last 16 characters
     (case-folded, with whitespace and soft hyphens removed) against the run's text.
  A sentence can't cross a paragraph or a column, because the model's paragraphs never do.
- **R7 The click is only taken when it can be honoured.** `mousedown` with `detail ≥ 3` calls `preventDefault()`
  **only** if `peekPageText` has the page's model and step 3 maps both ends. Otherwise the browser's own selection
  happens, and `loadPageText` starts so the next triple-click works. No click ever waits.
- **R8 Equations come from the layout, not the model.** Display maths is detected with
  `peekPageLayout(...).visualLines[].mathLike`. A triple-click on a math line selects the run of contiguous
  `mathLike` lines around it.
- **R9 Alt + Shift + → / ← go before the early return.** `getReaderShortcut`'s `altKey` branch returns as soon as
  Shift is down. WP1 adds `select-grow` and `select-shrink` above that return. They apply only when the current
  selection is inside a `.textLayer`. Anywhere else they return `undefined`, so text fields keep the browser's
  native behaviour.

### 2.3 Keys and commands (all work orders)

- **R10 ◆ Key matching.**
  - **'** and **Shift + '** match on `event.code === 'Quote'`. The plan matched `event.key`, but **Shift + '**
    produces `"` on US layouts and other characters elsewhere.
  - **M** matches `key === 'm'` with no modifiers.
  - **Shift + H** goes in the existing `shiftKey` branch, next to **Shift + S**.
  - None of them fires while an editable element has focus (`isEditable`), as for every reader key.
- **R11 One command registry, filled lazily.** WP1 writes `src/core/commands/`:
  - `types.ts`: the types in §3.2;
  - `registry.ts`: `register`, `get` and `list`;
  - `catalogue.ts`: every Phase 28 command as a static **descriptor** (name, label key, icon, shortcut hint, effect,
    and `load: () => import('./<module>')`).
  The palette, the shortcuts dispatcher and the menus read descriptors, so their entries exist before any feature
  code loads. Each feature work order replaces the body of the module its descriptors load (stubs from WP1, as in
  Phase 24). `core/commands` imports nothing from `core/translation`'s AI paths or any future AI module (guard
  test).

### 2.4 Margin map, scrub and search ticks (W3, W12)

- **R12 The current match comes in as a prop.** `MarginMap` receives `matches` but not which one is current. WP1
  adds `currentMatch?: number` to its props and passes it from `PdfViewer`, from the same source that feeds
  `matches`. WP6 renders it.
- **R13 Render priority is "lower runs first".** `renderScheduler` runs the lowest priority number first, and
  peeks use `PEEK_RENDER_PRIORITY = 100`. Scrub previews use **110**, so they run after peeks. "At most one in
  flight" is enforced by `scrubPreview.ts`'s own single-slot queue, because the scheduler's concurrency is shared.
- **R14 Tick identity.** A search tick's React key is `search:<pageNumber>:<matchIndex>`. Today it's
  `kind:color:y`, which changes on every zoom. A tick is "new", and so settles in, only when its key wasn't in the
  previous render's set.

### 2.5 Second pass (W4)

- **R15 The mask takes holes, not a skim plan.** `SkimLayer` draws `SkimBlock`s, and `SkimKind` is a frozen
  Phase 24 contract. WP9 changes `SkimLayer` to draw `MaskHole`s (§3.2) from a `holesFor(page)` prop. Skim passes
  holes adapted from its own plan, so every skim test passes **unedited**. Second pass passes holes from
  `planAnnotationPass`.
- **R16 Skim and second pass exclude each other in the store.** WP1 makes `startSkim` end the pass and
  `startPass` end skim, in `skimView.ts` and the new `passView.ts`. Second pass suspends the lamp exactly as skim
  does, and never writes the lamp preference (Phase 24 R33).

### 2.6 Colour meanings (W5)

- **R17 ◆ Meanings are their own synced record, not a reader preference.** The plan put them in
  `ReaderPreferences`. But reader preferences sync as **one object, newest export wins** (`mergePreference` in
  `syncMerge.ts`), and a v0.15 sanitizer (`sanitizeReaderPreferences` in `backup.ts`) silently drops every field
  it doesn't know. A v0.15 device that synced after you named your colours would erase the names everywhere. So:
  - meanings live in the settings key `colorMeanings` as `{ meanings, updatedAt }`;
  - they travel as a new snapshot field `data.colorMeanings`, merged by their own `updatedAt`
    (`mergeColorMeanings`, §3.2), like Phase 23's collections;
  - a v0.15 device that syncs drops the field from the remote, and the next v0.16 sync puts it back, because the
    local record is newer than nothing. WP1 tests that round trip.
- **R18 `/Subj` is written by the export path only.** `exportPdf.ts` writes the meaning into each exported
  annotation's `/Subj`, behind a switch that's on by default (`meanings.pdfSubject`). Import ignores `/Subj`.
  `AnnotationRecord` doesn't change.

### 2.7 Lookup history (W6)

- **R19 Lookups are recorded in the translation store, not in components.** The record is written in
  `useTranslationStore`'s `onResult`, only for runs started by `select()` (a page selection), when
  `result.cleanedText` is ≤ 4 words or one Han term of ≤ 8 characters. The source maps like this:

  | `result.source` (or `cachedSource` for `cache`) | `LookupRecord.source` |
  | --- | --- |
  | `offline`, `custom-dict` | `dictionary` |
  | `online-dict`, `online-mt` | `online` |
  | `ai` | `ai` |

- **R20 Backups extend the reading-statistics block.** `ReadingStatsBackup` gains `lookups?: LookupRecord[]`. It's
  written only when *Include reading statistics* is ticked, and that checkbox's label changes
  (`backup.includeReadingStats`, strings). Sync never carries lookups.
- **R21 The gloss in a row is offline.** It comes from the bundled core lexicon (`core/translation/coreLexicon.ts`)
  and is never fetched. A term the lexicon lacks shows no gloss line, and the row keeps its height.

### 2.8 Placeholders (W7)

- **R22 Placeholders ride in the tab session.** `readTabSession` (`useReaderStore.tsx`) only checks
  `documentIds`, so a new optional `placeholders` field is safe for older builds. WP1 adds the field and its
  sanitizer. Phase 29 extends the same session with the window tree.
- **R23 ◆ The slip is on the outer edge.** On a single page it's the right edge. In a two-page spread it's the
  outer edge of whichever page the placeholder is on (left edge on the left page). In right-to-left documents the
  sides mirror.

### 2.9 Page input and quotes (W8, W9)

- **R24 The field is already text.** `PageNumber` (`TopBar.tsx`) already has `type="text"`. Only `inputMode`
  changes to `text`, and the `[^0-9]` filter goes. The field's width formula and `RollingDigits` overlay stay.
- **R25 Page labels move to one cache.** `getPageLabels()` is cached inside `core/text/quote.ts` today. WP1 moves
  it into `core/pdf/pageLabels.ts`, and `quote.ts` imports it. The page finder and the drag-out source use the
  same cache.
- **R26 The drag image is built synchronously.** `setDragImage` must run inside `dragstart`, so the off-screen
  card is created with what's already in memory. If `loadQuoteSource` hasn't resolved for that document, the
  payload uses the cleaned text without a source line (plan W9 feedback rule).

### 2.10 Kit and release

- **R27 The kit README's file map was wrong.** It numbered work packages differently from the plan, and named
  `src/` paths that don't exist (`components/ui/`, `components/translate/`, `components/vocabulary/`,
  `components/settings/`, `LexiIcons.tsx`). The README has been corrected to match §3.1. Where a kit comment and
  §3.1 still disagree, §3.1 wins.
- **R28 Icons go into a new `src/components/icons/craft.tsx`**, through `design/phase28/tools/build-icons.mjs`, as
  Phase 23's went into `icons/library.tsx`: each export keeps `/*#__PURE__*/`, so an icon is only bundled where it
  is used. `icons/index.tsx` holds the shell's own icons, and nothing is added to it. There is no `LexiIcons.tsx`.
- **R30 No Phase 28 rule goes into entry CSS by accident.** `src/styles/annotations.css` is imported by `main.tsx`,
  so it is entry CSS, and WP10's ink rules (about 1.7 kB) are larger than the room under the cap. They go into a
  new `src/components/viewer/ink.css`, imported by `AnnotationLayer.tsx` (reader chunk). The existing ink-on
  rules stay where they are. Likewise the three popover lines each import their own small stylesheet
  (`selectionUnitLabel.css`, `colorHintLine.css`, `lookupTimesLine.css`, next to their components), because
  the popover's base rules are in entry CSS. Check `dist/index.html` and the entry CSS size after every build.
- **R29 Version.** `0.16.0` (roadmap R6). WP13 bumps `package.json`, writes What's New and the style guide v1.9.

## 3. Architecture

### 3.1 Module map and owners

Every file has one owner. Shared files are listed in §5.3.

| File | Owner | Kind |
| --- | --- | --- |
| `src/core/phase28Contracts.ts` | WP1 | NEW · the frozen seams (§3.2) |
| `src/core/commands/types.ts`, `registry.ts`, `catalogue.ts` | WP1 | NEW · registry and descriptors (R11) |
| `src/core/commands/location.ts` | WP4 | NEW · `resolve_location` (stub from WP1) |
| `src/core/commands/selection.ts` | WP3 | NEW · `sentence_at`, `paragraph_at`, `span_for_quote` (stub from WP1) |
| `src/core/commands/placeholders.ts` | WP5 | NEW · drop, lift, go to (stub from WP1) |
| `src/core/commands/annotations.ts` | WP9 | NEW · `get_color_meanings`, `plan_annotation_pass` (stub from WP1) |
| `src/core/commands/lookups.ts` | WP11 | NEW · `recent_lookups` (stub from WP1) |
| `src/core/commands/quote.ts` | WP7 | NEW · `format_quote` (stub from WP1) |
| `src/core/text/selectionUnits.ts` | WP3 | NEW · pure (R6) |
| `src/core/text/pageQuery.ts` | WP4 | NEW · pure parser |
| `src/core/pdf/pageLabels.ts` | WP1 | NEW · shared cache (R25) |
| `src/core/pdf/passPlan.ts` | WP9 | NEW · pure |
| `src/core/pdf/scrubPreview.ts` | WP6 | NEW |
| `src/core/pdf/exportPdf.ts`, `src/core/storage/exporters.ts` | WP8 | CHANGED · `/Subj`, group by meaning |
| `src/core/storage/lookupHistory.ts` | WP1 | NEW · device-local store, caps, merge |
| `src/core/storage/colorMeanings.ts` | WP1 | NEW · storage, sanitizer, `mergeColorMeanings` |
| `src/core/storage/db.ts`, `backup.ts`, `syncMerge.ts`, `src/types/*` | WP1 | CHANGED · §3.3 |
| `src/core/text/quote.ts` | WP1 | CHANGED · imports `pageLabels.ts` |
| `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts` | WP1 | CHANGED · every new key (R9, R10) |
| `src/components/layout/tooltipHost.ts` | WP2 | NEW · entry (R1) |
| `src/components/layout/TooltipView.tsx`, `tooltip.css` | WP2 | NEW · lazy (R1) |
| `src/components/layout/controls.tsx` | WP2 | CHANGED · `IconButton` and the other `title` sites in it |
| Every other file with a DOM `title=` | WP2 | CHANGED · `data-tip` only, nothing else in those files |
| `src/components/viewer/textSelectionManager.ts` | WP3 | CHANGED · multi-click, grow and shrink |
| `src/components/translation/SelectionUnitLabel.tsx`, `selectionUnitLabel.css` | WP3 | NEW (stubs from WP1, R30) |
| `src/components/layout/PageFinder.tsx`, `pageFinder.css` | WP4 | NEW · lazy |
| `src/components/layout/TopBar.tsx` | WP4 | CHANGED · `PageNumber` only |
| `src/components/viewer/PlaceholderSlips.tsx`, `placeholders.css` | WP5 | NEW (stub from WP1) |
| `src/store/placeholdersView.ts` | WP1 | NEW · state, persistence, slots |
| `src/components/viewer/MarginMap.tsx`, `src/styles/navigation.css` (margin-map rules) | WP6 | CHANGED |
| `src/components/viewer/ScrubCard.tsx`, `scrub.css` | WP6 | NEW · lazy |
| `src/components/viewer/useDragQuote.ts`, `dragQuote.css`, `src/core/text/dragQuote.ts` | WP7 | NEW (hook stub from WP1) |
| `src/components/annotations/ColorMeaningsEditor.tsx`, `meanings.css` | WP8 | NEW · lazy |
| `src/components/annotations/meaningTag.css` | WP8 | NEW · the tag on Notes rows and the popover, imported by `AnnotationsPanel.tsx` and `AnnotationPopover.tsx` |
| `src/components/annotations/AnnotationsPanel.tsx`, `AnnotationPopover.tsx`, `ColorDot.tsx` | WP8 | CHANGED (WP7 adds the row drag props first, §5.3) |
| `src/components/translation/ColorHintLine.tsx`, `colorHintLine.css` | WP8 | NEW (stubs from WP1, R30) |
| `src/components/layout/SettingsDialog.tsx` (Papers › Highlight colours) | WP8 | CHANGED |
| `src/components/viewer/SkimLayer.tsx` | WP9 | CHANGED · holes (R15) |
| `src/components/viewer/pass/` (`PassChip.tsx`, `usePassKeys.ts`, `pass.css`) | WP9 | NEW (chip stub from WP1) |
| `src/store/passView.ts`, `src/store/skimView.ts` | WP1 | NEW / CHANGED · exclusion (R16) |
| `src/components/viewer/AnnotationLayer.tsx` | WP10 | CHANGED · ghosts, recolour, comment preview |
| `src/components/viewer/ink.css` | WP10 | NEW · ink lift and recolour (R30) |
| `src/store/useAnnotationStore.tsx` | WP1 | CHANGED · leaving and recolour timestamps (§3.2), memory only |
| `src/components/translation/LookupHistory.tsx`, `lookups.css` | WP11 | NEW · lazy |
| `src/components/translation/TranslatePanel.tsx` | WP11 | CHANGED |
| `src/components/translation/LookupTimesLine.tsx`, `lookupTimesLine.css` | WP11 | NEW (stubs from WP1, R30) |
| `src/store/useTranslationStore.tsx` | WP11 | CHANGED · recording (R19) |
| `src/components/layout/VocabularySettings.tsx` | WP11 | CHANGED · *Keep lookup history* |
| `src/components/vocab/ReviewDeck.tsx`, `ReviewDeck.css`, `reviewDeckState.ts` | WP12 | CHANGED |
| `src/components/viewer/PdfViewer.tsx` | WP1 | CHANGED · mounts only (§5.3) |
| `src/components/translation/SelectionPopover.tsx` | WP1 | CHANGED · three stub slots only |
| `src/components/layout/CommandPalette.tsx` | WP1 | CHANGED · reads the registry |
| `src/components/icons/craft.tsx` | WP0 | NEW · the four kit icons (R28) |
| `src/components/ornaments/art/spot-color-meanings.svg`, `empty-second-pass.svg`, `spot-lookup-history.svg` | WP8, WP9, WP11 | NEW · exported by `design/phase28/tools/export-art.mjs` |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0 (WP13: `whatsNew.*`) | CHANGED |
| `design/STYLE_GUIDE.md`, `ShortcutsModal.tsx`, `package.json`, the guard ratchets | WP13 | CHANGED |

**Chunks.** The tooltip host (`tooltipHost.ts`) is the only addition to the first-load set. Everything else goes
into the reader chunk or a lazy child chunk:
- `selectionUnits`, `placeholdersView`, the slips, `useDragQuote` and the ghost rules are in the reader chunk;
- `TooltipView`, `PageFinder` + `pageQuery`, `ScrubCard` + `scrubPreview`, `pass/` + `passPlan`,
  `LookupHistory`, `ColorMeaningsEditor` and the command modules load on first use.

### 3.2 The seams (`src/core/phase28Contracts.ts`, frozen by WP1)

The plan's §3.2 types stand. These are added or changed. WP1 commits the file first, in its own commit, and copies
the final signatures into its notes.

```ts
import type { AnnotationColor, AnnotationRecord, NormalizedRect, PageTextModel } from '../types';
import type { PageTextLayout } from './pdf/extractParagraphs';

// ── Tooltips (R1) ────────────────────────────────────────────────────────────────────────
export type TipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';
export interface TipSpec { label: string; keys?: string; detail?: string; placement?: TipPlacement; preview?: string }
/** data-tip, data-tip-keys, data-tip-detail, data-tip-placement on any element. */
export type ReadTipSpec = (element: Element) => TipSpec | undefined;
/** For surfaces that compute their tip on the fly (the highlight comment preview, W1 extra). */
export interface TooltipHost {
  show(anchor: Element | DOMRect, spec: TipSpec, options?: { immediate?: boolean }): void;
  hide(): void;
  readonly warm: boolean;                          // inside the 600 ms warm window
}

// ── Commands (R11) ───────────────────────────────────────────────────────────────────────
export type CommandEffect = 'read' | 'navigate' | 'session' | 'write';
export interface CommandDescriptor {
  name: string;                                    // snake_case, e.g. 'drop_placeholder'
  labelKey: string;                                // i18n key
  icon?: string;                                   // icon export name
  shortcut?: string;                               // platformShortcut() hint syntax
  effect: CommandEffect;
  palette: boolean;                                // listed in the command palette
  load: () => Promise<{ run: (args: unknown, ctx: CommandContext) => Promise<unknown> }>;
}
export interface CommandContext { documentId?: string; paneId?: string; locale: string; signal?: AbortSignal }
export class CommandError extends Error { constructor(readonly code: 'no-document' | 'not-found' | 'invalid' | 'aborted', message?: string) { super(message ?? code); } }

// ── Selection units (R6–R8) ──────────────────────────────────────────────────────────────
export type SelectionUnit = 'word' | 'sentence' | 'paragraph';
export interface UnitSpan { paragraph: number; start: number; end: number; rects: NormalizedRect[] }
export type UnitAt = (model: PageTextModel, layout: PageTextLayout | undefined, point: { x: number; y: number },
  unit: Exclude<SelectionUnit, 'word'>) => UnitSpan | undefined;
export type RangeForUnit = (layer: HTMLElement, span: UnitSpan, model: PageTextModel) => Range | undefined;

// ── Locations (plan §3.2 unchanged: LocationKind, LocationCandidate, PageQuery, ParsePageQuery, ResolveLocation) ──

// ── Colour meanings (R17) ────────────────────────────────────────────────────────────────
export type ColorMeanings = Partial<Record<AnnotationColor, string>>;   // trimmed, 1–24 chars, no newlines, unique
export interface ColorMeaningsRecord { meanings: ColorMeanings; updatedAt: number }
export type SanitizeColorMeanings = (raw: unknown) => ColorMeaningsRecord | undefined;
export type MergeColorMeanings = (a?: ColorMeaningsRecord, b?: ColorMeaningsRecord) => ColorMeaningsRecord | undefined;

// ── Annotation pass and the shared mask (R15) ────────────────────────────────────────────
export interface MaskHole { id: string; pageNumber: number; rects: NormalizedRect[]; order: number; color?: AnnotationColor }
export interface PassStop extends MaskHole { annotationId: string; color: AnnotationColor; comment?: string }
// PlanAnnotationPass as in the plan, returning PassStop[] in reading order.

// ── Placeholders (R22) ───────────────────────────────────────────────────────────────────
export interface Placeholder { id: string; documentId: string; slot: 1 | 2 | 3; page: number; y: number; createdAt: number }
export const MAX_PLACEHOLDERS = 3;
export interface TabSessionV2 {                    // lexipdf:session-tabs
  documentIds: string[]; activeDocumentId: string | null; deskOpen: boolean;
  placeholders?: Record<string, Placeholder[]>;    // by documentId; Phase 29 adds `windows`
}

// ── Lookup history (R19, R20) ────────────────────────────────────────────────────────────
// LookupRecord, LOOKUP_HISTORY_CAP (500) and LOOKUP_HISTORY_DAYS (180) as in the plan.
export type LookupSource = 'dictionary' | 'online' | 'ai';
export type ShouldRecordLookup = (cleanedText: string) => boolean;   // ≤ 4 words, or one Han term ≤ 8 chars

// ── Ink ghosts (W10) ─────────────────────────────────────────────────────────────────────
export interface LeavingAnnotation { record: AnnotationRecord; at: number }          // kept 320 ms, memory only
export interface RecolouredAnnotation { id: string; previous: AnnotationColor; at: number }   // kept 320 ms

// ── Drag out (W9) ────────────────────────────────────────────────────────────────────────
export const QUOTE_MIME = 'application/x-lexipdf-quote';
export interface QuotePayload { documentId: string; page: number; rects: NormalizedRect[]; quote: string; annotationId?: string }

// ── Scrub preview (R13) ──────────────────────────────────────────────────────────────────
export const SCRUB_RENDER_PRIORITY = 110;
export interface ScrubPreview { request(page: number, band: { top: number; height: number }): Promise<ImageBitmap | undefined>; clear(): void }
```

### 3.3 Data, sync and backup

| Data | Where | Synced | Backup | Migration |
| --- | --- | --- | --- | --- |
| `ColorMeaningsRecord` | settings key `colorMeanings`; snapshot `data.colorMeanings` | Yes, merged by its own `updatedAt` (R17) | Yes | None. Absent = no meanings |
| `LookupRecord[]` | settings key `lookupHistory` | No | Only with *Include reading statistics* (R20) | None |
| Placeholders | `lexipdf:session-tabs` `placeholders` | No | No | None. A session without the field still parses |
| Ghosts | annotation store memory, ≤ 320 ms | — | — | — |

No IndexedDB version change. No change to `AnnotationRecord`, so annotation sync and PDF import are untouched.

## 4. Rules for every work order

Breaking a rule is a defect even when the feature works.

### 4.1 Product rules

1. **The page is the reader's.** Nothing new is drawn over the page's text except second pass's shade (which the
   reader turned on), the existing highlights, and the ghosts of highlights being removed. Slips, ticks, the scrub
   card, the page finder and tooltips sit in the desk or float above the chrome.
2. **Nothing moves.** Opening a tooltip, the page finder, the scrub card, a chip or a slip, revealing a review
   answer, or starting second pass keeps every other element where it was (§4.2).
3. **The reader decides.** Nothing is saved, synced, exported or fetched without the reader's action. Lookup
   history records only what the reader looked up, and can be turned off and cleared. Suggested meanings fill only
   on a click.
4. **Calm by default.** A reader who never triple-clicks, scrubs or opens a finder loads none of their code.
5. **Clay is the reader's own mark:** the placeholder slip's top edge and notch, the current search tick's outline,
   the page finder's selected-row rule, and the focus ring. Annotation colours stay the annotations'. Clay never fills a
   surface.
6. **No AI.** No Phase 28 module imports translation AI paths, Ask, or anything under a future `ai/` folder. The
   commands are ready for Phase 25 and call nothing.

### 4.2 Stable layout

Nothing in this phase inserts rows or columns into the shell grid (style guide §4.5). Every new element reserves its
box before its content arrives:
- **Tooltips, the page finder, the scrub card and the drag image** are positioned layers (`position: fixed` or
  absolute in a positioned ancestor) at the stacking bands of style guide §6.3.
- **The selection unit label** replaces the popover header's existing text for 1.2 s, in the same box.
- **The second-pass chip** uses the existing tool-chip slot. Its comment line floats below the chip.
- **The review stack** is reserved in the card's minimum height (plan W11).
- **Lookup rows** reserve the gloss line's height whether or not a gloss exists (R21).
- **The popover's *Looked up 3 times* line** uses the footer row that already exists.
- **CLS = 0** for every interaction in a work order's acceptance list, **measured in Chromium only**. Record every
  entry, including those with `hadRecentInput`. The snippet is in §9.

### 4.3 Loading and weight

**Baseline**, measured by the lead at `cb0c72d` and again at `eeebc03` with identical results (WP0 re-measures on
`phase28-craft` and records the official figures):

| Measure | Value | Limit |
| --- | --- | --- |
| Entry JS (`index-*.js`) | 219,881 B | `< 500,000 B` (hard) |
| First-load JS: entry plus every preloaded JS, minus `en-*.js` and `message-*.js` | 756,626 B | guard 756,736 B in `tests/phase6Pwa.test.ts` (110 B headroom) |
| Entry CSS | 131,371 B | ≤ **132,960 B** in `tests/phase17Details.test.tsx` (1,589 B of room) |

| Budget | Limit | Checked by |
| --- | --- | --- |
| First-load JS growth | ≤ **2,048 B** for the phase, all of it WP2's tooltip host. WP1 raises the guard to 758,784 B **in its own commit**, with a comment naming this brief. WP13 ratchets it down to the measured result rounded up to the next 256 B | `tests/phase6Pwa.test.ts` |
| Entry CSS growth | **0 B** planned. ≤ 256 B allowed in total, to WP1 (a mount that needs a rule before its chunk loads) and WP4 (the page field's wheel cursor, ≤ 64 B) only. Each records its bytes (R30) | `tests/phase17Details.test.tsx` |
| Reader chunk growth | ≤ **14 kB** gzip in total (selection units, placeholders store and slips, drag, ghosts, map changes) | build output |
| Tooltip view chunk | ≤ **3 kB** gzip (view and CSS) | build output |
| Page finder chunk | ≤ **6 kB** gzip (`PageFinder`, `pageQuery`, CSS) | build output |
| Scrub chunk | ≤ **5 kB** gzip (`ScrubCard`, `scrubPreview`, CSS) | build output |
| Second-pass chunk | ≤ **4 kB** gzip (`pass/`, `passPlan`) | build output |
| Lookup history chunk | ≤ **5 kB** gzip | build output |
| Meanings editor chunk | ≤ **3 kB** gzip | build output |
| Service worker `CORE_ASSETS` | No Phase 28 lazy chunk listed | `tests/phase6Pwa.test.ts`, `dist/index.html` |

- Reach every lazy surface with a dynamic `import()`. One static import from a shell module pulls a chunk into the
  preloads. Check `dist/index.html` after every build.
- lucide icons are imported **inside** the lazy chunks that use them. Shell menus and palette descriptors name
  icons as strings (R11), so the icons load with the menus.

### 4.4 Performance

| Work | Budget |
| --- | --- |
| Tooltip show | ≤ 2 ms scripting per show. One host node. No layout read on `pointermove` except when the target changes |
| Selection expansion | ≤ 4 ms on a page of 1,500 spans (`LEXIPDF_PERF=1`). An ordinary click does no work beyond checking `event.detail` |
| Scrub | 60 fps while dragging on a 300-page document. ≤ 1 preview render in flight. LRU ≤ 16 bitmaps and ≤ 8 MB |
| Second pass | Plan ≤ 4 ms per page. Mask updates only for pages in the render window |
| Page finder | Parse ≤ 1 ms. Candidates ≤ 16 ms for outline and labels. The figure index may take longer: show `pageFinder.looking` |
| Lookup history | ≤ 500 records (about 150 KB). At most one IndexedDB write per 2 s |
| Ghosts | ≤ 200 rects per page, removed after 320 ms |
| Long tasks | None over 50 ms from Phase 28 code during scroll, scrub or selection |
| PDF canvas | **Zero** extra `PdfPage` draws from any feature. Existing render-count tests pass **unedited** |

Timing assertions use `tests/budget.ts`. The default suite must pass three runs in a row with no flags. WP13 adds
Phase 28's perf files to the `test:perf` script.

### 4.5 Motion

- Every animation is specified in [`motion/spec.md`](motion/spec.md), and its CSS is in
  `motion/phase28.next.css`. Durations and curves come only from `motion.css` tokens
  (`tests/phase15MotionTokens.test.ts`). Animate opacity, transform and clip-path only.
- Each keyframe goes in the stylesheet of the component that uses it, **with its reduced-motion block** and, where
  the spec says so, its `html[data-delights="off"]` block (*Small touches*). Don't create a shared Phase 28 motion
  file in `src/`.
- Both reduced-motion paths (`html[data-motion="reduced"]`, and the system setting while Motion follows the system)
  stop all travel. Each row of the spec says what's left: a `--dur-1` fade or the end state at once. Leaving nodes
  are removed by a fallback timer, because `animationend` may never fire (spec §1 rule 2).
- No sound. Ever.

### 4.6 Colour, type and shape

- Colours only from tokens and the annotation colour variable (`--annotation-rgb`). **No hex in components**
  (guard test, WP0).
- No new tokens. If a work order finds it needs one, it stops and asks.
- No new radii, font sizes, weights above 560, z-index values outside the §6.3 bands, or off-grid spacing without
  `/* optical */`. The spacing ratchet (`node design/phase19/tools/spacing-audit.mjs`) must not grow.
- **Serif** for content: lookup terms, quote text, the comment preview, the scrub card's section title. **Sans** for
  controls, counts, labels, keycaps, folios, chips and hints.
- Icons from the kit (R28) or lucide as plan §5 lists, with `currentColor`. `Sparkles` never: nothing here is AI.

### 4.7 Accessibility

- The tooltip never duplicates an accessible name. The host sets `aria-describedby` only when a tip has a `detail`,
  pointing at a visually hidden twin that stays mounted.
- Every shortcut is exposed as `aria-keyshortcuts` on its control (R5).
- The page finder is a combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`) with
  a `listbox` of `option`s.
- Second pass announces its state through the skim announcer (`pass.on`, `pass.off`), and each stop through
  `pass.stopAria`.
- Lookup rows are a list. Row actions are buttons reachable by Tab, with names.
- The colour meanings editor labels each field with `meanings.fieldAria`.
- Dragging is an enhancement. *Copy as quote* stays the keyboard and screen-reader path (plan W9).
- Every new control is reachable by keyboard, has a visible focus ring and an accessible name, and has a hit area
  ≥ 32 × 32 (44 on coarse pointers). Run `design/phase18/tools/hit-audit.js` on each surface you change.
- Contrast: `python3 design/phase28/tools/contrast.py` re-checks every Phase 28 pair (tooltip text, keycap, slip
  number, meaning tag, lookup meta, scrub card text, current-tick outline, pass ring) and fails on a miss.

### 4.8 Copy

- **Every new string is already written** in [`copy/strings.md`](copy/strings.md). WP0 adds all of them. No other
  work order edits the i18n files, except WP13 for the two `whatsNew.*` values.
- If you need a string that isn't in the table, stop and ask. If the owner isn't available, add nothing: use the
  nearest existing key and list the gap under **Open questions**.
- Numbers, percentages and dates are formatted by the caller with `Intl`.

### 4.9 Data safety

- Every write goes through the existing queued stores and WP1's accessors. No component writes IndexedDB or
  `localStorage` directly.
- No migration rewrites user data. Every new field is optional and read with a fallback.
- Removing a lookup, clearing lookups, lifting the oldest placeholder and clearing placeholders are undoable.
- **PDF text is untrusted.** Quotes, snippets, headings, labels and lookup sentences are rendered as **text**,
  never as HTML. The drag-out `text/html` payload escapes every character it inserts (`&`, `<`, `>`, `"`, `'`).

### 4.10 Files you must not touch

- `android-port/`, `public/`, `design/phase16/` to `design/phase24/` (read-only references), `vite.config.ts`,
  `tsconfig.json`, and `package.json` / `package-lock.json`. Phase 28 adds no dependencies. WP13 alone bumps the
  version and extends `test:perf`.
- The PDF rendering path in `PdfPage.tsx`, and `wordGeometry.ts`.
- `design/phase28/` is the brief. Work orders don't edit it, except WP0 (`tools/make-paper.mjs`) and each work order's own `evidence/WP<n>/`.
- **Owner changes in flight.** If `git status` shows modified files you didn't change when you start (other than
  the untracked `.claude/` and `android-port/`), stop and ask. Never revert, reformat or commit someone else's
  changes.

## 5. Work orders and sequencing

### 5.1 The work orders

| WP | Title | Wave | Depends on | Plan |
| --- | --- | --- | --- | --- |
| **0** | Copy, icons, guards, test paper and baseline | 1 | — | Appendix A, §9 |
| **1** | Contracts, storage, commands and shell seams | 1 | — | §3, D4, D6, D8 |
| 2 | Tooltip host and the `title` migration | 2 | 0, 1 | W1 |
| 3 | Sentence and paragraph selection | 2 | 0, 1 | W2 |
| 4 | Smart page input | 2 | 0, 1 | W8 |
| 5 | Placeholders | 2 | 0, 1 | W7 |
| 6 | Margin map: scrub, ticks, notches | 2 | 0, 1 | W3, W12 |
| 7 | Drag out as a quote | 2 | 0, 1 | W9 |
| — | **Checkpoint A**: wave 2 merged, full suite green, the owner may ask the lead to review | 2–7 | — | — |
| 8 | Colour meanings | 3 | 0, 1; 7 merged | W5 |
| 9 | Second pass | 3 | 0, 1; 6 and 8 merged before its evidence | W4 |
| 10 | Ink removal, recolour and comment preview | 3 | 0, 1, 2 | W10, W1 extra |
| 11 | Lookup history | 3 | 0, 1 | W6 |
| 12 | Review stack | 3 | 0 | W11 |
| **13** | Release and cross-check | 4 | all | WP13 |

### 5.2 Waves

```
 wave 1   WP0 ─┐
          WP1 ─┴─► merge both                       ("the seams")
 wave 2   WP2 · WP3 · WP4 · WP5 · WP6 · WP7          ("hands": parallel, disjoint files)
          ── checkpoint A ──
 wave 3   WP8 first · then WP9 · WP10 · WP11 · WP12   ("marks": all start together; merge WP8 first, WP9 last)
 wave 4   WP13
```

- **Wave 1** has no visible change, except that the palette lists the new commands (their stubs announce nothing
  and do nothing until wave 2).
- **Wave 2** builds the reading gestures. Each work order fills its own stubs and files.
- **Wave 3** builds the marks. WP8 merges first, because WP9 filters by meaning and WP8 owns the Notes panel after
  WP7's drag props. WP9 merges last, after merging `phase28-craft`, so its screenshots show meanings and the
  map's pass dimming.
- **Wave 4:** WP13.

### 5.3 Shared files

| File | Owners | Rule |
| --- | --- | --- |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0; WP13 (`whatsNew.*` values only) | Nobody else |
| `src/components/viewer/PdfViewer.tsx` | WP1 | WP1 mounts every stub (slips, the drag hook, the pass layer props, `currentMatch`). Later work orders edit only their own components |
| `src/components/translation/SelectionPopover.tsx` | WP1 | WP1 mounts `SelectionUnitLabel` (WP3), `ColorHintLine` (WP8) and `LookupTimesLine` (WP11). Their owners edit only those files |
| `src/components/annotations/AnnotationsPanel.tsx` | WP7 (row drag props, one block), then WP8 | WP8 starts after WP7 has merged (wave order) |
| Every file with a DOM `title=` | WP2 | WP2 changes only the attribute. If another work order owns the file, WP2 goes first (wave 2 order inside the file doesn't matter: the edits are single attributes) and the other rebases its block by merging `phase28-craft` |
| `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts` | WP1 | Later orders register handlers through the command modules, never by editing the switch |
| Stub files (§3.1) | WP1 creates them; owners replace the bodies | Props and exported names don't change without the owner |
| `src/types/*`, `db.ts`, `syncMerge.ts`, `backup.ts`, the seams | WP1 | Later orders that need a contract change ask the owner |
| `tests/fixtures/paper28.ts` | WP0 creates it | WP3, WP4, WP6, WP9 import it and don't edit it |
| `design/STYLE_GUIDE.md`, `ShortcutsModal.tsx`, `package.json` | WP13 | — |
| Older tests | The order whose change makes the test wrong | List each edit in your notes. Render-count, page-geometry and skim tests are never edited |

### 5.4 Tests

Each work order adds its own files, named `tests/phase28<Area>.test.ts(x)`, as its work order lists. Plan §9 maps
onto them. Every order also runs the **whole** suite three times in a row, all green, with no flags.

**Known load-sensitive tests at the baseline.** At `eeebc03`, with nothing else running, two full runs failed four
and then one of these four files, and each passed when run alone:
- `tests/phase12LampAndRuler.test.tsx` (the lamp re-target timing);
- `tests/phase17Details.test.tsx` and `tests/phase9MobileUi.test.tsx` (`main` "PDF pages" not found in time);
- `tests/phase19Labels.test.tsx` (the palette's On/Off state asserted before it updates).

They are older than this phase and are not yours to fix: don't edit them. A full run counts as green if the only
failures are in these four files **and** each failing file then passes alone (`npx vitest run <file>`). Record
every run in your notes under **Test runs** (§7 skeleton): which of these files failed, and the rerun result. Any other failure, or one of
these failing alone, counts as a real failure. The lead's review tracks how often they appear.

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build` and `npx vitest run` pass, the last three times in a row with no flags.
   `npm run test:perf` passes, with Phase 28's files added by WP13.
2. The §4.3 budgets hold. Each work order records first-load JS, entry CSS and its new chunks, before and after.
3. Plan §8's acceptance criteria 1–12, as amended by the rulings, all hold. WP13's checklist restates them.
4. CLS = 0 (Chromium) for every interaction in the acceptance lists. Zero extra `PdfPage` draws.
5. Paper, Sepia and Dark at 1440 × 900 (and 1024 or 760 wide where stated), in English and Chinese, match the board
   scenes. Both reduced-motion paths show end states. *Small touches* off removes the flourishes the spec lists.
   High contrast and forced colours keep every surface legible.
6. `python3 design/phase28/tools/contrast.py` exits 0. `hit-audit.js` reports nothing new under 32 px. The spacing
   ratchet doesn't grow.
7. The guards pass:
   - no DOM `title=` outside the allowlist (R3);
   - no hex in components;
   - no `Sparkles` in Phase 28 files;
   - no sound or speech code;
   - no `innerHTML` / `dangerouslySetInnerHTML` in Phase 28 files;
   - no AI imports in `core/commands` (R11);
   - `android-port/` untouched;
   - en and zh-CN key sets equal, and no Chinese string ending with `。`.
8. WP13 is done:
   - version `0.16.0` and What's New;
   - `ShortcutsModal` lists Shift + H, M, ', Alt + Shift + arrows and the multi-click units;
   - style guide v1.9: §10.12 tooltips rewritten, §7.3 the four icons, §9.7 the slip, §10 the page finder, scrub
     card and lookup rows, §12 the motion rows;
   - `resolutions/28-phase28-resolution.md`, written in Chinese like the others.

## 7. Evidence each work order leaves for review

Each work order commits a folder:

```
design/phase28/evidence/WP<n>/
  notes.md                        what was built, deviations, approvals, sizes, performance, CLS, tests
  <state>--<theme>--<locale>.png  1440 × 900 unless stated; theme ∈ paper|sepia|dark; locale ∈ en|zh
  <state>--reduced.png            for anything with motion: the end state under reduced motion
  <state>--hc.png                 where the work order asks for high contrast or forced colours
  <state>--board-vs-app.png       side by side with the board scene, where the work order asks
```

- Screenshots come from the real app (`npm run dev`, the `vite-dev` entry in `.claude/launch.json`) at 1×.
- `notes.md` uses this skeleton, in this order. Write "None" under a heading that has nothing, rather than dropping
  it. **An unlisted deviation counts against the work order.** A change approved by anyone other than the owner (or
  by a ruling in this brief) is a deviation.

  ```markdown
  # WP<n> · <title>
  <three-line summary: what was built, where, and its state>

  ## Deviations
  | Brief or plan said | I did | Why |

  ## Approvals
  | Asked | Answered by | Answer |

  ## Open questions
  <what you asked the owner that is still open>

  ## Contracts
  <for WP1: the frozen signatures. For others: every contract you consumed, and any you needed changed>

  ## Sizes
  First-load JS / entry CSS before → after (bytes); new chunks with raw and gzip sizes; CORE_ASSETS unchanged: yes/no

  ## Performance
  <the measurements your work order asks for, with the budget run's output. "Not applicable" if none>

  ## Layout shift
  | Interaction | Browser | Entries | CLS total |

  ## Tests
  New files and test names; older tests edited and why; three full runs green: yes/no

  ## Test runs
  | Run | Result | Known load-sensitive failures (§5.4) | Each passed alone |

  ## Temporary edits for evidence
  Every local hack used to reach a state, and confirmation that none was committed

  ## Evidence index
  Each PNG and what it shows
  ```
- If an acceptance criterion can't be shown in the browser, say how you verified it instead: a unit test, a fixture
  or a clock override.

## 8. Working agreement

**Branches.**
- The integration branch is `phase28-craft`, cut from `main` at `eeebc03` on 2026-12-20. Its first commit holds the
  Phase 28 and 29 design packages (`delegation.md`, *Before you start*).
- Each work order runs on `phase28/wp<n>-<slug>` (names in `delegation.md`), cut from `phase28-craft` after the
  previous wave has merged. It merges back with `--no-ff` when its evidence is complete.
- WP13 runs on `phase28-craft` itself, in its worktree `../lexipdf-phase28-craft`.
- Each agent works in its own worktree. Two agents never share a working folder.

**Commits.**
- Follow the repository's style: `feat(phase28): …`, `fix(phase28): …`, `test(phase28): …`,
  `docs(phase28): …`. Make one commit per coherent step.
- Never push, force-push, rebase shared branches or open pull requests unless the owner asks.
- End commit messages with the attribution lines your harness requires.

**Decisions you may make.** Implementation details inside your own files: component structure, hooks, internal
state, helper names and test technique.

**Decisions you may not make alone.** Anything that changes what the reader sees or keeps: placement, size,
colour, motion, trigger, copy, defaults, keys, data shape, merge rules, parsing rules, or any §4 rule.
- If the brief is ambiguous, contradicts the code, or can't be met, **stop and ask the owner**. Record the question
  and the answer under **Approvals**.
- If you go ahead anyway, the choice goes in **Deviations** with your reason.

**Other work orders' files.** Don't edit them. If you need a change there, write it in your notes and tell the
owner.

**Commands** (from the repository root):

```bash
npm run dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run tests/phase28<Area>.test.ts
```

```bash
npx vitest run
```

```bash
npm run build
```

```bash
python3 design/phase28/tools/contrast.py
```

```bash
node design/phase19/tools/spacing-audit.mjs
```

The hit-target audit is a console snippet: paste `design/phase18/tools/hit-audit.js` into the console of the
running app, on each surface you changed.

**Done** means:
- your acceptance criteria hold;
- your tests and the whole suite pass, three runs with no flags;
- the build passes within budget;
- your evidence folder is complete.

## 9. Evidence toolkit

**A clean slate.** In the console on the app's origin:

```js
localStorage.clear();
for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
location.reload();
```

**The test paper.** WP0 writes `design/phase28/tools/make-paper.mjs`, starting from Phase 24's generator (copied,
not imported: `design/phase24/` is read-only). It writes a 16-page two-column paper with:
- page labels `i`–`iv` then `1`–`12` (a `/PageLabels` number tree);
- an abstract, numbered headings to depth 3, and an inferable outline;
- two figures, one table and two numbered display equations (`(1)`, `(5)`);
- sentences with *e.g.*, *et al.*, *Fig. 3* and a hyphenated line break, for the selection fixture;
- one paragraph in Chinese with `。！？` endings;
- a 40-entry reference list.

**Never commit the PDF.**

```bash
node design/phase28/tools/make-paper.mjs /tmp/lexipdf-phase28
```

Also use at least one real paper from your own disk (any arXiv PDF) and one Chinese PDF, because generated text has
no ligatures or real hyphenation. Name them in `notes.md` and never commit them.

**Highlights to work with.** WP1 exposes the stores as `window.__lexipdf` in dev builds only, as Phase 24 did. With
the paper open on page 3:

```js
// 12 highlights in all five colours, four of them commented, down page 3. Undo-safe.
const store = window.__lexipdf.annotations;
const doc = store.getSnapshot().documentId;
for (let i = 0; i < 12; i++) await store.create({ documentId: doc, pageNumber: 3, kind: 'highlight',
  color: ['amber', 'mint', 'sky', 'rose', 'violet'][i % 5],
  rects: [{ x: 0.1 + (i % 2) * 0.45, y: 0.12 + Math.floor(i / 2) * 0.07, width: 0.35, height: 0.015 }],
  quote: 'Generated ' + (i + 1), comment: i % 3 ? '' : 'A comment that the preview and second pass can show.' });
```

**Layout shift (Chromium only).** Paste before the interaction, interact, then read the sum. It must be 0:

```js
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__shifts.push({ value: entry.value, input: entry.hadRecentInput, sources: entry.sources?.map((s) => s.node) });
}).observe({ type: 'layout-shift', buffered: false });
// …interact…
window.__shifts.reduce((sum, { value }) => sum + value, 0);
```

**Canvas draws.** The existing render-count tests are the proof, and they must pass unedited. For browser evidence,
a **temporary** counter in `PdfPage`'s draw callback is allowed (never committed; list it under *Temporary edits*).

**A scrub trace.** Open a 300-page PDF (any long book on your disk), start a Performance recording, scrub the
margin map top to bottom for 10 s, and stop. Report the frame rate, the longest task, and the number of
`scrubPreview` renders. Keep the trace out of git, and put a screenshot of its summary in your evidence.

**Long tasks.**

```js
window.__long = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__long.push({ ms: Math.round(entry.duration), at: Math.round(entry.startTime) });
}).observe({ type: 'longtask', buffered: false });
// …later…
window.__long.filter(({ ms }) => ms > 50);
```

**Drag targets.** For W9, drop into a plain `<textarea>` and a `contenteditable` element on a local test page
(`data:text/html,<textarea rows=8 cols=60></textarea><div contenteditable style="border:1px solid;min-height:8em"></div>`),
and into one real notes app. Screenshot each result.

**Themes, language, motion, contrast.**
- Settings › General sets the theme, the language, Motion › Reduced and *Small touches*.
- DevTools › Rendering emulates `prefers-reduced-motion: reduce`, `prefers-contrast: more` and
  `forced-colors: active`.

**Reaching states that take time or luck.** You may make **temporary local edits** that are never committed (delay
a lazy `import()` to check reserved space, slow `scrubPreview`, set the clock with `vi.setSystemTime` in tests). List
every such edit in `notes.md`, and run `git diff` before each commit.

## 10. How the lead will review

So that nothing in the review surprises you, the lead will:
1. Read every `evidence/WP<n>/notes.md`, starting with **Deviations**, **Approvals** and **Open questions**.
2. Diff `phase28-craft` against its starting commit, file by file, against the ownership in §3.1 and §5.3. An edit
   outside your lane is a finding even when it's harmless.
3. Check each ruling in §2, each rule in §4, and each acceptance line in the work orders, in the running app, in
   three themes and both languages, and compare each surface with its board scene.
4. Run the budgets, the guards, the contrast tool, `npm run test:perf` and the three-run suite.
5. Measure CLS in Chromium for every acceptance interaction, and count canvas draws.
