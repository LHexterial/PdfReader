# Phase 31 · LexiPDF Agent and Application Tools

2026-12-27 · 31-B1–B4 integrated; 31-B5 accepted on 2026-12-28; Phase 32 closed, Phase 33 WP1 next, 31-C1 after Phase 34 · Based on current workspace · Release version unassigned

**Development progress.** The [first delivery unit and verification record](../reports/phase31/tools.md) covers A1 and A2. Eight tools are wired into the registry, with standalone page navigation using a separate permission. The [second-round verification record](../reports/phase31/rounds.md) covers mixed tool calls, execution receipts, and mock tests for A3–A5. The [third-round verification record](../reports/phase31/permissions.md) covers current-document authorization, automatic plain-text highlights, and undo/recovery for A6 and A7. Only this tool group is open for auto-commit; all remaining tools are accepted domain by domain.

**Current delivery.** The [first round of reader controls](../reports/phase31/reader-view.md) integrates 7 new tools from B1–B3, supporting compound same-pane commands, split view, switching among loaded tabs, and conflict detection. The [B4 verification record](../reports/phase31/reader-preferences.md) covers reading themes, desktop UI scaling, saving layouts, and closing and restoring tabs. The current reader has no standalone font-size option; UI scaling and PDF zoom are handled separately.

**B5 status (2026-12-28).** [Natural-language control](../reports/phase31/natural-language.md) covers B5.1–B5.5: tools are offered by permission, the model chooses, and a request pauses for review or PDF access and then continues from the actual result. **Owner decision:** transient navigation (page, zoom, layout, split, pane, tab) runs at once with Restore, even when inferred. Settings, closing tabs and all saved data still wait for confirmation. The 3-round and 8-call caps are one adjustable constant, not a structural limit. A quotation that cannot be located earns one extra round, for a correction only. **Acceptance (first round, real model):** 13 of 25 cases tried, 11 passed, 2 failed, 12 untested. Both failures, undo in plain words and highlighting in the abstract, are fixed against mock services and await the owner's retest. The undo retest then failed because the service wrote the tool call into the reply text; such calls now go through one strict, provider-independent reader, or are asked for again, and this too awaits a retest. The [December 28 regression record](../reports/phase31/natural-language.md) covers the DSML calls wrapper, page alias, redundant pane focus and query-only undo fallback. After redundant focus consumes the last round, the final response slot may complete only the explicitly requested jump, within the existing call limit. Both screenshot scenarios passed a live deepseek-flash run on December 28 with a synthetic three-page reader. A [supplementary acceptance matrix](../reports/phase31/natural-language.md) covers 12 reconstructed cases in academic explanations, permissions and dialogue continuity. The abstract produced two grounded proposals. These checks combine live responses and offline tests. The original 12 prompts were unavailable for a one-to-one comparison.

**Current step · 31-B5 Natural-language control (accepted).** Users describe their goal in their own words. LexiPDF provides the currently available tools and parameter schemas; the model interprets intent, autonomously selects tools, generates structured inputs, and decides the next step based on actual execution results. LexiPDF independently validates permissions and parameters, executes actions, and provides receipts and recovery entry points. Explicit reader commands retain a local fast path. Other requests use model-driven tool selection. The [cross-phase roadmap](32-37-ai-workspace.md) places 32–34 before 31-C.

**Scope of this cycle.** 31-A through 31-F deliver application tools and the permission foundation; 31-G through 31-M expand reading, research, and learning capabilities. **MCP development is deferred:** 31-N is not scheduled, and no MCP client, server, dependencies, configuration entry points, or adapter spikes will be introduced. Every stage can be accepted independently using in-app tools and existing model invocation interfaces. If MCP is resumed later, it will be scoped as a separate project.

**Permission model revision.** Keep the default per-batch review flow and add "Full control", which can only be enabled from deep inside Settings. Once enabled, AI may continuously invoke opened tools within the user-specified scope and automatically commit listed recoverable changes. A disclaimer modal must appear every time it is enabled. The authorization duration, tool caps, and high-risk exceptions below are proposed defaults and may be adjusted before implementation.

**First delivery target.** Typing "Jump to page 12 and zoom the current pane to 125%" in the right-hand AI chat executes the actions in order and displays the actual page number and zoom value. The user can restore the previous view. This command requires sending no PDF body text. Following up with "Highlight the study's conclusions on this page" generates reviewable proposals after read authorization, requiring user selection and Apply before writing by default. Under Full control, the same request is applied automatically after validation, showing the change count and an Undo entry point.

Deliver tools that can be invoked, tested, and disabled individually before composing close-reading and research workflows. Continue following the [unified chat plan](25-27-ai-first.md), [assistant architecture](26-27-architecture.md), and [annotation confirmation and undo conventions](27-phase27-assistant-actions.md). Phase 27's D1 continues to apply in Standard mode. Only for recoverable operations explicitly listed in this plan may pre-authorization replace per-batch confirmation under Full control. This plan expands in-app operational scope without altering delivery criteria for subscription access or the PDF body-text editing experiment.

## LexiPDF Agent Positioning and Architecture

LexiPDF Agent is an in-app agent built for PDF reading, literature research, and knowledge management. Users state their goals in the existing AI chat box and can add constraints, cancel actions, or inspect results at any time. The model chooses the next step while LexiPDF retains control over data access and actual execution. Below is the target architecture; the first delivery unit is the single-conversation tool loop in 31-B5.

### Agent Runtime

```text
User ↔ AI Chat Panel (goals, clarification, review, stop, receipts)
            ↕
       LexiPDF Runtime (task state, context, permissions, budgets)
            ├─ Model Adapter ↔ LLM (answer, ask, choose tools & fill arguments)
            └─ Tool Registry & Local Executor ↔ Reader, Annotations, Notes, Library
```

The runtime is implemented through coordination between the existing chat session, model interface, tool registry, and executor. Each turn supplies the model only with authorized context, available tool definitions, and necessary results. The model may reply directly or request tool calls. The runtime verifies requests, pauses for user confirmation as needed, and returns actual results to the model after execution so it can continue, adjust, or finish. The panel reads local execution state directly, so even if the model's final reply fails, users can still inspect completed actions. See Section 2.1 for the exact invocation sequence.

### Seven Design Principles and Delivery Ownership

