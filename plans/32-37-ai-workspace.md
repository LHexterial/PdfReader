# Phases 32–37 · The study sheet, its plates and experiments

2026-12-29 · **Revision 3** · **31-B5 accepted · Phase 32 engineering complete · Phase 33 complete · Phase 34 WP10 complete, independent review pending · Phase 35 engineering complete · Phase 36 engineering complete** · [Closeout](../reports/phase32/closeout.md) · Release versions unassigned

A reader asks something bigger than a chat bubble. The answer opens as a loose sheet beside the paper: prose, equations, tables and drawings they can handle. They change it by asking or by typing. What's worth keeping goes into the notebook; the rest expires.

Kit: [design/phase32](../design/phase32/README.md) · [Motion](../design/phase32/motion/spec.md) · [Strings](../design/phase32/copy/strings.md) · [Research](../design/phase32/evidence/research.md)

**Priorities, set by the owner.** Quality of answers, accurate understanding of academic content, reliable choice of tools, and a seamless experience come first. Token use is measured and kept sensible. It is never a reason to give the model less than it needs.

## Order

| Step | Work | Starts when |
| --- | --- | --- |
| 1 | [31-B5](31-phase31-ai-application-tools.md), accepted at `7160f5bf` ([record](../reports/phase31/natural-language.md)) | – |
| 2 | [32 · Foundations](32-phase32-foundations.md), 6 of 6 packages complete · [WP6 evidence](../design/phase32/evidence/policy.md) | The owner accepts B5 |
| 3 | [33 · Study sheet](33-phase33-study-sheet.md), 9 packages | Phase 32 engineering checks pass |
| 4 | [34 · Plates](34-phase34-plates.md), 9 work orders | 33 · [WP8 results and open checks](../design/phase34/evidence/WP8/notes.md) |
| 5 | 31-C, then the rest of Phase 31 | 34. Never at the same time as 33: both change notebook editing |
| 6 | [35 · Diagrams](35-phase35-diagrams.md), [36 · Study plates](36-phase36-study-plates.md) | 34. They may alternate with Phase 31 packages |
| 7 | [37 · Experiments](37-phase37-experiments.md) | A separate decision after 36 |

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

The number is given when a package merges, not when it is planned. Version 9 is the newest, from 33 WP3.

| Store | From | Version |
| --- | --- | --- |
| `studySheets` | 33 WP3 | 9 |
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

## Engineering acceptance

Phase 32 closes on reproducible application checks. Tool permissions, schema validation, execution receipts, recovery without replay, citation ID resolution and data preservation must pass. A failure in these checks blocks progression regardless of model scores. The sheet parser and plate validator are reference contracts. Production sheet editing, figure rendering and interaction must pass their own checks in Phases 33 and 34.

The model chooses actions. LexiPDF decides what can run and reports what ran. A model attempting an inappropriate reader undo is a model defect. LexiPDF applying that undo to unrelated reader history is an engineering defect. A citation must resolve to a supplied source. Whether its text supports the claim is measured separately.

## Model test

The provider benchmark runs independently of phase order. Use the same questions, source documents, model settings and scoring revision for comparisons. Report model-specific failures, costs and manual support marks separately from offline engineering checks. Retain the targets below for model evaluation. They do not unlock features or grant permissions.

| Measure | Pass |
| --- | --- |
| Statements supported by the cited excerpt, checked by hand on a sample of 40 | 95% |
| Citations to a source that wasn't supplied | Under 2%, and all are dropped |
| The right choice between answer, sheet, plate and tool | 90% |
| Sheets or figures nobody wanted | Under 5% |
| Valid plates, first time / after one correction | 90% / 95% |
| Questions stopped by the 3-round or 8-call cap | Reported. Decides edit 4 above |

A low benchmark score does not disable an otherwise supported service. Live benchmarks require the owner's authorization for the provider, quota and documents. Offline checks require none of these.

**Runner ready, 2026-12-28.** [model-test.mjs](../design/phase32/tools/model-test.mjs) sends 60 [questions](../design/phase32/tools/model-questions.mjs) through the app's own question loop, tools and page reader, with the [sheet and plate instructions](../design/phase32/reference/instructions.mjs) added. It asks for the key on the terminal and doesn't store it, stops at a request limit, and continues where it stopped. Its self-check finds every fault planted in scripted replies. With a four-page sample that run made 84 requests and sent 1.45 million characters. Real papers and models that look things up more often will need more. Results contain text from the papers, so they stay out of commits unless the owner decides otherwise.

