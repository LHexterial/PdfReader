# Phases 32–37 · The study sheet, its plates and experiments

2026-12-28 · **Revision 2**, after the review against Phase 31 · Direction and order approved by the owner · **31-B5 accepted · Phase 32 built, awaiting the owner's review** · Release versions unassigned

A reader asks something bigger than a chat bubble. The answer opens as a loose sheet beside the paper: prose, equations, tables and drawings they can handle. They change it by asking or by typing. What's worth keeping goes into the notebook; the rest expires.

Kit: [design/phase32](../design/phase32/README.md) · [Motion](../design/phase32/motion/spec.md) · [Strings](../design/phase32/copy/strings.md) · [Research](../design/phase32/evidence/research.md)

**Priorities, set by the owner.** Quality of answers, accurate understanding of academic content, reliable choice of tools, and a seamless experience come first. Token use is measured and kept sensible. It is never a reason to give the model less than it needs.

## Order

| Step | Work | Starts when |
| --- | --- | --- |
| 1 | [31-B5](31-phase31-ai-application-tools.md), accepted at `7160f5bf` ([record](../reports/phase31/natural-language.md)) | – |
| 2 | [32 · Foundations](32-phase32-foundations.md), 6 of 6 packages complete · [WP6 evidence](../design/phase32/evidence/policy.md) | The owner accepts B5 |
| 3 | **Model test** (below) | 32 is done, and the owner approves the quota |
| 4 | [33 · Study sheet](33-phase33-study-sheet.md), 9 packages | The test passes |
| 5 | [34 · Plates](34-phase34-plates.md), 7 packages | 33 |
| 6 | 31-C, then the rest of Phase 31 | 34. Never at the same time as 33: both change notebook editing |
| 7 | [35 · Diagrams](35-phase35-diagrams.md), [36 · Study plates](36-phase36-study-plates.md) | 34. They may alternate with Phase 31 packages |
| 8 | [37 · Experiments](37-phase37-experiments.md) | A separate decision after 36 |

One package per turn, checked and reported, then the owner's go-ahead. Each phase leaves the app complete.

## The contract with Phase 31

Phase 31 owns permissions, tools and receipts. These phases add a surface and follow its rules.

### 1. Sheet instructions are document text, not commands

Phase 31 forbids turning plain-text replies into commands. That rule stands. The five sheet words (`@@sheet`, `@@add`, `@@replace`, `@@remove`, `@@end`) are a document format with one possible target:

- They change **one temporary sheet**: the one this question opened or was asked with.
- They can't call a tool, move the reader, change a setting, grant a permission, save, export, or touch the notebook, annotations or the PDF.
- A **kept** sheet is a notebook page, so they can't change it. The reviewed notebook tools can.
- They never override the reader's own words. Those changes wait for a proof sheet.
- Any other `@@word` is ordinary text.

This is enforced by structure, not by a filter. [`applySheet`](../design/phase32/reference/sheet-apply.mjs) receives the sheet's blocks and returns blocks. It imports nothing from the reader, the notebook store, settings or the tool registry, and a test checks its imports.

### 2. When a sheet opens

| Mode | A sheet the AI starts | The reader's own *Make a study sheet* or *Open* |
| --- | --- | --- |
| Read only | Never opens itself. A slip in the chat has *Open* | Opens |
| Standard | Opens itself, if the setting is on | Opens |
| Full control | Same as Standard | Opens |

**Approved by the owner.** Setting: *Open study sheets when the AI starts one*, on by default, beside the other AI chat settings.

Even with the setting on, the slip is used instead when the reader is typing in the PDF, selecting, dragging or in Focus mode, when the PDF would keep less than 480px, when another conversation is in view, or when the reader put the sheet aside during this answer. The PDF keeps its reading line, glides once and is redrawn once.

The app decides to open the dock. The model can't ask for it, and nothing in the text can turn the setting on.

### 3. Sheet text in a question that also uses tools

| What the round did | Its sheet text |
| --- | --- |
| No tools | Final |
| Looked something up, and another round follows | A draft. It is replaced by what comes next, and the dock stays as it is |
| Changed the view or made proposals, and no round follows | Final. It is kept beside the receipt or the review card |
| After B5.4: paused for confirmation, then continues | A draft until the last round |
| Was refused, failed or stopped | Kept, marked unfinished |

The third row corrects the review, which would have dropped this text. "Make a study sheet and zoom to page 6" must do both. Today the receipt replaces the whole answer, so 33 WP6 has to change that path in `chat.ts`.

### 4. One rule for citations