| Principle | Development and acceptance requirements | Responsible phases |
| --- | --- | --- |
| Swappable models | Unify message, tool-call, and receipt formats via adapters. Target DeepSeek, other OpenAI-compatible services, and local models with compatible interfaces. Expose tools strictly by observed capability; fall back to text Q&A when unsupported and never auto-forward to another service | B5, F |
| Extensible tools | New capabilities declare purpose, parameters, permissions, execution, and receipts via the registry. Adding tools requires no dedicated chat commands and never adds them to the auto-commit allowlist by default | A, B5, and each subsequent domain |
| Separation of decision and execution | The model proposes steps and structured parameters; the app validates and invokes restricted actions. The model cannot directly access underlying storage or desktop APIs, and action success is governed solely by local receipts | A, B5, E |
| Independent permissions | Autonomous tool selection works in Standard mode. Switching models never elevates permissions. Full control still requires enabling through Advanced permissions and the disclaimer modal, with scope and expiration enforced by the app | A, F |
| Managed context | Separate runtime-held state (documents, pages, panes, selections, task state) from data permitted to be sent to the model. User-controlled long-term memory is enabled independently, and history cannot grant permissions | B5, G, K |
| Observable execution | Show active actions, targets, progress, items awaiting confirmation, and failure reasons. Multi-step tasks list completed and skipped items and provide a detailed change log | B5, E, L |
| Interruptible and recoverable actions | Stopping schedules no further steps. Committed changes provide undo where supported; unfinished tasks resume only after re-authorization and version checks. Restarting never restores execution permissions | B5, E, L |

### Cross-Phase Acceptance Example

The user says: "Help me find the research methods and main conclusions of this paper, highlight the source text, and put together a reading note." Verify the following flow on the three-page sample in 31-E:

1. The runtime displays the target document, page range, and read scope. After user authorization, the model autonomously chooses between search and page-by-page reading and may adjust its reading order based on search results.
2. The model proposes highlights with citations. LexiPDF validates the quotes and locations and presents per-item reviewable proposals in Standard mode. If the user unchecks an item, the receipt lists only the items actually applied.
3. The model drafts notes from the read material with source citations. If a page fails to read, missing sections are explicitly flagged. If saving the note fails, completed highlights remain intact, and retrying the note does not duplicate annotations.
4. The chat panel summarizes the read scope, highlight count, note save status, and available undo entry points. Acceptance is judged by outcomes, permissions, and side effects; the model may choose different valid tool sequences.

## 1. Baseline and Gaps

| Existing implementation | Gaps to address in this phase |
| --- | --- |
| [Document tools](../src/core/assistant/document.ts) provide `search_document`, `read_page`, `go_to` | Search returns limited snippets. Navigation and reading currently share an entry point; splitting permissions allows page jumps without authorizing search. Standard mode keeps the check that the target page matches the user's request; Full control allows autonomous navigation only within the task's authorized page range |
| [Annotation tools](../src/core/assistant/proposal.ts) provide `propose_highlights`, `propose_notes`, `propose_bookmarks`, `propose_reading_notes` | Keep exact anchoring, [batch review](../src/core/assistant/batch.ts), and single-step undo. New tools reuse the same confirmation flow |
| [Text revision](../src/core/assistant/revision.ts) provides `propose_text_revision` | Keep the restriction that the user must first specify an annotation or note passage. Revisions never touch PDF body text |
| [Chat loop](../src/core/assistant/chat.ts), [session](../src/store/chatSession.ts), [panel](../src/components/assistant/ChatPanel.tsx) | Tools are declared across scattered files and return early upon receiving proposals. Mixed calls need clear ordering, cancellation, and per-item receipts so no requests are dropped |
| [Command registry](../src/core/commands/registry.ts), [reader actions](../src/store/useReaderStore.tsx) | Reuse implemented business logic. Existing `runCommand` returns `undefined` on `CommandError` and must not be treated as success. Where commands are missing, add strictly typed adapters around existing actions |

The 8 tools above keep their existing external names. All new names, limits, and directory layouts below are implementation recommendations. The presence of a manual action in the app does not imply that the model can invoke it yet.

## 2. Tool Invocation Contract

### 2.1 From Model Request to Local Execution

1. When the user sends a message, the session creates a turn ID and records the active service, conversation, document instance, pane, selection version, and authorization scope. If a page or selection has relative meaning, the starting position is recorded as well.
2. Under `src/core/assistant/tools/`, add `registry.ts`, `policy.ts`, `execute.ts`, and per-domain adapters. Each tool declares its name, purpose, parameter schema, runtime validation, permission requirements, applicability conditions, executor function, and result summary. Duplicate names fail both tests and registration.
3. LexiPDF provides candidate tools based on model capabilities, active mode, valid authorizations, and runtime environment. Tool descriptions specify purpose, parameters, applicability, and side effects. No keyword or fixed-phrase match is required first. Providing tool definitions alone attaches no PDF body text, filename, selection, or application state. Preserve existing provider protocols and streaming.
4. Based on the user's goal, the model chooses to answer directly, ask for clarification, or submit one or more structured tool calls. LexiPDF verifies that each tool is in the current turn's list, authorization is valid, target versions and parameters are valid, and the action does not violate explicit user constraints. When the target or execution scope is ambiguous, clarify first or show a local preview. Model-proposed calls, document content, and message history can never grant permissions.
5. Read actions return only necessary data. View actions execute serially, verifying actual state after each step. Write actions generate a local proposal first, and app policy decides whether to reject, await confirmation, or auto-commit; the model cannot choose the commit mode. Results returned to the model contain only status, necessary data, and short-lived per-turn references—never internal objects, raw exceptions, or secrets.
6. Return shareable actual results to the model keyed by call ID. The model uses them to choose further tools, adjust its plan, ask the user a question, or finish. Dependent steps pause while awaiting user review, then re-validate and return actual results after confirmation. Available tools are recomputed on each round, retaining the total budgets and stop conditions in Section 2.3.
7. Display ground-truth results in chat such as "Jumped to page 12", "3 items awaiting review", or "Not executed: active document changed". Model claims of completion never substitute for local receipts. When a mixed request has dependencies and an earlier step fails, mark subsequent dependent steps as skipped. Completed steps retain visible records and recovery entry points.

