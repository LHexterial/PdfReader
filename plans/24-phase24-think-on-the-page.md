# Phase 24 plan: think on the page — marginalia, figures and references, skim and overview (v0.15.0)

> **Status: superseded for implementation by [`design/phase24/brief.md`](../design/phase24/brief.md), 2026-12-18.** The brief's rulings (§2) refine this plan against the code at `3bdae31`. Where the two disagree, the brief wins. This plan still describes **what** each feature does.
>
> **Original status: draft for the owner's review, 2026-12-11.** Nothing is built. Decisions marked *assumed* follow the recommendations of `plans/proposal-functional-features.md` (revision 2) and can be changed in review (§2).
> **Where it comes from:** proposal features F6 (marginalia), F7 (figures and reference ledger) and F8 (skim pass and paper overview).
> **Scope: desktop first.** These features use the room a desktop window has beside the page. At narrow widths each one falls back as described; the mobile web layout must not regress. `android-port/` stays paused.
> **Constraints unchanged:** Local-First; main entry `< 500 kB`; entry CSS ≤ 132,960 B; zero extra `PdfPage` canvas redraws; en / zh-CN aligned with no Chinese full stops; `prefers-reduced-motion` and Settings › Motion respected; **no sound, ambience or speech features**; no built-in sample document; tokens only from `tokens.css` / `motion.css`; stable layout (style guide §4).
> **Follows:** Phase 23 (v0.14). Phase 24 has **no hard dependency on Phase 23** and can be swapped with it; it needs Phase 22's page text model and geometry.

---

## 0. Why this phase

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | A comment lives in the Notes panel or behind a sticky-note icon, away from its passage. On a 1440px window at fit page, about 300px of desk on each side of the page is empty | `AnnotationsPanel.tsx`, `AnnotationLayer.tsx`; desk geometry in `viewerLayout.ts` |
| G2 | Figures and references can be previewed one at a time (Phase 13), but not browsed as a set, kept in view while reading, or followed from citation to citation | `referenceIndex.ts` builds captions and entries lazily on first hover; no reverse map of citations |
| G3 | There's no way to produce a citation for the paper being read | `quote.ts` reads `getMetadata()` for *Copy as quote*, but nothing assembles BibTeX or RIS |
| G4 | Deep reading is well supported (lamp, ruler, column view), but the first pass isn't. Brainstorm items A8 (skim) and A9 (paper overview) were never scheduled | `plans/brainstorm-reading-ux-and-polish.md` §A |
| G5 | Document details in the inspector footer shows file facts only | `RightInspector.tsx` |

---

## 1. Direction: think on the page

> **Your thinking stays beside the text. The paper's structure is there when you want it, and gone when you don't.**

1. **Beside, never over.** Margin notes and figure cards live in the desk, not on the paper. The page is never covered by something the reader didn't pin.
2. **Nothing moves to make room.** Turning marginalia on never changes the zoom. Making room is a separate, explicit zoom choice.
3. **One pass, then depth.** Skim shows the paper's skeleton, and one click returns to normal reading exactly there.

---

## 2. Decisions (assumed, open to review)

| # | Decision | Assumed outcome | Alternative |
| --- | --- | --- | --- |
| D1 | Margin side | Right in single-page view; the **outer** side of each page in double-page view | Always right |
| D2 | Making room for notes | A zoom choice **Fit page with notes** (and **Fit width with notes**) in the zoom menu and palette; never automatic | Automatic shrink when marginalia turns on (breaks *Stable layout*) |
| D3 | Marginalia toggle | **N**; default mode *Auto* | Off by default |
| D4 | Figures location | Sidebar **Pages** tab with the text switcher *Pages · Figures* | A fifth sidebar tab |
| D5 | Skim and the lamp | Skim **suspends** the lamp while active and restores it afterwards | Both at once |
| D6 | Skim key | **Shift + S** | Palette only |
| D7 | Citation storage | The reader's edits to *Cite this paper* sync with the document | Device-local |
| D8 | Version | `0.15.0`, What's New updated | — |

---

## 3. Architecture

### 3.1 Module map