A source is an excerpt this request supplied to the model: document, page, region and exact quote. Models cite its id (`s1`), as Phase 31's proposal tools already require.

- An id that wasn't supplied is dropped. A page that merely exists isn't evidence.
- *Drawn by AI from p. 6* and solid lines in a concept map need a supplied source. Everything else is an illustration or an inference.
- In prose, `[s1]` is set as *p. 6*. `[p. 6]` is accepted when exactly one supplied source is on that page.
- Before storing, ids are renumbered to the block's own anchors ([`bindSources`](../design/phase32/reference/plate.mjs)). Page 5 of two papers stays two sources, which 31-D, J and M need.
- `Anchor` gains an optional `quote`. An older version drops it and keeps the page and region.

This proves what the model was shown, not that it read it correctly. Pressing a citation shows the quote on the page, so the reader can judge.

### 5. When access ends

Revoking PDF access, switching service or model, entering read-only mode and starting a new chat already stop older chat from being sent. The same moment is a cutoff for the sheet: blocks written before it stay on the device. *Share previous chat with this service* includes the sheet. *Revise with AI* on one older block names the service, and sends only after the reader presses Send.

Revoking also stops a sheet being written, as it stops an answer.

### 6. Time

| Limit | Value |
| --- | --- |
| Waiting for the first response | 3 minutes. Careful reasoning can be silent for a while |
| Silence once text has started | 60 seconds |
| One question, all its rounds together | 10 minutes of request time. Waiting for the reader's confirmation doesn't count |

A tool call in a reply that was cut off never runs. *Continue* is a new question from the reader, so it has a new budget; nothing continues by itself.

### 7. Database versions

The number is given when a package merges, not when it is planned. Version 8 is the newest today and isn't committed yet.

| Store | From | Version |
| --- | --- | --- |
| `studySheets` | 33 WP3 | Next free at merge |
| Recovery records, tasks, memory, study cards | 31-C, E, K, M | Next free at merge |

Each migration adds only its own store, runs from any earlier version, and is tested from every released version and from 8. Two unmerged migrations never exist at once.

### Edits Phase 31 needs later

Proposals for later owner review:

1. §2.3: a row for *Open the study sheet dock*, as in the table above.
2. §2.3: "Plain-text replies must never be parsed into executable commands" gains "Study sheet text is document content and can change only a temporary sheet."
3. *Swappable models*: remove local models as a target. They are out of scope.
4. The cap of 3 rounds and 8 calls: if the model test shows it limits deep questions, raise it for sheets.
5. 31-E reports, 31-H2 tables and 31-M3 concept maps should use sheets and plates.

## Giving the model what it needs

| The model gets | Before Phase 32 | Target |
| --- | --- | --- |
| Reading a page | First 24 paragraphs in order, up to 4,000 characters each | The whole page in order, each paragraph a source |
| Searching the paper | Multi-page search keeps up to 4 scored passages per page, 16 overall, plus named section matches | 12, each with its neighbours and section heading |
| The open sheet | – | All of it with ids, up to 40,000 characters. Beyond that, the asked-about section in full and an outline of the rest |
| Changing one plate | – | The plate, the section around it and its sources |
| Conversation | 24,000 characters | 48,000 |
| Figures in the conversation | – | The latest 3 in full, older ones as one line |
| Tools | Every permitted tool, about 3,100 characters | The same. Never trimmed to save space |
| Sheet and plate format | – | Complete, with one worked example per type |

- If a service says a request is too long, it is sent once more with the oldest conversation left out, and the receipt says so. Sources, tools and the question are never dropped.
- One prompt builder assembles all of this, so Phase 31's context and memory (G, K) join it instead of adding another.
- Each answer records its size locally: characters sent by part, and tokens if the service reports them. Numbers only, no text. We look at them before optimizing anything.
- `aiProvider.ts` currently turns off DeepSeek's thinking mode. The model test compares both settings, and quality decides.

## Model test

Before 33 is built. A script outside the app sends about 60 questions to each service the owner names, using the real prompt builder, the full tool list and real paper excerpts.

| Measure | Pass |
| --- | --- |
| Statements supported by the cited excerpt, checked by hand on a sample of 40 | 95% |
| Citations to a source that wasn't supplied | Under 2%, and all are dropped |
| The right choice between answer, sheet, plate and tool | 90% |
| Sheets or figures nobody wanted | Under 5% |
| Valid plates, first time / after one correction | 90% / 95% |
| Questions stopped by the 3-round or 8-call cap | Reported. Decides edit 4 above |