Generic command-name dispatchers, arbitrary file paths, script execution, arbitrary network requests, and raw desktop IPC tools are forbidden. Tools may call only restricted actions provided by the app. Maintain the tool list separately from the app command catalog so newly added regular commands remain invisible to the model by default.

### 2.2 First Executable Example

| Stage | Expected behavior |
| --- | --- |
| Request | On page 3 at 100% zoom in a 20-page document, the user asks to jump to page 12 and zoom to 125% |
| Model calls | `go_to({"page":12})`, followed by `set_zoom({"percent":125})` |
| Local validation | Target matches the instruction, page exists, zoom is within reader bounds, and the active pane has not been switched by the user. Validate the full parameter set before executing |
| Receipt | Each action returns its actual value and merges into a single action card. Restoring returns to page 3 and the original zoom mode, including prior fit-width mode |
| Counterexamples | The model requests page 18, the PDF embeds jump instructions, the user switches documents mid-flight, or a duplicate call arrives. None may operate on the wrong page or another document |

### 2.3 Permission Modes and Operational Boundaries

The master AI toggle remains unchanged; when off, no tools are provided. Enabling AI defaults to Standard mode, and neither upgrades nor importing older settings may auto-elevate permissions. The modes below are application permission modes, independent of model selection, service connection, and document read authorization.

| Operation | Read only | Standard (default) | Full control (highest) |
| --- | --- | --- | --- |
| Read user-authorized documents, annotations, notes, or library catalog | Read as authorized | Read as authorized | Search and cross-reference continuously within the selected scope without per-page prompts |
| Page jump, zoom, split view, tab switching | Suggest only | Execute on explicit instruction | Execute proactively as steps needed to complete the goal |
| Highlights, annotations, bookmarks, notes, vocabulary, collection edits | No write tools provided | Apply after review | Automatically create, update, and organize; undoable per batch |
| Remove existing annotations, notes, bookmarks, or vocabulary | Forbidden | Separate confirmation per batch | Recoverable soft-delete only, with task-scoped recovery records |
| Reading preferences, layouts, and saved tabs | Query authorized view state only | Apply after preview | Automatically adjust, close, and restore; skip unsaved content |
| Multi-step close reading and report generation | Return text answers only | Review before each batch of edits | Execute continuously after one-time task-scope setup, recording progress per batch |
| Export PDF copies, notes, or reports | Not invoked | User chooses save destination | May automatically prepare a local ready-to-download copy; writing to an external location still requires user selection |
| Modify permissions, read account secrets, overwrite/delete files on disk, share externally | Forbidden | Forbidden | Forbidden |

How each tool executes is governed jointly by the operational tiers below and the table above.

| Tier | Scope | Execution rules |
| --- | --- | --- |
| A · Read & navigate | Queries and transient view operations | Read permissions are granted separately for body text, images, notes, and library metadata. Attaching a text selection alone must never expand to the full document |
| B · Recoverable changes | Edits, soft-deletes, preferences, and organization actions with recovery records | Standard mode lists diffs and lets users uncheck individual items. Full control auto-commits only checked categories. Both paths re-check target versions, commit as a batch, and provide undo |
| C · External or unrecoverable actions | Exporting to disk, permanent deletion, permission and account changes | Exports go through native or browser save dialogs. All other actions are never registered as model tools. Auto-commit is forbidden wherever recovery capability is absent |

- Authorizations are held by the application and scoped by session, service, and resource. Switching services, starting a new chat, closing a document, or revoking permissions terminates related requests and invalidates late results. Only documents explicitly selected up front may be switched within the same task; out-of-scope documents never inherit body-text permissions.
- Deduplicate by session, turn, and call ID. Reject calls reusing the same ID with different arguments. Writes additionally use proposal IDs to prevent double-clicks and replays. Cancellation halts subsequent steps; already-committed changes are handled via undo.
- Retain the per-send cap of at most 3 tool rounds, 8 tool calls, and a final answer. Track actual request counts so tool retries and transport retries do not stack. Provide clear feedback for limit reached, timeouts, lack of tool support, and missing extractable text.
- Distinguish completed, awaiting confirmation, rejected, invalid arguments, stale target, unsupported, canceled, partially completed, and failed outcomes. Retry only when confirmed side-effect-free. Plain-text replies must never be parsed into executable commands.
- By default, record only action type, timestamp, status, and counts locally. Logs must never store body text, user questions, raw model parameters, file paths, or service credentials. Manage undo records separately from diagnostic logs.

### 2.4 Highest-Permission Entry Point and Disclaimer

**Unique entry path.** Settings → Translation settings → AI chat and translation → Advanced permissions (collapsed by default) → Full control. Integrate into [SettingsDialog](../src/components/layout/SettingsDialog.tsx) and [TranslationSettingsModal](../src/components/translation/TranslationSettingsModal.tsx). Regular UI surfaces offer only Read only and Standard. Chat, the welcome screen, shortcuts, the command palette, deep links, settings imports, and model tools must never directly enable Full control or bypass the modal. The collapsed entry point must remain keyboard- and screen-reader-accessible.

1. The user expands Advanced permissions, chooses the current chat, open documents, or an explicitly listed set of documents, and checks the readable data types and auto-executable tool groups. Default is the current document only; soft-delete, cross-document writes, and preference changes require separate checkboxes. Unsaved service settings must be saved first so the service displayed in the modal always matches the active service.
2. Clicking "Enable full control" only opens a blocking modal. Generated by the app, the modal displays the active service domain, model, document(s) and page range, data types, auto-action list, expiration duration, max request count, and max change count. Copy must be bilingual (English and Chinese) and never accept text passed in by the model.
3. Initial focus lands on "Cancel", and the risk acknowledgment checkbox is unchecked by default. Full control takes effect only after checking the box and clicking "Confirm full control". Pressing Esc, clicking Cancel, closing the modal, or failing authorization validation keeps the previous permission mode. Accidental Enter activation, pre-checked boxes, and "Don't show again" are forbidden.
4. Highest permission takes effect immediately, independent of regular Settings Save buttons. While active, both the AI panel and running tasks persistently display "Full control active", the authorized scope, and "Stop and downgrade". These locations only allow viewing and downgrading. Revoking permissions never depends on a model response.
5. Valid for the current session only by default, with a proposed cap of 30 minutes. Expiration, refresh, exit, switching service or model, turning AI off, or invalidation of the authorized scope automatically restores the prior lower mode. Expanding scope, adding tool groups, or renewing requires re-displaying and confirming the disclaimer inside Settings. Narrowing scope takes effect immediately.