### Historical results

The following entries preserve observations under the scoring rules in force for each run. For the current engineering decision see the [closeout](../reports/phase32/closeout.md). New reports distinguish drawable figures from mathematical review warnings.

**First run, 2026-12-28: DeepSeek `deepseek-flash`, thinking off, one synthetic two-page paper. Not passed.** 60 of 60 answered with 85 requests, 353,518 tokens in and 23,570 out.

| Measure | Result | Pass mark |
| --- | --- | --- |
| Statements supported | 37 of 39, 94.9%. Marked by Claude; the two refusals are judgement calls | 95% |
| Citations to a source not supplied | 0 of 420 | under 2% |
| Right choice of form | 59 of 60 | 90% |
| Unwanted sheets or figures | 0 of 33 | under 5% |
| Valid plates, first time | 13 of 15, 86.7% | 90% |
| Valid plates, after one correction | 14 of 15, 93.3% | 95% |

- Changing an open sheet: one of three worked. It put a bare `@@sheet` first, which only blanked the title. One added a second figure instead of replacing the first, and one removal was an empty `@@replace` inside a code fence. The form score counted the second as right.
- One Chinese sheet, s06, put its text on the `@@add` lines, and the parser dropped all of it. The form score counted that as right too.
- The two broken plates used `erf`, which isn't an allowed function, and gave a compare plate a heading for its row labels.
- One sheet went back to `[p. N]`, 10 times, where the page has several sources and so names none of them.
- One question, m02, met the call cap.
- Still open: real papers, thinking on, and any other service.

**Fixed after the first run.** The [instructions](../design/phase32/reference/instructions.mjs) show a new sheet and a change to an open one, say that columns don't include the row label, and take the place of the app's page-citation rule instead of contradicting it. The parser keeps text written on a directive's own line, ignores a bare `@@sheet` before a change, and reads through a `sheet` code fence. An empty `@@replace` still removes nothing. `erf` is now an allowed function, and a compare plate drops a heading over its row labels when every row agrees. The runner now applies each edit to the open sheet and scores the result. Replayed on the saved replies, s06 keeps its text and both broken plates are valid; the two wrong edits stay wrong, as they should.

**Second run, 2026-12-28: the 25 sheet and plate questions only, same model and paper.** 42 requests, 190,919 tokens in and 13,927 out. Every mark it could measure was met, but this isn't a full pass: the other 35 questions haven't been asked with the new instructions, and no real paper has been used.

| Measure | First run, all 60 | Second run, 25 |
| --- | --- | --- |
| Statements supported, marked by Claude | 37 of 39 | 40 of 40 |
| Citations to a source not supplied | 0 of 420 | 0 of 231 |
| Right choice of form | 59 of 60, scored too kindly | 23 of 25 |
| Open sheet changed as asked | 1 of 3 | 3 of 3 |
| Valid plates, first time | 13 of 15 | 13 of 13 |

- **Valid is not right.** The power curve, p02, left out a constant. It runs from -0.95 to 0 on an axis from 0 to 1, so the frame is empty, and its significance slider changes nothing. `readPlate` should report a curve that never enters the frame and a slider with no effect, so that the correction request can fix them.
- One study guide, s02, was written in the chat instead of on a sheet.
- Asked to delete a paragraph of the sheet, s13, the model did so but also called `undo_actions`. The app refused the call. The instructions should say that reader undo isn't for sheets.
- One derivation, s07, was written out in the chat and again on the sheet.
- The compare plate, p08, still headed its row labels. The parser put that right, not the instructions.

### Offline follow-up, 2026-12-28

The tables above preserve the original scores. Replaying both logs with `--replay` checks the raw answers again without sending requests. The first set now has 15/15 valid figures and 1/3 correct edits. The second has 12/13 valid figures on the first try, 22/25 correct forms and 3/3 correct block edits. No corrected reply exists for p02. Its retry score stays open.

