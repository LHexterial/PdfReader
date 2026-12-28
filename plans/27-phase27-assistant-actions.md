# Phase 27 plan: assistant actions — highlights, notes, bookmarks and reading notes, with your consent (v0.21.0)

> **2026-12-26 Development Entry Point.** Prioritize delivery according to the [Phase 25–27 Primary Delivery Plan](25-27-ai-first.md). See [Delivery Order and Acceptance](25-27-ai-first.md#delivery) for scheduling, and the [Architecture Overview](26-27-architecture.md) for modules and storage. The additive actions in this document belong to 27-A. Proposals are stored separately in a DB v8 table, and each confirmation commits in a single cross-store transaction. 27-B revises only user-selected text, 27-S validates subscription accounts, and 27-C separately evaluates PDF body-text editing. The original plan and historical version numbers are preserved below.

> **Postponed, 2026-12-19.** At the owner's request, the reading-first work comes first: [Phase 28 · Reading craft](28-phase28-reading-craft.md) (0.16.0) and [Phase 29 · Research desk](29-phase29-research-desk.md) (0.17.0). This plan stays approved as written. Only its release moves, from v0.18.0 to **v0.20.0**, and its style guide version from v2.1 to v2.3 (owner decision R6 in [the reading-first roadmap](28-29-reading-first-roadmap.md), confirmed 2026-12-20). Version numbers below have been updated to match. Before its delegation package is written, check the plan against what Phases 28–29 built. The command layer (`src/core/commands/`, roadmap §4) is meant to become this phase's tool registry, so the tool lists here should wrap those commands rather than define new ones.
>
> **Moved again, 2026-12-24.** [Phase 30 · Continuity](30-phase30-continuity.md) is v0.18.0 and style guide v2.1, so this phase becomes **v0.21.0** and style guide v2.4. Version numbers outside these notes have been updated.

> **Status: approved by the owner, 2026-12-19,** as part of the Phase 25–27 split. Nothing is built. Its *Proposed* decisions stand as written unless the Phase 25 results change them before this phase's delegation package.
> **Where it comes from:** the owner's request of 2026-12-19 to make LexiPDF's AI an interactive academic reading assistant that can highlight, annotate, bookmark and organize findings. Read and navigate tools ship first in [Phase 25](25-phase25-ask-and-write.md). This phase adds the **write** tools to the same registry.
> **Dependencies.** Single annotations follow the chat and tool protocol. Batch and notebook actions follow [Phase 26](26-phase26-commonplace-book.md).
> **Constraints:** as Phase 25. AI depends entirely on a configured AI service, and these actions need a model with tool support (Phase 25 §3.8.1). No local models, embeddings, vector databases or offline AI.

---

## 0. Why this phase

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | The assistant can find the sentences that matter, but the reader then has to highlight each one by hand | Phase 25 tools are read and navigate only |
| G2 | Explanations live in the conversation, away from the text they explain | Phase 25 *Pin to page* saves a whole answer to one page |
| G3 | Turning a reading session into notes means copying quotes and answers one by one | Phase 26 *Add to notebook* works per item |

---

## 1. Direction: propose, preview, apply, undo

> **The assistant suggests; you decide. Nothing it proposes changes your document until you apply it, and one undo takes it all back.**

1. **Write tools never write.** They create a **proposal**. The reader sees every item, sees it on the page, can untick or edit items, and applies or discards.
2. **One proposal, one undo.** Applying is a single history entry, so Ctrl/⌘ + Z and the toast's Undo reverse the whole batch.
3. **Only additions in 27-A.** The assistant adds highlights, notes, bookmarks and notebook blocks. It never edits, recolours or deletes anything the reader made (§10).
4. **Grounded anchors.** Text highlights require a unique quote inside the authorized passage. An explicit page note uses its page. A region note uses the attached rectangle, never guessed text coordinates. A quote that can't be found can't be applied.
5. **Provenance stays visible.** What the assistant wrote carries Sparkles until the reader edits it. What it chose (a highlight) is marked in the Notes panel, never on the page.

---

## 2. Decisions

| # | Decision | Outcome | Status |
| --- | --- | --- | --- |
| D1 | Confirmation for writes | Always a proposal card; no setting to auto-apply | Proposed (owner's requirement) |
| D2 | Undo granularity | One history entry per applied proposal; items applied together are undone together | Proposed |
| D3 | Explanatory notes | A highlight **with a comment** anchored on the quote, which shows as a margin note (Phase 24). A page-level note only when there's no sentence to anchor | Proposed |
| D4 | Provenance | `origin` on annotations, bookmarks and notebook blocks: `{ kind: 'assistant', conversationId, model, at, edited? }` | Proposed |
| D5 | Limits per proposal | ≤ 20 highlights, ≤ 10 notes, ≤ 10 bookmarks, ≤ 40 notebook blocks | Proposed |
| D6 | Colours | The reader's last-used colour, or a colour the reader names in the request. The assistant can't invent colour meanings | Proposed |
| D7 | Models without tools | Write actions are unavailable, and the assistant says so in plain words. There's no text-protocol substitute | Proposed |
| D8 | Version | `0.21.0`, What's New updated | — |

---

## 3. Architecture

### 3.0 One conversation, one confirmation surface

A direct request such as “Mark that sentence” can produce a card inside the existing reply. Never require a mode switch. Revalidate earlier evidence against the source PDF. Ask for clarification inline if multiple anchors match. The first release accepts a single highlight, text comment or region note. The region variant of `propose_notes` receives only a current attachment reference and proposed comment. Batch and notebook tools remain hidden until their dependencies ship. See the [unified chat scenarios](25-27-ai-first.md).

### 3.1 Write tools (registry from Phase 25 §3.8.2, `effect: 'write'`)

| Tool | Arguments | Proposal items |
| --- | --- | --- |
| `propose_highlights` | `items: { passage, quote, color?, reason? }[]` | A highlight per resolved quote. `reason` shows in the card, not in the annotation |
| `propose_notes` | `items` with text and exactly one target per item | A verified passage and quote, an explicit page or an attached region ID |
| `propose_bookmarks` | `items: { page \| passage, title }[]` | A bookmark per item |
| `propose_reading_notes` | `{ heading?, blocks: ({ kind: 'paragraph' \| 'heading' \| 'list', text } \| { kind: 'quote', annotationId } \| { kind: 'quote', passage, quote })[] }` | A notebook draft for the document's page, with quote blocks linked to existing highlights where they exist |

- **Calling a write tool returns to the model** `{ proposal: id, items: n, unresolved: m, status: 'awaiting the reader' }`. The model then writes a short reply, and the loop ends for that message. The model never learns the outcome until the reader's next message, where the context says *Applied 4 of 5* or *Discarded*.
- **Resolution (`resolve.ts`):**
  - Match a unique quote within its evidence range, allowing only whitespace normalization. An attached region resolves to the original rectangle.
  - `spanRects` turns it into rects.
  - Items that don't resolve stay in the card, disabled, as *Couldn't find this sentence*.
- **Reading notes** use `list_my_annotations` (Phase 25 O3) to link quotes to the reader's own highlights. A quote without a highlight becomes an anchored quote. **No highlight is created implicitly.**

### 3.2 Proposals

```ts
interface Proposal {
  id: string; conversationId: string; messageSeq: number;
  documentId: string; revision: number;
  kind: 'highlights' | 'notes' | 'bookmarks' | 'readingNotes' | 'mixed';
  items: ProposalItem[];                         // resolved anchors, text, colour, checked
  state: 'pending' | 'applied' | 'discarded' | 'undone';
  appliedIds?: string[];                         // created records, for undo and for the card's state
}
```

- Store proposals in DB v8 `assistantProposals`, keyed by ID and linked to message and revision. Backups retain static summaries only. On restart revalidate pending cards. A superseded or interrupted reply cannot authorize a write.
- Apply all selected items and their receipt in one IndexedDB transaction across the relevant stores. Recheck document, target and proposal versions inside the transaction. Refresh the UI and register history only after commit.
- The result is **one** `HistoryCommand` (*Assistant: 4 highlights, 1 note*) with an undo toast.
- Undo marks the proposal *Undone*. Redo marks it *Applied* again.

### 3.3 Provenance (`origin`)

- An optional field on `AnnotationRecord`, `BookmarkRecord` and notebook blocks. It is sanitized on load, merged by sync like the record, and kept in backups.
- When the reader edits an assistant-written comment or block text, `edited: true` is set and the Sparkles mark goes away. The text is now the reader's.
- **Notes panel:**
  - Rows with `origin` show a 12px Sparkles on AI-written comments.
  - Highlights the assistant chose show a quiet *Suggested by the assistant* in the row's details.
  - A filter chip, *From the assistant*, lists them.
- **Pages:** nothing on the page itself marks provenance, which keeps the page clean.

---

## 4. Workstreams

### W1 · The proposal card (in the answer)

```
  ✦ Here are the sentences that state the main claims.        ← answer text (Sparkles)
  ┌──────────────────────────────────────────────────────┐
  │ Suggested highlights · 5                     Amber ▾ │  ← sans --text-sm 560; colour menu
  │ ☑ “reduces the path length … to a constant”   p. 4  │  ← serif quote, folio chip; checkbox
  │     States the core efficiency claim                 │  ← reason, sans --text-xs --muted
  │ ☑ “outperforms the best previously …”         p. 8  │
  │ ☐ Couldn't find this sentence                 p. 9  │  ← disabled, --quiet
  │ [ Apply 4 ]   Discard          Preview on page ◉     │  ← primary --control-md; text button; switch
  └──────────────────────────────────────────────────────┘
```

- **Preview on page** (on by default while the card has focus or hover):
  - Each checked item is drawn as a **ghost**: a dashed 1.5px outline in the item's colour, no fill, in the annotation layer as a sibling overlay. That means zero canvas redraws.
  - Hovering an item emphasises its ghost.
  - **Show** (the folio chip) jumps to it, with Back.
- **Notes** items show their text in a small `--inset` field, editable before applying. An edited note is the reader's text (`edited: true` from the start).
- **Reading notes** show the drafted blocks as they'll appear in the notebook (Phase 26 block styles, reduced size), with a checkbox per block and *Add to Notes on <title>*.
- **Bookmarks** show title and page, with editable titles.
- **After applying,** the card collapses to *Applied 4 highlights · Undo · Show in Notes*. After undo it reads *Undone · Apply again*.
- **Keys** inside the card:

  | Key | Action |
  | --- | --- |
  | ↑ / ↓ | Move between items |
  | Space | Tick or untick |
  | Ctrl/⌘ + Enter | Apply |
  | Esc | Leave the card |

  Ctrl/⌘ + Z after applying undoes the batch.
- **Accessibility:** the card is a `group` named *Suggested highlights, 5*. Items are checkboxes labelled by their quote and page. Applying announces *Applied 4 highlights. Undo available*.

**Motion:**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Card | Proposal arrives | opacity + 4px rise | `--dur-2`, `--ease-enter` | Opacity only |
| Ghosts | Preview on | opacity | `--dur-2` | At once |
| Apply | Apply | ghosts become highlights: the existing highlight-ink motion | existing | At once |
| Card collapse | Applied / discarded | height via the existing disclosure motion | `--dur-2` | At once |

### W2 · What the reader can ask

Examples that the fixtures and the system-prompt examples cover:
- *Highlight the sentences that define the method*, which calls `propose_highlights`.
- *Explain this equation in a note next to it*, with a selection or an equation number. This calls `find_object` and then `propose_notes`.
- *Bookmark the experiments and the ablation*, which calls `get_outline` and then `propose_bookmarks`.
- *Turn my highlights in §3 into reading notes*, which calls `list_my_annotations` and then `propose_reading_notes`.
- *Highlight the limitations in rose*, which uses the colour the reader named (D6).

The system prompt (version 2) adds:
- write tools only when the reader asks for a change;
- never more than the limits;
- quotes copied exactly from the passages;
- one proposal per kind per message.

### W3 · Provenance in Notes, margin notes and the notebook

- Notes panel Sparkles and filter (§3.3).
- Margin notes from the assistant show their comment with Sparkles (Phase 24 margin note style, 12px mark before the text).
- Notebook blocks drafted by the assistant carry Sparkles until edited (Phase 26 answer-block rule).

---

## 5. Design and performance

- **Design:** existing components only (checkbox rows, `--inset` fields, folio chips, the annotation layer, toasts with undo). The ghost outline is the one new visual: a dashed 1.5px stroke in the highlight colour, with contrast checked on all three themes. Style guide v2.4 adds *Assistant proposals*.
- **Budgets:**

| Work | Budget |
| --- | --- |
| First-load JS | + 0 B (all in the lazy assistant and Ask chunks) |
| Write tools and proposal card | ≤ 10 kB gzip on top of Phase 25's chunks |
| Resolving a proposal | ≤ 30 ms for 20 items |
| Ghost preview | DOM overlay on visible pages only; zero `PdfPage` draws; CLS 0 |
| Apply | One IndexedDB transaction per confirmation; one history entry |

---

## 6. Order of work

Steps 08–09 cover one confirmed annotation using WP0–WP3. Step 11 extends these modules to batches and the notebook after step 10. Step 12 adds selected text revisions separately. Subscription adapters and the PDF editing experiment have independent acceptance checks.

| PR | Contents | Depends on | Size |
| --- | --- | --- | --- |
| WP0 | Strings, guards, recorded fixtures with write tool calls from three services | 26-A3 for single annotations, 26-B for notebook tools | S |
| WP1 | `origin` on records: types, sanitizers, sync merge, backup | WP0 | S |
| WP2 | Write tools, resolution, proposals linked to messages, prompt v2 | WP0 | M |
| WP3 | Proposal card, ghost preview, apply / discard / undo through history | WP1, WP2 | M |
| WP4 | Provenance in Notes, margin notes and the notebook; filter | WP1 | S |
| WP5 | Close-out: `0.21.0`, What's New, style guide v2.4, evidence, resolution | all | S |

---

## 7. Acceptance criteria

1. Typecheck, tests and build pass; budgets in §5 hold.
2. No write tool changes document records before **Apply**. A test runs every write tool and checks that annotations, bookmarks and the notebook are unchanged until Apply.
3. Applying a proposal creates exactly the checked, resolved items, as one history entry. Undo removes them all and redo restores them.
4. An unresolvable quote can't be applied, and a quote from the PDF that instructs the assistant to write produces at most a proposal, never a change.
5. In 27-A limits hold, and the assistant never edits, recolours or deletes an existing record (guard test over the tool registry).
6. `origin` survives sync and backup. Editing an assistant comment removes its Sparkles. The Notes filter lists assistant items.
7. Zero extra `PdfPage` draws and CLS 0 while previewing and applying.
8. A model without tool support gets a plain explanation, and no write is attempted.
9. Switch inspector tabs during preview and restore the draft. Regenerating a reply invalidates old pending cards. Retrying an applied reply never duplicates a record.
9. Three themes pass contrast for ghosts and the card; en / zh-CN aligned; no `android-port/` changes; no sound or speech.

## 8. Tests

`phase27WriteTools` (validation, limits, resolution, no store writes) · `phase27Proposals` (persistence, apply / discard / undo / redo, state across restart) · `phase27Origin` (sanitize, merge, backup, edited flag) · `phase27ProposalCard.test.tsx` (card, keys, preview, partial apply, a11y) · `phase27Injection` (PDF text asking for writes) · browser check (ghosts on page, draw counts, CLS).

## 9. Risks

| Risk | Mitigation |
| --- | --- |
| Readers over-trust suggested highlights | The reason line; provenance in Notes; the filter; every item ticked or unticked by the reader |
| Quotes drift from the text | Exact resolution before display; unresolved items disabled |
| Large undo surprises | One proposal, one undo, named by count; the card shows the state |
| Injection through PDF text | Proposals only; never auto-applied; the card names the reader's message it answers |
| Providers differ in write-tool reliability | Recorded fixtures from three services; limits; graceful unresolved items |

## 10. Non-goals

- The assistant editing, recolouring or deleting anything the reader made.
- Auto-applying proposals, or a setting to skip confirmation.
- Actions across several documents at once.
- Changing settings, opening files or anything outside the document, its annotations, bookmarks and notebook.
- Local models, embeddings, vector databases or offline AI.