**Disclaimer modal copy draft**

> **Read the disclaimer before enabling full control**
>
> AI may misinterpret instructions, miss content, or modify the wrong items. Once enabled, AI can continuously execute tasks within the authorized scope below without asking item by item. It may make bulk changes to annotations, notes, library collections, or reading settings, strictly limited to the categories checked for this session.
>
> Selected content may be sent to the model provider shown below and incur API charges. Please make sure you have the right to share this material. You can stop tasks at any time and undo recorded local changes. Data already sent and charges already incurred cannot be undone.
>
> □ I have read and understood the risks above and agree to this authorization scope and duration.
>
> **Cancel** · **Confirm full control**

### 2.5 Automatic Execution, Stopping, and Recovery

- Store in application memory the authorization ID, permission version, session, service, model, document instance set, data types, tool groups, expiration timestamp, remaining budget, and disclaimer version. Authorizations never enter chat history, backups, sync, persisted settings, or model context, and are never inherited across tabs, windows, or devices.
- Effective policy is the intersection of active mode, user authorization, task goal, registry allowlist, and live capabilities. Even highest permission applies only to user-initiated tasks. Newly added tools are non-auto-executable by default. Tool schemas must forbid fields for self-authorization, skipping confirmation, or widening scope.
- Re-verify permission version before sending data, after async operations return, and before committing write transactions. Stopping invalidates the authorization first, then cancels network requests, clears pending queues, and aborts uncommitted transactions. Already-committed work is listed separately and never loses its recovery entry point upon revocation.
- Proposed initial per-task caps: 20 actual model requests and 100 local changes, adjustable downward by the user. Single-round and single-batch limits still apply, and retries count toward the budget. Hitting any cap pauses execution without auto-refilling. Caps, anchor ambiguity, conflicts, or unsaved content must surface their reason rather than silently skipping and reporting full completion.
- Before any automatic modification, store the previous values, object versions, task ID, and inverse operations in a local recovery record committed alongside the change. Provide task-level "View details", "Undo this batch", and "Undo this task". Committed changes remain recoverable after restart, while execution permissions are not restored. Undo checks versions in reverse order, preserving newer user edits on conflict and listing them. Records are stored locally only; clearing them warns what recovery capability will be lost, and sensitive content must never enter diagnostic logs.
- Tools lacking atomic recovery stay under manual confirmation or remain disabled. Refuse forced citation matching, silent discarding of unsaved work, or treating plain-text replies from non-tool models as executable commands.

## 3. Phased Implementation

| Phase | Prereqs | Independently acceptable outcome |
| --- | --- | --- |
| 31-A | Existing 8 tools | Unified registry, three-tier permissions, settings modal, mock execution, and instant revocation |
| 31-B1–B4 | A | Navigation, zoom, layout, windows, and tabs for the current reader |
| 31-B5 · P0 | A, B1–B4 | Model autonomously picks tools and parameters; app validates and executes, continuing or stopping on receipts |
| 31-C | B5; reuses B's action cards | Querying and controlled editing of annotations, bookmarks, notes, and vocabulary |
| 31-D | B, C | Library search, collection organization, and authorized multi-document comparison |
| 31-E | B–D | Pausable multi-step close reading, cross-paper comparison, and report preview |
| 31-F | A–E | Unified permissions center, history records, compatibility, and base release acceptance |
| 31-G · P0 | A, B | Understands active viewport, selection, and previous reading location; resolves "here" and "just now" |
| 31-H · P0 | G | Bounded region capture, chart and formula extraction, and scanned-page OCR |
| 31-I · P1 | B, D | Page rearrangement, proofreading, version comparison, and copy generation |
| 31-J · P1 | D, E | Literature citations, evidence verification, research comparison, and literature synthesis |
| 31-K · P1 | A, F | User-viewable, editable, and toggleable long-term memory |
| 31-L · P1 | E, F | Reusable workflow templates, task center, budgets, and interruption recovery |
| 31-M · P2 | C, J | Study cards, quizzes, review scheduling, glossaries, and concept maps |

**Implementation order.** Build A's unified executor and authorization first, then deliver B1–B4 navigation and view controls. Prioritize completing B5 and passing natural-language acceptance before starting C1. G can begin after B5, and H starts by validating a single visible figure region. C–F complete writes, cross-document workflows, and recovery mechanisms. F is the shared release gate before extension capabilities enter a production release. I, J, K, and L ship in batches once their prerequisites are met, and M reuses existing evidence and learning records. Priority tags order extensions relative to one another without skipping dependencies.

### 31-A · Build the Tool Execution Layer First

| Work item | Deliverables | Exit criteria |
| --- | --- | --- |
| A1 Baseline | Capture synthetic requests, results, and rejection cases for the 8 existing tools; add tool-manifest tests | Legacy paths run deterministically offline, documenting each tool's input limits, permissions, and outputs |
| A2 Registry & policy | Implement tool definitions, strict validation, authorization snapshots, and single-call execution interface | Migrate the 3 read/navigation tools first. Forged names, unauthorized calls, stale targets, and prompt injection in documents trigger zero actions |
| A3 Session integration | Migrate the 4 additive proposal tools and 1 revision tool. Support JSON, streaming chunks, parallel calls, and cancellation | All 8 tools registered once each. Preserve existing chat, batch preview, and edit conflict handling. Mixed calls all receive receipts or explicit rejections |
| A4 Visible feedback | Show available turn actions, required permissions, execution status, and Stop/Retry controls in the AI panel | Distinguish unconfigured service, provider lacking tool support, text-only reply, and unlocatable quote. Bilingual, narrow-screen, and keyboard accessible |
| A5 Mock service | Scripted fixtures producing normal, out-of-order, duplicate, timeout, rejected-tool, and error responses | Reads no user account or local API keys. Tests assert outbound fields sent to the model, actual app actions, and persisted state changes |
| A6 Permission UI | Implement Section 2.4's modal and in-memory authorization state in Advanced permissions, wired to Stop and downgrade | Automated tests cover every enablement, cancel, revocation, session isolation, and expiration. Validate on mock tools first; write tools lacking recovery never auto-run |
| A7 Commit & recovery | Build shared validation, transaction, budget, and recovery-record service used by both preview and auto-commit | Exercise both paths with existing highlights. Identical requests await review in Standard mode, auto-apply with batch undo in Full control, and write zero items on late replies after revocation |

