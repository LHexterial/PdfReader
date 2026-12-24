# Roadmap revision: reading first — Phases 28 and 29 before Phases 25–27

> **Status: approved by the owner, 2026-12-20,** with every decision in §5 confirmed as recommended. Nothing is built yet. The delegation packages are in [`design/phase28/`](../design/phase28/brief.md) and [`design/phase29/`](../design/phase29/brief.md).
> **Where it comes from:** the owner's request of 2026-12-19. LexiPDF should first be an excellent academic reader that works fully without an AI service, and only then gain powerful AI. Phases 25–27 keep their approved plans, but their implementation waits until Phases 28 and 29 are done.
> **Detailed plans:** [Phase 28 · Reading craft](28-phase28-reading-craft.md) (v0.16.0) and [Phase 29 · Research desk](29-phase29-research-desk.md) (v0.17.0).
> **Design kits:** [`design/phase28/`](../design/phase28/README.md) and [`design/phase29/`](../design/phase29/README.md), with mockup boards, icons, art, motion and tokens.
> **Constraints unchanged:**
> - desktop first, with `android-port/` paused;
> - no speech or ambient audio, no sample documents, no streaks or gamification;
> - no PDF content editing;
> - no local AI models, embeddings or offline AI.

---

## 1. The new order

| Order | Phase | Version | Theme | Status |
| --- | --- | --- | --- | --- |
| 1 | **28 · Reading craft** | 0.16.0 | Reading interactions, refinement and quiet motion on the page | Proposed here |
| 2 | **29 · Research desk** | 0.17.0 | Links between papers, desk layouts, the shelf, the reading calendar | Proposed here |
| 3 | **30 · Continuity** | 0.18.0 | Things on screen move to their new place ([plan](30-phase30-continuity.md)) | Added 2026-12-23, done |
| 4 | 25 · Ask | 0.19.0 *(was 0.16.0)* | AI questions with citations, conversations, tools that only read and navigate | Approved, **postponed** |
| 5 | 26 · Commonplace book | 0.20.0 *(was 0.17.0)* | The notebook | Approved, **postponed** |
| 6 | 27 · Assistant actions | 0.21.0 *(was 0.18.0)* | AI write proposals | Approved, **postponed** |

Only the version numbers of Phases 25–27 change. Their decisions (D1–D14, O1–O4) and their order stay as approved. Each of those plans now has a postponement note at the top. The research note `plans/research-agent-infrastructure.md` (open-source agent infrastructure) can continue in the meantime, since it is research and writes no production code.

---

## 2. Review of the proposed split

I reviewed the split by what each feature touches in the code, what new data it brings, and what it depends on.

### 2.1 What the code says

| Feature | Main code it touches | New data | Depends on |
| --- | --- | --- | --- |
| Tooltip system | `controls.tsx` (`IconButton` holds every `title` with a shortcut), 56 `title=` sites | — | — |
| Sentence / paragraph selection | `textSelectionManager.ts`, `utils/selection.ts`, `core/text/sentences.ts`, `paragraphCache` | — | — |
| Margin-map scrub | `MarginMap.tsx`, `peekRender.ts`, `Thumbnails.tsx` renderer | — | Tooltips (labels) |
| Second pass | `skim/` mask renderer, `skimView.ts`, annotation store | — | Colour meanings (filter) |
| Colour meanings | preferences (synced), `AnnotationsPanel`, `exporters.ts`, `exportPdf.ts` | **preference** (synced) | — |
| Lookup history | `useTranslationStore` (today 50 passages, memory only), `SelectionPopover` | **device-local store** | — |
| Placeholders | `navigationHistory.ts`, `MarginMap`, tab session | session data | Tooltips |
| Smart page input | `TopBar.tsx` `PageNumber`, `quote.ts` page labels, `referenceIndex`, outline | — | — |
| Drag out as quote | text layer, `quote.ts`, `AnnotationsPanel`, margin notes | — | Selection |
| Ink removal / recolour | `AnnotationLayer.tsx`, `annotations.css` | — | — |
| Review card motion | `ReviewDeck.tsx/.css` | — | — |
| Search tick motion | `MarginMap.tsx` | — | Scrub (same file) |
| Links to Library papers | `referenceIndex`, `citationLedger`, peek ledger row, indexer | **device-local derived store** | Paper identity |
| Citation relationships | indexer worker, About this document, Library card | (same store) | Same engine |
| Desk layouts | `windowTree.ts`, tab session in `useReaderStore` | **synced records** | — |
| Shelf view | `LibraryView`, `LibraryCard`, collections | **collection field** (synced) | Tooltips |
| Reading calendar | `ReadingLog.tsx`, `ReadingSession.byDay` (device-local) | — | — |
| Library ↔ reader transitions | `App.tsx` `deskCommit` (**a thumbnail-to-page hero transition already exists**), `ambience.css` | — | Shelf view |