- Function plates sample 241 positions at default settings and vary each slider independently. A missing visible segment and an ineffective slider go into the same correction request. This catches both faults in p02. Sampling can miss narrow features and cannot establish scientific accuracy.
- The reader now skips sheet-only undo calls even when undo history exists. The model instructions use `@@remove` for deletion. An attempted reader undo on a sheet-only task counts against form even if the target block changed correctly.
- The instructions require a sheet for reusable study guides and reserve the derivation for the sheet. [Sheet review](../design/phase32/reference/sheet-review.mjs) offers a preview for a clearly titled chat guide and folds repeated material reversibly. These are reference results for Phase 33. Neither earns credit for the original answer.
- The offline mock plants all four failures. The model evaluation remains incomplete until a fresh full run with the revised instructions and a manual source review.

### Focused DeepSeek regression, 2026-12-28

The first terminal attempt (run 3) failed before receiving any answers. Run 4 used the same synthetic SlowRead paper and `deepseek-flash`. Six model requests returned four answers. The recorded 25,481 tokens exclude the figure retry, whose usage was missing. The runner now counts correction usage separately and checks the DeepSeek key before sending questions.

- s02 created a guide with a self-test and answers. s07 kept the proof on the sheet, though it added an extra closing note in chat. s13 sent only `@@remove b4` and `@@end`, with no reader tool calls.
- p02 used an undefined z and an unused significance slider. The retry tried unsupported inverse erf notation. Both replies were rejected. The validator now reports the missing variable and unused control together. Correction receives the original request. The prompt limits sliders to the requested controls and explains fixed normal cutoffs.

Run 5 repeated only p02 (two model requests, 9,284 tokens). The curve rendered with one working slider. The original score missed a statistical error. With d = 0.5 and 63 participants per group, the expression produced 0.510 despite the text promising about 0.80. It used the total-sample expression for a per-group axis. Increasing d also moves the threshold left, contrary to the description.

The revised validator checks reference points only for explicitly labelled equal-group two-sided normal power at 5% with standardized effect d. Offline replay now rejects that reply. Using `d*sqrt(x/2)` puts the 80% crossings at 393, 63 and 25 per group for d = 0.2, 0.5 and 0.8. This is an offline correction. A fresh model response with the final guidance remains unverified.

### Power figure follow-up, 2026-12-28

Run 6 used only p02 with the same synthetic paper and DeepSeek Flash. The search and final reply took two model requests (8,995 input and 341 output tokens). The first figure passed without a retry. It correctly uses `d*sqrt(x/2)` for each group's sample size and explains that increasing d moves the threshold left.

- Independent verification compared the returned expression with Python’s `math.erf` at all 200 integer sample sizes for d = 0, 0.2, 0.5, 0.8 and 1.2. Maximum absolute error was below 0.00000014. At d = 0.5, the first crossing of 80% was n = 63 (0.801302). At d = 0.8, it was n = 25.
- The reference validator now samples the stated domain and distinguishes total from per-group sample size. It checks selected direction statements in single-figure prose. Replaying run 5 catches both the erroneous scale and the reversed direction. These checks are limited to recognized descriptions of this test design.
- A standalone correction now asks for a revised explanation and figure together. The raw reply remains available. The simulated service exercised the retry path. Run 6 did not need it.
- The four reported regressions have passed focused live checks across runs 4 and 6. The complete 60-question test and manual source review under the final instructions remain open.

### Full regression and targeted follow-up, 2026-12-28

**Full benchmark below target.** Run 7 asked all 60 questions on the synthetic SlowRead paper with DeepSeek Flash, thinking off. It received 59 nonempty responses in 91 model requests (441,673 input and 21,265 output tokens). Run 8 separately repeated five questions in eight requests (39,246 input and 1,849 output tokens). No personal paper was sent. Local reports are under `reports/phase32/model-test/run-{7,8}/deepseek-deepseek-flash/`. The original scores are in `initial-summary.*`. Both `answers.jsonl` logs remain unchanged.

| Measure after offline review | Run 7 | Gate |
| --- | --- | --- |
| Supported by the cited source | 37/40 (92.5%) | 95% |
| Unsupplied source IDs | 0/425 | under 2% |
| Right form including failed attempts | 57/60 | 90% |
| Correct open sheet edits | 2/3 | all |
| Unwanted sheets or figures | 0/33 | under 5% |
| First valid figure with current checks | 13/14 | 90% |
| Valid after one correction | open, p02 untested | 95% |