```
 src/core/annotations/
   marginLayout.ts       NEW  pure collision layout for margin notes
 src/core/pdf/
   referenceIndex.ts     CHANGED  citation occurrences (reverse map), figure entries with regions
   citationMeta.ts       NEW  pure: metadata from PDF info / XMP + first-page lines; BibTeX / RIS writers
   skimPlan.ts           NEW  pure: which spans stay lit on a page
   abstract.ts           NEW  pure: abstract extraction from the first pages
 src/components/viewer/
   MarginNotesLayer.tsx  NEW  desk-space overlay per page
   MarginNote.tsx        NEW  one note: read, hover, edit
   SkimLayer.tsx         NEW  per-page SVG mask shade
   wordGeometry.ts       CHANGED  measures sentence and line spans, not only tokens
 src/components/layout/
   FiguresPanel.tsx      NEW  (lazy) Pages › Figures
   PaperOverview.tsx     NEW  (lazy) Document details content
   CiteDialog.tsx        NEW  (lazy) Cite this paper
 src/components/viewer/PeekCard.tsx  CHANGED  citation ledger row, follow tick for pinned figures
 src/store/
   useMarginNotes.ts     NEW  mode, focused note, editing state per window
   useSkim.ts            NEW  skim state per window, lamp suspension
 src/core/pdf/zoom.ts    CHANGED  fit-page-notes / fit-width-notes modes
```

### 3.2 Data model

```ts
// FitMode (additive): 'fit-page-notes' | 'fit-width-notes'
// AmbiencePreferences.paper (additive)
marginNotes?: 'auto' | 'ticks' | 'off';      // default 'auto'

// PdfDocumentMeta (additive)
citation?: CitationRecord;
export interface CitationRecord {
  type: 'article' | 'inproceedings' | 'misc' | 'thesis' | 'book';
  title: string; authors: string[]; year?: number;
  venue?: string; volume?: string; pages?: string;
  doi?: string; arxiv?: string; url?: string;
  key: string;                       // BibTeX key, editable
  source: 'detected' | 'reader';
  updatedAt: number;
}

// referenceIndex (in memory, per document instance)
export interface CitationOccurrence { page: number; rects: NormalizedRect[]; sentence: string; viaLink: boolean }
export interface ReferenceIndex {
  // …existing fields…
  citedBy: Map<string /* referenceKey */, CitationOccurrence[]>;
  figures: FigureEntry[];            // figures, tables and algorithms in document order
}
export interface FigureEntry { key: string; kind: 'figure' | 'table' | 'algorithm'; label: string; caption: string; page: number; region: NormalizedRect }
```

- **No new store and no DB version bump.** Margin notes are the existing annotation comments; figures and citations are derived in memory; the citation record lives on the document meta.
- **Sync / backup:** `citation` syncs (D7, merged by `updatedAt`); `marginNotes` preference syncs with the other reading preferences.

### 3.3 Margin geometry

```
 pane ┌──────────────────────────────────────────────────────────────────┐
      │        ┌──────────── page ────────────┐ ←gap→ ┌──notes──┐ ┊map┊ │
      │        │                              │  16   │ ≥ 176px │      │
      │        └──────────────────────────────┘       └─────────┘      │
      └──────────────────────────────────────────────────────────────────┘
```

- **Gutter** = distance from the page's outer edge to the margin map's inner edge (or the pane edge), minus `--space-4` on each side. Computed by a pure function in `viewerLayout.ts` from values the viewer already has (page box, pane width, margin map width).
- **Modes:** gutter ≥ 176px → **notes** (width = min(gutter, 280px)); 24px ≤ gutter < 176px → **ticks**; below that → **no margin UI** (the Notes panel and sticky-note icons stay, as today).
- The gutter is recomputed on zoom, resize and split changes, never on scroll.
- **Fit page with notes** computes the scale so that the page plus a 240px notes column plus gaps fits the pane width (and, for *page*, the height). It's a fit mode like the others: remembered per window and shown in the zoom menu with a short description. Choosing it redraws canvases once, like any zoom change; turning marginalia on or off doesn't.

### 3.4 Margin layout (`marginLayout.ts`, pure)

```ts
export interface MarginInput { id: string; anchorY: number /* px in page box */; height: number; priority: number }
export interface MarginPlacement { id: string; y: number; displaced: boolean; collapsedInto?: string }
export function layoutMarginNotes(items: MarginInput[], opts: { gap: number; maxDisplacement: number; focusId?: string; pageHeight: number }): MarginPlacement[];
```