### 2.2 Verdict: keep the split, with five adjustments

The split is sound. Phase 28 works on the **reading surface**: the viewer, annotations, the top bar and the inspector. Phase 29 works on the **desk and the Library**: library views, the indexer and the window tree. The two touch different files, so parallel work orders rarely conflict. Each also has a different main risk: Phase 28's is interaction regressions on the page, and Phase 29's is derived data plus records that sync.

My adjustments:

1. **Phase 28 builds the motion and interaction foundations that Phase 29 uses.** That means the tooltip host, a `leaving` presence for overlays (needed for ink removal and reused by the shelf), and one location resolver for pages, labels, sections and figures. Phase 29's *Open at reference*, *Open beside* and layout restore then reuse them rather than reinventing them.
2. **Split Phase 28 into two waves, each ending with green on `main`.** Twelve features is about twice Phase 29's load.
   - **Wave A, "hands":** tooltips, selection, smart page input, placeholders, drag out, margin-map scrub and search ticks. These are interactions with no synced data.
   - **Wave B, "marks":** colour meanings, second pass, ink motion, lookup history and review motion. These bring the phase's two data changes.

   If you want something sooner, you could release 0.16.0 after Wave A and give Wave B the next minor version. I recommend releasing once, after Wave B.
3. **Present Library ↔ reader transitions as a refinement, not a new feature.** `App.tsx` already morphs a Library or recent thumbnail into the current page through a View Transition (`lexipdf-doc-hero`). Phase 29 extends it to the shelf (a spine slides out, then opens into the page), adds the reverse when a document is closed, morphs the title, and fixes edge cases. That is smaller and safer than the request implied.
4. **Add two small items to Phase 29**, because the code makes them nearly free:
   - **Restore split panes on reload.** Today the tab session (`lexipdf:session-tabs`) stores only document ids, so splits and per-pane positions are lost. The layout serializer fixes this.
   - **Open beside** a connected paper from a reference.
5. **Add one small item to Phase 28:** **hovering a highlight that has a comment shows its first two lines** in the new tooltip. This finishes old brainstorm item D4 at almost no cost.

### 2.3 Alternatives considered

| Alternative | Why not |
| --- | --- |
| Three phases (interactions / marks and learning / desk) | Each phase would be small, with overhead for a delegation package and a release each time. The two waves of Phase 28 give the same checkpoint without it |
| Moving lookup history to Phase 29 | It's a reading-surface feature: it lives in the inspector and popover, not the Library |
| Moving the reading calendar to Phase 28 | It lives in the Library and shares the shelf's lazy chunk and styles |
| Shipping desk layouts first, because the windowing code is fresh | It depends on nothing in Phase 28, but its restore uses the location resolver and placeholders are part of a pane's state. Doing it in Phase 29 avoids a second migration of the tab session |
| Doing Phase 29 first | Its links appear in Phase 28's tooltip and peek surfaces, and the shelf uses the tooltip host. Reversing the order means building those twice |

---

## 3. Design principles for both phases

