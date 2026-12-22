# Phase 28 plan: reading craft — interactions, marks and quiet motion on the page (v0.16.0)

> **Status: approved by the owner, 2026-12-20.** Nothing is built. The implementation brief ([`design/phase28/brief.md`](../design/phase28/brief.md)) settles where this plan and the code disagree, and wins where they differ.
> **Where it comes from:** the owner's request of 2026-12-19 to improve the core reading experience before the AI phases. The split and the order are reviewed in [28-29-reading-first-roadmap.md](28-29-reading-first-roadmap.md).
> **Design kit:** [`design/phase28/`](../design/phase28/README.md). Open `mockups/index.html` with the `phase17-board` preview (repository root, port 5299).
> **Scope:** desktop first, with `android-port/` paused. The mobile web layout must not regress. Coarse-pointer fallbacks are noted per feature, and new touch-only designs are out of scope.
> **Constraints:**
> - local first;
> - first-load JS guard 756,736 B, which may grow **at most +2,048 B**;
> - entry CSS 132,960 B, which may grow **at most +256 B**;
> - **zero extra `PdfPage` canvas redraws**;
> - en and zh-CN aligned, with no `。` at the end of a Chinese UI string;
> - `prefers-reduced-motion` and **Settings → Motion** respected, and **Small touches** respected for flourishes;
> - no sound, speech or ambience, no sample document, no streaks;
> - tokens only from `tokens.css` and `motion.css`;
> - stable layout, with a CLS of 0 for every new transient surface;
> - no PDF content editing;
> - **no dependency on AI code**.
> **Follows:** Phase 24 (v0.15.0, merged to `main` f0ac99a). It reuses Phase 22's page text model, Phase 24's skim mask, ledger and margin notes, and Phase 23's Library.

---

## 0. Why this phase

| # | Gap | Evidence in the code |
| --- | --- | --- |
| G1 | Tooltips are the browser's: a delay of about 1s every time, a system font, no keycaps, no theme, and a second tooltip on top of our own popovers | `IconButton` sets `title="Label (Shortcut)"` (`controls.tsx:9`). There are 56 `title=` sites and `.margin-mark` uses `title`. Style guide §10.12 still prescribes native titles |
| G2 | A triple-click selects one PDF **line** (a pdf.js text run). Readers want a sentence or a paragraph for lookup, highlighting and quotes | No `detail`-based selection anywhere. `textSelectionManager.ts` only fixes drag anchoring |
| G3 | The margin map takes clicks only. You can't see where a mark leads before you jump, and you can't scrub | `MarginMap.tsx`: `onClick` on marks, with no pointer capture |
| G4 | You can reread a paper only by scrolling past everything you *didn't* mark | Skim (`skim/`) lights the paper's skeleton, not the reader's marks |
| G5 | The five highlight colours have no meaning, so filters and exports can't say *claim*, *method* or *question* | `AnnotationColor` names only. `exportAnnotationsMarkdown` groups by page |
| G6 | Word lookups are forgotten. The Translate history holds the last 50 *passages* in memory and is lost on reload | `useTranslationStore` `history` (cap 50, not persisted) |
| G7 | Keeping your place in two parts of a paper (the method section and Figure 3) means bookmarking or memorizing | Bookmarks are permanent and the ↩ Back marker lasts 2 minutes (`navigationHistory.ts`) |
| G8 | The page field accepts digits only. It ignores printed page labels (xii, A-3), sections and figures | `PageNumber` strips `[^0-9]` (`TopBar.tsx:575`). Page labels are only read for quotes (`quote.ts:53`) |
| G9 | Dragging selected text into a notes app drops raw PDF text with broken lines and no source | No `dragstart` handling. *Copy as quote* exists but only for the clipboard |
| G10 | A deleted highlight vanishes in one frame and a recoloured one snaps, while creation draws in like ink | `annotations.css` `ink-stroke` for `data-fresh`, with nothing on removal or colour change |
| G11 | The review card slides in, but grading just swaps cards. You don't feel the pile | `ReviewDeck.css` `review-card-in` only |
| G12 | Search ticks pop onto the margin map all at once, and the active match isn't distinguishable there | `MarginMap` renders `data-kind="search"` ticks with no motion or current state |

---

## 1. Direction: reading craft

> **The page responds to how you read, not to which button you find.**

1. **Better gestures over new buttons.** Triple-click, the page field, dragging and the margin map already exist. Make them understand reading.
2. **Your marks mean something.** Colours carry your own meanings, and a second pass walks you through them.
3. **Motion tells the truth.** Ink goes on and comes off the same way. A card goes back to the pile or onto the done stack. A preview shows where you'll land.
4. **Everything is reachable without the mouse, and nothing is reachable *only* by keyboard.** Every new action has a palette entry, a visible control or a gesture, and a shortcut where it's frequent.

---

## 2. Decisions (recommended, open to review)

| # | Decision | Recommendation | Alternative |
| --- | --- | --- | --- |
| D1 | Tooltips | A drawn tooltip system (§4.1) replaces native `title` app-wide. Style guide §10.12 is rewritten | Keep native titles and add keycaps only in menus |
| D2 | Multi-click selection | Click ×3 = sentence and click ×4 = paragraph in the PDF text layer. **Alt + Shift + → / ←** grows or shrinks the selection (word → sentence → paragraph) | A *Select sentence* button in the popover only |
| D3 | Second pass key | **Shift + H** ("highlights"). It shares the tool-chip slot with skim, and the two are mutually exclusive | Shift + S cycles skim → second pass → off (hard to discover) |
| D4 | Colour meanings scope | **Global**, as a synced preference. Five optional names of 1–24 characters, empty by default | Per-document meanings (heavier to merge and rarely wanted) |
| D5 | Meanings in PDF export | Write the meaning as the annotation's `/Subj` (the subject most PDF readers show as its label). On by default when a meaning exists | Leave PDFs unchanged |
| D6 | Lookup history storage | **Device-local**: IndexedDB `settings` key `lookupHistory`, 500 entries or 180 days. Included in workspace backups only with *Include reading statistics*. Not synced | Synced like vocabulary |
| D7 | What lookup history records | **Single-word and short-term lookups** (≤ 4 words) from the popover, dictionary and AI alike. Passages stay in the existing session list | Everything |
| D8 | Placeholders | Up to **3 per document**. They survive a reload (tab session) and are cleared when the document's tab closes. Keys: **M** drop or lift at the reading line, **'** next, **Shift + '** previous | Unlimited and synced (that would make them bookmarks) |
| D9 | Smart page input | The field accepts text and shows up to 6 candidates. **Enter** takes the first. The scroll wheel over the hovered field steps one page per notch | A separate "Go to…" dialog |
| D10 | Drag-out format | Follows **Settings → Papers → Quote format** (plain or Markdown), with `text/html` always added | A separate setting |
| D11 | Ink removal and recolour motion | Part of *Small touches*: off when those are off, and instant under reduced motion | Always on |
| D12 | Review stack | Two sheets show under the current card. Grading sends **Again** back into the pile and the other grades onto the done stack | No stack |
| D13 | Version | `0.16.0`, with What's New updated | — |

