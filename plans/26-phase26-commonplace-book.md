# Phase 26 plan: the commonplace book — one place to think across what you've read (v0.20.0)

> **2026-12-26 Development Entry Point.** Prioritize delivery according to the [Phase 25–27 Primary Delivery Plan](25-27-ai-first.md). See [Delivery Order and Acceptance](25-27-ai-first.md#delivery) for scheduling, and the [Architecture Overview](26-27-architecture.md) for modules and storage. Implement 26-A (API Q&A, read-only tools, and conversations) first, then implement 26-B (the offline notebook) as specified below. Conversation and notebook tables are created together in the same DB v7 upgrade. The original plan and historical version numbers are preserved below.

> **Postponed, 2026-12-19.** At the owner's request, the reading-first work comes first: [Phase 28 · Reading craft](28-phase28-reading-craft.md) (0.16.0) and [Phase 29 · Research desk](29-phase29-research-desk.md) (0.17.0). This plan stays approved as written. Only its release moves, from v0.17.0 to **v0.19.0**, and its style guide version from v2.0 to v2.2 (owner decision R6 in [the reading-first roadmap](28-29-reading-first-roadmap.md), confirmed 2026-12-20). Version numbers below have been updated to match. Before its delegation package is written, check the plan against what Phases 28–29 built. Add the notebook's operations (add an entry, link a quotation) to the command layer (`src/core/commands/`, roadmap §4), so that Phase 27 can expose them as tools without new plumbing.
>
> **Moved again, 2026-12-24.** [Phase 30 · Continuity](30-phase30-continuity.md) is v0.18.0 and style guide v2.1, so this phase becomes **v0.20.0** and style guide v2.3. Version numbers outside these notes have been updated.

> **Status: approved by the owner, 2026-12-19,** as part of the Phase 25–27 split. Nothing is built. Its *Proposed* decisions stand as written unless the Phase 25 results change them before this phase's delegation package.
> **Where it comes from:** proposal feature F10, which the owner approved as D1 on 2026-12-19. It was Part B of the Phase 25 first draft, and this plan revises it for the owner's request to join it naturally with AI conversations, annotations, quotations and vocabulary **without redundant features**.
> **Follows:** [Phase 25](25-phase25-ask-and-write.md) (v0.19). **Precedes:** [Phase 27](27-phase27-assistant-actions.md), whose *organize into reading notes* action writes into this notebook.
> **Constraints:** as Phase 25. The notebook itself needs no AI and works fully without an AI service. Its only AI content is what the reader brings in from Ask.
> **Scope:** desktop first. The notebook is a split window beside the document. At `≤ 760px` it opens as a full-screen sheet. `android-port/` stays paused.

---

## 0. Why this phase

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | Highlights, comments, words and answers live in separate panels and can only leave as exports. There's nowhere to put them together and write about them | Exporters in `exporters.ts`; no writing surface |
| G2 | An Ask answer can only become a page note, which is the wrong home for a synthesis that spans the paper | Phase 25 *Save to notes* |
| G3 | Thinking across papers (comparing two methods) has no home at all | No cross-document surface besides desk search |

---

## 1. Direction: one source of truth per thing

> **The notebook holds your writing and points at everything else.**

LexiPDF already has a home for each kind of thing. The notebook **references** those homes; it doesn't copy them. This is how it avoids duplicating features:

| Thing | Its home (source of truth) | In the notebook |
| --- | --- | --- |
| A highlight and its comment | Annotations (Notes panel, margin notes) | A **quote block linked to the annotation**. The comment line *is* the annotation's comment, so editing it in either place edits the same text |
| A passage without a highlight (an Ask citation, a paste) | The document's text | A quote block anchored to page and rects, with its own comment |
| A saved word | Vocabulary | A **word block linked to the entry**, whose meaning and *seen in N places* stay live |
| An Ask answer | The conversation | A paragraph with live citation chips and a *From “Datasets and evaluation”* link that reopens the conversation |
| A bookmark | Bookmarks | Not a block kind. Bookmarks stay navigation, not content |
| The reader's own thinking | **The notebook** | Paragraphs, headings, lists, `[[links]]` |

**Rules that follow:**
1. **No second annotation editor.** Colour, kind and deletion of a highlight stay in the Notes panel and on the page. The quote block shows the colour as its bracket tint and offers *Show on page*.
2. **No second vocabulary.** A word block never edits a meaning. Clicking it opens the word in Words.
3. **Two clear verbs for an answer:**
   - *Pin to page* (a page note, the Phase 25 *Save to notes* renamed) for something about one place in the text;
   - *Add to notebook* for something you want to build on.
4. **Snapshots only for survival.** Each linked block stores a text snapshot, used only when its source is deleted. The block then says *Highlight deleted* and keeps its text and page link.
5. **One export path per thing.** Notes export stays for annotations, and notebook export is for notebook pages. Both reuse the existing exporters' conventions.
6. **No formatting toolbar, five block kinds.** It's a commonplace book, not a word processor.

---

## 2. Decisions

| # | Decision | Outcome | Status |
| --- | --- | --- | --- |
| D1 | Build the notebook | Yes | Owner approved 2026-12-19 |
| D2 | Location | A **split window** beside the document (a new window-tree leaf kind), opened as a sheet at `≤ 760px` | Proposed (first draft D5) |
| D3 | Sync | Yes, per-block merge with block and page tombstones; included in backups | Proposed (first draft D6) |
| D4 | Quote from a selection | *Add to notebook* in the selection popover creates the highlight (last-used colour) **and** the linked quote, so every quote is visible on its page | Proposed |
| D5 | Comments on linked quotes | Shared with the annotation (§1 table) | Proposed |
| D6 | Pages | One page per document (*Notes on <title>*), created on first use, plus free pages for cross-document writing | Proposed |
| D7 | Version | `0.20.0`, What's New updated | — |

---

## 3. Architecture

### 3.0 Saving from the unified chat

- **Add to notebook** saves the chosen answer without opening another chat or stealing focus. Offer *Show in notebook* after saving. Preserve the active draft, scroll position and ongoing reply.
- A general explanation has no page reference. Keep its text and a link to the local message. A sourced answer keeps verified citations. A region answer keeps the page, normalized rectangle and rotation for a return jump. No image bytes, provider session data or tool approvals enter the notebook.
- **Pin to page** requires a verified anchor. A source link from a notebook opens the cited message in the original conversation, preserving any draft. Deleted conversations leave a readable snapshot.

### 3.1 Module map

```
 src/core/notebook/
   model.ts           NEW  pure: page, blocks, operations (insert, move, update, delete), undo stack
   links.ts           NEW  pure: block sources (annotation, vocab, conversation), [[links]], backlinks
   markdown.ts        NEW  pure: block ↔ Markdown (export, paste)
   merge.ts           NEW  pure: per-block sync merge, tombstones
 src/components/notebook/       (lazy)
   NotebookPane.tsx   NEW  the split-window pane
   BlockEditor.tsx    NEW  one textarea per text block
   QuoteBlock.tsx     NEW  linked or anchored quote, shared comment
   WordBlock.tsx      NEW  linked vocabulary entry
   AnswerBlock.tsx    NEW  paragraph with citation chips and its conversation link
   NotebookIndex.tsx  NEW  all pages, search
 src/store/
   windowTree.ts      CHANGED  WindowLeaf union gains kind 'notebook' with pageId
   useNotebook.tsx    NEW  store over IndexedDB, sync and backup
   notebookView.ts    NEW  tiny seam (preloaded): open the notebook, add to it
 src/core/storage/db.ts   CHANGED  DB_VERSION 7: notebookPages
```

### 3.2 Data model

```ts
export interface NotebookPage {
  id: string; title: string;
  documentId?: string;                 // a document's own page; absent for free pages
  blocks: NotebookBlock[];             // at most 2,000
  createdAt: number; updatedAt: number;
}
type Base = { id: string; updatedAt: number; origin?: BlockOrigin };   // origin: Phase 27 provenance
export type NotebookBlock = Base & (
  | { kind: 'paragraph' | 'heading' | 'list'; text: string; level?: 1 | 2 }
  | { kind: 'quote'; source: QuoteSource; snapshot: string; comment?: string }   // comment only when unlinked
  | { kind: 'word'; vocabId: string; snapshot: { word: string; meaning: string } }
  | { kind: 'answer'; text: string; citations: { page: number; snippet: string }[];
      conversationId?: string; messageSeq?: number; documentId: string;
      region?: { page: number; rect: NormalizedRect; rotation: number } }
);
export interface QuoteSource {
  documentId: string; documentName: string; page: number; rects?: NormalizedRect[];
  annotationId?: string;               // linked: text and comment come from the annotation while it exists
  citation?: string;                   // formatted from Phase 24's CitationRecord at insert time
}
```

- **Sync:** pages merge per block by `updatedAt`, with block tombstones (`SyncTombstones.notebookBlocks`) and page tombstones (`SyncTombstones.notebookPages`).
- **Backups** include the notebook.
- **Answer blocks** keep their text and citations when their conversation is deleted. Only the link goes, because conversations aren't synced.
- **On another device** an answer block shows its text and chips, without the conversation link.

### 3.3 Pane integration

- `WindowLeaf` becomes a union: `{ kind: 'leaf', tabId }` or `{ kind: 'notebook', pageId }`.
  - Split, focus and close commands treat both alike.
  - The window chord (**Alt + W**, then **v** / **s**) works as for documents.
  - A notebook leaf has no zoom, lamp or page controls.
- **Opening from a document** opens its *Notes on <title>* page in a vertical split to the right, or focuses it if it's already open.
- **Folio chips** in the notebook jump in the neighbouring document window, opening the document there if needed, with the landing marker.

---

## 4. Workstreams

### W1 · The notebook pane

```
 ┌──── document ─────────────────────┐┌──── Notes on Attention Is All You Need ── ⋯ ✕ ┐
 │                                   ││  ## Why attention                               │  heading: serif --text-xl
 │  … the model attends to all       ││  The key claim is about path length:             │  paragraph: serif --text-lg / --leading-lg
 │  ▓positions in parallel▓, which   ││  ▌“…reduces the path length between any two      │  quote: margin-bracket in the highlight's
 │  reduces the path …               ││  ▌ positions to a constant…”                     │    colour, serif --muted, folio chip after
 │                                   ││  ▌  Constant, not log n — check §4  · p. 4      │  shared comment line (the annotation's)
 │                                   ││  robust · 稳健的 — seen in 3 places              │  word block: sans word, serif meaning
 │                                   ││  ✦ They evaluate on WMT 2014 … [p. 7]            │  answer block: Sparkles, chips,
 │                                   ││    From “Datasets and evaluation”                │    conversation link sans --text-xs
 │                                   ││  - compare with [[RNN survey]]                   │  [[link]] in --accent-ink
 └───────────────────────────────────┘└──────────────────────────────────────────────────┘
```

- **Page title** in serif `--text-2xl`, editable in place. The **⋯** menu has *All notebook pages*, *Export…*, *Rename* and *Delete page…*.
- **Blocks:**
  - Each text block is a `textarea` that grows with its content and looks like the read state: no visible border, a `--hover` fill, and the focus ring on keyboard focus only.
  - Markdown shortcuts at the start of a block: `# `, `## `, `- `, `> `.
  - There's no toolbar.
- **Quote blocks** use the `margin-bracket` art tinted with the linked highlight's colour (neutral `--line` when unlinked). The text is in serif `--muted`, followed by the folio chip, and an optional comment line beneath.
  - The comment line edits the annotation's comment, and saving shows the same *Note saved* behaviour as the Notes panel.
  - **Show on page** is in the block's hover menu.
- **Word blocks:** word (sans 560), meaning (serif), *seen in N places*. A click opens the word in Words.
- **Answer blocks:** Sparkles (AI-written text), live citation chips, and *From “<conversation>”*, which reopens the conversation in Ask.
  - Editing an answer block's text turns it into a paragraph that keeps its chips, and removes the Sparkles: it is now the reader's text.
- **Block handle:** a 6-dot handle on hover drags a block; **Alt + Shift + ↑ / ↓** moves it from the keyboard.
- **Links:** `[[` opens a menu of pages and documents. A page's footer lists **backlinks**.
- **All pages** (the index): a searchable list sorted by last edited. Phase 23's catalogue is extended to index notebook text, so desk search finds it too.

### W2 · Getting things in (one verb: *Add to notebook*)

| From | How | Result |
| --- | --- | --- |
| A selection | Popover › **Add to notebook** | Highlight (last-used colour) + linked quote at the end of the document's page, or at the caret if the notebook is focused |
| A highlight or margin note | Notes panel row menu › *Add to notebook*, or drag into the pane | Linked quote; comment shared |
| A saved word | Words row menu › *Add to notebook* | Linked word block |
| An Ask answer | Answer actions › **Add to notebook** (beside *Pin to page*) | Answer block with chips and conversation link |
| A desk-search result | **Ctrl/⌘ + Enter** in the palette (reserved since Phase 23) | Anchored quote |
| The clipboard | Paste | Plain text and Markdown become blocks; a paste matching a highlight in an open document becomes a linked quote |

- Every *Add to notebook* shows a toast, *Added to Notes on <title>* with **Open**, unless the notebook is visible. In that case the new block arrives with its motion.
- **Notes panel and Words rows** show a small notebook mark (`book-marked`, 12px, `--quiet`) when the item is in a notebook. Its tooltip names the page(s) and it links to the block. This is how the reader sees the connection without a second list.
- **Dragging** a highlight over the pane shows a 2px clay insertion rule (`--dur-1` opacity). The source highlight stays put.

### W3 · Out, and back to the page

- **Folio chip:** hover previews the passage in a peek card. A click jumps the document window with the landing marker on the quote's rects.
- **Export** (*⋯ › Export…*): Markdown, Obsidian and Outline formats, following the existing exporters' conventions.
  - Quotes become block quotes followed by the citation: Phase 24's record, else `Document name, p. N`.
  - Word blocks become `**word** — meaning`.
  - Answer blocks become paragraphs with `(p. 7)` citations, marked *AI-assisted*.
  - Links become `[[Title]]` in Obsidian and plain titles elsewhere.
  - One page, or all pages as a zip, using the existing download helper.
- **Undo / redo:** **Ctrl/⌘ + Z** / **Ctrl/⌘ + Shift + Z** across blocks (the model's undo stack), separate from the document's annotation undo.
  - Editing a shared comment goes through the annotation history instead, so undo works from both places.

**Motion:**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Pane open | Open notebook | existing `anim-split-open` | as authored | At once |
| New block | Enter / insert | `float-rise` | `--dur-2`, `--ease-enter` | At once |
| Block move | Drag / Alt + Shift + arrows | FLIP `translateY` | `--dur-3`, `--ease-standard` | At once |
| Block delete | Backspace on empty / menu | `float-away` | `--dur-2` × exit factor | At once |
| Insertion rule | Drag over | opacity | `--dur-1` | Same |
| Quote arrival | Add to notebook | the bracket draws once (`m-draw`) | `--dur-3` | Appears complete |

**Accessibility:**
- The pane is a `region` named by the page title, and blocks are a list.
- Each textarea is labelled by its kind.
- Chips are links (*Attention Is All You Need, page 4*).
- Every drag action has a keyboard equivalent.
- The notebook mark is announced as *In notebook: Notes on <title>*.

---

## 5. Design and performance

- **Design:**
  - Existing tokens and art only: `margin-bracket`, `anim-split-open`, `book-marked`.
  - Answer blocks carry Sparkles and nothing else does.
  - The mockup (`design/phase26/mockups/notebook.html`) shows every block kind, linked and unlinked quotes, a deleted source, drag in, the index and the export dialog, in three themes and both languages.
  - Style guide v2.3 adds §10.18 *The notebook*.
- **Budgets:**

| Work | Budget |
| --- | --- |
| First-load JS | + ≤ 512 B (the `notebookView` seam and popover / row menu entries) |
| Notebook chunk | ≤ 30 kB gzip, loaded when the pane opens |
| Typing | ≤ 4 ms per keystroke on a 2,000-block page (input to paint) |
| Rendering | Pages over 300 blocks render visible blocks plus a margin (content-visibility), without layout shift |
| Persistence | Debounced 500 ms, per page; sync merge per block |
| Reading | Zero extra `PdfPage` draws when adding from the page or jumping back; CLS 0 in the document window while the pane opens |

---

## 6. Order of work

This is step 10. Reuse the notebook store created with conversations in v7, including on installations already upgraded to v8.

| PR | Contents | Depends on | Size |
| --- | --- | --- | --- |
| WP0 | Strings, guards, mockup sign-off | Phase 25 merged | S |
| WP1 | Model, operations, undo, links and backlinks, Markdown, merge and tombstones, existing notebook store, backup | WP0 | M |
| WP2 | Window-tree leaf kind, split commands, the sheet at `≤ 760px` | WP0 | M |
| WP3 | Pane, blocks, block editor, quote / word / answer blocks, shared comments, index and search | WP1, WP2 | L |
| WP4 | Every way in, notebook marks in Notes and Words, *Pin to page* / *Add to notebook* in Ask, export | WP3 | M |
| WP5 | Close-out: `0.20.0`, What's New, style guide v2.3, evidence, resolution | all | S |

---

## 7. Acceptance criteria

1. Typecheck, tests and build pass; budgets in §5 hold; first-load growth ≤ 512 B.
2. A selection, a highlight, a margin note, a saved word, an Ask answer, a desk-search result and a paste each arrive as the right block kind with a working link.
3. Editing a linked quote's comment changes the annotation's comment, and the reverse. Undo works from both places.
4. Deleting a source keeps the block's text and page link, and the block says so.
5. Blocks can be written, reordered and deleted with the keyboard alone, with undo / redo across blocks.
6. Notebook pages sync between two profiles with per-block merge and deletions honoured; backups round-trip; conversation links degrade cleanly on a device without the conversation.
7. Exports match fixtures in Markdown, Obsidian and Outline formats.
8. The notebook works fully with no AI service configured.
9. Save an unsourced answer, a passage explanation and a region answer from one conversation. Verify no invented page, no duplicate crop data and no lost draft.
10. Three themes pass contrast; en / zh-CN aligned; no `android-port/` changes; no sound or speech; Sparkles only on answer blocks.

## 8. Tests

`phase26NotebookModel` (operations, undo, Markdown, links, caps) · `phase26NotebookSync` (merge, tombstones, backup) · `phase26NotebookLinks` (shared comments, live word blocks, deleted sources, answer blocks) · `phase26Notebook.test.tsx` (pane, editing, keys, every way in, marks, jumps, export) · `phase26WindowTree` (leaf union, split commands) · browser check (pane beside a document, CLS 0, draw counts, typing latency on a long page).

## 9. Risks

| Risk | Mitigation |
| --- | --- |
| The notebook grows into a word processor | Five block kinds plus answers, no toolbar; non-goals |
| Shared comments confuse readers | The comment line says *Also in Notes* on focus; one history for both |
| A new window-leaf kind breaks split code | Exhaustive leaf union; split tests run for both kinds |
| Sync conflicts on busy pages | Per-block merge; tombstones; fixtures with concurrent edits |

## 10. Non-goals

- Rich text, tables, images or collaboration in the notebook.
- AI drafting inside the notebook (Phase 27 brings it, as proposals).
- Syncing conversations.
- A second annotation or vocabulary editor.
- Phone-specific layouts and `android-port/`.