1. **The page is the hero.** Nothing new sits on the paper except highlights, selection and the lamp-style shade that skim already uses. Slips, previews and chips sit on the desk (L1) or float (L3).
2. **Nothing moves to make room** (style guide §4.5). Every transient surface floats or uses space that is already reserved. Each work order measures a CLS of 0.
3. **Motion explains.** Every animation answers one question: where did it come from, where did it go, or what changed. Opacity, transform and `clip-path` only, at most 360ms per element, faster exits, and a reduced-motion fallback that respects both the system setting and **Settings → Motion**. *Small touches* off also turns off the optional flourishes (ink lift, card stack).
4. **Calm by default.** No new feature is on by default unless it's a direct improvement to an existing gesture (triple-click, tooltips, the page field). Modes are opt-in and leave with **Esc**.
5. **The same in three themes.** Every surface is designed in Paper, Sepia and Dark, with high contrast and forced colours. The kits generate contrast reports.
6. **Reuse first.** Skim's mask renderer, peek rendering, the margin map's layout, `PresenceList`, keycaps, the laid-paper motif, the Library's shelf and spine-label art, `TextSwitcher`, `LibraryFloat`, `runViewTransition`.
7. **Startup cost stays flat.** New code goes into lazy chunks. The first-load guard (756,736 B) may grow at most +2,048 B in Phase 28 (the tooltip host) and +512 B in Phase 29. Entry CSS (132,960 B) may grow at most +256 B in Phase 28 and 0 in Phase 29.
8. **Commands first, UI second** (§4): every feature is a typed, validated, UI-independent command. The keyboard, the palette and the UI call it today, and an AI tool can wrap it later.

---

## 4. How these phases prepare the AI agent without depending on it

### 4.1 One command layer

Phase 28 introduces `src/core/commands/`: a small registry of **reader commands**. Each command:
- has a name and a hand-written argument validator (the same style as Phase 25 §3.8: no schema library);
- has an effect class: `read`, `navigate`, `session` (temporary state such as placeholders), or `write` (user data);
- runs without UI, against the stores, and returns a **receipt**: a short, localizable description of what happened;
- is used by the keyboard shortcut, the palette entry and the UI control alike.

Phase 25's `AssistantTool` (§3.8.2) becomes a thin wrapper: `name`, `description` and JSON schema for the model, a call to the command's validator, then `run`. **No feature in Phases 28–29 imports anything from AI code, and none needs an AI service.** A guard test enforces that `src/core/commands/` imports nothing from `src/core/ai/` or `translation/aiProvider`.

```ts
// src/core/commands/types.ts (Phase 28 WP1 freezes this)
export type CommandEffect = 'read' | 'navigate' | 'session' | 'write';
export interface ReaderCommand<A, R> {
  name: string;                        // snake_case, stable: becomes the AI tool name
  effect: CommandEffect;
  validate(args: unknown): A | CommandError;
  run(ctx: CommandContext, args: A, signal?: AbortSignal): Promise<R>;
  receipt(args: A, result: R): LocalizedMessage;   // e.g. "Took you to Table 2 · p. 5"
}
```

### 4.2 What each feature gives the future agent

