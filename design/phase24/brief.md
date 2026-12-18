# Phase 24 implementation brief: think on the page (v0.15.0)

**Status:** final, ready for delegation, 2026-12-18. The owner confirmed every behaviour-changing ruling the same day ([`delegation.md`](delegation.md), *Before you start*). Nothing is built yet. Phase 23 is closed: it was merged to `main` at `dbdae45`, the top-bar follow-up landed as `f01aa5a`, and the layout backlog was recorded as `3bdae31`. On 2026-12-18 at `3bdae31` the lead confirmed that typecheck, the build and all 161 test files (2,034 tests) pass.
**Target release:** v0.15.0
**Author role:** design and technical lead. Agents implement the work, and the lead then reviews the result against this brief.
**Companion files:**
- [`work-orders.md`](work-orders.md): one self-contained work order (WP) per agent.
- [`delegation.md`](delegation.md): the refinements the owner confirmed, the hand-out order, the branches, merge rules and the prompt for each agent.
- [`copy/strings.md`](copy/strings.md): every new en / zh-CN string, already written. Agents don't write copy.
- [`tools/make-paper.mjs`](tools/make-paper.mjs): generates the two-column test paper used for browser evidence (§9).
- [`plans/24-phase24-think-on-the-page.md`](../../plans/24-phase24-think-on-the-page.md): the feature plan. This brief turns it into work orders.

> **Agents: read in this order.**
> 1. This brief, all of it. §2 settles where the plan and the code disagree. §4 has the rules every work order must follow.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus the work orders you depend on.
> 3. The plan sections your work order cites. Read the plan for **what** a feature does. Where the plan and this brief disagree, **this brief wins** (§2).
> 4. The [style guide](../STYLE_GUIDE.md): §0 (quick rules), §4.5 (stable layout), §6.3 (stacking), §7 (icons), §9 (illustration), §10.4 (popovers), §12 (motion), §13 (copy), §14 (accessibility) and §17 (definition of done).
>
> When this brief and the code disagree, the code wins for **token values and existing APIs**, and this brief wins for **placement, behaviour and copy**. Report every disagreement in your evidence notes (§7). Don't guess.

**There is no visual kit this phase.** The plan adds no new illustration or icon drawing (plan §5). Every surface is specified in words and measurements here and in the work orders, and builds on components that already exist. So there's no review board. Screenshots are compared against the work orders' specifications instead.

---

## 1. Purpose and scope

Phase 24 uses the room a desktop window has beside the page:

| Feature | In one sentence | Plan |
| --- | --- | --- |
| **F6 Marginalia** | Comments and sticky notes appear in the desk beside the passage they belong to. You can write, edit, recolor and delete them there, from the pointer or the keyboard | W1 |
| **F7a Figures** | *Pages › Figures* shows every figure, table and algorithm as a tile. A pinned figure card shows a tick when the passage you're reading mentions it | W2 |
| **F7b Reference ledger and Cite this paper** | A citation card counts where the reference is cited and steps through those places. *Cite this paper* builds BibTeX or RIS for the open paper | W3 |
| **F8a Skim** | **Shift + S** shades everything except headings, first sentences and captions. **Space** walks through them, and a click goes back to reading there | W4 |
| **F8b Paper overview** | Document details becomes *About this document*: title, authors, abstract, counts that link to their views, and a reading-time estimate | W5 |
| Release | Hints, shortcuts, What's New and the style guide | plan §6 PR D |

**Direction** (plan §1). *Your thinking stays beside the text. The paper's structure is there when you want it, and gone when you don't.* That comes down to three rules:
- **Beside, never over.** Margin notes and ticks sit in the desk, never on the paper.
- **Nothing moves to make room.** Turning margin notes on never changes the zoom. Making room is a separate switch, and the reader turns it on.
- **One pass, then depth.** Skim shows the skeleton, and one click returns to normal reading exactly there.