**First merge scope.** A1 and A2 plus one end-to-end `go_to` test. Verify "Jump to page 3" exposes navigation only, requires no body text, rejects invalid pages, and cancels with zero side effects. Migrate remaining paths once green. During migration, each tool has exactly one execution entry point; old and new executors must never commit concurrently.

### 31-B · Reader Controls

- B1: Add `get_view_state`, `set_zoom`, and `set_view_mode`. State returns only necessary page number, total pages, zoom, and layout, reusing existing reader modes, shortcut boundaries, and navigation history.
- B2: Add `list_tabs`, `switch_tab`, `split_view`, and `focus_pane`. List tabs when authorized and disambiguate same-named files via short-lived references. Reuse `switchTab`, `splitWindow`, `focusWindow`, and [windowTree](../src/store/windowTree.ts). Halt remaining steps for an old document upon context switch.
- B3: Snapshot pre-action state for view changes and offer restore. Flag conflicts when the user has manually changed the layout.
- B4: Add `set_reading_preferences`, `save_layout`, `close_saved_tab`, and `restore_tab`. Allow only an explicit allowlist of theme, font-size, and reading-layout keys. Verify recoverability and unsaved drafts before closing; preference tools must never modify AI, account, or permission settings.
- **Acceptance.** Pass the Section 2.2 scenario. In split view, affect only the targeted pane. When narrow screens do not support a layout, offer an actionable alternative. Zero document text appears in request logs.

### 31-B5 · Natural-Language-Driven Tool Invocation (Next Phase)

**Goal.** One AI input box both answers questions and performs in-app tasks. Tool examples stay as optional hints. Natural-language control works in Standard mode; Full control only changes confirmation behavior for authorized actions. B5 wires up existing tools first; subsequent phases C–M unlock their capabilities in turn.

| Work item | Scope | Exit criteria |
| --- | --- | --- |
| B5.1 Expose tools | Build candidate tool lists by permission in [tool registry](../src/core/assistant/tools/registry.ts) and [policy layer](../src/core/assistant/tools/policy.ts). Clearly distinguish PDF zoom, desktop UI scaling, and theme settings | Under the same environment, unseen phrasings receive applicable tools. Read-only omits write tools; web omits desktop-only parameters. When read authorization is missing, allow explaining the need and surfacing the app's authorization entry point |
| B5.2 Model tool selection | Update [ChatPanel](../src/components/assistant/ChatPanel.tsx) and [chat request flow](../src/core/assistant/chat.ts). Enable provider auto tool choice so the model supplies tool names and JSON arguments. Remove gating tool exposure on matches to `viewPlan`, `matchesViewPlan`, `wantsMark`, etc. | Local rules may still extract explicit page numbers, zoom percentages, and prohibitions for cross-checking, while unmatched requests still let the model propose actions. Plain prose and code blocks never trigger execution, and text-only replies never fabricate success |
| B5.3 Local validation & confirmation | Validate assembled chunks, parameter schemas, value bounds, resource references, target versions, permissions, and user constraints centrally. Standard mode auto-executes transient view actions, inferred ones included; every other change previews its concrete effect first. B4 keeps its confirmation cards and save dialogs | Ask when targets are ambiguous; reject explicit conflicts immediately. Confirmations bind strictly to the active proposal, arguments, and target, re-validating after edits. Model tool selection can never enable Full control or bypass the disclaimer |
| B5.4 Continue from results | Track task state, call IDs, dependencies, remaining budget, and execution status in [chatSession](../src/store/chatSession.ts). Independent queries may run in parallel; mutations run serially. Same-pane compound actions validate as a group first. Dependent steps wait for actual receipts before choosing the next action | Keep the per-send cap of 3 rounds, 8 calls, and a final answer; resuming after confirmation does not reset the budget. Stop on cancellation, revocation, stale target, or budget exhaustion, and never work around a rejection with another tool. Switching documents invalidates old targets; cross-document flows are accepted separately under D's authorization |
| B5.5 Action feedback | Display active actions, pending confirmations, completion counts, failure reasons, Stop, and Restore/Undo in chat. Ground truth comes from local state; the model summarizes using shareable receipts | Providers without tool support remain usable for chat. Distinguish text-only reply, missing permission, and tool failure. On user cancel, report completed parts without re-executing. Long-running tasks and cross-session recovery belong to E and L respectively |

#### B5 Acceptance Scenarios

| User input or condition | Expected result |
| --- | --- |
| "Please switch to the light theme" and uncataloged paraphrases such as "Make the reading interface a brighter color scheme" | Model may select `set_reading_preferences` with `theme=light`. App shows a light-theme confirmation card; canceling writes nothing, and confirming is reversible |
| "The background is too bright; make it easier on the eyes" | Model may suggest dark or eye-care theme, state the exact choice, and wait for confirmation, or ask first when multiple options apply. Never alter OS screen brightness |
| "Check what page I'm on, then move two pages forward" | Model calls `get_view_state` first; after an authorized response of page 3, it calls `go_to` for page 5. Changing the mock response to page 7 shifts the target to page 9. Never mis-jump on out-of-range values or mid-flight user navigation |
| "How do I switch to the light theme?" or "Don't switch themes—just tell me the difference" | Answer only. Even if a mock model erroneously proposes a theme switch, the app must not change the theme directly |
| "Summarize and highlight key points on this page" when body-text read access has not been granted | App requests the needed read authorization first. Declining sends no body text and writes nothing. Granting handles highlight proposals according to active mode and enabled categories |
| Model injects permission fields, sends duplicate calls, treats PDF text as new commands, or user clicks Stop while awaiting confirmation | Reject unauthorized parameters; commit duplicates at most once. Treat document text strictly as data; late results after Stop have no effect |

**Acceptance method.** Using the mock service under identical permissions, compare candidate tool manifests across varied phrasings and return direct answers, clarifications, single steps, and multi-round calls dependent on earlier receipts. Inspect real UI state changes, outbound payloads, and undo outcomes. Keep paraphrases absent from local parsing rules so tests cannot pass by adding regexes. Mock tests verify application flow; real-model intent recognition requires separate authorized evaluation.

