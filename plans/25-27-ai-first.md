# Phase 25–27 Primary Delivery Plan · AI Q&A, Region Analysis, and Text Tools

2026-12-26 · [Jump to delivery order](#delivery) · [Research & source comparison](research-unified-chat.md) · In progress · Baseline `7548fda` · [Round 1 verification record](../reports/phase25/chat.md)

**Open the sidebar and start chatting.** Readers stay beside the PDF and use a single input box to discuss the paper, ask general questions, examine figures, and revise text. Readers do not need to classify their questions or switch between chat, edit, and assistant modes. Every action gives feedback inside the current conversation.

This plan builds on the service and storage design in the [Architecture Overview](26-27-architecture.md). It prioritizes delivering the Phase 25 chat experience (corresponding to technical work package 26-A) and pulls forward 27-A1 single-item annotation. The notebook, batch actions, subscription sign-in, and PDF body-text editing are delivered independently afterward. This plan supersedes the categorized entry points, answer-policy toggles, and separate tool sessions from earlier drafts. Integration starts with API access, aiming for an experience close to the official web chat users are familiar with, without promising to sync official web history, account memory, or the full feature set of vendor web apps.

## 1. One Sidebar, One Continuous Conversation

When a service is configured, opening the right-hand "AI" tab focuses the input box directly and restores the last draft and conversation for the current paper. On first open, it shows only a single prompt: "Ask anything." When no service is configured, it provides one connection entry point and returns to the same draft once setup finishes. On desktop, the sidebar stays in place; on narrow screens, collapsing it preserves the conversation and reading position.

```text
┌──────────────────────────────────────────────┐
│ Model ▾                    History  New chat │
│                                              │
│          Why did the author use a log scale? │
│                                              │
│ The data spans several orders of magnitude,  │
│ so a log scale keeps smaller changes visible │
│ as well.                            [p. 8]   │
│                                              │
│                 Give me an everyday example  │
│                                              │
│ Imagine comparing $1, $10, and $100…         │
│                                              │
│ ┌──────────────────────────────────────────┐ │
│ │ p. 8 · Selected figure               ×   │ │
│ │ What does this inflection point show?    │ │
│ │ +                                     ↑  │ │
│ └──────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

- **Top bar** contains only the current model, History, and New chat. After the first connection, the selection is remembered and the reader is not asked to pick a model in daily use. Model and service settings live inside the menu.
- **Middle area** holds a continuous message stream with streaming answers, copy, regenerate, stop, and follow-ups. It never forces scrolling to the bottom while the reader is reading upward. Citations appear only alongside relevant answers, and clicking one jumps without closing the chat. Tool activity collapses into brief progress lines, and edit previews appear directly inside the message.
- **Bottom composer** pins an expandable input box: Enter sends, Shift+Enter inserts a newline, and confirming candidates during IME composition (such as Chinese IME) never sends. While generating, the send button turns into Stop. Clicking "+" captures a region or attaches the current selection. The selection popover's "Ask AI" and region capture actions only place material into this same input box while keeping whatever the reader is typing. No attachment area is reserved when nothing is attached.
- **Hidden by default:** question-type selectors, source-scope dropdowns, strict-grounding switches, Agent mode toggles, or rows of preset prompts. Readers simply say "Answer using only the paper", "Explain with an example", or "Highlight that sentence in yellow", and the app handles it within the conversation.

### On-Demand Document Material Per Turn

1. **Direct questions.** Asking "What is a confounding variable?" in a new conversation is answered directly. Merely having a PDF open never automatically sends the filename, body text, images, annotations, or page number. Ordinary questions do not require picking a source first and do not add a separate model call just to classify intent.
2. **Referring to the paper.** Asking "How does this paper control for confounding variables?" invokes restricted reading tools or supplements relevant passages via local retrieval. Before document content is used for the first time, an inline notice explains which service receives it and within what scope, with an option to cancel. Subsequent turns read on demand within the authorized scope and display the actual cited page numbers. When the reader says "Only use the paper", the assistant states directly when evidence is insufficient. General knowledge and inference never pose as the source text.
3. **Continuous follow-ups.** Asking "What about in everyday life?" or "Go back to the author's method" in the same conversation retains the necessary context without re-selecting the document or re-pasting text. The app resolves reader-attached material first, then recently referenced evidence and page numbers mentioned in the question. If "here" could refer to two different locations and affects the answer, clarify briefly inside the chat.
4. **Optional attachments.** Text excerpts and cropped images are message attachments whose location and content can be previewed or removed. Only attachments explicitly brought in by the reader are sent with the message. Older images are not re-uploaded on every turn. When a follow-up genuinely needs to re-inspect an image, show a thumbnail of the image that will be re-sent. When a caption outside the box is needed, offer an inline "Add caption" action.
5. **Direct action requests.** When the reader says "Highlight that sentence in yellow and add an explanation beside it", the app generates a previewable proposal inside the same conversation. Nothing is written until the reader clicks "Apply", after which "Undo" appears. When the model does not support tools, provide copyable suggestions and manual saving rather than forcing the reader to open another conversation.
6. **Preserving boundaries.** A single conversation may contain document material sent in earlier turns; normal follow-ups do not automatically wipe history. Clicking "New chat" starts from a blank context, carrying over no prior messages, summaries, or attachments. Switching PDFs restores each document's own conversation and draft, and returning to the original paper resumes cleanly. Switching services or accounts never automatically forwards old history. Merely opening the sidebar, browsing pages, or restoring history never triggers an Ask request.

### When Chat Reads the Document

The app attaches document material only when needed. This is an internal per-turn rule; the UI never asks the reader to declare intent. The system prompt only requires citations for claims about the document. Background explanations and examples are answered naturally. When the reader explicitly says "based only on this paper", external knowledge is not mixed in.

| Message within the same conversation | Local behavior | What the reader sees |
| --- | --- | --- |
| "What is a confidence interval?" | Fresh conversation sends the question directly; zero page reads, zero query rewrites | Direct explanation with no source placeholder |
| "How large was the sample in this study?" | Explicit document reference; retrieves within permissions, prioritizing methods and sample descriptions | Grounded numbers and clickable citations, or an explicit statement if not found |
| "Why so many? Give me an example" | Keeps prior turns, reuses existing evidence first, and avoids re-fetching the same page | Distinguishes the author's stated reason from general statistical explanation |
| Attaches a crop and asks "What about this dashed line?" | Sends only the shown crop and question; offers an inline button to add the caption if needed | Explains visible details and points out uncertainties if the legend is missing |
| Turns to another page and asks "Highlight the sentence about sample size" | Retrieves the exact quote from the conversation, re-verifies it in the source PDF, and registers it in the current evidence list | Original quote, page number, and confirmation button; never writes onto the newly turned page |

**One decision model, two protocol capabilities.** Questions that explicitly refer to the paper or a page use local retrieval first. Tool-capable models can also request follow-up reads during the conversation. When there is no explicit document reference and no new material is needed, answer directly from the current chat. If document access has not been authorized yet, a model's read request pauses at a one-time inline notice beside the composer; declining still lets the chat continue. Models without tools rely on explicit page numbers, paper references, and attachments to trigger retrieval. When evidence is insufficient, offer a one-shot "Check this document" action that keeps the original question without forcing a model switch. Word similarity alone must never be used to decide to upload body text.

### Continuity and Reader Control

- Keep only Model, History, and New chat in the top bar. Place the composer outside the scrollable message area so Send and Stop remain usable even at the minimum 280px sidebar width. Document details live under the More menu so they never push the composer out of view. Initial service setup, reconnecting, and switching models preserve unsent text and attachments; sending is always triggered by the reader.
- Persist conversations and drafts keyed by document and conversation ID. Switching to Translate, Notes, or Words and returning restores the typed input, attachments, streaming progress, and scroll position. Switching tabs never re-sends requests. Scrolling up to read history reveals "Jump to latest". Switching to another PDF isolates both conversations; an in-flight request stays bound to its source document and does not follow focus changes.
- Place "Stop reading this document" in the More menu: it immediately revokes read permission, cancels related requests, and isolates older context containing document material. Local messages remain visible with a divider notice, and no prior document-derived history, attachments, summaries, or tool results are sent to the model afterward. Explicitly attaching new material authorizes only that attachment. New chat starts from blank history. Only deleting a conversation removes its local records.
- Regenerating redoes only the selected turn's answer and must never replay already-confirmed writes. Retrying preserves the original question, attachments, and failure reason; stopping keeps partial output. For pending proposals, regenerating invalidates older versions so they cannot be applied.
- Selecting a sentence in an answer allows inserting it into the composer via "Quote & follow up" as a removable short snippet. It represents chat text only and can never serve as a write anchor into the PDF source. Add this once core cropping and continuous follow-ups are stable.

## 2. Region Analysis Is a First-Release Feature

The existing `area-ai` path in `AnnotationLayer.tsx` first creates a region annotation and then runs automatic recognition via `useAreaRecognition.ts`. Keep the existing "AI recognition" and normal region annotations intact. Add a separate "Ask about region" action that reuses the `PagePlacement` gesture and `cropPdfAreaToDataUrl`, branching right where the rectangle is finalized to bypass creating an annotation and running auto-recognition. Existing region annotations and their recognition results can also be brought into Ask without re-drawing the box or automatically triggering a second request.

1. **Capture.** The first release supports one box on one page at a time. Lock the document content ID, instance, pane, page number, inherent page rotation and viewing rotation, and unrotated normalized rectangle. Support mouse, stylus, and single-finger drag. Reverse dragging works normally, out-of-bounds drags clamp to the page edge, overly small boxes prompt to re-select, and Esc, lost pointer, or a second finger for pinch-zoom cancels capture. Canceling restores the previous tool.
2. **Preview.** Render locally from the original PDF page, keeping the default 2× scale and 1,600 px longest-edge cap. Keep crop orientation aligned with the reading view and avoid double rotation. Dark-mode inversion, toolbars, and app annotation overlays must never leak into the image. Show the exact image or text that will be sent, with options to re-select or remove. Manually added captions appear as a separate text preview. Never fall back to sending the whole page if cropping fails.
3. **Input selection.** Use the configured vision model by default; otherwise try the primary model if it supports images. Support "Send text in region only", extracting text from the PDF text layer by intersecting glyphs or text runs with the rectangle while preserving line order and letting the reader verify unclear boundaries. For scanned pages with no text layer, explain that a vision model or manual paste is required. Without image input, explicitly state that curves, colors, or layout cannot be judged from text alone.
4. **Answer.** Default structure: "What is in the region → Step-by-step explanation → Key takeaway → What evidence is still missing", simplifying when follow-ups ask for it. For formulas, explain variables, units, each derivation step, and assumptions, reusing Markdown and math rendering from `StudyResult.tsx`. For charts, explain axes, legends, trends, and anomalies, distinguishing observation from causal inference. For tables, verify column headers, rows, and units first. For scanned text, transcribe first and flag illegible parts. Never infer statistical definitions from an unseen caption.
5. **Follow-ups and release.** Conversations persist only the page number, normalized rectangle, chosen orientation, and text answer. Cropped image bytes stay in memory only, carried at most once on the next turn. After a restart, re-crop from the same document and preview it; if the file is missing, ask the reader to relink it. Removing an unsent attachment stops carrying it. Sent messages follow the conversation's normal history rules. Saving as an annotation is a separate action; if the region already has an annotation, let the reader preview the appended content.

## 3. Tools Exposed to the Model

| Batch | Tools | Behavior and limits |
| --- | --- | --- |
| First-release read | `reading_context`, `read_passages`, `search_document` | May read only within the current authorized scope. When only a selection is attached, never silently expand to surrounding body text. Attach no document content when unauthorized or unneeded |
| First-release navigation | `go_to` | Target must come from this turn's evidence; auto-jump only if explicitly requested and the reader has not moved, otherwise render a jump button |
| First-release text actions | `propose_notes`, `propose_highlights` | Only after the reader explicitly asks for a change in their message; start with one item per request. Anchor the original quote, preview the highlight and comment, and create only on confirmation. Rewrites of original text can be saved as revision notes |
| First-release region actions | Region target for `propose_notes` | Accepts only a current attachment ID; coordinates come from the local rectangle. Show explanation and preview first, creating a new region annotation on confirmation. For existing annotations, offer manual save only |
| Follow-up | `list_my_annotations`, `propose_text_revision`, bookmark and notebook tools | Personal notes require separate read authorization; edits are restricted to records the reader explicitly clicked. Apply Phase 27 version checks and batch undo |

Translation, rewriting, proofreading, explanation, and summarization generate text directly without inventing artificial tools. Rewrites show side-by-side comparison with the original, Copy, and Save as annotation, leaving the PDF body text unchanged. The model never receives APIs for approval, deletion, file paths, external commands, or arbitrary network access.

The model may reference only passage IDs or region IDs actually sent in the current turn. Text highlights require a unique exact match within the passage bounds rather than taking the first whole-page match returned by `span_for_quote`. Image recognition results must never fabricate word-level coordinates and may anchor only to the original box. Preview performs zero document writes. On commit, re-verify the document and content versions, write the records and receipt in one transaction, and support undo and duplicate-submit protection. Confirming never calls the AI again.

## 4. Compatibility and Graceful Degradation

Reuse the existing translation configuration's Base URL, API Key, primary model, separate vision model, and streaming toggle. Ask can also be configured independently without changing the translation switches. The first channel is OpenAI-compatible Chat Completions; other native protocols and subscription logins plug in solely as adapters. Record observed capabilities separately per endpoint path, config revision, and model for text, images, streaming, tools, and combined image+tool turns; unknown capabilities never masquerade as supported. Connection tests use synthetic samples with no private data.

| Scenario | What the reader can still do |
| --- | --- |
| Text-only, no tools | Ask about the paper via local retrieval, ask general questions, work with selections, or verify text inside a crop. Copy and manual save work; model write actions are disabled |
| Tools supported, no images | Retrieve, navigate, and propose text annotations. After cropping a region, let the reader confirm switching to text-only or picking a vision model |
| Images supported, no tools | Explain cropped figures in detail with follow-ups, jump back to the original box, and save answers manually |
| Images and tools work separately, combined request fails | Split execution: explain the figure first within the same conversation, then generate proposals against visible text or offer manual save on request. Sending across different models requires explicit confirmation |
| Streaming incompatible | If streaming is explicitly rejected before any output arrives, retry once with plain JSON. Never auto-retry after partial output, user abort, auth failure, or quota exhaustion |
| Image over limit or unsupported format | Offer a downscaled preview, re-selection, or text-only fallback. Never switch services or silently re-send the attachment |
| Web CORS restriction, offline, or unconfigured | Explain the connection issue, preserve draft, source document, and local features, and link to settings. Desktop keeps the restricted request bridge while retaining Web/PWA support |
| Malformed, duplicate, or out-of-scope tool arguments | Do not execute or write; display an understandable reason. Never infer commands from ordinary prose replies |

The protocol layer reuses existing compatibility handling in `aiProvider.ts` and adds an independent tool-event parser covering chunk splits, interleaved calls, non-streaming results, and cancellation. App-side loop caps, transactions, and backup policies follow the Architecture Overview. DB v7 uses one unified conversation model where document ID is solely for local association and messages record attachments, evidence, and receipts on demand. Whether to read the PDF is decided turn by turn rather than locking a conversation to a question category. DB v8 adds proposal storage early. When the notebook is not yet enabled, nothing depends on notebook UI or pre-existing rows in the notebook table.

<a id="delivery"></a>

## 5. Delivery Order and Acceptance

**Start implementation at item 01; Round 1 covers only 01–03.** First let readers chat continuously beside a PDF using their own API. Once item 07 is done, reading Q&A can be trialed standalone; once item 09 is done, the first release ships with single-item annotation. Phase numbers indicate feature ownership, while the sequence below governs actual build order. Phase 25 Ask and 26-A in the [Architecture Overview](26-27-architecture.md) are the same body of work.

### Round 1 · Get Chat Working in the Sidebar First

| Order | Work package | Prereqs | Exit criteria |
| --- | --- | --- | --- |
| 01 | 26-A0 · Baseline & fixtures | None | Record baselines for existing translation, area recognition, first-load bundle size, and redraws. Finalize interfaces for messages, attachment refs, provider events, and stop handling. Prepare plain JSON, streaming, and interrupted fixtures |
| 02 | 26-A1 · Wire up one API | 01 | Reuse the existing compatible endpoint and settings; verify connectivity, plain responses, streaming deltas, timeouts, and cancellation. Validate with synthetic prompts; chat never writes to the translation cache |
| 03 | 26-A1 · Minimal chat sidebar | 02 | Connected users open directly into the input box and run continuous follow-ups, stop, retry, and new chat in one thread. Keep sessions in memory first; switching to Translate preserves the draft and reply. IME candidate selection never triggers send |

**Round demo.** With a PDF open, ask "What is a confidence interval?" and then "Give me an everyday example." Neither turn retrieves from the paper. Verify outbound requests contain no file content, filename, reading position, or selection. When unconfigured, enter Settings from the same sidebar and return with the original draft intact. If a live API is temporarily unavailable, continue UI work with recorded fixtures and mark live connectivity separately as pending verification.

### Round 2 · Understand Articles and Figures in One Conversation

| Order | Work package | Prereqs | Exit criteria |
| --- | --- | --- | --- |
| 04 | 26-A2 · Text selection, retrieval & citations | 03 | Deliver Ask-on-selection and return jumps first, then current-page, section, and full-document retrieval. Changing topics never switches conversations. Plain-text, no-tool models can still answer questions about the paper |
| 05 | 26-A · Cropped figures & follow-ups | 03, reuses 04 navigation | Type half a question, then crop a figure; preview, cancel, re-select, send image, and follow up. Nothing uploads and no annotation is created before Send. When vision is unavailable, keep the attachment and question and allow switching to verified in-box text |
| 06 | 26-A2 · Enable read-only tools | 04 | Deliver one search, read, and receipt first, then restricted navigation. Verify no-tool fallback, interleaved arguments, prompt-injection text, out-of-scope access, Stop, and call caps |
| 07 | 26-A3 · History restore & compatibility acceptance | 04–06 | DB v7 creates conversation, message, and notebook tables in one migration. Restart resumption, interrupted-stream recovery, per-document isolation, revoking read access, and backup round-trip without cloud-syncing chats. Pass Phase 25 Q&A acceptance |

**Round demo.** On a paper containing figures, ask in sequence: "How large was the sample?", "Why so many?", and "What about the dashed line in the chart?" Midway through, switch to Translate, turn pages, and return to Chat. Clicking citations returns to the original sentence or box. Starting a new chat does not inherit old attachments.

### Round 3 · Let AI Perform One Action for the Reader

| Order | Work package | Prereqs | Exit criteria |
| --- | --- | --- | --- |
| 08 | 27-A1 · Single proposal & preview | 07 | DB v8 creates the proposals table. Start with one commented highlight, then cover plain highlights and region annotations. Ambiguous quotes cannot be applied. Preview, cancel, and regenerate make zero document modifications |
| 09 | 27-A1 · Confirm, undo & export copy | 08 | One confirmation, one transaction, one history entry. Double-clicking never duplicates writes; failures leave no partial state; restarting never replays writes. Open the exported PDF copy in an external viewer to verify annotations and confirm the original file is unchanged |

**First-release acceptance.** Continuing from Round 2's conversation, enter "Highlight the sentence mentioning the sample size in yellow and add an explanation." Discard once, then confirm, undo, and redo. From casual chat to saving an annotated PDF copy, the reader never switches apps, toggles modes, or copies and pastes. This uses existing annotation capabilities; the full notebook does not block the first release.

### Post-First-Release · Notebook, Batch Actions, and Independent Verification

| Order | Work package | Prereqs | Exit criteria |
| --- | --- | --- | --- |
| 10 | 26-B · Notebook | v7 tables from 07; mainline after 09 | Deliver offline editing and source return jumps first, then answer-to-notebook, split pane, Markdown export, per-block sync, and backup. Reuse the existing table without upgrading to v7 again |
| 11 | 27-A2 · Batch actions | 09, 10 | Batch highlights, notes, bookmarks, and reading notes with item-by-item checkboxes. One undo reverses the whole batch; simulated write failures roll back completely |
| 12 | 27-B · Revise existing content | 11 | Revise only explicitly clicked notes or annotations with a diff preview. Reject overwrites if manual edits or sync conflicts occur before confirmation |

**Work that can be scheduled independently**

- After 03 is done, region capture and drafts in 05 can start immediately, integrating box return jumps once 04 lands. Protocol fixtures for 06 and DB migration tests for 07 can also be prepared in parallel. Read and write permissions remain gated separately.
- After 09 is done, 27-S1 prioritizes verifying direct ChatGPT authorization, and 27-S2 separately verifies permission isolation for the official Google client. Both can run in parallel with 10–12. With limited staffing, complete minimal validation of both channels first, then advance 10–12. A blocker on either account channel never blocks other features.
- 27-C comes last. First compare body-text editing engines, then validate fonts, search/copy, layout, and original-file preservation on English and Chinese samples. Until it passes, ship only revision suggestions and annotated copies.

### Merge and Release Checklist

- Each commit includes only its corresponding feature and regression tests. Protect existing behavior with `tests/phase7StreamingAndVision.test.ts` and `tests/phase7Ui.test.tsx`. Run `npm run typecheck`, `npm test`, and `npm run build` at the end of every round; before release, also run `npm run test:perf` and check against the [architecture budgets](26-27-architecture.md).
- Record provider capabilities separately for text, streaming, images, tools, and image+tools, noting model, platform, date, and live vs. mocked verification. Unsupported capabilities disable only their corresponding entry point while keeping the chat draft usable.
- Cover Windows, Linux, Web/PWA, 280px sidebar, narrow-screen touch, English and Chinese, and all three themes. PDF fixtures must cover two-column layouts, repeated sentences, equations, charts, scanned pages, cropped pages, all four rotations, zoom levels, high DPI, and split-pane switching.
- Leave a reproducible demo path and list of failed items for each round. Before shipping the first release, complete continuous Q&A on at least one live compatible API and separately verify working image and tool paths. Never mark a capability as verified without live-service evidence.