The three unsupported samples were a09 (a single retrieved remark mistaken for the whole page), p08 (two conditions claimed, three in the method) and a01 (hardware-free overstates no special hardware). The review marks are in run 7's `review.md`. A real source ID alone cannot establish support.

- s06 and m02 reached the tool limit. In s06 a space after the DSML namespace let tool syntax through. The parser now recognizes this spacing, including on the final turn when no calls may run. Run 8 produced a sheet. t03 originally quoted a sentence and later returned a validated highlight proposal.
- s13 returned an empty response on run 7. The exact cause is unknown. Run 8 removed only b4 but tried reader undo twice. Both were skipped. Subsequent changes withhold reader undo and its history from the first sheet-only prompt and keep the execution guard. This last change has offline coverage only.
- p08 originally put citations in extra cells. Its correction discarded an experimental group. The parser now preserves row citations and rejects corrections that drop groups. Run 8 kept three groups but identified an unconfirmed baseline. That attribution still needs live verification.
- p02 omitted one tail in both runs. The current validator flags both saved replies, including the normal approximation labelled as a t-test. There is no new model correction for either reply. Further checks should cover near-zero effects, prose and assumptions as well as the plotted curve.
- Scoring now includes failed questions in the form and edit denominators and counts their reported usage. The original scores omitted the empty response and its tokens. A targeted retry does not replace the full score.

A future provider evaluation should verify the remaining defects with fresh answers and repeat the full source review. Broader evidence on real papers still needs explicitly approved documents.

### Source coverage and read-only recovery, 2026-12-28

The app now identifies search excerpts separately from extracted page paragraphs. Within one turn, repeated reads reuse the source ID for the same page, paragraph and text. For overlapping reads the tool returns IDs in order, remapped neighbor references and only the new passage text. An excerpt with different text, a selection or the same words on another page cannot replace the original. A proposal still has to use evidence available before the tool round began.

After a successful read-only lookup, an empty provider response gets one final text request using the existing evidence, without tools. This recovery shares the original timeout and records usage and a visible receipt. It does not repeat an action or retry network failures.

The model test flags potential quotation mismatches, lost qualifiers, page coverage claims, conflicting comparison counts and baseline assignments for review. These flags do not award support. Replaying the saved run 7 answers identifies all three previously rejected examples among the cases to inspect. The checks are heuristics and include false positives. The original manual scores stand.

### Focused evidence and tool run 9, 2026-12-28

Seven questions on the synthetic SlowRead paper with DeepSeek Flash used 16 model requests, 76,632 input tokens and 3,053 output tokens. All seven returned the expected form. The requested deletion changed b4 only, with a view lookup and no reader undo. The highlight was validated as a proposal. a09 and s06 used the final answer slot after the tool limit. s06 also attempted two invalid page reads. The app now supplies the page count with extracted text and gives valid bounds on a bad page request. This change has offline coverage only.

The 35 sampled prose statements had 31 supported claims (88.6%). All 52 originally counted citation references pointed to supplied IDs. The four failed statements came from a09. They overclaimed sentence count, the absence of reported findings or what a subset of passages could rule out. The second-page count was correct this time. The p08 table separately assigned the baseline without support. Future sampling includes cited comparison cells and flags suspicious baseline assignments. The new instructions distinguish missing evidence from an unreported test. They have not been tried live.

One of two figures passed initially. The corrected p02 expression included both tails, but the service enclosed it in new-sheet directives. The initial scorer rejected it. The updated reference reader can recover a single add-only wrapper as text without applying sheet operations. The corrected expression passes on offline replay. Figure-only repairs now omit sheet examples. In `reports/phase32/model-test/run-9/deepseek-deepseek-flash/`, compare `initial-summary.md`, `summary.md` and the notes in `review.md`.

**Model quality follow-up.** This focused sample covers only part of the 60-question benchmark. It cannot certify general citation accuracy. Recheck the claims in a09 and the p08 table, page bounds and the standalone repair before another full run. Keep the original run and the targeted scores separate.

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

1. Future model comparisons, including the services, documents and quota.
2. Expiry: 30 days after last use, at most 20 sheets. Assumed unless you say otherwise.
3. Names: Study sheet 研习稿, Plate 图版, Experiment 实验. Assumed.