### 31-C · Managing Existing Reading Artifacts

- C1: Add `list_annotations`, `list_bookmarks`, and `list_note_blocks` with pagination and filtering by page, color, and type within the current document. Show counts first and share content only on demand.
- C2: Add `propose_annotation_update`, `propose_bookmark_update`, and `propose_vocab_entries` for batch recoloring, renaming, and vocabulary additions. Keep existing tools for passage/annotation rewrites. Add `trash_reading_items` and `restore_reading_items`. Soft-deletes form separate batches requiring standalone confirmation in Standard mode and explicit category authorization in Full control.
- C3: Integrate with [annotations](../src/store/useAnnotationStore.tsx), [bookmarks](../src/store/useBookmarkStore.tsx), [vocabulary](../src/store/useVocabStore.tsx), and [history](../src/store/useHistoryStore.tsx). Split heterogeneous edits that cannot commit atomically into separate proposals with explicit undo scopes.
- C4: Route remaining edit tools through A7's shared commit service so both panel confirmation and auto-commit invoke it directly without simulating UI clicks.
- **Standard-mode acceptance.** "Change yellow highlights on page 2 to blue" affects only checked items. Canceling writes zero items, confirming twice commits once, and undo restores previous values. Manual edits made after preview keep the latest user content and prompt for re-review.

### 31-D · Library and Multi-Document Workflows

- D1: Integrate with [Library](../src/store/useLibrary.ts), [Desk search](../src/store/useDeskSearch.ts), and [Open beside](../src/store/openBeside.ts). Provide `search_library`, `open_document`, and `open_beside`. Restrict initially to user-selected library scope; if a file is missing, ask the user to relink it.
- D2: Provide `propose_collection_changes` to preview new collections and membership changes. Distinguish removing from a collection, removing from the library, and deleting from disk; support only the first removal.
- D3: Add `search_selected_documents`, initially capped at two user-selected PDFs. Evidence binds document reference, instance, page, and snippet so clicking a citation locates the right pane. Comparison tasks are read-only; annotation writes stay single-document.
- D4: Add `create_collection`, `rename_collection`, and `move_collection_members`. Full control may batch-organize selected papers toward the user's goal, recording cross-document changes per document and forbidding moving original files on disk.
- **Acceptance.** Disambiguate identically named papers first. When only Document A is authorized, never send Document B's body text. Revoking Document B aborts analyses involving B. When both documents have a page 5, citations navigate to each document independently.

### 31-E · Multi-Step Close Reading and Research

- E1: Implement a bounded step queue (suggested path: `src/core/assistant/tasks/`). Before starting, display target document(s), page range, steps, max request count, and expected outbound scope. Start with 3 pages before scaling to sections and full papers. Show processed pages, textless pages, skipped pages, and failure reasons step by step.
- E2: Track statuses: pending confirmation, running, awaiting review, paused, failed, canceled, and completed. Each step uses A's executor. Pausing sends no new requests; resuming re-authorizes and verifies document versions, retrying only unfinished steps. After a refresh, show interrupted status and never auto-resume.
- E3: First Standard-mode flow: "Read page by page → extract key points → review highlights and annotations in batches → compile reading notes → user exports." Second flow: "Open two papers side by side → verify citations → generate comparison report." Exports reuse existing buttons and save flows, clearly indicating the user picks the destination.
- E4: Provide `prepare_annotated_copy`, `prepare_report`, and `get_task_progress`. Full control may run close reading, annotation, note compilation, and export preparation continuously, while the user can stop at any time from the task card. The model may never raise its budget, resume a stopped task, or confirm an external save.
- **Acceptance.** On a 3-page sample failing on page 2, resuming never duplicates page 1's annotations. Zero new requests fire after Stop. Incomplete runs state actual covered pages in the report. Closing the document, missing glyphs, scanned pages, and budget exhaustion all exit cleanly.

### 31-F · Permissions Center and Base Release

- Consolidate permissions from earlier stages inside Settings so users can inspect, disable, or revoke active authorizations by tool category and clear local records. Clearly show "Which documents may be read in this session" and "Which actions still require confirmation". Turning AI off cancels pending actions without affecting manual reading.
- Track per service and model: "Unverified", "Tool calls observed", "Text-only in this turn", and "Explicitly unsupported". A single plain-text reply never proves lack of tool support. Network probes run only when explicitly triggered by the user—never on startup and never silently consuming quota.
- **Acceptance.** Verify across Web, desktop, narrow screens, keyboard navigation, bilingual UI, and offline manual reading. Keep per-domain disable toggles. Rollback cancels pending tasks without reverting confirmed user data or restoring expired authorizations.

### 31-G · Reading Context Awareness

**First scenario.** The user asks: "How does the method on the page I was just reading differ from the passage I have selected now?" The app resolves both locations first, extracts snippets within permissions, and returns citations that jump back to each location.

- G1: Add `get_reading_context`. Reuse [readerState](../src/store/readerState.ts) and [navigationHistory](../src/store/navigationHistory.ts) to capture document instance, pane, visible pages, and normalized visible rect at send time. Return only positions and temporary references by default—no body text, file paths, or screenshots.
- G2: Add `read_visible_text`, `read_selection`, and `get_recent_locations`. Authorize body text, selection, annotations, and history separately. "Just now" resolves to the most recent stable dwell location, ignoring pages scrolled past quickly. Prompt the user when two-page or split views yield multiple candidates.
- G3: Show the pages, selection, and pane to be used above the composer, allowing removal or re-selection. Referencing a left-hand paper requires D's multi-document authorization. If context shifts after sending, keep sourced answers but cancel writes anchored to stale selections.
- **Acceptance.** After jumping from page 8 to page 23, page 8 is recovered accurately. When only the selection is authorized, requests contain no surrounding paragraphs, other panes, or reading history. Late proposals arriving after switching windows never write into the new window.

### 31-H · Charts, Formulas, and Scanned Pages