| Feature (phase) | Command(s) | What the agent can do later | Phase that uses it |
| --- | --- | --- | --- |
| Smart page input (28) | `resolve_location(query)` → page, label, section, figure, table, equation, percentage | One resolver for the page field *and* the `go_to` tool. "Take me to §3.2", "p. xii" and "Figure 3" behave the same whether typed or asked | 25 `go_to` |
| Sentence / paragraph selection (28) | `sentence_at`, `paragraph_at`, `span_for_quote(page, quote)` | Exact quote → rectangle resolution, which Phase 27's `propose_highlights` needs to place highlights precisely | 27 |
| Colour meanings (28) | `get_color_meanings` | "Highlight the claims" maps to *your* Claim colour. "Summarize my open questions" reads Rose = Question | 25 `list_my_annotations`, 27 |
| Second pass (28) | `plan_annotation_pass(filter)` | An ordered list of the reader's marks by meaning, for review answers | 25 |
| Placeholders (28) | `drop_placeholder`, `go_to_placeholder` (effect `session`) | The agent can leave a placeholder ("I kept your place at §4") with no data risk | 25 navigate |
| Lookup history (28) | `recent_lookups(limit)` (device-local, visible call, as O3) | Explanations pitched at words you've struggled with | 25 |
| Drag-out quote format (28) | `format_quote(span, format)` | Citation chips and notebook quote blocks use the same format | 25, 26 |
| Margin-map previews (28) | `page_preview(page, band)` | Hover previews on citation chips in Ask answers | 25 |
| Tooltip system (28) | — | Activity lines and citation chips explain themselves in the same style | 25 |
| Paper identity and links (29) | `identify_paper(doc)`, `related_on_desk(doc)` | "Which of my papers cite this?", answered locally with no network. The base for future questions across several documents, with consent | 25+ |
| Desk layouts (29) | `open_layout`, `open_beside(doc, location)` (navigate) | "Put the two papers side by side at their method sections" | 25 navigate |
| Shelf / collections (29) | `list_collections`, `assign_collection` (write) | Proposals to organize the Library (*file these 6 papers under "Thesis"*) | 27 |
| Reading calendar (29) | `reading_activity(range)` (device-local, visible call) | "What did I read last week?" | 25 |

Rules that carry over from Phase 25:
- read commands run at once;
- navigate commands follow the effect policy (§3.8.3);
- `session` commands are treated like navigate (they're temporary and never touch synced data);
- `write` commands are only ever proposals when called by the agent (Phase 27).

---

## 5. Decisions for the owner

Each phase plan lists its own decisions with my recommendation. These are the ones that change an earlier ruling or the style guide. **The owner confirmed R1, R2, R4, R5 and R6 as recommended on 2026-12-20** (R3 was withdrawn):

| # | Decision | Recommendation | Changes |
| --- | --- | --- | --- |
| R1 | Replace native `title` tooltips with a drawn tooltip system | **Yes** | Style guide §10.12 (it currently says to use native `title`) |
| R2 | Triple-click selects a sentence and quadruple-click a paragraph, replacing the browser's line selection in the PDF text layer | **Yes** | New behaviour on the page |
| R3 | ~~A bookcloth palette for collections~~ **Withdrawn 2026-12-19.** On review it broke the one-accent rule and the flat paper language. The shelf is now drawn from the Library's own art (`library-shelf.svg`, `spine-label.svg`, the Settings laid paper) with card tokens only, so it needs no exception | **Nothing to decide** | None: the style guide is unchanged |
| R4 | Desk layouts sync through Backup & sync like bookmarks | **Yes** | New synced record type |
| R5 | Connections between papers are derived on the device and never synced. They are rebuilt from the text index | **Yes** | New device-local store (IndexedDB v6) |
| R6 | Version numbers of Phases 25–27 move to 0.18–0.20 *(0.19–0.21 since Phase 30)* | **Yes** | Plan headers only |

---

## 6. Deliverables in this revision

| Deliverable | Where |
| --- | --- |
| Stage plans with architecture, contracts, budgets, acceptance criteria, work packages and order | `plans/28-phase28-reading-craft.md`, `plans/29-phase29-research-desk.md` |
| Split review and AI-agent mapping | This file |
| Mockup boards (every important state, three themes, replayable motion, Slow ×4 and Reduced motion toggles) | `design/phase28/mockups/index.html`, `design/phase29/mockups/index.html` |
| Icons (lucide IconNode sources + SVGs) | `design/phase28/icons/`, `design/phase29/icons/` |
| Illustrations, glyphs, patterns | `design/phase28/assets/`, `design/phase29/assets/` |
| Motion specs as CSS with reduced-motion fallbacks | `design/phase28/motion/phase28.next.css`, `design/phase29/motion/phase29.next.css` |
| Calendar token and contrast report (shelf, labels, laid paper, calendar) | `design/phase29/tokens/` |

**Added 2026-12-20:** the implementation briefs, work orders, delegation guides, asset catalogues, motion specifications and full bilingual string tables, in [`design/phase28/`](../design/phase28/) and [`design/phase29/`](../design/phase29/). Where a plan and its brief disagree, the brief wins.
