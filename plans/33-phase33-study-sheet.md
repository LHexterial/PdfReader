# Phase 33 · The study sheet

Revision 3 · [Overview](32-37-ai-workspace.md) · Nine packages · [Phase 32 engineering complete](../reports/phase32/closeout.md) · **WP1–WP9 complete** · Not at the same time as 31-C

## 1. What it does

A reader can:

1. Ask for a study sheet in their own words, choose *Make a study sheet*, or select *Continue on a study sheet* under an answer.
2. Watch it being written beside the PDF, and keep reading or scrolling meanwhile.
3. Follow a citation back to the exact passage.
4. Change it by asking, or by typing in it.
5. Put it aside to a slip on the edge, and bring it back exactly as it was.
6. Keep all of it, or one block, in the notebook. Or close it, with undo.
7. Find sheets from the last 30 days under *Recent study sheets*.

One sheet per paper is open at a time. Starting another puts the first in *Recent study sheets*; nothing is overwritten.

**Opening** follows [the approved table](32-37-ai-workspace.md#2-when-a-sheet-opens): by itself in Standard and Full control while the setting is on, and only by the reader's own action in read-only mode.

**States**

| State | What the reader sees |
| --- | --- |
| Empty | `spot-study-sheet`, *Room to work it out* |
| Starting | The title rule and the pen. The dock opens on the first title, not on send |
| Writing | Finished blocks above, the pen below, *Stop* in the footer |
| Looking something up | What was drafted stays, dimmed, until the next round replaces it. The footer names the lookup |
| Waiting to open | A slip in the chat with *Open*. In read-only mode, always this |
| Stopped, cut off or lost connection | A dashed break line, *Continue*. Unfinished figures are removed, unfinished prose stays |
| Couldn't start | `spot-unfinished`, *Try again*. The dock opens only if the reader asked for it by button |
| Full | 300 blocks or 200,000 characters: *This sheet is full* |
| Kept | *Kept in your notebook*, *Show in notebook* |
| Put aside | The edge slip with the title. A clay bar on it while writing continues |

## 2. Interface

- **Dock header**: *Study sheet* and *Notebook* tabs, *Put aside*, *Close*. Docking side and size stay in the existing menu.
- **Sheet**: 24px margins, 72-character measure, serif, title over a double rule. No margin column until it is kept.
- **Block tools** on hover or focus, and always on touch: *Revise with AI*, *Add to notebook*, move, delete.
- **In the chat**: one line of answer, then the slip with title and state. The sheet's text isn't repeated. Receipts and review cards from the same answer appear beside it as usual.
- **Setting**: *Open study sheets when the AI starts one*, with the other AI chat settings. On by default.
- **Below 760px** the sheet covers the reader like the notebook does, and putting it aside returns to the page.
- **Keyboard**: tabs by arrow keys; `Esc` leaves the block, then returns focus to the reader, and never closes the sheet. Commands are in the palette. No new global shortcut.
- **Screen readers**: writing is announced at start and end only. New blocks aren't read out as they arrive.

## 3. Architecture

```
src/core/sheet/   model.ts    Sheet, limits, toNotebookPage()
                  stream.ts   from reference/sheet-stream.mjs
                  apply.ts    from reference/sheet-apply.mjs. The only writer. Imports the sheet model and nothing else
                  storage.ts  load, save (500 ms), recent, expire
src/store/        sheetSession.ts   per document: sheet, draft, scroll, undo, cutoff
src/components/sheet/  SheetPane · SheetSlip · SheetCard · SheetFoot · labels.ts · sheet.css
src/components/notebook/ BlockList.tsx   extracted from NotebookPane, used by both
```

```ts
interface Sheet {
  id: string; documentId: string; conversationId?: string; title: string;
  blocks: SheetBlock[];               // the notebook's Block, plus:
                                      //   author: 'ai' | 'reader'; edited: number; sentAt?: number
  state: 'open' | 'aside' | 'closed'; unfinished?: boolean;
  createdAt: number; usedAt: number;  // expires 30 days after usedAt
}
```

- **The boundary.** Replies reach a sheet only through `apply.ts`. A lint rule or test fails if it imports anything outside `core/sheet` and the block types.
- **Rounds.** `requestReply` tells the sheet session how each round ended. Drafts are held apart from the sheet and swapped in one step. The view-change path in [chat.ts](../src/core/assistant/chat.ts) keeps the sheet text beside its receipt.
- **Ids for the model** are short (`b1`, `b2`), mapped to real ids for one request. The model never sees storage ids.
- **Applying a reply**: against the sheet as it was when the question was sent. A block the reader wrote, or changed since, becomes a proof sheet.
- **Context**: the prompt builder from Phase 32 adds the open sheet in full, up to 40,000 characters, without blocks from before the cutoff.
- **Citations**: supplied sources become the block's anchors, with quotes. `Anchor` in [model.ts](../src/core/notebook/model.ts) gains `quote?: string`, at most 1,400 characters, and its cleaner keeps it.
- **Undo**: one step per reply, in the sheet's own history of 60.
- **Storage**: `studySheets`, index on `documentId`. **Version 9**, the next free number. Excluded from backup and sync by not being listed; a test says so.
- **Keeping**: `toNotebookPage` keeps `messageId`, so *Go to conversation* works. The page is written, read back, then the sheet is removed. A single block goes to the paper's page through `addEntry`. After that, AI changes go through `propose_text_revision` and its proof sheet.
- **Page glide**: `shellKey` in [PdfViewer.tsx](../src/components/viewer/PdfViewer.tsx) covers the side panels and Focus mode but not the dock. Add the dock's state so opening it glides once and redraws once. The notebook gains the same.
- **Deleting a paper** deletes its sheets, after the existing confirmation names them.

## 4. Assets and motion

`StudySheet` icon, `spot-study-sheet`, `spot-unfinished`. Opening, put aside, restore, settle, the pen and kept, from the [motion spec](../design/phase32/motion/spec.md).

## 5. Budgets

Sheet chunk 14 KB gzip with its text. First load 0 B, or stop and ask. Saves at most twice a second. Restoring a 300-block sheet: first screen within 100 ms, using the notebook's present list.

## 6. Work packages

| WP | Work | Check |
| --- | --- | --- |
| 1 | Icons and `labels.ts`; port `stream.ts` and `apply.ts` with their tests and the import check | Same results as the reference; first load unchanged |
| 2 | Extract `BlockList` from the notebook, no change in behaviour | All notebook tests pass untouched |
| 3 | Model, storage, migration, expiry, anchor quotes | Upgrade from every released version and from 8; two windows open during upgrade |
| 4 | Dock tabs, `SheetPane`, empty state, writing by hand | A sheet works with no AI reply at all |
| 5 | Page glide for the dock | One redraw per visible page; reading line within 2px |
| 6 | Replies into sheets: rounds, streaming, chat slip, stop, continue | Mock service, every row of the round table and the state table |
| 7 | Opening rules, the setting, cutoffs | Every mode × setting; revoke and switch service mid-sheet |
| 8 | Revision, proof sheet, undo; put aside, restore, close, recent, keep, add one block | Only named blocks change; a failed write keeps the sheet |
| 9 | Review: themes, languages, sizes, keyboard, screen reader, performance; style guide §10.20 | The overview's completion list |

WP4 can ship before WP6 if the owner wants to try the surface first.

**WP1 verification, 2026-12-28.** [stream.ts](../src/core/sheet/stream.ts) and [apply.ts](../src/core/sheet/apply.ts) give the same results as the reference on 20,000 random replies in random chunks, beside the ported cases and the import check ([phase33Sheet](../tests/phase33Sheet.test.ts)). [labels.ts](../src/components/sheet/labels.ts) matches `strings.md`, and the icons come from the kit's generator ([phase33Assets](../tests/phase33Assets.test.ts)). Nothing in the app uses them yet. First load stayed at 766,381 B. The two modules and the text are 3.2 KB gzip of the 14 KB. Full suite 3,992 passed, 2 skipped; `test:phase32` 48 passed.

Two faults were fixed in the reference and the port together:

- A reply stopped inside `@@remove b12` could remove `b1`. A directive cut off by a stop is now dropped.
- An empty `@@replace` on the reader's own block reached the proof sheet as a deletion. It now changes nothing.

`sheet.block` was added for a sheet with one block.

**WP2 verification, 2026-12-28.** [BlockList](../src/components/notebook/BlockList.tsx) now holds typing, splitting, pasting, moving, deleting, the set-text view and page references. [NotebookPane](../src/components/notebook/NotebookPane.tsx) keeps the page, its undo and what only the notebook knows: annotations, words, conversations and page links. [Six new tests](../tests/phase33BlockList.test.tsx) were written against the old pane first. The DOM, blocks and focus after each of 23 steps were byte-identical before and after. No existing test was changed. Full suite 3,999 passed, 2 skipped. The stylesheet is unchanged, first load stayed at 766,381 B and the notebook chunk grew 230 B gzip.

**WP3 verification, 2026-12-28.** [Storage tests](../tests/phase33Storage.test.ts) upgrade a filled database from versions 1–6 and 8, each schema written out by hand; 7 was never committed. Every row, key and index survives. Two windows can start the upgrade together, an old window finishes its write before it closes, and one that won't close only delays the upgrade. Six deliberate faults were each caught. Two older tests that expected version 8, and one list of stores, were updated. Full suite 4,020 passed, 2 skipped; `test:phase32` 48 passed. First load is 766,228 B, 153 B less, because the upgrade and paper deletion share their code for indexed stores.

- **Blocks.** A sheet block is a notebook block plus `author`, `edited` and `sentAt`. `apply.ts` turns a lone `#` or `##` line into a heading. Anything else, a whole list or table included, stays one *answer* block of set text, as chat answers do in the notebook. `sourceText` turns a block back into what the model reads.
- **Saving.** Within 500 ms and at most twice a second, also while text streams. Windows merge by the later edit of each block. A failed write is kept and tried again with the next save.
- **Expiry.** 30 days after last use and at most 20 sheets, never one open in this window. It runs when *Recent study sheets* is read, not at startup.
- **Keeping.** The page id comes from the sheet, so a repeated *Keep* finds the same page and doesn't overwrite later edits. The page has no `documentId`: the notebook finds a paper's own page by it, and would add later notes to the kept sheet.
- **Quotes.** Up to 1,400 characters. A copy synced through an older version, which drops the quote, no longer wins over the one that has it.

**WP4 verification, 2026-12-28.** A sheet can be opened, written, split, moved, undone, closed and brought back with no reply and no request sent ([phase33Dock](../tests/phase33Dock.test.tsx), 16 tests; eight deliberate faults each caught). Checked in the running app too: light, sepia and dark, beside and below the PDF, a narrow dock, phone width, a reload and a second paper. Full suite 4,043 passed, 2 skipped; `test:phase32` 48 passed. First load is 766,266 B, 115 B under the phase's start. The sheet has added 4.9 KB gzip of code, text and styles to the dock's chunks.

- **Dock.** [DockPane](../src/components/notebook/DockPane.tsx) shows a notebook page or the paper's sheet, in one lazy chunk so that changing tabs never leaves a gap. The notebook is one for all papers; a sheet belongs to its paper, so changing papers closes or opens the dock with it. Each tab returns to the block that was at the top.
- **Ways in.** The *Study sheet* tab in the notebook's dock, and *Study sheet* in the palette. Both need an AI service. Without one, the tab stays only for a paper that already has a sheet.
- **Close** hides the dock and keeps the sheet, which the tab or the palette brings back. *Closed*, its undo and *Put aside* come with WP8.
- **Authorship.** Anything the reader writes or changes is theirs from then on. Moving a block isn't a change. Undo gives an AI block back to the AI.
- **Undo** has 60 steps. Typing without a one-second pause is one step; the notebook still counts each key.
- **Full** is refused at 300 blocks or 200,000 characters (`isFull` in the model, for WP6 to use). A full sheet can still be shortened.
- **Equations.** A paragraph with `$$…$$` is now typeset, in the notebook as well, because both use `BlockList`.
- **Strings.** `sheet.below`, `sheet.beside`, `sheet.moveHere` and `sheet.resize` were added for the dock's buttons, which otherwise say *notebook*.
- **Time.** Showing a 295-block sheet is one task of 78–97 ms on the development machine, close to the 100 ms budget. Paint times weren't reliable in the preview browser.

**WP5 verification, 2026-12-28.** Opening, closing and moving the dock glides the page once over `--dur-3`, for the notebook and the study sheet alike. Full suite 4,052 passed, 2 skipped (9 new tests; nine deliberate faults each caught); `test:phase32` 48 passed. First load is 766,313 B, 68 B under the phase's start. Checked frame by frame in Electron 43 against the WP4 build, with software drawing and a 40-page text paper ([dock-check.cjs](../design/phase30/tools/dock-check.cjs)):

| | WP4 | WP5 |
| --- | --- | --- |
| Reading line strays, Fit width and 100%, one window or split | up to 327px | 0.3px |
| Frames with the new room and the old page size | 1 in most moves | 0 |
| Draws of one page per move, and during a glide | 1, – | 1, 0 |
| Page moves sideways on a change of tab at 100% | 93px | 0 |

- **How.** The dock loads by itself, so the viewer can't tell from its own render. `DockDivider` calls `dockMoves` just before it takes or gives back room; the viewer records its pages then, and lays them out once in the same task ([layout.ts](../src/core/notebook/layout.ts)). `shellKey` still covers only the side panels and Focus mode.
- **What glides.** Opening, closing, beside and below. Dragging or stepping the divider doesn't, like any dragged edge. A dock over the page (760px and under) moves nothing. Another paper takes its place at once.
- **The line** is the one read at the last scroll, and stays put on screen through any number of moves. If a tall dock below would cover it, it returns to the pane's own reading line. *Fit page* still chooses its own place, as decided in Phase 30 (D2).
- **Closing a dock below** uncovers the desk's lower edge along with the page.

**WP6 verification, 2026-12-28.** A reply writes on the sheet as it arrives, against a mock service only; no request left the machine. [phase33Reply](../tests/phase33Reply.test.ts) (32 tests) covers every row of the round table and the states this package owns, and [phase33ReplyUi](../tests/phase33ReplyUi.test.tsx) (7) runs them in the whole app. 24 deliberate faults were each caught, two of them only after the tests were tightened. Full suite 4,093 passed, 2 skipped; `test:phase32` 48 passed. First load is 766,313 B, unchanged from WP5. The dock's chunk is 10.0 KB gzip.

Checked in Electron 43 with software drawing and a 40-page text paper ([reply-check.cjs](../design/phase30/tools/reply-check.cjs)), over 4.5 seconds in which the sheet grew to 105 blocks: no PDF page redrawn, the PDF moved 0px, frames 16.7 ms at the median and 33 ms at worst, no long task.

- **Rounds.** Text before a lookup is a dimmed draft. The next round that writes on the sheet replaces it in one step; a round that writes nothing there leaves it standing. A change of view doesn't dim. Receipts and review cards stand beside the sheet's text, not in its place.
- **A new sheet or a change.** A titled `@@sheet` starts another sheet only when an `@@add` without a place follows. The first one then joins the paper's other sheets. Changes to the open sheet stay on it.
- **The reader's work.** What they type, move or delete while text arrives stays. A reply's change to their words is held and not applied. One reply is one step to undo, and undo waits while it writes.
- **Continue** sends the open sheet and skips what is already there. *Regenerate* starts again from the sheet as the last attempt found it, or on a new sheet if the reader has worked on it since.
- **Citations.** `[s3]` binds to the excerpt this request supplied, words included. An id nobody supplied is dropped, on the sheet and in the chat. Copies, notebook pages and later requests get `[p. 6]`.
- **Where it opens.** Beside the PDF at the first words, without taking the focus. In read-only mode, over a notebook page, on a phone or with another paper in front, only the slip in the chat appears.
- **Cutoffs** are recorded for every case in the overview, because this package already sends sheet text. WP7 adds the rest of the opening rules and the setting.
- **Page numbers and the AI mark.** Citations stand in the text, so a sheet shows neither in its margin.
- **Full** (300 blocks or 200,000 characters) is said on the sheet, and the request is stopped.

**WP7 verification, 2026-12-28.** Tested against a mock service only. [phase33Opening](../tests/phase33Opening.test.tsx) (33 tests, whole app) covers every mode × setting, each case for the slip alone, and revoking, switching service and entering read-only mode mid-sheet. 30 deliberate faults were each caught, two of them only after the tests were tightened. Full suite 4,127 passed, 2 skipped; `test:phase32` 48 passed. First load is 766,354 B, 27 B under the phase's start.

Checked in Electron 43 ([opening-check.cjs](../design/phase30/tools/opening-check.cjs)): with both side panels open the PDF keeps 483px in a 1440px window, so the sheet opens; at 1430px and below only the slip appears. This check also found that the 16px gap beside the dock wasn't counted.

- **The setting** is saved as `openSheets` with the translation settings, outside the AI connection, so changing it stops nothing and cuts nothing off. It counts from the moment it is saved, also for a reply under way. Backup and sync carry it.
- **Only the slip** ([opening.ts](../src/components/sheet/opening.ts)): setting off, read-only mode, typing outside the chat box, text selected on the page, a press or drag under way, Focus mode, less than 480px for the PDF, a phone, another paper in front, a dock that shows something else, or a sheet closed during this answer. It doesn't open late once the reason has passed.
- **Another conversation** can't be in view: opening one stops the reply. Another paper is covered above.
- **The reader's own buttons** open the sheet in every mode. *Regenerate* and the question for PDF access remember that a button was pressed; before, the second forgot it was for a sheet.
- **Cutoffs.** A sheet from an earlier run is held back even when its conversation is gone. A conversation with no boundary of its own shows *Earlier text on the study sheet is excluded* and *Share the study sheet with this service* (`sheet.withheld`, `sheet.share`).
- **Try again** after a change of service asks the question anew. It did nothing before.

**WP8 verification, 2026-12-28.** Tested against a mock service only. [phase33Keep](../tests/phase33Keep.test.tsx) (18 tests, the dock) and new cases in [phase33Reply](../tests/phase33Reply.test.ts) and [phase33Opening](../tests/phase33Opening.test.tsx) (whole app). 35 deliberate faults were each caught, five of them only after the tests were tightened. Suite, `test:phase32`, types and build pass. First load is 766,354 B, unchanged since WP7.

Checked in Electron 43 ([keep-check.cjs](../design/phase30/tools/keep-check.cjs)) in three themes, beside and below, at 900px and at phone width. It found the slip at the window's edge, over the chat, instead of the PDF's; fixed.

- **Revising one block.** *Revise with AI* on a block clips it above the chat field. Only that block may be replaced or removed, and new text goes right after it; anything else in the reply is dropped. The block goes out even if it is older than a cutoff, because the reader named it. The clip says where it goes in that case. It works in read-only mode, which guards saved data.
- **Changes to the reader's words** wait under the block as a proof sheet, with the footer and the chat's slip counting them. Approved text stays the reader's, so the next reply asks again. Unanswered changes outlive later replies but not a restart.
- **Undo change** is offered while nothing has changed since the reply. A reply that only asked leaves no step.
- **Put aside** leaves a slip at the PDF's edge, clear of the scrollbar, in every pane of that paper and after a restart (`lexipdf:sheets-aside`). It turns clay while a reply is still writing. During an answer it counts as *Close*, also when the sheet was opened in that same answer.
- **Close** moves the sheet to the recent ones, with *Undo*. The dock starts with an empty sheet next time. A closed sheet is neither sent nor written on.
- **Recent study sheets** replaces the sheet's place in the dock: this paper's first. Expired sheets are now really deleted, once per run. *Discard* has an *Undo*.
- **Keep** writes the page, reads it back and only then removes the sheet. A failure at any step leaves the sheet, and a second try finds the same page. The page keeps a link to its conversation; no reply can change it.
- **Add to notebook** on a block copies it to the paper's own page under the same id, so it is never there twice. It doesn't use `addEntry`, which would allow only one block per answer.
- **A closing dock** leaves by its own edge in 0.2 s; reduced motion skips that. The annotation bar still jumps, as it does for the side panels: an older surface, left alone.
- **Removing a paper** says nothing about its sheets. They go only when its *Undo* has lapsed.
- A read that was under way when the reader closed a sheet could bring it back. Fixed.

**WP9 verification, 2026-12-28.** Reviewed in Electron 43 with software drawing, against a mock service only. Full suite 4,178 passed, 2 skipped (12 more than WP8); `test:phase32` 48 passed; 20 deliberate faults each caught, one of them only after a test was added. First load is 766,354 B, 27 B under the phase's start. The dock's chunk is 12.9 KB gzip of 14.

- **Themes, languages, sizes** ([sheet-review.cjs](../design/phase30/tools/sheet-review.cjs)). Up to 13 states of the sheet in light, sepia and dark; English and Chinese at 1440, 1024 and 390px, at 200% zoom, and with touch; reduced motion, more contrast and high contrast in English at 1440px. It looks for faint text, cut-off text, sideways scrolling, small or overlapping controls and missing names. Found and fixed: a tab without its name was 32px wide on touch. The slip's cut title now has a tooltip. The 32px buttons noted in WP8 came from a narrow window with a mouse; on touch they are 44px.
- **Keyboard** ([sheet-keys.cjs](../design/phase30/tools/sheet-keys.cjs), real key presses). Every control is reached in order with a visible ring. In ten places focus was lost because the pressed control went away: deleting a block, answering a proof, *Stop*, *Undo change*, leaving the recent list, opening from it, *Discard* and its undo, *Keep*, *Show in notebook*. The next `Ctrl+Z` would then have gone to the page. [useKeepFocus](../src/components/notebook/useKeepFocus.ts) keeps it in place, in the notebook as well.
- **Screen reader.** The accessibility tree gives the dock, tabs, blocks, tables and formulas their names and roles, and the status lines were recorded. The line where writing stopped no longer reads out its button too. **Not tried with an actual screen reader.**
- **Speed** ([sheet-speed.cjs](../design/phase30/tools/sheet-speed.cjs)), 300 blocks:

| | Before | After | Limit |
| --- | --- | --- | --- |
| Click to first paint, from the slip | 120–136 ms | 80–88 ms, once 112 | 100 |
| The page's own work per frame while text arrives after 20,000 characters, 95th percentile | 10.5 ms | 3.8–4.0 ms | 4 |
| All main-thread work in the same frames, browser painting included | 13.2 ms | 6.3–7.0 ms | – |

  A block's tools now follow its text by a moment in lists of 60 and more, and [BlockList](../src/components/notebook/BlockList.tsx) draws only rows with something new. Typing takes 32–40 ms at worst, and scrolling keeps 60 frames a second.
- **Split view.** Two papers and the dock leave the page 184px. It stops at the smallest zoom, 25%, which is a little wider than that, and `dock-check` didn't allow for it. The line being read never strays more than 0.3px (`held`); `line` measures a line the viewer doesn't promise to hold.
- **Table rows** show their bars until the last cell arrives, as in the chat. Left alone: both share one renderer, and it lasts a fraction of a second.

**Open after this phase**

- No real model has written on a sheet in the app. That needs the owner's API quota.
- An actual screen reader, a scanned paper and a real graphics card are untested.
- Waiting changes to the reader's words don't survive a restart.

## 7. Acceptance and tests

**Reading and writing**

- "Explain this in depth on a study sheet" opens a sheet, streams it and leaves the PDF on the same line.
- "Explain power and sample size in depth. Make me a study sheet" is understood as being about the open paper, asks for PDF access if it isn't given, and cites it. *Depends on B5.2: today local phrases decide this, and they miss this sentence.*
- "Make a study sheet and go to page 6" does both.
- Scrolling, selecting and highlighting in the PDF work throughout. No PDF page is redrawn while text arrives.
- *Stop* at any character leaves a readable sheet. *Continue* adds without repeating a heading.
- Asking to change one paragraph changes one paragraph. The rest keep their DOM nodes.

**Boundaries**

- A reply containing `@@go_to 5`, `@@keep`, `@@set_zoom 200`, `@@allow` or JSON shaped like a tool call changes nothing but the sheet's own text.
- A PDF whose text contains sheet words can't change a sheet, the notebook or the reader's view.
- After *Keep*, a reply with `@@replace` leaves the notebook page byte-identical.
- In read-only mode no sheet opens itself, whatever the setting or the reply says.
- With the setting off, no sheet opens itself in any mode.
- A paragraph edited by the reader never changes without their approval.
- After revoking access or switching service, no earlier sheet text is in the next request.

**Keeping and recovery**

- Switching papers mid-answer writes to the right sheet, and the other paper's dock doesn't open.
- Closing the app mid-answer reopens to what had arrived, marked unfinished.
- Backup and sync files contain no sheet. After keeping, they contain the page and its sources.
- Turning off the AI service hides the entry points; open sheets can still be read, edited and kept.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| Models ignore or misuse sheet words | They fall back to an ordinary answer, with *Continue on a study sheet* below it |
| Models open sheets for small questions | Measured in the model test; the setting turns self-opening off |
| A draft visibly changes when a lookup ends | The model is told to look things up first. The draft is dimmed, so the change is expected |
| Extracting `BlockList` disturbs the notebook | Its own package, no visual change, notebook tests untouched, and 31-C waits |
| Readers expect a temporary sheet to last | The footer says so from the start, *Recent* shows the date, and nothing expires while open |
| Two windows edit one sheet | Last block wins by `updatedAt`, as in the notebook |
| Storage is full | The sheet stays usable in memory and the footer says it isn't saved |