- H1: Add `list_page_figures` and `capture_pdf_region`. Reuse [figure detection](../src/core/pdf/pageFigures.ts) and [region capture](../src/components/assistant/capture.ts). Render only the specified region within the PDF page—never the desktop, other apps, or the chat panel. When "Explain this figure" matches multiple regions, show thumbnails for selection.
- H2: Add `extract_table` and `extract_formula`. Prefer the PDF text layer, falling back to the configured vision model within image-permission scope when needed. Preserve captions, original figure anchors, headers, units, merged cells, and formula source crops. Let users review and edit results, optionally generating CSV, XLSX, or LaTeX copies while leaving missing values blank.
- H3: Add `recognize_page_text`. Validate a single scanned region using existing vision calls first before evaluating full-page tiling latency, cost, and overlap deduplication. Tag outputs with recognition provenance and allow location proposals only when coordinates are reliable. When neither vision nor a text layer is available, explain clearly without switching providers.
- **Acceptance.** Cover rotated pages, two-column tables, superscripts/subscripts, and scan-only pages. Verify crop boundaries, numbers, units, and formulas, logging recognition errors separately. Disabling image permissions sends zero images. Mock responses verify workflow only; actual recognition accuracy requires separate evaluation.

### 31-I · PDF Page Operations, Proofreading, and Version Comparison

- I1: Add `plan_page_changes` and `prepare_pdf_copy` supporting rotation, reordering, splitting, and merging of authorized files. Preview page order with thumbnails and an "original document / page → copy page" mapping. Structural changes apply only to a new copy; originals and existing reading records stay untouched.
- I2: Add `compare_pdf_versions` and `suggest_proofreading`. Align by headings and paragraphs first to handle inserted pages and page-number shifts, then list content additions/deletions, numeric changes, and suspected layout differences. Present proofreading results as suggestions or annotations anchored to source sentences.
- I3: Reuse paths covered by [PDF export](../src/core/pdf/exportPdf.ts). Re-open generated copies to verify page count, orientation, text, annotations, and internal links, listing any unpreserved objects explicitly. For encrypted, signed, or unmappable content, halt structural edits in the initial release while retaining read-only comparison.
- **Acceptance.** Disambiguate two identically named files first. Versions with inserted pages locate sentence-level edits without flagging every subsequent page as changed. Original file hashes remain unchanged, and simulated save failures leave originals untouched.

### 31-J · Academic Research and Evidence Verification

- J1: Add `list_references`, `trace_citation`, and `prepare_citation_export`. Reuse [reference index](../src/core/pdf/referenceIndex.ts) and [citation metadata](../src/core/pdf/citationMeta.ts). Extract title, authors, year, and DOI, link in-text citations to bibliography entries, and export BibTeX, RIS, and GB/T 7714. Flag missing fields or ambiguous matches for review.
- J2: Add `compare_evidence` and `check_claim_support`. Build comparison tables by research question, methodology, sample size, metrics, units, and limitations. Classify claims as supported, contradicted, or insufficient evidence. Bind evidence links to document, page, and exact quote. Unauthorized references show only locally visible bibliography entries and never claim full-text inspection.
- J3: Extend E's report preview with literature reviews, argument checks, and potential research gaps. Visually separate source facts from model inferences. Reports state actual search scope, confine research gaps strictly to the analyzed material, and keep every citation clickable back to the source.
- **Acceptance.** Using two sample papers with conflicting conclusions and different metric units, verify citations never jump to the wrong page, incompatible metrics are never forcefully merged, and missing DOIs are never fabricated. Check authors and years across imported and exported citation records.

### 31-K · Long-Term Memory and Personalization

- K1: Add a dedicated "AI memory" page in Settings, off by default. Provide `list_memories` and `propose_memory` covering research topics, domain background, translation preferences, highlight colors, and note structure. Separate global, project, and per-document scopes; explicit instructions in the current turn win on conflict.
- K2: Display each entry's content, scope, source, updated timestamp, and enabled toggle. Adding or modifying long-term memory requires explicit user saving; even Full control must never silently build a personal profile. Support per-item editing, deletion, clearing all, and excluding memory for the current turn. Chat and reading histories never convert into memory automatically.
- K3: Store locally only in the initial release, excluded by default from sync, exports, and diagnostic logs. Before each send, retrieve only entries relevant to the current turn and permitted for sharing, showing the referenced list in UI. Memory must never store credentials, auth tokens, or act as tool permissions. Clear search caches upon deletion.
- **Acceptance.** The same term resolves to different translations across two projects. Turning memory off injects no memory into new requests, and deleted entries do not reappear after refresh. Restarting restores preferences but never restores highest permission.

### 31-L · Workflow Templates and Task Center

- L1: Layer `list_workflows`, `prepare_workflow_run`, and `list_tasks` atop E's queue. Templates store steps, parameters, and budgets only—never authorizations. Initial templates cover new-paper intake, single-paper close reading, and two-paper comparison. Importing a template may prompt an in-app run without sending data by default.
- L2: Ship a complete "New-paper intake" template: extract title & authors → suggest collection → summarize → extract terminology → highlight contributions → compile notes → list open research questions. Users may toggle off any step. Allow skipping categorization when metadata is missing, and pause body-dependent steps when body text is unavailable.
- L3: The Task Center displays queued, running, awaiting review, paused, failed, canceled, and completed states, showing per-step duration, covered pages, actual request count, provider-reported token usage, and change details. Estimate cost only with explicit pricing data; display unknown when usage is absent. Stop, retry, undo, and completion notices reuse E's task IDs.
- **Acceptance.** Retrying a task never re-commits completed steps. If permissions are revoked mid-task, restarting shows only the interrupted record and resumes from unfinished steps after re-authorization. Templates never bypass Standard-mode review, and nothing keeps running after the app closes.

### 31-M · Study Cards, Review, and Concept Maps

- M1: Add `propose_study_cards`, `generate_quiz`, and `propose_glossary_terms` to produce Q&A cards, practice questions, and bilingual terms from selections, sections, or reviewed notes. Attach citations to answers and explanations, deduplicate candidate cards, and let the reader resolve term conflicts.
- M2: Evaluate reusing the [existing spaced-repetition algorithm](../src/core/vocab/fsrs.ts) while keeping study cards separate from vocabulary records. Update review schedules strictly from the reader's actual ratings. Recommend next papers or sections to review from authorized study records, always explaining why.
- M3: Add `build_concept_map`. Back both single-paper mind maps and cross-paper relationship graphs with the same sourced nodes, distinguishing direct citations, user links, and inferred links. Clicking a node returns to the authorized source, with a keyboard-accessible text outline.
- **Acceptance.** Synonymous terms do not create duplicate cards, flawed questions are editable, and generating a quiz does not alter mastery state. Undoing a card import does not affect existing vocabulary. Revoking document permission stops the concept map from sending snippets of that document to the model.