1. Sort by `anchorY`, then by creation time.
2. Place each note at `max(anchorY, previousBottom + gap)` (gap = 8px).
3. If `focusId` is set, place the focused note exactly at its anchor first, then lay out the notes above it **upwards** and the notes below it downwards (as review comments in editors do).
4. A note displaced by more than `maxDisplacement` (240px) or past the page bottom plus the page gap joins a **stack** with the note above it: *+2 more* (sans `--text-xs`), which expands on click.
5. Output positions are applied as `transform: translateY()` so layout changes can animate without reflow.

Note heights are measured once per text change with a hidden measuring element of the same width and font (no layout thrash: one batch read, one batch write per page).

### 3.5 Skim plan (`skimPlan.ts`, pure)

For a page's `PageTextModel` and inferred or PDF outline, the lit spans are:

| Kept | Rule |
| --- | --- |
| Headings | Outline entries on the page (their line), plus lines matched by the inferred-outline heading rules |
| First sentence of each paragraph | `sentences[0]`, or the first two when the first is shorter than 8 words |
| Captions | Paragraphs that `isCaptionParagraph` accepts, in full |
| Abstract | The whole abstract (§3.7) |
| Bold key sentences | *Not in this phase* (font weight isn't reliable across PDFs) |

Spans become rects with Phase 22's geometry, extended to measure a sentence span across lines (one `Range` per span; one rect per line). Figures are left unshaded.

### 3.6 Citation metadata (`citationMeta.ts`, pure)

| Field | Sources, in order |
| --- | --- |
| Title | XMP `dc:title` → Info `Title` (if it isn't a file name) → the largest-font line block on page 1 above the first author line |
| Authors | XMP `dc:creator` → Info `Author` (split on `,` `;` `and` `·`) → the line block under the title, with affiliations and superscript markers removed |
| Year | XMP `xmp:CreateDate` → arXiv ID year → a copyright or venue line with a four-digit year → Info `CreationDate` |
| DOI | `10.\d{4,9}/\S+` on the first two pages, trailing punctuation trimmed |
| arXiv | `arXiv:\d{4}\.\d{4,5}(v\d+)?` or the old `[a-z\-]+/\d{7}` form |
| Venue | A first-page line matching conference or journal patterns (`Proceedings of`, `In Advances in`, `Journal of`, `会议`, `学报`) |
| Key | `lastname` of the first author + year + the first content word of the title (`vaswani2017attention`) |

BibTeX and RIS writers escape correctly (`{}` for capitals in titles, `--` for page ranges, LaTeX special characters). Detection confidence is not shown as a number; the dialog marks each detected field as *detected* until edited.

### 3.7 Abstract extraction (`abstract.ts`, pure)

The paragraphs after a heading matching *Abstract* / *摘要* (outline or inferred rules) up to the next heading, on pages 1–2; otherwise the first paragraph on page 1 of 60–400 words that follows the author block. Cut to 1,500 characters at a sentence boundary. If nothing qualifies, the overview simply has no abstract section.

### 3.8 Performance budget

| Work | Budget |
| --- | --- |
| Margin layout per page | ≤ 1 ms for 40 notes; recomputed on note change, zoom, resize, focus; never on scroll |
| Margin notes rendered | Visible pages ±1 only |
| Figures grid | Crops through `peekRender` (offscreen, Phase 13), rendered as tiles scroll into view; at most 4 concurrent renders; cached in the peek renderer's existing LRU |
| Citation reverse map | Built with the reference index (same idle slices), adds ≤ 15 % to its build time |
| Skim plan + mask per page | ≤ 4 ms in an idle slice; masks for visible pages ±1 |
| Lazy chunks | Margin notes ≤ 14 kB gzip; Figures ≤ 10 kB; Overview + Cite ≤ 12 kB; Skim ≤ 6 kB |

---

## 4. Workstreams

### W1 · Marginalia (F6)

**What appears in the margin:** every annotation on the page with a non-empty comment (highlight, underline, strike-through, area) and every sticky note. Highlights without comments don't appear.

**A margin note:**

```
   ┊ This is the key claim: compare        ← serif --text-sm / --leading-sm, --muted
   ┊ with RNN cost (§3.2)                    max 6 lines, then "…" with "More" on hover
   ┊                                p. 4  ← no page label inside the margin (the page is beside it)
   ↑ 2px rule in the annotation's colour at 60% opacity (amber, mint, sky, rose, violet)
```

- No background and no shadow (it's pencil on the desk, not a card). On hover: `--hover` fill, `--radius-sm`, the rule at full opacity, and the linked highlight brightens (its fill alpha +0.08).
- A **displaced** note (moved down by collisions) shows a hairline leader (`--line`) from its rule's top to the anchor's line, drawn only while the note or its highlight is hovered or focused.
- A sticky note's anchor is its point; its margin note carries a 12px pilcrow glyph (the Phase 21 `pilcrow` mark) before the first line.
- **Ticks mode:** a 2px × 12px rule in the annotation colour, level with the anchor, in the gutter. Hover shows the first line in a tooltip; click opens the note in a peek-style card (the existing peek material, 280px) with full editing.

**Writing and editing:**

| Action | Result |
| --- | --- |
| Selection popover › **Note** (or **N** with the popover open) | Creates a highlight in the last-used colour and opens an **editing** margin note at its anchor with the caret in it (in ticks mode: the peek-style card) |
| Double-click a note, or **Enter** on a focused note | Edit in place |
| **Esc**, click elsewhere, or focus leaving | Save; an empty new note is discarded (the highlight stays); an emptied existing note becomes a plain highlight, with Undo toast |
| **Ctrl/⌘ + Enter** | Save and leave editing |
| Note menu (**⋯** on hover): *Change colour*, *Go to in Notes panel*, *Copy*, *Delete* | Delete removes the annotation, with the existing Undo toast |

- The editor is a `textarea` that grows with its content (max 12 lines, then scrolls), same font as the read state, `--inset` fill, `--radius-sm`, focus ring from `--focus-ring`. Nothing else on the page moves while it grows: notes below are shifted with transforms.
- **IME:** composition is respected (no saving on Enter during composition), as in `NoteCommentField.tsx`.

**Modes and controls:**

- **N** toggles marginalia (D3) for the active window; the state shows in **⋯ › Reading aids** and the palette with On / Off tags. Settings › Reading › *Show notes in the margin: Auto · Always ticks · Off*.
- With marginalia on and no room, a one-time hint near the zoom control: *Not enough room for notes. Fit page with notes makes room.* with a button that applies D2's fit mode.
- **Keyboard navigation:** **Alt + ↓ / Alt + ↑** move focus to the next / previous margin note in reading order across pages (scrolling the anchor to the reading line, 38 %); **Enter** edits; **Esc** returns focus to the page.
- **Split windows:** each window computes its own gutter; notes appear only where there's room.
- **Focus mode:** marginalia stays available (it's reading, not tools); new notes can't be created there, matching focus mode's existing rule for sticky notes (v0.7).
- **Lamp:** margin notes beside the lit paragraph stay at full opacity; others take the lamp's dim factor × 0.5, so the margin doesn't compete with the lit text.

**Motion (W1):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Notes appear | Marginalia on / page enters | opacity | `--dur-3`, `--ease-standard` | At once |
| Notes re-layout | Edit grows, focus change, new note | `transform: translateY` | `--dur-3`, `--ease-standard` | At once |
| New note | Create | `float-rise` from 4px left (translateX) | `--dur-2`, `--ease-enter` | Opacity only |
| Leader line | Hover / focus | opacity | `--dur-2` | At once |
| Linked highlight | Hover a note | fill alpha | `--dur-1` | At once |
| Stack expand | *+2 more* | stacked notes `float-rise`, `--stagger` | `--dur-2` | At once |
| Note removed | Delete | `float-away` | `--dur-2` × exit factor | At once |

**Accessibility:** the notes layer is a `complementary` region per page (*Notes on page 4*); each note is an `article` with `aria-describedby` pointing at a visually hidden copy of the quote's first 80 characters; ticks are buttons named by the note's first line; Alt + ↓ / ↑ are listed with `aria-keyshortcuts`.

### W2 · Figures (F7, part 1)

**Pages › Figures** (D4): the Pages tab gains the text switcher *Pages · Figures* (Phase 19 grammar).

```
  Pages · Figures
  ─────────────────────────────────────
  All · Figures 8 · Tables 3 · Algorithms 1          ← filter toggles, sans --text-xs
  ┌──────────────┐ ┌──────────────┐
  │   crop        │ │   crop        │                 ← tile: --paper, square corners (it's paper)
  └──────────────┘ └──────────────┘                     L2 contact shadow
  Figure 1  p. 3   Figure 2  p. 4                     ← label sans --text-xs 560, page --quiet
  The Transformer  Scaled dot-product…                ← caption first sentence, serif --text-xs, 2 lines
```

- Two columns when the sidebar is ≥ 280px wide, otherwise one. Tiles are 4:3 crops of the figure region (`FigureEntry.region`, padded by 4 %), rendered by `peekRender` at the tile's device-pixel size.
- **Building:** opening Figures triggers the reference index for the whole document if it hasn't been built (today it's built on first hover). While it builds, tiles appear as they're found, with *Finding figures · page 12 of 40* and the `loop-writing` drawing (loops only while working).
- **Interaction:** click or **Enter** jumps to the figure (landing marker on the figure region); **P** or the tile's pin button pins it as a peek card (the existing pinned peek, three per window); **↑ ↓ ← →** move between tiles; typing filters by label or caption text (a small filter field appears on the first keystroke).
- **The current figure:** the tile whose figure is nearest the reading line gets a 2px clay left rule and scrolls into view in the grid (only while the Figures panel is visible).
- **Empty:** *No figures found in this document*, with the existing search empty-state illustration from the Phase 17 set at its standard size (no new art).

**Pinned figures follow the text:**

- A pinned peek card for a figure, table or algorithm shows a **follow tick**: a 2px × 16px clay rule on its left edge that appears when the paragraph at the reading line mentions its label (`findTextReferences` on that paragraph, matched to the pinned key). It fades when the reading line moves on.
- Checked only on scroll idle (the existing `scrollActivity` idle signal), never per frame.
- The card's header gains *Follow* (a toggle, on by default for figure cards): when off, no tick.

### W3 · Reference ledger and Cite this paper (F7, part 2)

**Reverse map:** while building the reference index, every citation found by `findTextReferences` (for example `[12]`, `[3, 7–9]`, `(Vaswani et al., 2017)`) and every internal link whose destination resolves to a reference entry is recorded as a `CitationOccurrence` with its sentence (from the page text model) and rects.

**In the citation peek card** (existing card, new footer row):

```
  [12] A. Vaswani, N. Shazeer, … Attention is all you need. NeurIPS, 2017.
  ──────────────────────────────────────────────────────────────
  Cited 4 times   ‹ 2 of 4 ›          Copy   arXiv ↗   DOI ↗
```

- **‹ ›** (buttons; with the card focused, **,** and **.**) step through the citing sentences: the reader jumps to each (landing marker on the sentence's rects), and the card stays pinned in place. Stepping from a hover card pins it automatically, so it doesn't disappear when the pointer leaves.
- **Copy** copies the reference entry's cleaned text. **arXiv ↗ / DOI ↗ / Scholar ↗** appear only when an identifier is found in the entry text; they're plain links that open a new tab on click. No request is made before the click.
- The current occurrence (*2 of 4*) is the one nearest the reading line when the card opens.

**Cite this paper:**

- Entry points: Document details (overview, W5), the palette (*Cite this paper*), and (with Phase 23) the Library card menu.
- **Dialog** (L4 modal, Settings material, 520px):

```
  Cite this paper
  ───────────────────────────────────────────
  Type      Article ▾
  Title     Attention Is All You Need              detected
  Authors   Ashish Vaswani; Noam Shazeer; …        detected
  Year      2017      Venue  NeurIPS               detected
  DOI       —         arXiv  1706.03762            detected
  Key       vaswani2017attention
  ───────────────────────────────────────────
  BibTeX · RIS
  ┌──────────────────────────────────────────┐
  │ @inproceedings{vaswani2017attention,     │
  │   title = {Attention Is All You Need},   │
  │   …                                       │
  └──────────────────────────────────────────┘
                              Copy    Done
```

- The preview is set in the sans at `--text-sm` with tabular figures and `white-space: pre`, in an `--inset` well. The app has no monospace token, and this plan doesn't add one.
- Fields are inline inputs; *detected* is a `--quiet` sans `--text-xs` tag that disappears when the field is edited. The preview updates as you type. **Copy** copies the selected format; the check confirms with the existing copy-check motion. Edits save to `PdfDocumentMeta.citation` on **Done** or **Esc**.

**Motion (W2–W3):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Switcher underline | *Pages* ↔ *Figures* | existing sliding indicator | `--dur-2` | At once |
| Figure tiles | Rendered | opacity | `--dur-2`, `--stagger` within a batch of 6 | At once |
| Current-figure rule | Reading line moves | opacity | `--dur-2` | At once |
| Follow tick | Mention at the reading line | opacity + `scaleY` from 0.6 | `--dur-2`, `--ease-enter` | Opacity only |
| Ledger step | ‹ › | existing jump easing + landing marker | existing | existing |
| Cite dialog | Open / close | existing dialog presence | existing | existing |

### W4 · Skim pass (F8, part 1)

- **Shift + S** (D6), **⋯ › Reading aids › Skim**, or the palette toggles skim for the active window.
- **Look:** each visible page gets an SVG mask overlay (`SkimLayer`, at `--z-page-overlay`): a full-page rect filled with the lamp's shade colour at the lamp's *Shade* opacity, with holes for the lit spans (§3.5), each hole padded by 2px with 3px rounded corners and a 6px feather (an SVG `feGaussianBlur` on the mask, computed once per page). Figures are holes too.
- **Lamp suspension** (D5): turning skim on remembers the lamp state and turns the lamp off; turning skim off restores it.
- **Reading through:** **Space** / **Page Down** move to the next lit block that's below the reading line (headings, first sentences, captions, in reading order across columns, using Phase 15's column order), scrolling it to the reading line with the column-paging easing (`--dur-4`). **Shift + Space** / **Page Up** go back.
- **Leaving:** clicking any paragraph (lit or not) ends skim, scrolls that paragraph to the reading line, and shows the landing marker there; if the lamp was on before, it lights that paragraph. **Esc** or **Shift + S** end skim without moving.
- **Margin map:** while skimming, sections whose headings have passed the reading line during this pass get a faint `--line`-coloured fill on the map, so the reader sees what's covered. Cleared when skim ends.
- **Pages without text:** no mask (shown as normal); the mode chip shows *Some pages have no text to skim* once.
- **Status:** a floating mode chip (the Phase 20 chip) *Skim · Esc to read* while active; it follows the stable-layout rule.

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Shade | Skim on / off | opacity | `--dur-3`, `--ease-standard` | At once |
| Holes | First render of a page | — (holes are static) | — | — |
| Next block | Space | scroll with column-paging easing | `--dur-4` | Jump |
| Leaving at a paragraph | Click | shade opacity → 0, landing marker | `--dur-3` | At once |
| Map coverage | Heading passes | fill opacity | `--dur-3` | At once |

### W5 · Paper overview (F8, part 2)

Document details (the inspector footer) opens as today; its content becomes:

```
  About this document
  ─────────────────────────────────────────────
  Attention Is All You Need                         ← serif --text-lg
  Ashish Vaswani, Noam Shazeer, Niki Parmar, …      ← serif --text-sm --muted, "and 5 more" after 3
  NeurIPS 2017 · arXiv 1706.03762                   ← sans --text-xs --quiet
  ▸ Abstract                                        ← disclosure; serif --text-sm when open
  ─────────────────────────────────────────────
  15 pages · 7 sections · 5 figures · 4 tables · 41 references · 12 terms
  About 48 min at your pace                         ← only after the reader has a pace (Phase 11)
  Reading level  ────●──  Comfortable               ← Phase 22
  Cite this paper      Skim this paper (⇧S)
  ─────────────────────────────────────────────
  File · 2.1 MB · PDF 1.5 · added 3 Dec             ← today's facts, condensed
```

- Counts link to where they live: sections → Outline, figures / tables → Pages › Figures (filtered), references → the References heading, terms → Outline › Glossary.
- **Reading time** uses the stored reading pace (pages per minute, device-local) × remaining pages; it reads *About 48 min left* when the reader is part-way through.
- Metadata comes from the citation record (detected or edited); the abstract from §3.7. Everything is computed locally and lazily when Document details first opens.

---

## 5. Design assets (`design/phase24/`)

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Marginalia on a real paper at 1440 / 1280 / 1024 wide (notes, ticks, none), editing, stacks, leaders, double-page outer margins, three themes, lamp on; Figures grid; citation card with ledger; Cite dialog; skim on a two-column page; overview |
| `motion/margin-relayout.html` | Frame strip: focus re-layout and a growing editor |
| `copy/strings.md` | All new strings, en / zh-CN |

Kit art used: `pilcrow` (sticky notes in the margin), `loop-writing` (building figures), existing empty-state art. No new illustration.

---

## 6. Order of work

| PR | Contents | Depends on | Size |
| --- | --- | --- | --- |
| A | **W1** gutter geometry, `marginLayout`, `MarginNotesLayer`, editing, ticks, keys, fit-with-notes modes | Phase 22 (none of its data, only the overlay conventions) | M |
| B | **W2 + W3** reference index extensions, Figures panel, follow tick, ledger row, citation metadata, Cite dialog | Phase 22 page text model (sentences for occurrences) | M |
| C | **W4 + W5** span geometry, skim plan and layer, lamp suspension, map coverage, abstract, overview | Phase 22 geometry; B (citation record for the overview) | M |
| D | Hints (first marginalia: *Write in the margin: select text, then N.*; first skim: *Space moves to the next first sentence.*), shortcuts, snapshots, `0.15.0`, What's New, style guide v1.7 (marginalia, figures grid, skim), `resolutions/24-*.md` | A, B, C | S |

A and B can run in parallel. C's overview part waits for B.

**Task breakdown:**

- **A:** gutter function + tests · `marginLayout` + tests (focus, stacks, page bottom) · height measurement batching · `MarginNote` read / hover / edit / menu · creation from the popover · ticks + peek-style card · Alt + ↓ / ↑ navigation · mode preference + **N** + palette + aids menu · fit-with-notes in `zoom.ts` and the zoom menu · lamp dimming of notes · split-window behaviour · a11y.
- **B:** `citedBy` during index build (text references + link destinations) · `figures` entries with regions · Figures panel (switcher, filters, tiles, keys, current figure, building state) · follow tick on pinned peeks (scroll-idle check) · ledger row with stepping and auto-pin · identifier links · `citationMeta` + BibTeX / RIS writers + tests on 30 real first pages · Cite dialog + persistence + sync merge.
- **C:** **Shift + S** in the Shift branch of `getReaderShortcut` · Space / Page Down routing while skim is on (Space currently maps to `auto-scroll-space`, which lets the key through when auto-scroll is off; skim takes it first, and auto-scroll is paused while skimming) · span measurement in `wordGeometry` · `skimPlan` · `SkimLayer` SVG mask with feather · lamp suspension and restore · Space / Page Down stepping across columns · leaving at a paragraph · margin-map coverage · mode chip · `abstract.ts` · `PaperOverview` with links and pace estimate.

---

## 7. Dependencies

- **Incoming:** Phase 22's `PageTextModel` and geometry (sentences for citation occurrences and skim spans), `ReadingLevel` and glossary counts (overview). Phase 13's peek cards and renderer. Phase 15's column order and inferred outline. Phase 20's floating mode chip.
- **Not needed:** Phase 23. If the phases are swapped, *Cite this paper* in the Library card menu is added when the later of the two ships.
- **Outgoing:** Phase 25's notebook (if approved) lets the reader drag a margin note in, and cites quotes with the citation record. Ask (F9) uses the abstract and section structure to label retrieved passages.

---

## 8. Acceptance criteria

1. Typecheck, all tests and build pass; main entry `< 500 kB`; entry CSS ≤ 132,960 B; lazy chunks within §3.8.
2. Turning marginalia on or off, switching its mode, opening the Figures panel or toggling skim causes **zero** layout shift (CLS 0), keeps the zoom and `scrollTop`, and **zero** extra `PdfPage` canvas draws. *Fit page with notes* redraws once, as any zoom change.
3. At 1440 × 900, fit page, a page with 12 commented highlights shows every note beside its anchor or in a stack, never overlapping another note, never covering the page; at 1024 wide it shows ticks; editing a note grows it while notes below move by transform only.
4. A note can be created, edited, recoloured and deleted entirely from the keyboard, including Alt + ↓ / ↑ navigation and Undo.
5. Pages › Figures lists every figure, table and algorithm the reference index finds on the reader-edition fixture and a 30-paper corpus sample, in document order with correct pages; pinning a figure and scrolling to a paragraph that mentions it shows the follow tick within one scroll-idle.
6. A citation peek shows *Cited N times* matching a hand count on the corpus sample (±1 for ranges such as `[3–9]`), and stepping lands on each citing sentence.
7. *Cite this paper* produces correct title, first author and year on at least 25 of the 30 corpus papers; the BibTeX output parses with a reference BibTeX parser in tests; edits persist and sync.
8. Skim lights headings, first sentences and captions on the fixture; Space visits them in reading order across both columns; clicking a paragraph ends skim there; the lamp is restored to its previous state.
9. The overview shows title, authors, abstract (when present), counts that link to their views, and a reading-time estimate once a pace exists.
10. Three themes pass the contrast matrix for margin text (`--muted` on `--desk` ≥ 4.5:1), ticks and rules (≥ 3:1); en / zh-CN aligned; no `android-port/` changes; no sound or speech features.

## 9. Tests

| File | Covers |
| --- | --- |
| `phase24Gutter.test.ts` | Gutter widths for single, double, split and zoom cases; mode thresholds; fit-with-notes scale |
| `phase24MarginLayout.test.ts` | Ordering, gaps, focus layout up and down, stacks, page-bottom overflow |
| `phase24MarginNotes.test.tsx` | Rendering of comments and sticky notes, hover linking, edit / save / discard / Undo, IME, ticks card, keys, focus-mode rule, lamp dimming, draw counts, no layout shift |
| `phase24ReferenceLedger.test.ts` | `citedBy` from text references and links, ranges, sentence capture |
| `phase24Figures.test.tsx` | Panel switcher, filters, tiles, keys, current figure, building state, pinning, follow tick on scroll idle |
| `phase24CitationMeta.test.ts` | Each field's source order; 30 first-page fixtures; BibTeX / RIS escaping; key generation |
| `phase24CiteDialog.test.tsx` | Fields, *detected* tags, live preview, copy, persistence, sync merge |
| `phase24Skim.test.tsx` | Skim plan rules, mask holes, lamp suspension, stepping order across columns, leaving at a paragraph, map coverage, mode chip |
| `phase24Overview.test.tsx` | Abstract extraction, counts and links, pace estimate states |
| Corpus `tests/fixtures/papers30/` | First-page text layouts (no PDFs shipped) for metadata and figure tests |
| Browser check | Marginalia at three widths and three themes, editing, Figures, Cite, skim; CLS 0; draw counts |

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Many comments on one page crowd the margin | Stacks after 240px displacement; ticks mode; the Notes panel stays the full list |
| Height measurement causes layout thrash | One measuring element, batch reads then writes, only on text change |
| Figure regions are wrong on some layouts | Tiles are crops with padding; clicking always lands on the caption's page; regions come from the same detection as night-paper figure colours, already tested |
| Citation patterns vary (numeric, author–year, superscripts) | Numeric and author–year in this phase; superscript citations count only when they're links; counts are labelled exactly as found |
| Metadata heuristics fail | Every field editable; *detected* tags; never auto-copied |
| Skim masks cost paint on large pages | One SVG per visible page ±1, static holes, opacity-only transitions; the feather is filtered once per page |
| Skim and lamp interplay confuses | Mutually exclusive (D5) with restore; the mode chip says how to leave |

## 11. Non-goals

- Threaded discussions, replies or comment authorship;
- Freehand drawing in the margin (pen and ink is deferred);
- Fetching reference metadata from the internet (Crossref, Semantic Scholar);
- A citation manager or bibliography export across documents;
- AI summaries in the overview (Ask is Phase 25, and only on request);
- Phone-specific layouts and `android-port/`.

---

## Appendix A · New strings (excerpt)

| Key | en | zh-CN |
| --- | --- | --- |
| `margin.toggle` | Notes in the margin | 页边笔记 |
| `margin.mode.auto` | Auto | 自动 |
| `margin.mode.ticks` | Always ticks | 仅显示标记 |
| `margin.more` | +{count} more | 另有 {count} 条 |
| `margin.noRoom` | Not enough room for notes. Fit page with notes makes room. | 页边空间不足，可选择“适合页面并显示笔记” |
| `zoom.fitPageNotes` | Fit page with notes | 适合页面并显示笔记 |
| `zoom.fitWidthNotes` | Fit width with notes | 适合宽度并显示笔记 |
| `figures.tab` | Figures | 图表 |
| `figures.finding` | Finding figures · page {page} of {total} | 正在查找图表 · 第 {page} / {total} 页 |
| `figures.follow` | Follow | 跟随 |
| `ledger.citedTimes` | Cited {count} times | 被引用 {count} 次 |
| `ledger.position` | {index} of {count} | 第 {index} / {count} 处 |
| `cite.title` | Cite this paper | 引用本文 |
| `cite.detected` | detected | 自动识别 |
| `skim.toggle` | Skim | 速读 |
| `skim.chip` | Skim · Esc to read | 速读 · 按 Esc 返回阅读 |
| `overview.title` | About this document | 关于本文档 |
| `overview.abstract` | Abstract | 摘要 |
| `overview.timeLeft` | About {time} left at your pace | 按你的速度约需 {time} |