A service that fails still gets ordinary answers, and settings say so. **It uses the owner's quota, so it needs a separate yes and the services' names.**

## What is reused, and what is new

| Need | Reuse | New |
| --- | --- | --- |
| A place beside the PDF | The notebook dock: [layout.ts](../src/core/notebook/layout.ts), [NotebookOutlet](../src/components/notebook/NotebookOutlet.tsx), [DockControls](../src/components/notebook/DockControls.tsx) | A second tab, *Put aside*, the edge slip |
| Blocks, editing, undo, drag | [model.ts](../src/core/notebook/model.ts), [NotebookPane](../src/components/notebook/NotebookPane.tsx) | Its block list, extracted so both surfaces share it |
| Links to the page | `Anchor`, `PageCiteContext`, the pane's `jump` | An optional quote |
| Changing a kept page | [revision.ts](../src/core/assistant/revision.ts), ProofSheet, RevisionButton, reading-note proposals | – |
| Talking to the model | [aiProvider.ts](../src/core/translation/aiProvider.ts), [chat.ts](../src/core/assistant/chat.ts), [chatSession.ts](../src/store/chatSession.ts), the B5 tool loop | The prompt builder and reply stream |
| Permissions | Phase 31's modes, grants and cutoffs | – |
| Saving | `editPage`, `addEntry`, notebook backup and sync | One local store for temporary sheets |

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | A sheet and the notebook are two tabs of one dock | One place beside the PDF to learn, size and restore |
| D2 | Temporary sheets live in their own local store. Never synced, backed up or searched | Temporary has to mean it |
| D3 | Keeping a sheet moves it to a notebook page. Only the reader can keep one; there is no tool for it | One copy, and a permanent change is always theirs |
| D4 | A figure is a fenced text block inside existing block kinds | `cleanPages` drops unknown kinds. An older version shows the source text |
| D5 | Sheets are written in plain text with five sheet words | Works with every text model, streams, and survives being cut off |
| D6 | Models describe, LexiPDF draws | Checkable, in the house style, theme-aware, editable by words |
| D7 | A figure is checked as a whole. Any problem shows its source | Half a chart is a wrong chart |
| D8 | **Changed.** Invalid figures get one automatic correction per answer, inside the same time limit. After that, a button | Better answers matter more than one extra request |
| D9 | AI text the reader hasn't touched changes directly, with undo. The reader's own text gets a proof sheet | Fast where nothing can be lost, careful where it can |
| D10 | Read-only mode allows sheets, opened by hand | A temporary sheet is an answer |
| D11 | Everything loads on first use, including its text | Startup has 192 B free. Strings go in `components/sheet/labels.ts`, not in the main language files, which load at startup |

## Safety

1. Replies are data. Text is set by React, never `innerHTML`. KaTeX keeps `trust: false`.
2. Figures are JSON, copied field by field and limited in every dimension. Formulas have their own small grammar: no `eval`, no property access, no loops.
3. A malicious PDF can influence a reply. It can produce a wrong temporary sheet. It can't run code, use a tool the reader's mode doesn't allow, reach the notebook or change the PDF.
4. HTML runs only in Phase 37, only after the reader presses *Run*, only on the desktop.

Out of scope: local AI models, MCP, native image generation, general code execution.

## Budgets

| Budget | Limit |
| --- | --- |
| First load | Existing guard, 766,464 B. **No phase raises it without the owner's approval** |
| Sheet chunk | 14 KB gzip, with its text |
| Plate chunk with d3-scale and d3-shape | 26 KB |
| Diagram chunk with dagre | 22 KB |
| Main-thread work per streamed frame | 4 ms at the 95th percentile, on a 20,000-character sheet |
| Slider to picture | Same frame; at most 4 ms for 5 curves |
| PDF redraws when the dock opens or closes | 1 per visible page |
| PDF redraws while a sheet streams, or a slider moves | 0 |
| Unexpected layout shift | 0 above the reader's position |
| Tokens | Measured, no limit |

## Every phase is done when

- Its own acceptance list passes, with the full test suite, type check and build.
- Phase 31's tests pass unchanged, or the change was agreed.
- It has been seen in light, sepia and dark, in English and Chinese, at 1440, 1024 and 390px, with reduced motion, at 200% zoom and by keyboard alone.
- With no AI service set up, nothing new is visible except content already kept.
- Backup, restore and sync from the previous version still work.

## Still open for the owner

1. The model test: which services, and when.
2. Expiry: 30 days after last use, at most 20 sheets. Assumed unless you say otherwise.
3. Names: Study sheet 研习稿, Plate 图版, Experiment 实验. Assumed.