### Unified Constraints for Extension Tools

| Data or action | Scope requiring separate selection | Boundary under Full control |
| --- | --- | --- |
| G, H: Reading locations & images | Reading history, selections, and images authorized separately | May auto-capture regions within specified page ranges; cannot capture anything outside the PDF |
| I, J: Copies & reports | Explicit source files, page ranges, and output types | May prepare copies while user chooses save location; never overwrite originals or send externally |
| K: Memory | Memory toggle, scope, and shareable items | Persisted only on user confirmation; memory entries can never grant permissions |
| L: Templates | Re-bind documents, tool groups, and remaining budget on every run | Templates cannot elevate permissions or reset budgets; paused runs follow standard task recovery rules |
| M: Learning data | Cards, glossary terms, and review history selected separately | May auto-write authorized recoverable cards; never answer quizzes or submit ratings for the user |

Highest permission remains accessible exclusively through the collapsed Settings entry and disclaimer modal in Section 2.4. The modal dynamically lists newly enabled data types, image send scopes, and auto-write targets for the selected tools. New capabilities ship disabled by default, and older authorizations never auto-expand to newly added tools. All new tool names are proposed interfaces wired into A's registry by phase, requiring no external tool protocol.

## 4. Verification and Delivery Records

| Scope | Proposed new tests | Key assertions |
| --- | --- | --- |
| A | `phase31Tools.test.ts`, `phase31Policy.test.ts`, `phase31ToolUi.test.tsx` | Manifest snapshots, invalid arguments, duplicate chunks, privilege escalation, revocation, tool-to-text fallback |
| B1–B4 | `phase31ReaderActions.test.ts` | Real reader state, restore, pane isolation, stale receipts |
| B5 | `phase31Agent.test.ts`, `phase31AgentUi.test.tsx` | Candidate manifests, natural-language variants, multi-step decisions, post-confirmation continuation, revocation, Stop, and call budgets |
| C | `phase31Edits.test.ts` | Transaction failures, double-clicks, conflicts, batch undo and redo |
| D | `phase31Library.test.tsx` | Missing cache, identically named documents, collection actions, cross-document citations, and data isolation |
| E, F | `phase31Tasks.test.ts`, `phase31Permissions.test.tsx` | Interruption recovery, budgets, actual request counts, revocation, log redaction |
| G | `phase31Context.test.tsx` | Relative locations, dual panes, stale selections, and minimal outbound payloads |
| H | `phase31Vision.test.ts` | Crop coordinates, image permissions, tables & formulas, textless-page fallback |
| I | `phase31PdfCopy.test.ts` | Unmodified originals, page mappings, links, version alignment, and save failures |
| J | `phase31Evidence.test.ts` | Citation anchoring, unit conflicts, missing fields, and insufficient evidence |
| K | `phase31Memory.test.tsx` | Off by default, scopes, deletion, reload behavior, and privilege checks |
| L | `phase31Workflows.test.tsx` | Template execution, restarts, failure retries, budgets, and task-level undo |
| M | `phase31Study.test.tsx` | Deduplication, real ratings, citations, concept maps, and undo |

Run the existing baseline first. Add new tests alongside their work items; never count unwritten tests toward pass totals.

```sh
npm test -- tests/phase25Chat.test.ts tests/phase7Ui.test.tsx tests/phase27Proposal.test.ts tests/phase27Batch.test.ts tests/phase27Revision.test.ts tests/phase28Commands.test.tsx
npm run typecheck
```

Run targeted tests after each phase, and run the full `npm test`, `npm run build`, and `git diff --check` before release. Compare main-bundle size and first-open AI panel load cost against existing performance guards. Add upgrade, backup/restore, and legacy-data compatibility tests whenever storage schemas change.

Record code baseline, delivered tools, mock setup, test results, screenshots, known limitations, and rollback steps for each phase under `reports/phase31/`. Use synthetic PDFs, temporary configs, and mock services throughout—never read or use the user's active account, subscription session, or configured DeepSeek keys. Live-provider integration requires separate authorization, and reports must distinguish mock verification from live-service results.

### 4.1 Dedicated Acceptance for Highest Permission (Ongoing Tests Starting in 31-A)

| Scenario | Required observable outcome |
| --- | --- |
| Fresh install, upgrade, backup restore, regular Settings save | Highest permission is off. Both initial and subsequent enablements must go through the Advanced permissions modal |
| Unchecked box, Cancel, Esc, chat request to elevate, importing forged authorization | Permissions remain unchanged with zero extra requests or writes; keyboard and screen-reader focus returns to the trigger control |
| Same prompt "Annotate key points on this page" across all three modes | Read only exposes no write tools; Standard awaits review; Full control auto-applies within the selected scope and provides an Undo entry point |
| Only Document A authorized, while Document B or PDF body text requests wider permissions | Document B's content is neither sent nor modified; the model cannot invoke unauthorized tools or check the disclaimer for the user |
| Revocation mid-stream, timeout while queued, or switching services before commit | New requests and uncommitted actions halt; completed work remains reviewable and undoable. Only recovery records survive a restart |
| Manual edit to one item after batch recoloring, followed by task undo | Remaining items revert; the manual edit is preserved with a reported conflict. Soft-deletes remain recoverable and disk originals stay untouched |
| Request/change budget exceeded, persistence failure, or missing recovery record | Subsequent auto-writes stop, displaying completed count and failure reason without re-committing or auto-elevating |

Until A6, A7, and the corresponding tests above are complete, highest permission is available in test environments only. Each subsequent tool group joins the auto-execution allowlist only after passing its domain's privilege-escalation, undo, and failure tests.

## 5. Out of Scope

This phase does not introduce OS-level computer control, arbitrary web browsing, external plugin execution, in-place overwriting of original files, or automatic subscription login. Automated bulk writes must always be authorized and recoverable. General-purpose PDF body-text rewriting, unattended background jobs, and a standalone local OCR engine will be evaluated separately; 31-H first validates recognition via existing vision models. Full-text online search, external app integrations, and MCP are excluded from this development and acceptance cycle.
