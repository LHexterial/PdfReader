# Phase 33 · The study sheet

Revision 3 · [Overview](32-37-ai-workspace.md) · Nine packages · [Phase 32 engineering complete](../reports/phase32/closeout.md) · Ready for WP1 · Not at the same time as 31-C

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
- **Storage**: `studySheets`, index on `documentId`. **Version number assigned at merge.** Excluded from backup and sync by not being listed; a test says so.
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