**Owner decisions that bind this phase** (don't reopen them):
- No sound, ambience or speech features of any kind. Nothing reads text aloud.
- Android is on hold. Nothing touches `android-port/`. Design for desktop: keyboard, pointer, wide windows and split windows. Keep the mobile web layout from regressing: at ≤ 760px each feature falls back as its work order says.
- No built-in sample document. Onboarding stays the short First steps card. Phase 24 adds two one-time hints, not a tour.
- The plan's decisions D1–D8 stand, as refined by the rulings below (D2 by R1, D3 by R8, D7 by R26). The owner confirmed these refinements, and the other behaviour-changing rulings, on 2026-12-18 ([`delegation.md`](delegation.md), *Before you start*).
- The layout-shift backlog LS1–LS6 (`plans/backlog-layout-stability.md`) is **not** part of Phase 24.

**Non-goals** (plan §11):
- Threads, replies or authorship on comments.
- Freehand ink.
- Fetching metadata from the internet (Crossref, Semantic Scholar, Google Scholar APIs, scraping or citation counts). R21's click-through search link fetches nothing.
- A cross-document bibliography.
- AI summaries.
- Phone-specific layouts.

## 2. Rulings: where the plan and the code disagree

The plan was written on 2026-12-11, before Phases 22 and 23 landed. These rulings come from a survey of the code at `3bdae31` and are final for implementation. **An agent who follows the plan where a ruling says otherwise has made a deviation.**

### 2.1 Marginalia

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R1 | Making room (D2) | New fit modes `'fit-page-notes'` and `'fit-width-notes'` | **No new `FitMode` values.** Add one switch instead: `ReaderPreferences.notesRoom?: boolean` (default false), labelled `zoom.roomForNotes`. It sits in the zoom menu directly under *Trim margins*, with the same `MenuSwitch` and the hint `zoom.roomForNotesHint`, and has a palette toggle. When it's on and the fit mode is `fit-width` or `fit-page`, the fit is computed for the pane width minus `2 × notesReserve(marginMap)` (R3). It has no effect on manual zoom or column view, like *Trim margins*. Changing it redraws once, like any zoom change | `sanitizeReaderPreferences` in `backup.ts` **rejects the whole preferences object** when `fitMode` isn't one of the three it knows. A v0.14 device would drop every reading preference on its next sync with a v0.15 device. *Trim margins* is already a modifier switch in the same menu, so this follows the app's existing pattern |
| R2 | Where the notes render | A "desk-space overlay per page" | `MarginNotesLayer` is a **sibling** of `<PdfPage>` inside `.pdf-page-slot`, next to `.page-folio`. It is never a child of `PdfPage`, and `PdfPage.tsx` is not edited. It's positioned absolutely from the slot's outer edge: `left: calc(100% + 16px)` for a right-hand column, and `right: calc(100% + 16px)` for the left page of a spread | `.page-row` clips paint 24px beyond its box (`overflow: clip; overflow-clip-margin: var(--stage-inset)`). The row spans the whole stack width at fit zoom, so the desk beside the page is inside it. A child of `PdfPage` would add work to the page's render path |
| R3 | Gutter | "From the page's outer edge to the margin map's inner edge, minus `--space-4` on each side" | Pure functions in `viewerLayout.ts`:<br>• `marginGutter({ paneWidth, contentWidth, rowWidth, marginMap })` returns `side − 16 − 16 − (marginMap ? 12 : 0)`, where `side = (max(paneWidth, contentWidth) − rowWidth) / 2`. If `contentWidth > paneWidth` (horizontal scrolling), it returns 0.<br>• `marginMode(gutter, preference)` returns `'notes'` (gutter ≥ 176, width `min(gutter, 280)`), `'ticks'` (24 ≤ gutter < 176, or the preference is `'ticks'` and gutter ≥ 24) or `'none'`.<br>• `notesReserve(marginMap)` returns `240 + 32 + (marginMap ? 12 : 0)`.<br>The gutter is computed **per row** from `metrics.rowMetrics`, on zoom, resize and split changes, and never on scroll | The margin map is 8px at `right: 2px`, so it reserves 12px with its gap. Rows in a double view can differ (a cover page alone) |
| R4 | The folio | Not mentioned | The page folio (`.page-folio`) appears on hover in the same gutter, at the page's bottom. Margin layout treats the bottom **48px** of each page as off limits: a note that would end inside it joins a stack (R6) | Otherwise a note and the folio overlap |
| R5 | Which windows | "Each window computes its own gutter" | As the plan, but notes appear only in panes showing the annotation store's document. `useAnnotationStore` holds the **active document's** annotations only. Panes showing a different document show no margin notes, just as they show no highlights today | That's how `AnnotationLayer` works. Loading a second document's annotations is out of scope |
| R6 | Stacks | Displacement > 240px or past the page bottom | As the plan, with R4's 48px bottom zone. The collapsed row is `margin.more` (sans `--text-xs`, `--muted`, a button). Expanded, the stack shows `margin.fewer` | — |
| R7 | Page markers | Not mentioned | While a pane shows margin notes or ticks, the page's own comment markers (`.annotation-marker`) for **non-sticky** annotations are hidden with `visibility: hidden`, which also takes them out of the tab order. Sticky-note markers stay, because they're the anchor. `AnnotationLayer` adds `data-kind={note.kind}` to each marker. The hiding rule lives in the **lazy** margin stylesheet, keyed on `.reader-scroll[data-marginalia="notes" \| "ticks"]`. `PdfViewer` sets that attribute only once the margin chunk has loaded | The margin shows exactly the annotations the markers mark (`kind === 'note' \|\| comment.trim()`), so keeping both would duplicate them. Visibility changes don't shift layout |
| R8 | Toggle and modes (D3) | **N** toggles marginalia "for the active window"; Settings has *Auto · Always ticks · Off* | The preference is **global**: `ambience.paper.marginNotes?: 'auto' \| 'ticks' \| 'off'` (absent means `'auto'`). **N** switches between `'off'` and the last mode that wasn't off, which is remembered in localStorage `lexipdf-last-margin-mode`. That's how **L** works for the lamp. The Settings › Reading paper section gets a three-way `ambience.paper.marginNotes` control. The ⋯ › Reading aids item and the palette show it as a toggle | The lamp, ruler and every other reading aid are global. A per-window mode would need window-tree state, and that sync isn't worth it |
| R9 | Creating a note | Selection popover › **Note** | The popover already has *Add note* (`annot.addNoteSelection`, `MessageSquarePlus`). Today it appears only when the inspector can open, and it opens the comment in the inspector. Now:<br>• When the selection's pane is in notes or ticks mode, the button creates the highlight and opens the **margin** editor (the ticks card in ticks mode).<br>• Otherwise it behaves as today.<br>• It's shown when either destination exists.<br>• **N** while a selection popover is open presses it, through `registerSelectionNote` (§3.2).<br>• Focus mode keeps today's rule: no note creation | One button and one meaning. The inspector path stays for narrow windows |
| R10 | The editor | "A textarea that grows" | The margin editor **wraps `NoteCommentField`**. WP7 extends it with optional props (`autoGrow`, `maxRows`, `onExit`) and doesn't fork it, so there's one save path: the debounced commit, `registerCommentEditor`, and IME-safe Ctrl/⌘ + Enter. **Esc**, a click elsewhere, or focus leaving saves and exits. An empty *new* note leaves the plain highlight. An existing note emptied on exit records the edit in history and shows the toast `margin.cleared` with *Undo* (R11) | Two editors would drift in how they save |
| R11 | Undo for an emptied note | "With Undo toast" | `useAnnotationStore.update()` gains an optional `toast?: HistoryLabel` (WP1). It's passed through to `recordHistory(command, { toast: { …, undoable: true } })`, as `remove()` already does | The history store already offers undoable toasts |
| R12 | Sticky-note glyph | Phase 21 `pilcrow` | lucide `StickyNote` at `--icon-xs` (12px), `--quiet` | The pilcrow already means *paragraph* (bilingual view), and R43 gives it to skim. One mark, one meaning |
| R13 | Lamp dimming | Notes beside the lit paragraph stay at full opacity | `ReadingLampLayer` publishes its lit paragraph (`{ paneId, page, top, bottom }`, normalized) to the new `src/store/lampLit.ts` (§3.2), only when the lit paragraph changes. A margin note whose anchor overlaps `[top, bottom]` on that page stays at full opacity. Other notes get `opacity: 1 − dim × 0.5`, where `dim` is the lamp preference's shade (`resolveAmbience(…).lamp.dim`, 0.25–0.7). The layer sets that as its own custom property, because `--lamp-dim` exists only on the lamp's own elements. Only the active pane has a lamp | The lamp knows its target, and the margin needs only that |
| R14 | Ticks | 2 × 12px rule in the annotation color | As the plan. For the 3:1 rule, a tick carries the same 1px edge as margin-map marks: `color-mix(in srgb, rgb(var(--annotation-rgb)) 45%, var(--ink) 25%)`. Its hit area is 32 × 32 (`.hit`). The plan's 2px rule on a margin note is decorative, because the text carries the meaning, so it's exempt | Amber on the paper desk is about 1.8:1. The margin map already solved this |
| R15 | No room | A hint near the zoom control | The hint appears **once per document open**, only if the preference isn't `'off'`, the document has at least one commented annotation, the active pane's mode is `'none'`, and the window is wider than 760px. It's a toast (`margin.noRoom` with the action `margin.makeRoom`), not a new element by the zoom control. The action turns on `notesRoom`, and sets `fitMode: 'fit-page'` if the mode was manual | A toast floats, so nothing moves. A tip anchored to the zoom control would need a new layer in the top bar |

### 2.2 Figures and references

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R16 | What the index keeps | `citedBy` and `figures` with regions, built with the index | The hover index (`getReferenceIndex`) gains only **text**, so its build time stays as it is:<br>• `ReferenceEntry.caption?`: the caption's line plus continuation lines (same column, gap < 1.5 line heights), cleaned, ≤ 300 characters.<br>• `ReferenceEntry.text?`: a bibliography entry's lines up to the next entry or the end heading, cleaned, ≤ 600 characters.<br>• `ReferenceIndex.figures`: the figure, table and algorithm entries in document order (page, then `top`).<br>Regions and the citation ledger are computed elsewhere (R17, R18) | The index runs on first hover for every paper. The ledger needs link annotations on every page, which the hover index never needed |
| R17 | Figure regions | `FigureEntry.region`, computed while indexing | Computed **per tile, lazily**, when a tile scrolls into view. Load `loadPageLayout` and `loadPageDrawings(…, { idle: true })`, then use the new pure `figureRegion(drawings, paragraphs, entry)` in `pageFigures.ts`. It picks the `detectPageFigures` region adjacent to the caption: above a figure or algorithm caption, below a table caption, overlapping the caption's column by ≥ 25%. If nothing qualifies, the tile shows the caption band from `peekCrop(…, { captionBelow })`. `PeekCrop` gains optional `left?` and `width?` (additive), and `renderPeek` crops horizontally when they're set | `detectPageFigures` needs operator lists, which cost too much to fetch for every page up front |
| R18 | Citation ledger | `citedBy` inside the index; occurrences carry `sentence` and `rects` | A separate lazy engine, `src/core/pdf/citationLedger.ts`: `getCitationLedger(doc, instance)`. It's built **the first time a citation card needs it**, in its own idle slices, from the same line source the index uses (`cachedLines`, else `getTextContent`) plus `extractPageLinks` per page.<br>• An occurrence is `{ pageNumber, top, snippet, viaLink }`, where `snippet` is ≤ 200 characters around the citation.<br>• The sentence rectangle is resolved **when the reader steps to it**: `loadPageText` and the page layout, plus the pure `citingRect(model, lines, occurrence, label)`, as Phase 23's `landingRect` does.<br>• It's cached per document instance (3 at most, like the index) and cleared with `pageRenderCache.onDocumentCleared` | Keeps the Phase 13 hover path unchanged. Page text models for every page would churn the 24-page cache |
| R19 | Superscript citations | Counted only when they're links | As the plan. Numeric (`[12]`, `[3, 7–9]`) and link-based citations only. Author–year text citations (`(Vaswani et al., 2017)`) are **not** counted in this phase: `findTextReferences` doesn't detect them, and adding that is a new detector | The plan listed them as an example, but nothing in the code finds them |
| R20 | Which card is a citation | Not specified | `PeekSubject` (`kind: 'internal'`) gains `referenceKey?: string` (additive):<br>• `textReferences.ts` sets it when the match resolves to a `reference` entry.<br>• For a link, `PeekHost` sets it when the destination is on a bibliography page and within 0.01 of an entry's `top`.<br>Only a card with `referenceKey` shows the ledger row | — |
| R21 | Reference links | arXiv ↗ · DOI ↗ · Scholar ↗, shown only when an identifier is found | Three plain links, built by the pure `referenceLinks(entryText)` in the new `src/core/pdf/referenceLinks.ts` (WP9):<br>• **arXiv** and **DOI**, when found in `ReferenceEntry.text`: `https://arxiv.org/abs/<id>`, `https://doi.org/<doi>`.<br>• **Google Scholar, for every reference with entry text**, identifiers or not: a search for the reference's **title**, `https://scholar.google.com/scholar?q=<encodeURIComponent(query)>`. The title comes from the entry by the rules in WP9 (quoted title, GB/T 7714 marker, APA year, LNCS colon, then the sentence after the authors). If none is found with confidence, the query is the cleaned entry text (label, URLs, DOIs and arXiv ids removed), cut at a word boundary to ≤ 200 characters. No link if the query is shorter than 12 characters.<br>Each link is a real `<a href target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">`, passed through `sanitizeExternalUrl`. The Scholar link's `title` shows the exact query (`ledger.scholarTitle`), so the reader sees what will be searched. **Nothing is requested before a click**: no prefetch, no API, no scraping, no citation counts | A title search is the useful fallback for the many references with no DOI or arXiv id, and it costs one URL. A link sends nothing until the reader clicks it, the same as the DOI link. The query holds only the reference's own published text: never the open document's name, the reader's notes or a selection |
| R22 | Building figures | "Triggers the reference index" | Opening *Figures* calls `getReferenceIndex` whether or not peek is enabled. The index gains a progress signal: `subscribeReferenceProgress(docInstance, listener: (done, total) => void)`. It's called once per idle slice | The *Finding figures · page 12 of 40* line needs it |
| R23 | Pages · Figures (D4) | A text switcher in the Pages tab | As the plan, with the existing `TextSwitcher` (the Outline › Glossary pattern). The mode lives in the new `src/store/pagesView.ts`, per document, in memory, like `glossaryView`'s outline mode. The switcher is always shown, because figures are found on demand | — |
| R24 | Current figure | Nearest the reading line | Recomputed on **scroll idle** (`scrollActivity`), never per frame, and only while *Figures* is visible | — |
| R25 | Follow tick | `findTextReferences` on the paragraph at the reading line | As the plan, on scroll idle. The paragraph comes from `loadPageText` for the reading-line page (it's usually cached already). The pinned card's `Follow` toggle is runtime state on the pinned peek (`PinnedPeek.follow?: boolean`, default true for figure, table and algorithm cards). It isn't persisted | — |

### 2.3 Cite this paper

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R26 | What's stored (D7) | `PdfDocumentMeta.citation` with `source: 'detected' \| 'reader'` | Store a record **only after the reader edits a field**. The record keeps every field plus `edited: CitationField[]` (the fields the reader changed, which never show *detected*) and `updatedAt`. Until then, detection runs on demand and is cached in memory per document instance. **Merge:** `citation` is taken from the side with the later `citation.updatedAt`, independent of the `lastOpenedAt` winner (added beside `mergeLibraryMeta`). `cite.reset` clears the record. Clearing writes `citation: { cleared: true, updatedAt }`, a tombstone, so the clear syncs | Storing detection output would sync a computed value, and an algorithm fix could never reach documents that were already stored |
| R27 | Detection source | XMP, Info and first-page lines | As plan §3.6, from `doc.getMetadata()` (`metadata.get('dc:title')`, `dc:creator`, `xmp:CreateDate`; the Info dict) and the lines of pages 1–2 from `linesFromTextItems` (which already carry `fontSize`). Reuse `pdfDateYear` and the author splitting in `shortAuthor` (`quote.ts`) instead of writing new ones | — |
| R28 | From the Library | Card menu, once Phase 24 ships | Phase 23 R32 is now built. The Library card menu shows `cite.menu` (after *Reading log*) when the document has a stored citation **or** its file is on this device. If the document isn't open in a tab, the dialog loads the cached PDF in the background exactly as the indexer does (`readerStorage.getDocumentBytes`, then `loadPdf`). It reads pages 1–2 and destroys the document on close. An uncached document without a record doesn't get the item | An explicit request may load a PDF. Phase 23's R20 only forbade it for *passive* preview |
| R29 | Testing BibTeX | "Parses with a reference BibTeX parser" | **No new dependency.** The test parses the output with a minimal parser written in the test file (entries, braces, `=` fields, `#` concatenation not needed) and round-trips every field. RIS is checked line by line against the spec's tags (`TY`, `TI`, `AU`, `PY`, `T2`/`JO`, `VL`, `SP`/`EP`, `DO`, `UR`, `ER`) | `package.json` is frozen (§4.10) |
| R30 | The 30-paper corpus | `tests/fixtures/papers30/` with real first-page layouts | `tests/fixtures/papers30.ts`: 30 **hand-written** first-page line arrays (text, top, fontSize), modelled on real templates: NeurIPS, ICML, ICLR, ACL, EMNLP, CVPR, IEEE journal, IEEE conference, ACM, Springer LNCS, Elsevier, Nature-style, arXiv preprint, a thesis title page, three Chinese journals (学报-style), and the rest mixed. Titles and authors may be real published papers (facts), with no body text copied. The acceptance target (title, first author and year right on ≥ 25 of 30) is measured on this fixture. The owner may add local PDFs for a browser spot check, which are never committed | Agents can't download papers. Synthetic first pages are reproducible and carry no copyrighted text |

### 2.4 Skim

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R31 | Span geometry | Extend `wordGeometry` (DOM ranges) | **Pure, line-based** geometry in the new `src/core/text/spanRects.ts`: `spanRects(paragraph, start, end, lines)`. It maps a character span of `TextParagraph.text` onto the layout's `visualLines`: the lines whose centre lies inside the paragraph rect, matched in order with the same compact comparison `wordGeometry` uses. Partial first and last lines are cut by their character fraction. It returns one rect per line. `wordGeometry.ts` is not edited | The text layer exists only for rendered pages, and skim needs pages ±1. A pure function can be tested without a DOM |
| R32 | Skim state | "Per window" | Runtime only, in `src/store/skimView.ts` (§3.2), never persisted, and **one pane at a time**: only the active pane can skim. Skim ends when another pane becomes active, the desk opens, the document changes or focus mode starts | The lamp, which skim replaces, lives only in the active pane |
| R33 | Lamp suspension (D5) | Remember the lamp, turn it off, restore it | **No preference is written.** While the active pane skims, `PdfViewer` doesn't mount the lamp (`focusLayers && lampMode !== 'off' && !skimming`). When skim ends, the lamp is back as it was. **L**, or the lamp in the menu, during skim ends skim first and then toggles the lamp as usual | Writing the preference would sync a temporary state and race with focus mode's `lampOverride` |
| R34 | Keys | **Shift + S**; Space / Page Down step | **Shift + S** joins the Shift branch of `getReaderShortcut` (`s` is free there). **Space, Shift + Space, Page Down and Page Up** are taken by a capture-phase `window` `keydown` listener in the skimming pane, with the same guards as column paging in `useColumnView.ts`. While skimming:<br>• column paging and auto-scroll yield (auto-scroll is paused, not resumed);<br>• Space + drag hand-panning doesn't start, though a middle-button drag still pans;<br>• **Esc** in that listener ends skim when no popover, dialog or peek card is open | That's column view's precedent, and it already beats the browser and the reader shortcuts. The listener's guards keep text fields working |
| R35 | Status chip | "The Phase 20 chip" | Skim uses the **same slot** as the placement-tool chip (`.tool-mode-chip` in `App.tsx`): label `skim.chip`, one button `skim.exit` with `aria-keyshortcuts="Escape"`. Starting skim sets the annotation tool to *Select*, so the two never compete. `skim.on` and `skim.off` are announced in the chip's live region | Style guide §4.5. One slot, one status |
| R36 | Headings | Outline entries plus the inferred-outline heading rules | Outline entries on the page that have a `top` (the PDF's or the stored inferred outline), matched to the layout line at that `top` ± half a line. **Don't re-run** the inference rules. Without a `top`, a page contributes no heading hole | The inferred outline is already computed and stored. Running the rules again could disagree with the outline the reader sees |
| R37 | The mask | SVG mask with a feathered blur | As the plan, as a **sibling** of `PdfPage` in `.pdf-page-slot` (as R2), at `--z-page-overlay`. The fill is `rgb(var(--lamp-shade))` (a theme token) at the lamp preference's `dim` as opacity, the same pair the lamp's shade uses. Holes are padded 2px with 3px corners. The feather is one `feGaussianBlur` (`stdDeviation` 3) per page mask, built once per page and plan. It's mounted for visible pages ±1 only | — |
| R38 | Leaving at a paragraph | Click ends skim there | A primary click on the page (not on a link, a marker or a selection drag) ends skim. It scrolls the clicked paragraph's top to the reading line (38%) with the existing jump easing, and shows the landing marker on its rect (`goToPage(page, rect)`). If the lamp was on, it comes back and, in follow-scroll mode, lights that paragraph by itself | Reuses the existing landing path |
| R39 | Map coverage | Passed sections get a faint fill | `MarginMap` gains an optional prop `covered?: ReadonlySet<number>` (section start pages). Covered section ticks get a `--line` fill under `--dur-3` opacity. Skim sends the set, and clears it when skim ends | — |

### 2.5 Overview, release and platform

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R40 | Document details | Its content becomes the overview | The footer toggle stays as it is (same summary line, same expand). Its body becomes the lazy `PaperOverview`. File facts drop to the last line (`overview.file`). `ReadingLevelRow` stays, between the counts and the actions. The body keeps its scroll area | The summary line is the reader's way in, and it already works |
| R41 | Counts | Counts that link | The counts line waits for every input (outline, reference index, glossary) and shows a placeholder of the same height until then. Zero counts are left out. Links:<br>• sections → Outline tab, *Contents*;<br>• figures and tables → Pages › Figures with that filter (`openFigures({ filter })`);<br>• references → jump to the entry `[1]`'s page and top;<br>• terms → Outline tab, *Glossary* (`setOutlineMode`) | Stable layout |
| R42 | Reading time | Stored pace × remaining pages | `pace.secondsPerPage × pages`, shown only when `pace.samples ≥ MIN_PACE_SAMPLES`. Use `overview.timeTotal` before page 2, and `overview.timeLeft` from the remaining pages after that. Format with `library.durationHours` / `library.durationMinutes`, rounded to 5 minutes above an hour | — |
| R48 | Title when nothing is detected | Not specified | Show the file name (without `.pdf`) in the title's place, with no author line and no venue line | Never an empty heading |
| R43 | Reading-aids previews | Not specified | ⋯ › Reading aids gains *Notes in the margin* and *Skim*. `AidPreview`'s drawings map gains `margin-notes: margin-bracket` (already the Notes panel's margin mark) and `skim: pilcrow` (the paragraph mark: skim keeps the first sentence of each paragraph). Captions: `aids.preview.marginNotes`, `aids.preview.skim` | `AidPreview` requires a drawing per aid (`satisfies Record<AidId, …>`). No new art |
| R44 | Icons | Not specified | lucide only:<br>• `PanelRightDashed`: notes in the margin (menu, palette, settings);<br>• `ListStart`: skim;<br>• `Images`: Figures (palette);<br>• `Quote`: Cite this paper (`TextQuote` stays *Copy as quote*);<br>• `StickyNote`: R12;<br>• `ChevronLeft` / `ChevronRight`: ledger stepping;<br>• `ExternalLink`: arXiv and DOI;<br>• `Pin`: the figure tile.<br>Nothing else, and no new drawn icons | Style guide §7.4.1 |
| R45 | Hints | Two first-use hints | `useOnceHint` ids `'marginalia' \| 'skim'` (WP1), with `resetOnceHints` covering them:<br>• `margin.hint` shows as a toast the first time a selection popover opens while a pane is in notes or ticks mode. It's spent by the toast closing or by the first margin note.<br>• `skim.hint` shows the first time skim starts, in the chip's live region and as a toast | Same pattern as Phase 22 R21 and Phase 23 R29 |
| R46 | Style guide version | "v1.7" | **v1.8**. Phase 23 shipped v1.7 | — |
| R47 | Version | `0.15.0` | As the plan. WP12 bumps `package.json`, the release-note gate and What's New | — |

## 3. Architecture

### 3.1 Module map and owners

`NEW` files are created by the named work order. `CHANGED` files are edited only by the named work order (§5.3 lists the shared ones). "Stub" means WP2 creates the file with its final props, rendering `null` (or today's content, where stated). The named order then replaces the body.

```
src/types/
  pdf.ts                  CHANGED WP1   MarginNotesMode; PaperReadingPreferences.marginNotes?; ReaderPreferences.notesRoom?;
                                        PdfDocumentMeta.citation?
  citation.ts             NEW     WP1   CitationType, CitationField, CitationRecord, CitationTombstone, DetectedCitation
  index.ts                CHANGED WP1   re-exports
src/core/storage/
  db.ts                   CHANGED WP1   sanitize citation and notesRoom; marginNotes in the ambience sanitizer path
  syncMerge.ts            CHANGED WP1   citation merge by updatedAt (R26)
  backup.ts               CHANGED WP1   notesRoom kept by sanitizeReaderPreferences; citation through documents
src/core/library/
  mergeLibrary.ts         CHANGED WP1   mergeCitation (pure)
src/store/
  readerState.ts          CHANGED WP1   sanitizeAmbience: paper.marginNotes
  useAnnotationStore.tsx  CHANGED WP1   update(…, { toast? }) (R11)
  onceHints.ts            CHANGED WP1   'marginalia' | 'skim'
  marginNotesView.ts      NEW     WP1   seam (§3.2)
  skimView.ts             NEW     WP1   seam (§3.2)
  pagesView.ts            NEW     WP1   seam (§3.2)
  citeView.ts             NEW     WP1   seam (§3.2)
  lampLit.ts              NEW     WP1   seam (§3.2)
  usePeekStore.ts         CHANGED WP1   PeekSubject.referenceKey?; PinnedPeek.follow?
src/utils/shortcuts.ts    CHANGED WP2   N, Alt + ↓/↑, Shift + S
src/store/useReaderShortcuts.ts CHANGED WP2  handlers that call the seams
src/components/viewer/
  PdfViewer.tsx           CHANGED WP2   mounts (stubs), data-marginalia, lamp gate, chip state; WP3 gutter + notesRoom fit (later in wave 2)
  viewerLayout.ts         CHANGED WP3   marginGutter, marginMode, notesReserve (pure)
  MarginNotesLayer.tsx    NEW     WP2 stub → WP7   (lazy chunk "margin")
  SkimLayer.tsx           NEW     WP2 stub → WP10  (lazy chunk "skim")
  SkimChip.tsx            NEW     WP2 stub → WP10  (rendered in App.tsx's chip slot)
  PeekCard.tsx            CHANGED WP2   mounts <LedgerRow> and <FollowTick>
  LedgerRow.tsx           NEW     WP2 stub → WP9
  FollowTick.tsx          NEW     WP2 stub → WP8
  PeekHost.tsx            CHANGED WP4   referenceKey for link peeks (R20)
  textReferences.ts       CHANGED WP4   referenceKey for text peeks (R20)
  AnnotationLayer.tsx     CHANGED WP7   data-kind on markers (R7)
  ReadingLampLayer.tsx    CHANGED WP7   publishLit (R13)
  MarginMap.tsx           CHANGED WP10  covered (R39)
  useColumnView.ts        CHANGED WP10  yields while skimming (R34)
  marginNotes/            NEW     WP7   MarginNote.tsx, MarginEditor.tsx, MarginTick.tsx, TickCard.tsx, measure.ts, margin.css
  skim/                   NEW     WP10  useSkimKeys.ts, skim.css
src/core/annotations/
  marginLayout.ts         NEW     WP3   layoutMarginNotes (pure)
src/core/pdf/
  referenceIndex.ts       CHANGED WP4   caption, text, figures, progress (R16, R22)
  citationLedger.ts       NEW     WP4   getCitationLedger, citingRect (R18)
  pageFigures.ts          CHANGED WP4   figureRegion (R17)
  peekRender.ts           CHANGED WP4   PeekCrop.left?/width? (R17)
  referenceLinks.ts       NEW     WP9   referenceLinks, scholarQuery (pure, R21)
  citationMeta.ts         NEW     WP5   detectCitation, citationKey, toBibTeX, toRis (pure, plus a loader)
  skimPlan.ts             NEW     WP6   planSkim (pure)
  abstract.ts             NEW     WP6   extractAbstract (pure)
src/core/text/
  spanRects.ts            NEW     WP6   spanRects (pure, R31)
src/components/layout/
  LeftSidebar.tsx         CHANGED WP2   Pages · Figures switcher, lazy <FiguresPanel> stub
  FiguresPanel.tsx        NEW     WP2 stub → WP8   (lazy chunk "figures"), figures.css
  RightInspector.tsx      CHANGED WP2   DocumentDetails body → lazy <PaperOverview> stub (renders today's body)
  PaperOverview.tsx       NEW     WP2 stub → WP11  (lazy chunk "overview"), overview.css
  CiteDialog.tsx          NEW     WP2 stub → WP9   (lazy chunk "cite"), cite.css
  CiteHost.tsx            NEW     WP2   mounts CiteDialog lazily on useCiteRequest (App.tsx renders it)
  shellActions.tsx        CHANGED WP2   palette commands and Reading aids items
  TopBar.tsx              CHANGED WP2   zoom-menu switch (R1); AidId gains 'margin-notes' | 'skim'
  AidPreview.tsx          CHANGED WP2   two drawings (R43)
  AmbienceSettingsPanel.tsx CHANGED WP2 the margin-notes control (R8)
  ShortcutsModal.tsx      CHANGED WP12  the new keys
src/components/translation/
  SelectionAnnotationActions.tsx CHANGED WP7  note routing, registerSelectionNote (R9)
src/components/annotations/
  NoteCommentField.tsx    CHANGED WP7   autoGrow, maxRows, onExit (R10)
src/components/library/
  LibraryCard.tsx         CHANGED WP2   cite.menu item (R28)
src/App.tsx               CHANGED WP2   <SkimChip /> in the chip slot, <CiteHost />, no-room toast host
```

### 3.2 The seams (contracts frozen by WP1)

Parallel work is possible because engines and surfaces meet only through these contracts. WP1 builds them first, and everyone codes against them. Changing a contract after WP1 merges needs the owner's agreement, recorded under **Approvals**.

**Types.**

```ts
// src/types/pdf.ts (additive)
export type MarginNotesMode = 'auto' | 'ticks' | 'off';
// PaperReadingPreferences
marginNotes?: MarginNotesMode;              // R8; absent = 'auto'
// ReaderPreferences
notesRoom?: boolean;                         // R1; absent = false
// PdfDocumentMeta
citation?: CitationRecord | CitationTombstone;   // R26

// src/types/citation.ts
export type CitationType = 'article' | 'inproceedings' | 'misc' | 'thesis' | 'book';
export type CitationField = 'type' | 'title' | 'authors' | 'year' | 'venue' | 'volume' | 'pages' | 'doi' | 'arxiv' | 'url' | 'key';
export interface CitationRecord {
  type: CitationType;
  title: string;
  authors: string[];          // "Given Family" each, in order
  year?: number;              // 1800–2200
  venue?: string; volume?: string; pages?: string; doi?: string; arxiv?: string; url?: string;
  key: string;                // [a-z0-9_:-]{1,64}
  edited: CitationField[];    // fields the reader changed (no "detected" tag)
  updatedAt: number;          // merge key
}
export interface CitationTombstone { cleared: true; updatedAt: number }
export interface DetectedCitation {
  record: Omit<CitationRecord, 'edited' | 'updatedAt'>;
  found: CitationField[];     // fields detection actually filled ("detected" tags)
}
export function isCitationRecord(value: CitationRecord | CitationTombstone | undefined): value is CitationRecord;
```

**Index, ledger and peek** (signatures frozen by WP1 as types; the bodies are WP4's).

```ts
// src/core/pdf/referenceIndex.ts (additive)
export interface ReferenceEntry { /* existing */ caption?: string; text?: string }
export interface FigureEntry {
  key: string;                // referenceKey(kind, label)
  kind: 'figure' | 'table' | 'algorithm';
  label: string;              // normalized, as ReferenceEntry.label
  caption: string;            // ReferenceEntry.caption ?? ''
  pageNumber: number;
  top: number;                // caption line top, normalized, unrotated
}
export interface ReferenceIndex { /* existing */ readonly figures: readonly FigureEntry[] }
export function subscribeReferenceProgress(docInstance: number, listener: (done: number, total: number) => void): () => void;

// src/core/pdf/citationLedger.ts
export interface CitationOccurrence { pageNumber: number; top: number; snippet: string; viaLink: boolean }
export interface CitationLedger { readonly citedBy: ReadonlyMap<string /* referenceKey */, readonly CitationOccurrence[]> }
export function getCitationLedger(doc: PDFDocumentProxy, docInstance: number): Promise<CitationLedger>;
export function citingRect(model: PageTextModel, lines: readonly Pick<LayoutLine, 'text' | 'rect'>[],
  occurrence: CitationOccurrence, label: string): NormalizedRect | undefined;   // bounding rect of the citing sentence

// src/core/pdf/pageFigures.ts (additive)
export function figureRegion(drawings: PageFigureDrawings, paragraphs: readonly { text: string; rect: NormalizedRect }[],
  entry: Pick<FigureEntry, 'kind' | 'top'>): NormalizedRect | undefined;

// src/core/pdf/peekRender.ts (additive)
export interface PeekCrop { pageNumber: number; top: number; height: number; left?: number; width?: number }

// src/store/usePeekStore.ts (additive)
// PeekSubject kind 'internal': referenceKey?: string
// PinnedPeek: follow?: boolean      // R25; undefined = true for figure / table / algorithm labels
export function setPinnedFollow(id: string, follow: boolean): void;
```

**Pure engines** (signatures frozen by WP1 in a `contracts.ts` comment block; WP3, WP5 and WP6 implement them).

```ts
// src/components/viewer/viewerLayout.ts (WP3)
export function marginGutter(input: { paneWidth: number; contentWidth: number; rowWidth: number; marginMap: boolean }): number;
export function marginMode(gutter: number, preference: MarginNotesMode): { mode: 'notes' | 'ticks' | 'none'; width: number };
export function notesReserve(marginMap: boolean): number;

// src/core/annotations/marginLayout.ts (WP3) — plan §3.4, with R4 and R6
export interface MarginInput { id: string; anchorY: number; height: number; createdAt: number }
export interface MarginPlacement { id: string; y: number; displaced: boolean; stackedInto?: string; stackCount?: number }
export function layoutMarginNotes(items: readonly MarginInput[], opts: {
  gap: number;                 // 8
  maxDisplacement: number;     // 240
  pageHeight: number;          // px
  bottomReserve: number;       // 48 (R4)
  focusId?: string;
  expanded?: ReadonlySet<string>;   // stack heads the reader expanded
}): MarginPlacement[];

// src/core/pdf/citationMeta.ts (WP5)
export interface FirstPages { lines: readonly IndexLine[][]; info: Record<string, unknown>; xmp?: { get(name: string): unknown } }
export function detectCitation(pages: FirstPages, fileName: string): DetectedCitation;
export function citationKey(record: Pick<CitationRecord, 'authors' | 'year' | 'title'>): string;
export function toBibTeX(record: Omit<CitationRecord, 'edited' | 'updatedAt'>): string;
export function toRis(record: Omit<CitationRecord, 'edited' | 'updatedAt'>): string;
export function loadFirstPages(doc: PDFDocumentProxy, signal?: AbortSignal): Promise<FirstPages>;

// src/core/text/spanRects.ts (WP6)
export function spanRects(paragraph: Pick<TextParagraph, 'text' | 'rect'>, start: number, end: number,
  lines: readonly Pick<LayoutLine, 'text' | 'rect'>[]): NormalizedRect[];

// src/core/pdf/skimPlan.ts (WP6)
export type SkimKind = 'heading' | 'first' | 'caption' | 'abstract' | 'figure';
export interface SkimBlock { id: string; kind: SkimKind; pageNumber: number; rects: NormalizedRect[]; paragraph?: number; order: number }
export function planSkim(input: { model: PageTextModel; layout: PageTextLayout; headingsTop: readonly number[];
  figures: readonly NormalizedRect[]; abstract?: { pageNumber: number; paragraphs: readonly number[] } }): SkimBlock[];
export function skimOrder(blocks: readonly SkimBlock[], layout: PageTextLayout): SkimBlock[];   // reading order across columns

// src/core/pdf/abstract.ts (WP6)
export interface ExtractedAbstract { text: string; pageNumber: number; paragraphs: number[] }
export function extractAbstract(pages: readonly PageTextModel[], headings: readonly { pageNumber: number; top: number; title: string }[]): ExtractedAbstract | undefined;
```

**Entry seams** (tiny external stores in the entry chunk, `useSyncExternalStore`):

```ts
// src/store/marginNotesView.ts
export function toggleMarginNotes(): void;                                  // R8: off ↔ last non-off mode
export function registerMarginNavigator(paneId: string, nav: { step(direction: 1 | -1): boolean }): () => void;
export function navigateMarginNotes(direction: 1 | -1): boolean;           // active pane; false if nothing to move to
export function registerSelectionNote(run: () => boolean): () => void;     // R9: the open selection popover registers
export function runSelectionNote(): boolean;                                // N with a popover open
export function requestMarginEditor(annotationId: string): void;           // open the editor for a just-created note
export function useMarginEditorRequest(): { id: string; nonce: number } | undefined;
export function takeMarginEditorRequest(nonce: number): void;

// src/store/skimView.ts
export function startSkim(paneId: string): void;
export function endSkim(): void;
export function toggleSkim(paneId: string | undefined): void;              // undefined → the active pane
export function useSkimming(paneId?: string): boolean;                      // no argument → any pane
export function getSkim(): { paneId: string; startedAt: number } | null;

// src/store/pagesView.ts
export type PagesViewMode = 'pages' | 'figures';
export type FigureFilter = 'all' | 'figure' | 'table' | 'algorithm';
export function usePagesView(documentId: string): { mode: PagesViewMode; filter: FigureFilter };
export function setPagesView(documentId: string, patch: Partial<{ mode: PagesViewMode; filter: FigureFilter }>): void;
export function openFigures(options?: { filter?: FigureFilter }): void;    // opens the left sidebar on Pages › Figures

// src/store/citeView.ts
export function openCite(documentId: string): void;
export function closeCite(): void;
export function useCiteRequest(): { documentId: string; nonce: number } | undefined;

// src/store/lampLit.ts
export function publishLit(paneId: string, lit: { page: number; top: number; bottom: number } | null): void;
export function useLit(paneId: string): { page: number; top: number; bottom: number } | null;
```

**Stub props** (WP2 creates them, and the owners in §3.1 replace the bodies without changing the props):

```ts
MarginNotesLayer(props: { documentId: string; pageNumber: number; rotation: number; paneId: string;
  side: 'left' | 'right'; mode: 'notes' | 'ticks'; width: number; pageWidth: number; pageHeight: number;
  active: boolean /* visible ±1 */ }): JSX.Element | null
SkimLayer(props: { opened: OpenDocument; pageNumber: number; rotation: number; paneId: string; active: boolean }): JSX.Element | null
SkimChip(): JSX.Element | null
LedgerRow(props: { opened: OpenDocument; subject: Extract<PeekSubject, { kind: 'internal' }>; windowId: string;
  pinnedId?: string; onPin(): void }): JSX.Element | null
FollowTick(props: { opened: OpenDocument; pinned: PinnedPeek }): JSX.Element | null
FiguresPanel(props: { opened: OpenDocument; goToPage(page: number, rect?: NormalizedRect): void }): JSX.Element
PaperOverview(props: { opened: OpenDocument }): JSX.Element               // stub: today's details body, moved
CiteDialog(props: { documentId: string; onClose(): void }): JSX.Element | null
```

### 3.3 Data flow

```
 annotations (store) ─► MarginNotesLayer (WP7) ◄─ marginGutter/marginMode (WP3) ◄─ PdfViewer metrics
                             │  ▲ layoutMarginNotes (WP3)      ▲ lampLit (WP7 publishes from ReadingLampLayer)
                             └──┴─ NoteCommentField (WP7)      └─ marginNotesView (N, Alt+↓/↑, popover note)
 reference index (WP4) ─► figures ─► FiguresPanel (WP8) ─► peekRender crops (WP4: figureRegion, PeekCrop x)
                   └────► entries.text ─► LedgerRow (WP9) ◄─ citationLedger (WP4) ◄─ links + lines
 citationMeta (WP5) ─► CiteDialog (WP9) ─► PdfDocumentMeta.citation (WP1 storage, merge)
                   └─► PaperOverview (WP11) ◄─ abstract (WP6), outline, index counts, glossary, pace, ReadingLevelRow
 page text model + layout ─► spanRects / planSkim / skimOrder (WP6) ─► SkimLayer + useSkimKeys (WP10) ─► MarginMap covered
```

### 3.4 Storage, sync and backup

**No new store and no IndexedDB version bump.** Margin notes are the existing annotation comments. Figures and the ledger are derived in memory. The citation lives on the document meta. The workspace snapshot stays at `version: 1`, and new fields are optional. WP1 implements and tests every row below. Feature work orders only call the accessors.

| Data | Where | Sync | Backup | Merge |
| --- | --- | --- | --- | --- |
| `ambience.paper.marginNotes` | reader preferences | yes | yes | with the preferences (whole value by `exportedAt`, as today) |
| `notesRoom` | reader preferences | yes | yes | same |
| `lexipdf-last-margin-mode` | localStorage | no | no | — |
| `PdfDocumentMeta.citation` | documents store | yes | yes | R26: the later `citation.updatedAt` wins, whatever the `lastOpenedAt` winner is. A tombstone (`cleared`) counts as an update |
| Skim, pages view, figure filter, pinned `follow`, ledger, detected citations, figure regions | memory | no | no | — |

**Sanitizing.**
- `citation` is kept only when valid: a known `type`; a `title` ≤ 500 characters; ≤ 100 `authors` of ≤ 200 characters each; `year` an integer from 1800 to 2200; string fields ≤ 300 characters; `key` matching `^[a-z0-9_:-]{1,64}$`; `edited` a subset of `CitationField` without duplicates; a finite `updatedAt`. A tombstone is `{ cleared: true, updatedAt }` exactly. Anything else is dropped.
- `notesRoom` must be a boolean. `marginNotes` must be one of its three values, or it falls back to the default.
- **Older versions:** v0.14's `sanitizeReaderPreferences` copies only the fields it knows, so `notesRoom` and `marginNotes` are dropped there without affecting anything else. WP1 adds a test that feeds a v0.15 preferences object to the v0.14 rules (a copied fixture of today's sanitizer) and checks every other preference survives.

## 4. Rules for every work order

Breaking a rule is a defect even when the feature works.

### 4.1 Product rules

1. **Beside, never over.** Nothing in this phase covers the page except the skim mask, which the reader turned on. Margin notes, ticks, stacks and leaders stay in the desk. The leader line may cross from the note's rule to the page edge and no further.
2. **Nothing moves.** Turning margin notes on or off, changing their mode, opening *Figures*, opening a citation card's ledger, or turning skim on or off keeps the zoom, `scrollTop` and every other element where it was (§4.2). Only the `notesRoom` switch changes the zoom, because the reader asked for it.
3. **The reader decides.** Nothing is created, edited, stored, cited or fetched without the reader's action. Detection results are shown and never auto-copied or auto-saved. Reference links (arXiv, DOI, Google Scholar) open only on click, and nothing is requested before it.
4. **Calm by default.** A document without commented annotations loads no margin code. Skim, Figures, the ledger, Cite and the overview load nothing until they're opened.
5. **Clay is the reader's own mark:** the current figure's rule, the follow tick, the ledger's current position, and the focus ring. Annotation colors stay the annotations'. Clay never fills a note.

### 4.2 Stable layout

Nothing in this phase inserts rows or columns into the shell grid (style guide §4.5). Every new element reserves its box before its content arrives:
- **Margin notes** are absolutely positioned in the gutter and moved only with `transform: translateY()`. The measuring element is `position: absolute; visibility: hidden; contain: strict` inside the layer.
- **Figure tiles** have a fixed 4:3 box before their crop renders. The *Finding figures* line keeps its height after indexing finishes: it turns into the filter row, which has the same height.
- **The ledger row** reserves its 32px height as soon as a card has a `referenceKey`, and shows `ledger.counting` until the ledger is ready.
- **The skim chip** uses the existing chip slot.
- **The overview** has placeholders of the final height for the counts and the abstract disclosure.
- **CLS = 0** for every interaction in a work order's acceptance list, **measured in Chromium only** (Phase 23 fix-up §4.2). Record every entry, including those with `hadRecentInput`. The snippet is in §9.

### 4.3 Loading and weight

**Baseline**, measured by the lead at `3bdae31` (WP0 re-measures it on `phase24-think` and records the official figures):

| Measure | Value | Limit |
| --- | --- | --- |
| Entry JS (`index-*.js`) | 223,729 B | `< 500,000 B` (hard) |
| First-load JS: entry plus every preloaded JS, minus `en-*.js` and `message-*.js` (Phase 23 R38) | 755,183 B | guard 755,200 B in `tests/phase6Pwa.test.ts` (17 B headroom) |
| Entry CSS | 132,025 B | ≤ **132,960 B** (hard; **935 B** of room) |

| Budget | Limit | Checked by |
| --- | --- | --- |
| First-load JS growth | ≤ **4,096 B** for the phase: WP1 ≤ 1,536, WP2 ≤ 2,560, all others 0. WP1 raises the guard to baseline + 4,096 rounded up to 256, **in its own commit**, with a comment naming this brief. WP12 ratchets it down to the measured result rounded up to the next 256 B | `tests/phase6Pwa.test.ts` |
| Entry CSS growth | ≤ **256 B** for the phase (WP2 only). Everything else goes in lazy stylesheets | `tests/phase17Details.test.tsx`, build output |
| Margin chunk (layer, note, editor, ticks, card, layout, measuring, CSS) | ≤ **14 kB** gzip | build output |
| Figures chunk (panel, tiles, filter, CSS) | ≤ **10 kB** gzip | build output |
| Cite chunk (dialog, `citationMeta`, CSS) | ≤ **12 kB** gzip | build output |
| Overview chunk (overview, `abstract`, CSS) | ≤ **8 kB** gzip | build output |
| Skim chunk (layer, keys, `spanRects`, `skimPlan`, CSS) | ≤ **6 kB** gzip | build output |
| Ledger (row, `citationLedger`, `referenceLinks`) | ≤ **5 kB** gzip, in the peek chunk or its own | build output |
| Service worker `CORE_ASSETS` | No Phase 24 lazy chunk listed | `tests/phase6Pwa.test.ts`, `dist/index.html` |

- Keep every engine and surface **out of the first-load set**, and reach them with dynamic `import()`. One static import from a shell module pulls a chunk into the preloads. Check `dist/index.html` after every build.
- lucide icons are imported **inside** the lazy chunks that use them. The menu and palette entries in the shell need icons, so they use them sparingly: count their bytes in WP2's budget.

### 4.4 Performance

| Work | Where | Budget |
| --- | --- | --- |
| `layoutMarginNotes`, 40 notes | per page, on note change, zoom, resize or focus | ≤ 1 ms. Never on scroll |
| Note height measuring | per text change | one batch of reads, then one batch of writes, per page. No forced layout inside a loop |
| Margin notes rendered | visible pages ±1 | — |
| Reference index build | first hover or Figures | **no slower than today** on `tests/fixtures/longPaper.ts` (R16): ≤ 105% of the WP0 baseline |
| Citation ledger build | first citation card | ≤ 15% of the index build time on the same fixture, plus link extraction. No slice > 8 ms |
| Figure tiles | as they scroll in | ≤ 4 concurrent crops through `peekRender` at `PEEK_RENDER_PRIORITY`; cached in the peek LRU |
| `planSkim` + mask, per page | idle slice | ≤ 4 ms; pages ±1 |
| Follow tick, current figure | scroll idle | ≤ 2 ms per check |
| PDF canvas | — | **Zero** extra `PdfPage` canvas draws from margin notes, Figures, the ledger, skim or the overview. Only `notesRoom` redraws, once. Existing render-count tests pass **unedited** |

**Timing assertions** use `tests/budget.ts` (Phase 23 fix-up §4.1): `expect(ms).toBeLessThanOrEqual(budget(N))`. The default suite must pass three runs in a row with no flags. WP12 adds Phase 24's budget files to the `test:perf` script.

### 4.5 Motion

- The motion tables in plan W1–W4 apply, with R-rulings on top. Durations and curves come only from `motion.css` tokens (`tests/phase15MotionTokens.test.ts`). Animate opacity, transform and clip-path only.
- Reuse `float-rise` / `float-away` (`app.css`), the sliding indicator of `TextSwitcher`, the existing copy-check motion, the dialog presence, and the landing marker. Write each new keyframe in the stylesheet of the component that uses it, **with its reduced-motion block**. Don't create a shared Phase 24 motion file.
- Both reduced-motion paths (`html[data-motion="reduced"]`, and the system setting while Motion follows the system) show end states at once and remove leaving nodes at once.
- `loop-writing` loops only while figures are being found (plan W2).
- No sound. Ever.

### 4.6 Colour, type and shape

- Colours only from tokens and the annotation colour variables (`--annotation-rgb`). **No hex in components.** `tests/phase24Guards.test.ts` (WP0) enforces this.
- No new tokens are expected. If a work order finds it needs one, it stops and asks. Entry CSS has 935 B of room (§4.3).
- No new radii, font sizes, weights above 560, z-index values outside the §6.3 bands, or off-grid spacing without `/* optical */`. The spacing ratchet (`node design/phase19/tools/spacing-audit.mjs`) must not grow.
- **Serif** for content: margin note text, figure captions, reference text, and the overview's title, authors and abstract. **Sans** for controls, counts, labels, folios, tags, chips, hints and the citation preview (plan W3: `--text-sm`, tabular figures, `white-space: pre`, in an `--inset` well; the app has no monospace token and this phase adds none).
- Icons per R44, with `currentColor`. `Sparkles` never: nothing in this phase is AI.

### 4.7 Accessibility

- Each page's notes layer is a `role="complementary"` region named `margin.region`. Each note is an `article` with `aria-describedby` pointing at a visually hidden `margin.on` / `margin.onArea` / `margin.sticky` text (the quote's first 80 characters).
- Ticks are buttons named `margin.tickAria` or `margin.stickyTickAria`. **Alt + ↓ / ↑** are announced with `aria-keyshortcuts` on the notes region.
- The figures grid is a `listbox` with roving focus. Tiles are `option`s named `figures.tileAria`. The pin button is reachable by **P** and by Tab within the focused tile.
- Ledger stepping buttons are named `ledger.previous` / `ledger.next`. The position is `aria-live="polite"`. **,** and **.** work while the card has focus.
- The Cite dialog is a native `<dialog>` with a labelled heading. Each *detected* tag is also in the field's accessible description (`cite.detectedAria`). The format switcher is a `radiogroup`.
- The skim mask is `aria-hidden`. Skim's state is announced (R35). Every skim action has a key.
- Every new control is reachable by keyboard, has a visible focus ring and an accessible name, and has a hit area ≥ 32 × 32 (44 on coarse pointers). Run `design/phase18/tools/hit-audit.js` on each surface you change.
- Contrast: margin text `--muted` on `--desk` measures 6.42 (paper), 5.99 (sepia) and 7.72 (dark), and `--quiet` 4.60, 4.82 and 5.39. Both pass 4.5:1. WP0's `design/phase24/tools/contrast.py` re-checks those pairs and the tick edge (R14) against `--desk` at ≥ 3:1. Run `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` too if you touch any token.

### 4.8 Copy

- **Every new string is already written** in [`copy/strings.md`](copy/strings.md). WP0 adds all of them. No other work order edits the i18n files, except WP12 for the two `whatsNew.*` values.
- If you need a string that isn't in the table, stop and ask. If the owner isn't available, add nothing: use the nearest existing key and list the gap under **Open questions**.
- Numbers and dates are formatted by the caller: `Intl.NumberFormat` for counts, `formatBytes` for sizes, `Intl.DateTimeFormat` (day and month, plus the year if it isn't this year) for `overview.file`'s date, and `library.durationHours` / `library.durationMinutes` for times.

### 4.9 Data safety

- Every write goes through the existing queued stores and WP1's accessors. No component writes IndexedDB directly.
- No migration rewrites user data. Every new field is optional and read with a fallback.
- Deleting a margin note uses the existing `remove()` with its Undo toast. Emptying a note is undoable (R11). Clearing a citation is a tombstone that syncs, and *Use detected details* can always rebuild it.
- **PDF text is untrusted.** Captions, reference entries, snippets, the abstract, detected metadata and the BibTeX / RIS preview are rendered as **text**, never as HTML. arXiv and DOI links are built from parsed identifiers, and the Google Scholar link puts reference text only into its `q` parameter, URL-encoded, on the fixed `https://scholar.google.com/scholar` address. Every link goes through `sanitizeExternalUrl`. Raw PDF text never becomes a URL by itself.
- The background PDF loaded for *Cite* from the Library (R28) is destroyed when the dialog closes, on every path (done, Esc, error, unmount).

### 4.10 Files you must not touch

- `android-port/`, `public/`, `design/phase16/` to `design/phase23/` (read-only references), `vite.config.ts`, `tsconfig.json`, and `package.json` / `package-lock.json`. Phase 24 adds no dependencies. WP12 alone bumps the version and extends `test:perf`.
- The PDF rendering path in `PdfPage.tsx`, and `wordGeometry.ts` (R31).
- `design/phase24/` is the brief. Work orders don't edit it, except WP0 (`tools/contrast.py`) and each work order's own `evidence/WP<n>/`.
- **Owner changes in flight.** If `git status` shows modified files you didn't change when you start (other than the untracked `.claude/` and `android-port/`), stop and ask. Never revert, reformat or commit someone else's changes.

## 5. Work orders and sequencing

### 5.1 The work orders

| WP | Title | Wave | Depends on | Plan |
| --- | --- | --- | --- | --- |
| **0** | Copy, guards, fixtures and baseline | 1 | — | Appendix A, §8.10 |
| **1** | Contracts, storage and seams | 1 | — | §3.2, D7 |
| 2 | Shell wiring: mounts, keys, menus, settings | 2 (merges first) | 0, 1 | W1–W5 entry points |
| 3 | Margin geometry and layout engine | 2 | 1; 2 for its `PdfViewer` step | §3.3, §3.4 |
| 4 | Reference index, figures and ledger engines | 2 | 0, 1; 6 for `citingRect` | §3.2, W2, W3 (engine) |
| 5 | Citation metadata and BibTeX / RIS | 2 | 1 | §3.6 |
| 6 | Skim and abstract engines | 2 | 0, 1 | §3.5, §3.7 |
| 7 | Margin notes | 3 | 2, 3 | W1 |
| 8 | Figures panel and follow tick | 3 | 2, 4 | W2 |
| 9 | Citation ledger row and Cite this paper | 3 | 2, 4, 5 | W3 |
| 10 | Skim pass | 3 | 2, 6 | W4 |
| 11 | Paper overview | 3 (merges last) | 2, 4, 5, 6 | W5 |
| **12** | Close-out and cross-check | 4 | all | PR D, release, §8 |

### 5.2 Waves

```
 wave 1   WP0 ─┐
          WP1 ─┴─► merge both
 wave 2   WP2 first ─► then WP3 · WP4 · WP5 · WP6   (all four start with WP2; merge WP6 before WP4 and WP3;
                                                      WP3 and WP4 merge phase24-think before their last step)
 wave 3   WP7 · WP8 · WP9 · WP10 · WP11            (parallel; merge WP11 last)
 wave 4   WP12
```

- **Wave 1** has no visible change. WP0 and WP1 touch disjoint files.
- **Wave 2:** WP2 wires the shell around stubs. The entry points then exist but do nothing yet, except the margin-notes setting, the zoom switch and the hint ids. WP3–WP6 build pure engines with tests and touch no shell file, except WP3's last step (the gutter and fit in `PdfViewer.tsx`), which waits for WP2 to merge.
- **Wave 3** builds every surface. Each replaces the body of a stub. WP11 uses WP8's `openFigures` filter and WP9's Cite dialog through the seams, so it merges last to take its screenshots with them in place.
- **Wave 4:** WP12 is last.

### 5.3 Shared files

Most files have exactly one owner (§3.1). These have more, in **separate, named blocks** or **different waves**:

| File | Owners | Rule |
| --- | --- | --- |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0; WP12 (`whatsNew.*` values only) | Nobody else |
| `src/components/viewer/PdfViewer.tsx` | WP2 (mounts, attributes, lamp gate); WP3 (gutter and `notesRoom` fit), after WP2 merges | WP3 edits only the `scale` memo's width and adds the per-row gutter computation. It passes the results to the props WP2 created |
| Stub files (§3.2) | WP2 creates them; WP7–WP11 replace the bodies | Props don't change without the owner |
| `src/store/usePeekStore.ts` | WP1 (types, `setPinnedFollow`) | WP8 and WP9 only call it |
| `src/components/viewer/PeekCard.tsx` | WP2 (mounting the two stubs) | WP8 and WP9 edit only their own stub files |
| `src/types/*`, `db.ts`, `syncMerge.ts`, `backup.ts`, `mergeLibrary.ts`, the seams | WP1 | Later orders that need a contract change ask the owner |
| `tests/fixtures/paperLayout.ts` | WP0 creates it | WP4, WP6, WP8, WP10 and WP11 import it and don't edit it |
| `tests/fixtures/papers30.ts` | WP5 creates it | WP11 may import it |
| `design/STYLE_GUIDE.md`, `ShortcutsModal.tsx`, `package.json` | WP12 | — |
| Older tests | The order whose change makes the test wrong | List each edit in your notes. Render-count and page-geometry tests are never edited |

### 5.4 Tests

Each work order adds its own files, named `tests/phase24<Area>.test.ts(x)`, as its work order lists. Plan §9's table maps onto them. Every order also runs the **whole** suite three times in a row, all green, with no flags.

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build` and `npx vitest run` pass, the last three times in a row with no flags. `npm run test:perf` passes (WP12 adds Phase 24's files to it).
2. The §4.3 budgets hold. Each work order records first-load JS, entry CSS and its new chunks, before and after.
3. Plan §8's acceptance criteria 1–10, as amended by the rulings, all hold. WP12's checklist restates them.
4. CLS = 0 (Chromium) for every interaction in the work orders' acceptance lists. Zero extra `PdfPage` draws except the one `notesRoom` redraw.
5. Paper, Sepia and Dark at 1440 × 900 (and 1280, 1024 or 760 wide where stated), in English and Chinese, match the work orders. Both reduced-motion paths show end states. High contrast and forced colours keep every note, tick, rule and mark legible, or replace it with text.
6. `python3 design/phase24/tools/contrast.py`, `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` exit 0. `hit-audit.js` reports nothing new under 32px. The spacing ratchet doesn't grow.
7. The guards pass:
   - no hex in components;
   - no `Sparkles` in Phase 24 files;
   - no sound or speech code;
   - no `innerHTML` / `dangerouslySetInnerHTML` in Phase 24 files;
   - `android-port/` untouched;
   - en and zh-CN key sets equal;
   - no Chinese string ending with `。`.
8. WP12 is done:
   - version `0.15.0` and What's New;
   - `ShortcutsModal` lists the new keys;
   - style guide v1.8 (margin notes and ticks, the figures grid, the ledger row, the Cite dialog, the skim mask, the overview, and R12 / R43's mark meanings);
   - `resolutions/24-phase24-resolution.md`, written in Chinese like the others.

## 7. Evidence each work order leaves for review

Each work order commits a folder:

```
design/phase24/evidence/WP<n>/
  notes.md                        what was built, deviations, approvals, sizes, performance, CLS, tests
  <state>--<theme>--<locale>.png  1440 × 900 unless stated; theme ∈ paper|sepia|dark; locale ∈ en|zh
  <state>--reduced.png            for anything with motion: the end state under reduced motion
  <state>--hc.png                 where the work order asks for high contrast or forced colours
```

- Screenshots come from the real app (`npm run dev`, the `vite-dev` entry in `.claude/launch.json`) at 1×.
- `notes.md` uses this skeleton, in this order. Write "None" under a heading that has nothing, rather than dropping it. **An unlisted deviation counts against the work order.** A change approved by anyone other than the owner (or by a ruling in this brief) is a deviation.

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

  ## Temporary edits for evidence
  Every local hack used to reach a state, and confirmation that none was committed

  ## Evidence index
  Each PNG and what it shows
  ```
- If an acceptance criterion can't be shown in the browser, say how you verified it instead: a unit test, a fixture or a clock override.

## 8. Working agreement

**Branches.**
- The integration branch `phase24-think` was cut from `main` at `3bdae31`, and this brief is its first commit (`delegation.md`, *Before you start*).
- Each work order runs on `phase24/wp<n>-<slug>` (names in `delegation.md`), cut from `phase24-think` after the previous wave has merged. It merges back with `--no-ff` when its evidence is complete.
- WP12 runs on `phase24-think` itself.
- Each agent works in its own worktree. Two agents never share a working folder.

**Commits.**
- Follow the repository's style: `feat(phase24): …`, `fix(phase24): …`, `test(phase24): …`, `docs(phase24): …`. Make one commit per coherent step.
- Never push, force-push, rebase shared branches or open pull requests unless the owner asks.
- End commit messages with the attribution lines your harness requires.

**Decisions you may make.** Implementation details inside your own files: component structure, hooks, internal state, helper names and test technique.

**Decisions you may not make alone.** Anything that changes what the reader sees or keeps: placement, size, colour, motion, trigger, copy, defaults, keys, data shape, merge rules, detection rules, or any §4 rule.
- If the brief is ambiguous, contradicts the code, or can't be met, **stop and ask the owner**. Record the question and the answer under **Approvals**.
- If you go ahead anyway, the choice goes in **Deviations** with your reason.

**Other work orders' files.** Don't edit them. If you need a change there, write it in your notes and tell the owner.

**Commands** (from the repository root):

```bash
npm run dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run tests/phase24<Area>.test.ts
```

```bash
npx vitest run
```

```bash
npm run build
```

```bash
python3 design/phase24/tools/contrast.py && node design/phase16/tools/contrast.mjs && node design/phase17/tools/contrast-depth.mjs
```

```bash
node design/phase19/tools/spacing-audit.mjs
```

The hit-target audit is a console snippet: paste `design/phase18/tools/hit-audit.js` into the console of the running app, on each surface you changed.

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

**The test paper.** Run this from the repository root. It writes an 8-page two-column paper with the following, all in standard fonts:
- an abstract;
- numbered headings;
- two figures (drawn boxes with captions below) and one ruled table (caption above);
- numeric citations including a range (`[5–7]`);
- a 12-entry reference list with DOIs;
- an arXiv id on page 1;
- Info metadata (title and three authors).

**Never commit the PDF.**

```bash
node design/phase24/tools/make-paper.mjs /tmp/lexipdf-phase24
```

Open it with **Open** and use it for most evidence. For figures, references and Cite, also use at least one real paper from your own disk (any arXiv PDF) and one Chinese PDF, because generated text has no ligatures, hyphenation, superscripts or Han text. Name them in `notes.md` and never commit them.

**Comments to show in the margin.** Select text and use *Add note*. To make 12 commented highlights on one page quickly (acceptance §8.3), run this in the console with the paper open on page 3. It uses the app's own store through the Undo-safe path, so the notes can be deleted again:

```js
// Adds 12 commented highlights down page 3. WP2 exposes the store as window.__lexipdf in dev builds only.
const store = window.__lexipdf.annotations;
const doc = store.getSnapshot().documentId;
for (let i = 0; i < 12; i++) await store.create({ documentId: doc, pageNumber: 3, kind: 'highlight', color: ['amber','mint','sky','rose','violet'][i % 5],
  rects: [{ x: 0.1 + (i % 2) * 0.45, y: 0.12 + Math.floor(i / 2) * 0.07, width: 0.35, height: 0.015 }], quote: 'Generated ' + (i + 1),
  comment: 'Margin note ' + (i + 1) + (i % 3 ? '' : ': a longer comment that wraps over several lines to test growth and stacking.') });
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

**Canvas draws.** The existing render-count tests are the proof, and they must pass unedited. For browser evidence, a **temporary** counter in `PdfPage`'s draw callback is allowed (never committed; list it under *Temporary edits*). Alternatively, record a Performance profile and show no `PdfPage` paint during the interaction.

**Long tasks.** Paste this, then open *Figures* on a 40-page paper and scroll the grid for 30 seconds:

```js
window.__long = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__long.push({ ms: Math.round(entry.duration), at: Math.round(entry.startTime) });
}).observe({ type: 'longtask', buffered: false });
// …later…
window.__long.filter(({ ms }) => ms > 50);
```

Any entry must be explained in `notes.md` and shown not to come from Phase 24 code. Use a Performance profile to attribute it.

**Themes, language, motion, contrast.**
- Settings › General sets the theme, the language and Motion › Reduced.
- DevTools › Rendering emulates `prefers-reduced-motion: reduce` (with Motion following the system), `prefers-contrast: more` and `forced-colors: active`.

**Window widths.** Use 1440 × 900 (notes), 1280 × 800 (notes with the sidebars open), 1024 × 768 (ticks) and 760 wide (the fallbacks). Record each pane's gutter from `marginGutter` in your notes.

**Reaching states that take time or luck.** You may make **temporary local edits** that are never committed. For example:
- delay a lazy `import()` to check reserved space;
- shrink `PEEK_RENDER_PRIORITY` concurrency;
- set the clock with `vi.setSystemTime` in tests.

List every such edit in `notes.md`, and run `git diff` before each commit.

## 10. How the lead will review

So that nothing in the review surprises you, the lead will:
1. Read every `evidence/WP<n>/notes.md`, starting with **Deviations**, **Approvals** and **Open questions**.
2. Diff `phase24-think` against its starting commit, file by file, against the ownership in §3.1 and §5.3. An edit outside your lane is a finding even when it's harmless.
3. Check each ruling in §2, each rule in §4, and each acceptance line in the work orders, in the running app, in three themes and both languages, at the widths in §9.
4. Run the budgets, the guards, the contrast tools, `npm run test:perf` and the three-run suite.
5. Measure CLS in Chromium for every acceptance interaction, and count canvas draws.