---

## 3. Architecture

### 3.1 Module map

```
 src/core/commands/                 NEW  reader command registry (roadmap §4.1)
   types.ts                         NEW  ReaderCommand, CommandEffect, CommandContext, CommandError
   registry.ts                      NEW  register / get / list; palette reads it
   location.ts                      NEW  resolve_location (pure resolver + command)
   selection.ts                     NEW  sentence_at, paragraph_at, span_for_quote
   placeholders.ts                  NEW  drop / lift / go_to_placeholder
   annotations.ts                   NEW  get_color_meanings, plan_annotation_pass
   lookups.ts                       NEW  recent_lookups
   quote.ts                         NEW  format_quote (wraps core/text/quote.ts)
 src/core/text/
   selectionUnits.ts                NEW  pure: sentence / paragraph spans over reconstructed layer text
   pageQuery.ts                     NEW  pure: parse the page field's text into typed queries
 src/core/pdf/
   pageLabels.ts                    NEW  shared, cached getPageLabels() (moved out of quote.ts)
   passPlan.ts                      NEW  pure: annotation pass plan (reading order, filter by colour)
   scrubPreview.ts                  NEW  low-priority page thumbnails for the scrub card (uses peekRender + scheduler)
   exportPdf.ts                     CHANGED  /Subj from colour meanings
 src/core/storage/
   lookupHistory.ts                 NEW  device-local store, caps, merge for backup restore
   exporters.ts                     CHANGED  group by meaning; Obsidian tags from meanings
 src/components/layout/
   Tooltip.tsx + tooltip.css        NEW  the single tooltip host (entry); delegation on [data-tip]
   controls.tsx                     CHANGED  IconButton → data-tip / data-tip-keys, no title
   PageFinder.tsx                   NEW  lazy candidate list for the page field
   TopBar.tsx                       CHANGED  PageNumber accepts text, wheel stepping, opens PageFinder
 src/components/viewer/
   textSelectionManager.ts          CHANGED  multi-click and Alt + Shift expansion
   useDragQuote.ts                  NEW  dragstart on the text layer and draggable note rows
   MarginMap.tsx                    CHANGED  scrub (pointer capture), placeholder notches, search tick motion, current match
   ScrubCard.tsx                    NEW  lazy preview card beside the rail
   PlaceholderSlips.tsx             NEW  desk-side slips, sibling of PdfPage (like margin notes, Phase 24 R2)
   pass/                            NEW  second pass: session, keys, uses skim/ mask renderer with a different plan
   AnnotationLayer.tsx              CHANGED  leaving ghosts, recolour overlay
 src/components/vocab/ReviewDeck.tsx/.css   CHANGED  stack sheets and grade exits
 src/components/translation/
   LookupHistory.tsx                NEW  resting list in Translate › Lookup (replaces the session-only list for words)
   SelectionPopover.tsx             CHANGED  "looked up N times" footer line
 src/components/annotations/
   ColorMeaningsEditor.tsx          NEW  in Settings → Papers and from the colour menu
   AnnotationsPanel.tsx             CHANGED  meaning names in filters, group-by-meaning export, draggable rows
 src/store/
   placeholdersView.ts              NEW  external state, per document, persisted with the tab session
   passView.ts                      NEW  like skimView.ts
   useAnnotationStore.tsx           CHANGED  leaving + recolour timestamps (visual only)
 src/core/phase28Contracts.ts       NEW  frozen by WP1 (§3.2)
```

**Chunk placement.** The `Tooltip` host and its CSS are the only additions to the entry: about 1.6 kB gzip of JS and about 240 B of CSS. Everything else goes into the reader (workspace) chunk or a lazy child chunk:
- `PageFinder`, `ScrubCard`, `pass/`, `LookupHistory` and `ColorMeaningsEditor` load on first use;
- `pageQuery` loads on first focus of the page field;
- `selectionUnits` goes in the reader chunk.

### 3.2 Contracts (`src/core/phase28Contracts.ts`, frozen by WP1)

```ts
import type { AnnotationColor, NormalizedRect } from '../types';

// ── Tooltips ─────────────────────────────────────────────────────────────────────────────
export type TipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';
/** Read from data-* attributes by the host. Keys use the platformShortcut() hint syntax ("Ctrl + \\"). */
export interface TipSpec { label: string; keys?: string; detail?: string; placement?: TipPlacement }

// ── Selection units ──────────────────────────────────────────────────────────────────────
export type SelectionUnit = 'word' | 'sentence' | 'paragraph';
export interface LayerSpan { start: number; end: number }       // offsets in reconstructed layer text
export type SentenceSpanAt = (layerText: string, offset: number) => LayerSpan | undefined;
export type ParagraphAt = (layout: PageTextLayoutLike, point: { x: number; y: number }) => number | undefined;

// ── Locations ────────────────────────────────────────────────────────────────────────────
export type LocationKind = 'page' | 'label' | 'relative' | 'percent' | 'end' | 'section' | 'heading'
  | 'figure' | 'table' | 'equation' | 'placeholder' | 'bookmark';
export interface LocationCandidate {
  kind: LocationKind;
  page: number;                 // one-based physical page
  top?: number;                 // normalized, when known (section, figure)
  label: string;                // what the row shows: "p. xii", "§3.2 Results", "Figure 3"
  detail?: string;              // second column: "p. 14", chapter title
  score: number;                // 0–1, higher first
}
export type PageQuery =
  | { kind: 'number'; value: number }          // "12", "p12", "p. 12", "第 12 页"
  | { kind: 'label'; value: string }           // "xii", "A-3"
  | { kind: 'relative'; delta: number }        // "+5", "-3"
  | { kind: 'percent'; value: number }         // "60%"
  | { kind: 'end' }                            // "end", "$", "末页"
  | { kind: 'object'; object: 'figure' | 'table' | 'equation'; label: string }  // "fig 3", "图 3", "eq. (5)"
  | { kind: 'section'; number: string }        // "3.2", "§3.2"
  | { kind: 'text'; text: string };            // anything else: heading search
export type ParsePageQuery = (input: string) => PageQuery[];  // most specific first, at most 3 readings
export type ResolveLocation = (query: string, ctx: LocationContext, signal?: AbortSignal) => Promise<LocationCandidate[]>;

// ── Colour meanings ──────────────────────────────────────────────────────────────────────
export type ColorMeanings = Partial<Record<AnnotationColor, string>>;   // trimmed, 1–24 chars, no newlines

// ── Annotation pass ──────────────────────────────────────────────────────────────────────
export interface PassStop { annotationId: string; page: number; rects: NormalizedRect[]; order: number; color: AnnotationColor }
export type PlanAnnotationPass = (input: {
  annotations: readonly { id: string; pageNumber: number; rects: NormalizedRect[]; color: AnnotationColor; kind: string }[];
  colors?: readonly AnnotationColor[];   // filter; undefined = all
  columnsOf: (page: number) => readonly { left: number; right: number }[] | undefined;
}) => PassStop[];

// ── Placeholders ─────────────────────────────────────────────────────────────────────────
export interface Placeholder { id: string; documentId: string; slot: 1 | 2 | 3; page: number; y: number; createdAt: number }
export const MAX_PLACEHOLDERS = 3;

// ── Lookup history (device-local) ────────────────────────────────────────────────────────
export interface LookupRecord {
  id: string;                    // 'l_' + 10 base36
  term: string;                  // normalizeVocabWord(surface) or the cleaned short phrase
  surface: string;               // as selected, NFKC, ≤ 64 chars
  documentId: string;
  documentName: string;          // for display when the document is gone
  page: number;
  rect?: NormalizedRect;
  sentence?: string;             // ≤ 240 chars
  source: 'dictionary' | 'online' | 'ai';
  count: number;                 // lookups of this term, all documents, bumped on repeat
  firstAt: number;
  lastAt: number;
}
export const LOOKUP_HISTORY_CAP = 500;
export const LOOKUP_HISTORY_DAYS = 180;
```

### 3.3 Data changes

| Data | Where | Synced | Backup | Migration |
| --- | --- | --- | --- | --- |
| `colorMeanings?: ColorMeanings` + `colorMeaningsUpdatedAt?: number` | `ReaderPreferences` (with the existing preference sync and merge) | Yes (last writer wins on the whole object) | Yes | None: absent means no meanings. The sanitizer drops invalid names |
| `lookupHistory` | IndexedDB `settings` key (no schema bump) | No | Only with *Include reading statistics* | None |
| Placeholders | `lexipdf:session-tabs` gains `placeholders?: Record<documentId, Placeholder[]>` | No | No | Old sessions without the field still parse |
| Leaving / recolour ghosts | Memory only (annotation store, ≤ 400ms) | — | — | — |

No change to `AnnotationRecord`, so annotation sync and PDF import are untouched.

---

## 4. Workstreams

### W1 · Tooltip system (G1, D1)

**Behaviour**
- One host element (`#tooltip-host`, portal to `.app-shell`, `role="tooltip"`). Delegated `pointerover`, `pointerout`, `focusin` and `focusout` listeners on the shell find the nearest `[data-tip]`. No component mounts a tooltip of its own.
- **Show delay:** 500ms for the pointer. **Warm window:** after a tooltip hides, another shows at once (0ms) for 600ms, so sweeping across the toolbar reads fluidly (old brainstorm D3). Keyboard `:focus-visible` shows after 300ms; mouse focus never does.
- **Hide on:** pointer leaving the control (after 80ms, so moving between adjacent controls swaps without a flicker), `pointerdown`, `wheel` or `scroll` in any scroller, **Esc** (it doesn't consume Esc if nothing is shown), window blur, and the control becoming disabled or disconnected.
- **Never on** `pointer: coarse`, while a menu or popover that the control opens is open (`aria-expanded="true"`), or during a drag.
- **Placement:**
  - default `auto`: below for controls in the top 40% of the viewport and above otherwise;
  - `left` for the margin map; `right` for the rail;
  - flips and clamps to the viewport with an 8px margin;
  - a 6px tail from `PopoverTail.css` points at the control's centre.

**Visual** (kit: `design/phase28/mockups` › *Tooltips*)
- `--raised` solid (no glass: a tooltip is too small for blur), `--elev-3`, `--radius-sm` (8px) and padding `--space-1` × `--space-2`.
- Text is sans `--text-xs` in `--ink`, at most 280px wide, wrapping with `text-wrap: balance`.
- Keys render as existing keycaps (`--keycap`, `--keycap-edge`) at a 16px height, after the label with a `--space-2` gap, using platform-true labels (`⌘ ⌥ ⇧` on Apple).
- `detail` is a second line in `--muted` (for example *Turn on a document first*).
- Disabled controls keep their tooltip and show the reason as `detail`.

**Motion**
- Enter: opacity 0 → 1 and 4px of travel from the control's side, over `--dur-2` with `--ease-enter`.
- Exit: `--dur-2` × `--exit-factor` with `--ease-exit`.
- Inside the warm window: no travel, opacity only over `--dur-1`.
- Reduced motion: opacity over `--dur-1` and no travel.

**Accessibility**
- The tooltip duplicates the accessible name and must not be announced twice. The host never sets `aria-describedby` for `label` alone. It sets it only when `detail` exists, pointing at a visually hidden twin that stays mounted.
- Shortcuts are exposed on the control as `aria-keyshortcuts` (IconButton derives it from `shortcutHint`).
- Long filenames that are truncated in the middle (`MiddleEllipsisText`) use `data-tip` with the full name.

**Migration**
- `IconButton` emits `data-tip` and `data-tip-keys` instead of `title`, which covers most sites at once.
- The remaining `title=` sites move to `data-tip`. These include `.margin-mark` labels (placement `left`) and the margin map's own `title`.
- A ratchet test allows `title=` only in SVG `<title>` and on `<iframe>`.
- The style guide §10.12 is rewritten to the spec above.

**Extra: highlight comment preview.** Hovering a highlight that has a comment for 500ms shows its first two lines (serif `--text-sm`, clamp 2) in the same host, with *Open note (Enter)* as `detail`. This needs a hit test on `pointermove`, rAF-coalesced, reusing `hitAnnotation` from `AnnotationLayer`. It's off while selecting or in second pass, which shows the comment in its chip instead.

**Command:** none. The host is pure UI.

### W2 · Sentence and paragraph selection (G2, D2)

**Gestures** (text layer only, fine pointer)
- **Click ×2:** the browser's word selection, unchanged (ICU handles CJK).
- **Click ×3:** on `mousedown` with `event.detail === 3`, `preventDefault()`, then select the sentence that contains the hit offset.
- **Click ×4:** select the paragraph.
- Further clicks keep the paragraph.
- **Alt + Shift + →** grows the current selection by one unit (word → sentence → paragraph). **Alt + Shift + ←** shrinks it back. These go into the `altKey` branch of `getReaderShortcut`, which today returns early on Shift.
- The selection popover then opens as for any selection. Its header shows a quiet unit label (*Sentence*, *Paragraph*) for 1.2s so the reader learns the gesture.

**Algorithm** (`selectionUnits.ts`, pure)
- *Sentence:*
  - `reconstructText(layer)` (already in `utils/selection.ts`) gives the layer text with joins across lines, so sentences span line breaks correctly;
  - run `sentenceSteps` (abbreviation-aware, `core/text/sentences.ts`) over it;
  - pick the span that contains the hit offset;
  - map the span back to DOM text nodes and offsets through the same walk;
  - a sentence never crosses a column gutter (`columnGutters`) or a paragraph boundary from `PageTextLayout`;
  - CJK sentences end at `。！？；` plus a closing quote.
- *Paragraph:*
  - `peekPageLayout(page)` gives paragraph rects. Use the paragraph whose rect contains the click (normalized);
  - select the layer text nodes whose centres fall inside that rect, in DOM order;
  - if the layout isn't cached yet, fall back to the sentence and load the layout for next time (no wait, no spinner).
- *Equations:* when `looksLikeMath` is true for a line, a triple-click selects the display block (its visual lines) rather than parsing sentences.

**Performance:** at most 4ms per expansion on a page of 1,500 spans (measured in the perf suite). There's no work on ordinary clicks: the handler checks `event.detail` before touching anything.

**Accessibility:** keyboard users get the same units with Alt + Shift + arrows, starting from a caret selection made with caret browsing, or from an existing selection.

**Commands**
- `sentence_at(page, point | offset)` and `paragraph_at(page, point)` (read).
- `span_for_quote(page, quote)` (read): finds an exact or whitespace-normalized quote in the page text model and returns its rects through `spanRects`. Phase 27 needs this, and drag-out uses it to rebuild rects for note rows.

### W3 · Margin-map scrub and previews (G3)

**Behaviour**
- **Hover** over a mark shows its label in the tooltip (placement `left`). This replaces `title`.
- **Press and drag** on the rail (on empty rail or on a mark) starts a scrub:
  - pointer capture;
  - the viewport block follows the pointer;
  - a **scrub card** appears 12px to the left of the rail, vertically centred on the pointer and clamped to the pane;
  - releasing jumps there (with `pushHistory`, so **Alt + ←** returns);
  - **Esc** or moving more than 48px away horizontally cancels and returns the block.
- A **click** without moving more than 4px keeps today's behaviour: it jumps to the mark under the pointer, or to that spot of the document.
- **Shift + click** on a mark opens its target in a peek card (the existing link-peek infrastructure) instead of jumping.
- **Touch:** unchanged (the rail shows while scrolling). There's no scrub on coarse pointers in this phase.

**Scrub card** (kit › *Margin map*)
- An L3 card, 176px wide, `--radius-md`, holding:
  - the page thumbnail band around the pointer's position (aspect 4:3, from `peekCrop`);
  - a sans `--text-xs` row with `p. 47 / 212` in tabular figures and the printed label when it differs (*xlvii*);
  - the section title, serif `--text-sm`, one line, middle ellipsis;
  - up to three nearest marks as tiny colour rules with their excerpt (`--text-xs` `--muted`), so you see *what* is there.
- Until the bitmap arrives, the band shows `PageSkeleton` lines (paper colour), then fades in over `--dur-2`. Never a spinner.
- Placeholders and the current search match appear in the card's row as small glyphs.

**Rendering budget** (`scrubPreview.ts`)
- `renderScheduler` priority 110 (below peeks at 100), at most **1 render in flight**.
- Requests are coalesced to the latest page under the pointer. A new page aborts the pending one.
- Bitmaps are at most `MAX_CANVAS_PIXELS / 16` and kept in an LRU of 16 bitmaps or 8 MB, whichever is smaller. The LRU is cleared on document close.
- Reuse a bitmap from `pageRenderCache` for visible pages, or from the Pages tab thumbnail, when one exists. These are drawn into the card's canvas, never re-rendered.
- **Zero `PdfPage` redraws.** The card never touches page slots.

**Motion**
- Card enter: opacity plus 6px from the rail over `--dur-2` with `--ease-enter`.
- While scrubbing, the card moves with `transform` written in a rAF (no React render per frame), with no easing (it must track the pointer).
- Exit on release: over `--dur-2` × `--exit-factor`.
- The jump itself uses the existing eased long-jump.
- Reduced motion: the card appears and disappears with opacity only, and the jump is instant.

**Commands:** `page_preview(page, band)` (read, returns an ImageBitmap handle for in-app use). Phase 25 citation chips can use it for hover previews.

### W4 · Second pass (G4, D3)

**What it is:** a reading mode that dims the page like skim, but leaves **your own highlights, underlines, areas and notes lit**, and walks you through them in reading order.

**Entering**
- **Shift + H**.
- *Second pass* in the palette.
- **Reading aids ›** *Second pass*.
- A button in the Notes panel header row (the `ScanText`-style custom icon `SecondPass`, from the kit).
- If the document has no marks, the chip says *No highlights yet* for 2s and the mode doesn't start (a toast with `empty-second-pass` art, once per document open).

**On the page**
- Reuse the skim mask renderer (`skim/` with `planSkim` swapped for `planAnnotationPass`): the same shade, the same feathered holes (`feGaussianBlur` stdDeviation 3) and the same fade over `--dur-3`.
- The holes are the annotation rects plus 2px.
- Sticky notes and margin notes stay fully visible (they're on the desk, not the paper).
- **The current stop** gets a 2px annotation-colour ring at 60% (the margin-note rule's colour), set without animating its layout.
- The lamp is suspended and restored on exit, as skim does (Phase 24 R33: second pass never writes the lamp preference).

**Navigation**
- **Space** and **Shift + Space** (and **Page Down** / **Page Up**) step to the next and previous stop across pages and columns, with the existing landing pulse.
- **Enter** opens the stop's note or popover.
- A click on a lit mark leaves second pass there.
- **Esc** leaves where you are.

**Chip** (the tool-chip slot, kit › *Second pass*)
- `Second pass · 4 of 23`, then a colour filter menu button showing the filter (*All colours*, or the meaning *Claim*), then `Read (Esc)`.
- The filter menu lists the five colours with their meanings. More than one can be chosen, and the choice persists per document for the session.
- If the stop has a comment, the chip grows a second line under the counter with the first line of the comment (serif `--text-sm`, ellipsis). The chip floats, so nothing below it moves.

**Margin map:** while second pass is on, non-annotation marks fade to 30% and the current stop's tick gets the current-match treatment from W12.

**Coexistence**
- Second pass and skim are mutually exclusive: starting one ends the other.
- Search stays usable. Its matches show through the shade as in skim.

**Performance:** plan building takes at most 4ms per page from the annotation store (no text loading). The mask SVG updates only for pages in the render window.

**Commands:** `plan_annotation_pass(colors?)` (read), `start_second_pass(colors?)` (navigate).

### W5 · Colour meanings (G5, D4, D5)

**Editing**
- **Settings → Papers → Highlight colours**: five rows, each a colour dot, a text field (placeholder *Add a meaning*, for example *Claim*), and the existing key 1–5 as a keycap.
- The colour menu in the annotation popover and the pill have an *Edit meanings…* row that opens the same editor in a 360px popover (`ColorMeaningsEditor`).
- Saving is instant. Clearing a field removes the meaning.
- Suggestions appear as ghost chips when all five are empty, in the reader's UI language: *Claim · Method · Result · Question · Term*. One click fills all five, and nothing is filled without that click.

**Where meanings show**

| Surface | Change |
| --- | --- |
| Colour dots (popover, pill, selection popover) | Tooltip `Amber · Claim` with keycap `1`. In the selection popover, the 1–5 hint line becomes `1 Claim · 2 Method …` when meanings exist |
| Notes panel filter menu | Rows read `● Claim`, with the colour name as a second `--quiet` word only when no meaning exists |
| Notes rows | A small `--text-xs` `--muted` meaning tag after the page |
| Markdown export | New option *Group by meaning*: headings per meaning in the order 1–5, then *Other*. Obsidian preset adds `tags: [claim, method]` in front matter and uses the meaning as the callout title |
| PDF export | `/Subj (Claim)` on each annotation with a meaning (D5). Import reads `/Subj` into nothing (no change to records) |
| Second pass | Filter by meaning (W4) |
| Margin map scrub card | Mark rows show the meaning before the excerpt |

**Rules:** names are trimmed, 1–24 characters, no newlines, unique case-insensitively (a duplicate shows an inline hint and isn't saved). An empty meaning leaves the colour name everywhere.

**Command:** `get_color_meanings` (read).

### W6 · Lookup history (G6, D6, D7)

**Recording**
- Every lookup from the selection popover or bottom sheet whose cleaned text is **≤ 4 words** or one CJK term of ≤ 8 characters writes a `LookupRecord` when its result arrives. This covers the bundled dictionary, the online dictionary and AI lookups.
- Records are keyed by `term` (normalized). A repeat updates `lastAt`, `count`, document and page, and the newest sentence.
- Writes are debounced to one IndexedDB put per 2s.
- Passages longer than the limit stay only in the session list that already exists.

**Surfaces**
- **Translate › Lookup, at rest** (where the session list and its resting art live today) becomes two sections:
  - *Recent lookups*, grouped **Today**, **Yesterday** and **Earlier**;
  - below it, the existing passage list for this session.
- A row has:
  - the term in serif `--text-md`;
  - an offline gloss from the bundled lexicon in sans `--text-sm` `--muted` (no network);
  - `doc · p. 14` in `--text-xs` `--quiet`;
  - `×3` when `count ≥ 2` (tabular, `--quiet`);
  - row actions that show on hover or focus: **Save word** (bookmark icon, disabled with *Saved* when already in vocabulary), **Jump** (opens the document at the passage, using `span_for_quote` when rects are missing), and **Remove**.
- A `⋯` menu in the section header holds *Clear lookup history* (with Undo).
- **Popover footer:** on the third lookup of a term that isn't saved, the footer shows `Looked up 3 times` in `--quiet`, and **Save** takes the raised default style. Nothing else changes, nothing repeats in the same session, and it never shows for known words.
- **Command palette:** *Lookup history* opens the inspector at that section.

**Privacy:** device-local and never synced. It's in workspace backups only when *Include reading statistics* is ticked (relabelled *Include reading statistics and lookup history*). Settings → Vocabulary gets a *Keep lookup history* switch (default on) and *Clear*.

**Command:** `recent_lookups(limit ≤ 50)` (read; in Phase 25 it's called visibly, as O3).

### W7 · Placeholders (G7, D8)

**What they are:** like keeping a finger in a book. They are temporary and per document, with at most three, numbered 1–3.

**Actions**
- **M** drops a placeholder at the reading line (38% of the viewport, the existing anchor). If a placeholder already sits within 24px of the reading line, **M** lifts it instead.
- **'** jumps to the next placeholder in document order and **Shift + '** to the previous. With one placeholder and the reader already at it, **'** goes back to where they were before (via history).
- Palette entries: *Drop placeholder*, *Go to placeholder 1/2/3*, *Clear placeholders*.
- The page pill's ⋯ menu has *Placeholders* with the same actions.
- Dropping a fourth replaces the oldest, with a toast: `Placeholder 1 moved here · Undo`.

**On the desk** (kit › *Placeholders*)
- A paper **slip** sticks out from the page's outer edge at the placeholder's height. It's 20 × 32px, square on the page side and rounded 4px on the outside, in `--sheet` with `--elev-1`.
- The slip carries the number in sans `--text-xs` 560 and a 2px clay top edge, the only clay.
- It's a sibling of `PdfPage` in `.pdf-page-slot`, like margin notes (Phase 24 R2). When margin notes occupy the outer gutter, the slip sits at the gutter edge and notes keep their column. The slip is 20px and the gutter minimum for ticks is 24px.
- Hovering shows the tooltip `Placeholder 2 · p. 14` with keycaps `'` and `M` (*Lift*). A click jumps to it. A tiny × appears on hover to lift it.
- **Margin map:** a 6 × 2px clay notch on the rail's outer edge per placeholder, with its number in the scrub card.

**Motion**
- Drop: the slip slides out 8px from under the page edge (`translateX`) and fades in over `--dur-3` with `--ease-enter`. The `ribbon-drop` timing is reused.
- Lift: it slides back under over `--dur-2` × `--exit-factor`.
- Jump: the existing long-jump easing and the landing pulse at the slip's height.
- Reduced motion: fades only.

**Persistence:** placeholders are kept in the tab session (`lexipdf:session-tabs`), so a reload keeps them. Closing the document's tab clears them. Desk layouts (Phase 29) save them with the pane.

**Commands:** `drop_placeholder(page?, y?)`, `lift_placeholder(slot)`, `go_to_placeholder(slot | 'next' | 'previous')` (effect `session`).

### W8 · Smart page input (G8, D9)

**Field**
- `PageNumber` accepts any text: `inputMode="text"`, and the numeric filter is gone.
- On focus, the visible field doesn't grow (the pill keeps its width). A **page finder** (`PageFinder`, L3, 320px, `--radius-md`) opens under the pill and aligns its left edge with the field. It holds the live input as a combobox (`role="combobox"`, `aria-expanded`, `aria-activedescendant`) and up to 6 candidates.
- **Enter** takes the highlighted candidate (the first by default). **↑ / ↓** move. **Esc** closes and restores the page. **Tab** completes the highlighted candidate's text.
- **Ctrl/⌘ + G** focuses the field, as today.

**Parsing** (`pageQuery.ts`, pure, both languages)

| Input | Reading |
| --- | --- |
| `12`, `p12`, `p. 12`, `page 12`, `第 12 页`, `12页` | Physical page 12. If page labels exist and a page is *labelled* `12` elsewhere, both appear: `p. 12 (printed)` and `Page 12 of the file` |
| `xii`, `A-3`, `S4` | Page label (exact, case-insensitive) |
| `+5`, `-3` | Relative to the current page |
| `60%` | That fraction of the document |
| `end`, `last`, `$`, `末页`, `最后` | Last page |
| `fig 3`, `figure 3`, `图 3`, `table 2`, `表 2`, `eq 5`, `(5)`, `式 (5)` | Object from the Phase 24 reference index (loaded on demand, with *Looking for Figure 3…* while it indexes) |
| `3.2`, `§3.2`, `IV` | Numbered section from the outline (PDF or inferred) |
| other text | Heading search over the outline: `fuzzyMatch` with word initials and pinyin initials, as the palette does |

Candidates show an icon by kind (lucide `FileText` page, `Hash` section, `Images` figure, `Table2` table, `Sigma` equation, the slip glyph for placeholders), the label, and the page on the right in tabular figures. Bookmarks and placeholders whose titles match are included too.

**Wheel stepping:** with the pointer over the page number field (not the whole pill) for 300ms, the wheel steps one page per notch. Trackpad deltas accumulate 60px per step, and steps are throttled to one per 80ms. The field shows the target page immediately (RollingDigits) and the view follows with the normal page jump, which isn't recorded in history. This is off while the finder is open.

**Shared resolver:** `resolve_location(query)` (navigate when followed) is the same function the finder uses and the one Phase 25's `go_to` will call.

### W9 · Drag out as a quote (G9, D10)

**Sources**
1. A text selection on the page. The text layer gets `dragstart` handling, because browsers already let a selection be dragged.
2. A row in the Notes panel (`draggable="true"` on the row's grip area, the whole row with a mouse).
3. A margin note's header.

**Payload**
- `text/plain`: `formatQuote(cleanCopy(text), source, quoteFormat)`. That's a plain `“…” (Author, 2024, p. xii)` or a Markdown block quote, as *Copy as quote* produces today. Page labels come from the shared `pageLabels.ts`.
- `text/html`: `<blockquote>…</blockquote><p>— <cite>Author, Title</cite>, p. xii</p>`, with the comment after it for note rows.
- `application/x-lexipdf-quote`: JSON `{ documentId, page, rects, quote, annotationId? }`, used by in-app drop targets (the margin note editor now, the notebook in Phase 26).

**Drag image:** a small L4 card made off-screen: 280px max, serif `--text-sm` quote clamped to 3 lines, a `--quiet` source line and a 2px rule in the annotation colour for highlights. It's passed to `setDragImage` and removed on `dragend`.

**Feedback:** none on success (the target app shows the drop). If the source metadata isn't ready yet (first drag before `loadQuoteSource` resolves), the plain cleaned text is used. There's no blocking.

**Accessibility:** dragging is an enhancement. *Copy as quote* in the selection popover and on note rows stays the keyboard and screen-reader path.

**Command:** `format_quote(span | annotationId, format)` (read).

### W10 · Ink removal and recolour (G10, D11)

**Removal**
- When an annotation is deleted (popover, Notes panel, Undo of a create, or sync tombstone while visible), the store keeps a **leaving ghost** `{ record, at }` for 320ms. `AnnotationLayer` renders ghosts with `data-leaving`, and they're not hit-testable.
- Highlight: the `::before` fill animates `clip-path: inset(0 0 0 0)` → `inset(0 0 0 100%)`, erasing in reading direction (right-to-left scripts and the 90/270 rotations use the matching axis) over `--dur-3` with `--ease-exit`, staggered per rect at `--stagger` (at most 6).
- Underline and strikethrough: `scaleX(1 → 0)`, with the origin at the line's end.
- Area: the frame draws back (`stroke-dashoffset 0 → 100`) while the fill fades.
- Sticky note marker: `note-pop` reversed.
- **Undo** restores the record as `fresh`, so it inks back in. The two motions mirror each other.

**Recolour**
- The mark keeps the new colour underneath. An overlay (`::after`) in the **previous** colour (`data-prev-color`, kept for 320ms) fades from its opacity to 0 over `--dur-3` with `--ease-standard`. This is a cross-fade, never a hue animation through grey.
- The colour dot in the popover moves its selection ring with `--dur-2`.

**Rules**
- DOM overlays only: **no canvas redraw**.
- `html[data-delights="off"]` and reduced motion remove both effects (instant).
- Ghosts are capped at 200 rects per page. Beyond that a bulk delete (for example *Delete filtered*) fades the ghosts as one group over `--dur-2`.

### W11 · Review card stack (G11, D12)

- Under the current card, two **stack sheets** (`.review-stack i`) show the pile: L2 sheets offset 4px and 8px down, scaled 0.985 and 0.97, at 70% and 45% opacity. They render only when ≥ 2 and ≥ 3 cards remain. The stack area is reserved in the card's minimum height, so revealing the answer never moves it.
- **Grade exits:**
  - **Again:** the card sinks back into the pile (`translateY(8px) scale(.97)` + fade over `--dur-3` with `--ease-exit`), and the next card rises out of the stack (`translateY(4px) scale(.985) → none` with `--ease-enter`).
  - **Hard / Good / Easy:** the card moves 24px left onto the done side and fades over `--dur-3` × `--exit-factor`, and the next rises as above.
- **Undo (Ctrl/⌘ + Z):** the previous card returns from the left, the reverse of its exit.
- The four grade buttons don't move. The interval labels cross-fade over `--dur-1` when the card changes.
- **Reduced motion:** opacity cross-fades only, with the stack still shown statically. With *Small touches* off, the stack stays but there's no travel.
- **No 3D flips** (style guide §12: no perspective). The answer keeps its existing 6px rise.

### W12 · Search ticks on the margin map (G12)

- When a search **completes** (or after 300ms of results streaming), ticks that weren't there before **settle in**: `scaleX(0 → 1)` from the rail's outer edge plus opacity, over `--dur-2` with `--ease-enter`, staggered top to bottom at 16ms per tick with the total capped at 360ms. Long lists stagger in groups.
- Changing the query fades the old ticks out over `--dur-2` × `--exit-factor` while the new ones settle in.
- **Current match:** its tick becomes 3px tall with a 1px `--accent` outline (non-colour cue: the size) and glides to the next match's position with `transform` over `--dur-2` when the reader steps through matches.
- Reduced motion: ticks appear at once, and the current marker jumps.
- Done in `MarginMap` with CSS custom properties per tick (`--i`). No layout reads.

---

## 5. Design assets (`design/phase28/`)

| Asset | Kind | Use |
| --- | --- | --- |
| `icons/svg/second-pass.svg` | Icon (lucide IconNode) | Second pass, everywhere |
| `icons/svg/placeholder.svg` | Icon | Placeholders in menus and the palette |
| `icons/svg/color-meanings.svg` | Icon | *Edit meanings…* |
| `icons/svg/drag-quote.svg` | Icon | Drag handle hint on note rows (`--icon-xs`) |
| `assets/glyphs/placeholder-slip.svg` | Reference drawing | The slip at 2×. The real slip is CSS |
| `assets/glyphs/tooltip-anatomy.svg` | Reference drawing | Tooltip measurements: tail, padding, keycaps |
| `assets/artwork/empty-second-pass.svg` | Spot 160 × 120 | No highlights yet |
| `assets/artwork/spot-lookup-history.svg` | Spot 160 × 120 | Lookup history at rest, before the first lookup |
| `assets/artwork/spot-color-meanings.svg` | Spot 160 × 120 | Settings → Papers → Highlight colours, before any meaning |
| `motion/phase28.next.css` | Motion | Every animation in §4 with reduced-motion and *Small touches* fallbacks |
| `components/phase28.next.css` | Component styles | Tooltip, scrub card, chip, slip, page finder, lookup rows, review stack |
| `mockups/index.html` | Board | Every important state in Paper, Sepia and Dark, plus motion specimens with Replay, Slow ×4 and Reduced toggles |

Lucide icons used as they are: `History` (lookup history), `GripVertical` (drag), `Hash`, `Images`, `Table2`, `Sigma`, `FileText`, `Bookmark`, `Tag`.

---

## 6. Performance and resource budgets

| Budget | Limit | Measured by |
| --- | --- | --- |
| First-load JS | **+2,048 B** over 756,736 B (tooltip host) | `phase6Pwa.test.ts` guard, ratcheted by WP13 |
| Entry CSS | **+256 B** over 132,960 B | `phase17Details.test.tsx` guard |
| Reader chunk | +14 kB gzip in total (selection units, placeholders, drag, ghosts, map changes) | build report in WP13 evidence |
| Lazy chunks | PageFinder + pageQuery ≤ 6 kB, ScrubCard + scrubPreview ≤ 5 kB, pass ≤ 4 kB, LookupHistory ≤ 5 kB, ColorMeaningsEditor ≤ 3 kB (gzip) | build report |
| `PdfPage` redraws | **0 added** by any feature | existing render counters in `renderSchedulerAndScrollPerf.test.tsx` |
| Tooltip | ≤ 2ms scripting per show; one host node; no layout read on pointermove outside the target change | perf test |
| Selection expansion | ≤ 4ms on a 1,500-span page | `LEXIPDF_PERF=1` suite |
| Scrub | 60 fps while dragging on a 300-page document; ≤ 1 preview render in flight; LRU ≤ 16 bitmaps / 8 MB | Chromium trace in evidence |
| Second pass | Plan ≤ 4ms per page; mask updates only for rendered pages | perf test |
| Lookup history | ≤ 500 records (about 150 KB); one IndexedDB write per 2s at most | unit test |
| Ghosts | ≤ 200 rects per page; removed after 320ms | unit test |
| Long tasks | None over 50ms caused by Phase 28 code during scroll, scrub or selection | trace |
| Layout shift | 0 for tooltips, page finder, scrub card, chip, slips and review stack | `layout-shift` observer, as Phase 20 |

---

## 7. Work packages, dependencies and order

The delegation package is in [`design/phase28/`](../design/phase28/): [`brief.md`](../design/phase28/brief.md)
(rulings R1–R30, rules, budgets), [`work-orders.md`](../design/phase28/work-orders.md) (WP0–WP13) and
[`delegation.md`](../design/phase28/delegation.md) (order, branches, prompts). Where this plan and the brief
disagree, the brief wins.

| WP | Content | Depends on | Size | Wave |
| --- | --- | --- | --- | --- |
| WP0 | Strings (en/zh), `icons/craft.tsx`, guards (the `title=` ratchet, budgets, no AI imports in `core/commands`), the test paper with labels i–iv + 1–12, two columns, figures, an equation and 40 references | — | M | 1 |
| WP1 | `phase28Contracts.ts`, `core/commands/` registry, `pageLabels.ts`, colour-meanings storage and sync, every key, the page pill's Placeholders submenu, every stub and mount | — | L | 1 |
| WP2 | Tooltip host, IconButton migration (**W1** without the highlight preview) | WP0, WP1 | M | 2 |
| WP3 | Selection units, multi-click, Alt + Shift expansion, `span_for_quote` (**W2**) | WP0, WP1 | M | 2 |
| WP4 | Smart page input: `pageQuery`, `resolve_location`, PageFinder, wheel stepping (**W8**) | WP0, WP1 | M | 2 |
| WP5 | Placeholders: slips, palette, tab session (**W7**) | WP0, WP1 | M | 2 |
| WP6 | Margin map: scrub, ScrubCard, scrubPreview, search tick motion, current match, placeholder notches (**W3 + W12**) | WP0, WP1 | M | 2 |
| WP7 | Drag out: selection, note rows, margin notes, drag image (**W9**) | WP0, WP1 | S | 2 |
| — | **Checkpoint A:** wave 2 merged to `phase28-craft`, full suite green | WP2–WP7 | — | — |
| WP8 | Colour meanings: editor, surfaces, Markdown and PDF export (**W5**) | WP7 merged | M | 3 |
| WP9 | Second pass: plan, mode, chip, filter, map dimming (**W4**) | WP6, WP8 merged before its evidence | M | 3 |
| WP10 | Ink removal and recolour ghosts (**W10**) and the highlight comment preview (W1 extra) | WP2 | S | 3 |
| WP11 | Lookup history: store, recording, inspector section, popover footer, settings, backup (**W6**) | WP0, WP1 | M | 3 |
| WP12 | Review stack and grade exits (**W11**) | WP0 | S | 3 |
| WP13 | Release: version 0.16.0, What's New, style guide v1.9 (§7.3 icons, §9.7 surfaces, §10 components, §12 motion), guard ratchets, resolution note | all | M | 4 |

**Parallelism:** WP0 and WP1 run together. In wave 2, WP2–WP7 all run in parallel; WP2 merges first, because it
changes one attribute in many files, and the others merge `phase28-craft` before their last commit. In wave 3, all
five start together; WP8 merges first and WP9 last.

**Conflict hot spots:** WP1 reserves every command name, shortcut and mount, so later work packages only fill them
in. `MarginMap.tsx` is WP6's (WP2 changes only attributes there). `TopBar.tsx`: WP1 adds the pill's menu row, WP4
changes only `PageNumber`. `AnnotationsPanel.tsx`: WP7's drag props, then WP8. `AnnotationLayer.tsx` is WP10's.

---

## 8. Acceptance criteria

1. **Tooltips.**
   - Every icon-only control shows a drawn tooltip with its label and, where one exists, its shortcut as platform-true keycaps.
   - The warm window shows the second tooltip in a sweep with no delay.
   - No native `title` tooltip remains outside SVG `<title>` and `<iframe>` (ratchet test).
   - Screen readers announce each control once.
   - Nothing appears on touch.
2. **Selection.**
   - Triple-click selects exactly one sentence, including across line breaks, hyphenated breaks and abbreviations (*e.g.*, *et al.*, *Fig.*). It never crosses a column or paragraph.
   - Quadruple-click selects the paragraph.
   - Alt + Shift + → / ← grow and shrink.
   - The popover's lookup, highlight and copy actions behave as for a dragged selection.
   - On the test paper, 20 sampled sentences match a hand-labelled fixture.
3. **Scrub.**
   - Dragging the rail shows the card with the correct page, label, section and nearby marks, and releasing jumps there with Back available.
   - Esc cancels.
   - No `PdfPage` redraw happens and at most one preview render is in flight (test).
   - It keeps 60 fps on a 300-page fixture (trace).
4. **Second pass.**
   - Shift + H lights only the reader's marks.
   - Space walks them in reading order across both columns and pages.
   - The filter by meaning works.
   - Esc leaves at the current stop.
   - The lamp preference is never written.
   - Skim and second pass never run together.
5. **Colour meanings.**
   - Names sync and merge (last writer wins). They appear in tooltips, the popover hint, filters, Notes rows and Markdown export (*Group by meaning*), and as `/Subj` in exported PDFs, readable by pdf-lib in a round-trip test.
   - With no meanings set, every surface looks exactly as in v0.15.
6. **Lookup history.**
   - Word lookups persist across reloads, grouped by day, with Save, Jump and Remove.
   - The third lookup of an unsaved term shows the footer line once.
   - Nothing is synced. Backups include it only with the box ticked.
   - The 500 / 180-day caps hold.
7. **Placeholders.**
   - M, ' and Shift + ' work as specified with at most three.
   - Slips sit on the desk and never on the paper.
   - Placeholders survive a reload and clear on tab close.
   - The margin map shows the notches.
   - CLS stays 0.
8. **Page input.**
   - All inputs in the §4 W8 table resolve on the test paper, in English and Chinese.
   - The wheel steps pages over the field only.
   - The combobox is fully keyboard- and screen-reader-operable.
9. **Drag out.** Dropping into a plain textarea gives the formatted quote, and into a contenteditable gives the blockquote HTML. The in-app MIME type carries the document, page and rects.
10. **Motion.**
    - Ink removal mirrors ink creation. Recolour cross-fades.
    - The review stack sends Again to the pile and other grades to the done stack.
    - Search ticks settle, and the current tick glides.
    - Every one is instant under reduced motion, and the flourishes are off with *Small touches* off.
11. **Budgets.** Every limit in §6 holds, with the numbers recorded in the WP13 evidence.
12. **Themes.** Every new surface passes contrast in Paper, Sepia, Dark, high contrast and forced colours (the kit's contrast list), and each appears on the board in all three themes.

---

## 9. Tests

| Area | Tests |
| --- | --- |
| Pure | `pageQuery` (every row of the W8 table, both languages, garbage input), `selectionUnits` (fixture of 60 sentences: abbreviations, CJK, math lines, columns), `passPlan` (reading order across columns), the colour-meanings sanitizer and merge, lookup-history caps, dedup and backup round-trip, placeholder slots (replace the oldest, lift near the reading line) |
| Components | Tooltip host (delay, warm window, hide rules, no-touch, aria), PageFinder combobox, ScrubCard (skeleton → bitmap, cancel), second pass chip and keys, slips, lookup rows, review stack exits (`data-exit` attributes), ghost lifecycle |
| Guards | `title=` ratchet; `core/commands` imports nothing from AI modules; first-load and entry-CSS budgets; zero added `PdfPage` renders across the scrub, second pass, ghost and drag flows; layout shift 0 for each transient surface (jsdom attribute checks plus browser evidence) |
| Perf (`LEXIPDF_PERF=1`) | Selection expansion, pass plan, tooltip show |
| Browser evidence | Screenshots of every kit state in three themes. A trace of a 10s scrub. Drag into a textarea and a contenteditable. Reduced-motion recordings |

---

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Overriding triple-click fights browser selection internals (Chromium ≥ 148 anchor changes, Firefox) | Only `detail ≥ 3` is intercepted. The range is built with the same node walk `textSelectionManager` already uses. Both engines are tested. If the layer text can't be mapped, the native behaviour stays |
| Tooltip host regressions across 56 sites | The `IconButton` change carries most sites. The ratchet test lists the rest. A visual sweep of the toolbar, menus, rail and Library is in WP2's evidence |
| Scrub previews compete with page rendering | Priority 110, one in flight, abort on move, reuse of existing bitmaps, a small LRU |
| Page labels are wrong or duplicated in some PDFs | Both physical and labelled readings are shown when they disagree. Labels are never used without showing them |
| Drag payloads differ between target apps | Plain, HTML and our own MIME type are all provided. Text and contenteditable targets are tested. Nothing is lost if a target takes only `text/plain` |
| Data growth from lookup history | The caps, device-local storage, a switch to turn it off, and Clear |
| Too many shortcuts | Only four new keys (Shift + H, M, ', Alt + Shift + arrows). They appear in tooltips, the shortcuts dialog and the palette, so they're found rather than memorized |

---

## 11. Non-goals

- Touch scrub, touch placeholders and pen input (Android and touch-first work are paused).
- Per-document colour meanings and more than five colours (the content colours are fixed by style guide §2.4).
- Syncing lookup history or placeholders.
- Any AI behaviour. The commands are ready for Phase 25 but call nothing.
- Changing PDF page content (`/Subj` is annotation metadata, written only on export).

---

## Appendix A · Key strings (excerpt; WP0 writes the full table)

| Key | English | 简体中文 |
| --- | --- | --- |
| `select.unitSentence` | Sentence | 句子 |
| `select.unitParagraph` | Paragraph | 段落 |
| `pass.start` | Second pass | 回看批注 |
| `pass.chip` | Second pass · {n} of {total} | 回看批注 · 第 {n} / {total} 处 |
| `pass.allColors` | All colours | 全部颜色 |
| `pass.empty` | No highlights yet | 还没有划线 |
| `pass.leave` | Read (Esc) | 继续阅读（Esc） |
| `meanings.title` | Highlight colours | 划线颜色 |
| `meanings.placeholder` | Add a meaning | 添加含义 |
| `meanings.suggest` | Use Claim · Method · Result · Question · Term | 使用 观点 · 方法 · 结果 · 疑问 · 术语 |
| `meanings.edit` | Edit meanings… | 编辑颜色含义… |
| `meanings.groupExport` | Group by meaning | 按含义分组 |
| `lookups.heading` | Recent lookups | 最近查词 |
| `lookups.today` | Today | 今天 |
| `lookups.yesterday` | Yesterday | 昨天 |
| `lookups.earlier` | Earlier | 更早 |
| `lookups.times` | Looked up {count} times | 已查过 {count} 次 |
| `lookups.clear` | Clear lookup history | 清除查词记录 |
| `placeholder.drop` | Drop placeholder | 放置夹页条 |
| `placeholder.tip` | Placeholder {n} · p. {page} | 夹页条 {n} · 第 {page} 页 |
| `placeholder.moved` | Placeholder {n} moved here | 夹页条 {n} 已移到这里 |
| `placeholder.clear` | Clear placeholders | 清除夹页条 |
| `pageFinder.label` | Go to page, label, section or figure | 跳转到页码、页签、章节或图表 |
| `pageFinder.printed` | p. {label} (printed) | 第 {label} 页（印刷页码） |
| `pageFinder.file` | Page {page} of the file | 文件第 {page} 页 |
| `pageFinder.looking` | Looking for {label}… | 正在查找 {label}… |
| `scrub.page` | p. {page} / {total} | 第 {page} / {total} 页 |
| `review.again` *(unchanged)* | Again | 重来 |
