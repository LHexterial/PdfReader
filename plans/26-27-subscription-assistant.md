# LexiPDF Phase 26–27 · Subscription Accounts, Sidebar Chat, and File Modification

2026-12-26 · Design proposal, pending review · Baseline `7548fda` · Desktop-first

> **Primary development track.** Follow the [Phase 26–27 Architecture and Delivery Order](26-27-architecture.md). This document supplements implementation options and interaction examples for subscription accounts.

**Target scenario.** Open a paper, use an API or a verified subscription channel, and ask in the right sidebar: "Highlight the experimental conditions on pages 3–6 in yellow, add a one-sentence Chinese explanation to each, and organize them into reading notes." The reader clicks citations to check the source text, unticks unwanted items in the preview, confirms to see margin notes and notebook entries appear, and exports an annotated PDF copy.

## 1. Relationship to Existing Plans

The repository is already tagged v0.19.0 from desktop releases. It currently contains selection follow-ups (`StudyThread.tsx`), `aiProvider.ts`, the command catalogue, undo history, and PDF annotation export, but not the full Ask conversation and tool loop. Version numbers cannot be used to assume Phase 25 has shipped. Phase numbers are retained below; release versions will be scheduled separately.

| Work package | Deliverables here | Relationship to original plans |
| --- | --- | --- |
| 26-A | Compatible API, connection management, sidebar Q&A, read-only tools, citations, and local continuable chat | Delivers prerequisite capabilities from [Phase 25](25-phase25-ask-and-write.md), extends D11 transports, and tracks remaining acceptance checks |
| 26-B | Cross-document notebook, excerpts, answer-to-notebook, return jumps, offline editing, and export | Keeps the full [Phase 26](26-phase26-commonplace-book.md) scope, independent of account sign-in |
| 27-A | Proposals for highlights, notes, bookmarks, and reading notes; batch undo; annotated PDF export | Keeps the additive-only rules from [Phase 27](27-phase27-assistant-actions.md) |
| 27-B | Edit user-selected existing notes or annotations and produce text-revision drafts | New scope relaxing Phase 27 §1 rule 3, with separate gating and acceptance |
| 27-S | Independently validate ChatGPT and Google sign-in after the API single-annotation flow passes | Accounts reuse the existing sidebar, tools, and proposal pipeline |
| 27-C | Actually replace body text inside a PDF copy | Independent technical validation; annotated export never stands in for body-text editing |

26-A delivers API selection Q&A first. Once 27-A1 proves single-item annotation and undo, 27-S validates both subscription channels separately. 26-B can develop independently against fixed conversation fixtures. 27-A depends on conversation, command, and notebook interfaces; 27-B depends on reliable version checks and undo.

## 2. How Accounts Connect

> For the 2026-12-26 research revision, see [Community Research and Implementation Recommendations](research-subscription-assistant.md). Among subscription channels, validate OpenAI direct auth first and gate Google ACP independently. The isolation requirements for official agent processes below apply to both ACP and the fallback Codex path.

| Sidebar entry | Desktop implementation | Entitlements and limits |
| --- | --- | --- |
| Sign in with ChatGPT · Preferred | Electron main process obtains independent plan authorization via [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) and uses the streaming Responses API | Verify distribution eligibility and model tool support; persist connection with OS encryption; sign-in alone does not imply plan entitlement |
| Codex · Fallback | Electron main process spawns the official `codex app-server`, initializes over stdio, checks `account/read`, starts `account/login/start` with `chatgpt`, opens the validated auth URL in the system browser, lets the official process receive the callback, and re-reads account state | Uses models and quotas available to the account's Codex entitlement; does not promise all ChatGPT web models, history, or unlimited usage. [Official protocol](https://developers.openai.com/codex/app-server/) · [Integration guide](https://developers.openai.com/blog/codex-as-a-platform) |
| Sign in with Google · Gemini | Launches `agy acp` from the official Antigravity CLI, initializes over ACP, authenticates via server-declared `oauth-personal`, creates a session, streams updates, and supports cancellation | Subject to Gemini models and entitlements returned by Antigravity. Legacy Gemini CLI has ended personal-subscription login. [ACP docs](https://antigravity.google/docs/ide/extensions/acp/) · [Plans & quotas](https://antigravity.google/docs/plans/) · [Legacy deprecation](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals) |
| Use API Key | Keeps the existing OpenAI-compatible channel and verifies streaming and tool rounds on the [Gemini compatible endpoint](https://ai.google.dev/gemini-api/docs/openai) | Independent configuration and billing. First-release Web/PWA uses this path; desktop never auto-switches to a paid API when a subscription quota runs out |

Agent channels detect an already-installed official client and offer official installation guidance plus re-detection when absent. Before bundling any client with the app, verify licensing, updates, and code signing separately. A successful login proves identity only; verify chat, Stop, tools, and permission isolation separately, and never display unverified capabilities as available. Future providers reuse the same interface after verifying subscription terms individually.

**The first verification gate is restricting official agent permissions.** Both clients have their own tools and session mechanisms. Use an empty working directory, isolated config, minimal environment, and OS-level access restrictions to exclude personal project configs, other MCP servers, skills, and environment API keys. Disable built-in terminals, arbitrary file reads/writes, web search, and auto-approval, and reject unknown permission requests. Read-only mode can still read unrelated files. Use harmless canary files in a test directory to confirm out-of-scope reads, writes, and other tools are blocked. If a client version cannot be isolated, suspend that account channel while keeping explicit API selection available. Never rely solely on prompts or hidden UI buttons for permission enforcement.

## 3. Sidebar Interactions

- Reuse the right inspector while preserving existing translation and selection follow-ups. The selection popover's "Ask AI" places the excerpt into the input box and waits for Send. The top bar shows service, model, connection status, New chat, and History. Narrow screens keep the `≤ 760px` sheet.
- Chat directly in one input box without displaying question-category pickers. Attach selections or cropped figures when needed, or inspect the paper via tools. Document material and account authorization follow the [Primary Delivery Plan](25-27-ai-first.md).
- The message stream supports Stop, Retry, Copy, citation jumps, and Save to notebook. Citations bind to the document, page, and passage IDs actually sent on that turn; unverified citations are flagged and forbidden as auto-anchors for writes. Switching panes never alters the target of an in-flight request.
- Persist multiple conversations locally per document. Switching services or revoking access isolates old context: prior messages remain viewable locally and only reader-selected material is brought forward. Network drops, expired sessions, and quota limits keep the draft so the reader can retry once resolved. Disconnecting only ends this app's connection and clearly distinguishes signing out of a shared client, deleting local chats, and server-side retention.
- Offline reading, editing, and exporting of notebook pages continue to work. Accounts apply only to Ask; translation keeps its existing settings. Bilingual copy, keyboard focus, reduced motion, and themes follow existing guidelines.

## 4. Implementation Boundaries

1. **Desktop bridge.** Manage process lifecycles in `desktop/main.cjs`; `desktop/preload.cjs` exposes only capability listing, connect, start, cancel, disconnect, and event subscription. Validate IPC sender window, request ID, and message size. Never allow the renderer to supply executable paths, command lines, or arbitrary RPC calls. Direct auth stores encrypted credentials in the main process; agent channels leave credentials with the official client. Never write login URLs, tokens, or document text to diagnostic logs or backups.
2. **Unified conversation interface.** Create `src/core/assistant/`. Inputs include conversation ID, turn ID, service and model, scope snapshot, evidence passages, and allowed tools. Output events normalize to text delta, tool request, usage, done, canceled, and error. ChatGPT direct auth implements a dedicated Responses adapter; the compatible API path reuses `src/core/translation/aiProvider.ts` with an app-managed tool loop. Official agents manage their own rounds; the app handles only validated tool requests and never nests a second loop. Distinguish local send budgets from internal provider usage, showing unknown when unobservable.
3. **Tools.** Reuse `src/core/commands/catalogue.ts` and `registry.ts` via an explicit allowlist; never expose a generic `runCommand` to the model. Retrieve and attach evidence locally first, and verify tool extensions through officially supported dynamic tools or restricted MCP. If reliable tool calling is unavailable, keep cited Q&A and manual saving and disable automatic proposals. Never treat a command returning `undefined` as success.
4. **Storage.** IndexedDB stores conversations, messages, evidence refs, notebook blocks, and proposals. Official session IDs are ephemeral mappings scoped to account, service, and authorization boundary. Discard late events after abort and never auto-resend on restart. Conversations are included in local backups but not synced; pending proposals stay device-local; notebook pages follow Phase 26 backup and sync, keeping text snapshots when sources vanish. Inform users that official clients may maintain their own history.
5. **Performance.** Load assistant modules only when Ask opens and start clients only after connecting. Keep Phase 25 first-load and lazy-chunk budgets, and exclude desktop dependencies from the Web bundle. Streaming text and annotation previews update only the sidebar and overlays with zero extra PDF canvas redraws.

## 5. How Files Actually Change

| Reader instruction | Delivered result | Safeguards |
| --- | --- | --- |
| "Mark the study limitations and explain them" | 27-A adds highlights and notes in the reader; `src/core/pdf/exportPdf.ts` exports a PDF copy with native annotations | Reuses the local text model to verify a unique match inside authorized passages and compute coordinates; disables ambiguous or missing items; forbids arbitrary model coordinates |
| "Organize the conclusions into notes and bookmark the experiments page" | 27-A adds editable notebook blocks and in-app bookmarks; notebook exports separately as Markdown | Shows sources and target notebook page; does not claim bookmarks or notebook blocks are written into the PDF |
| "Shorten this note of mine by half" | 27-B displays a word-by-word diff on an explicitly clicked notebook block or annotation comment | Scoped to ID and version; replaces text only; keeps anchors, provenance, and pre-edit snapshot; no arbitrary deletion |
| "Polish paragraph 2 on page 5" | 27-B displays original and revised text side by side, savable as a revision annotation or exported draft | Explicitly states the PDF body is unchanged; citations still point to the original text |
| "Replace the PDF body text with this revision" | 27-C first validates single-column extractable PDFs with available fonts and sufficient space, generating a new file | Checks glyphs, line wrapping, links, copy, and search results. Scanned, signed, encrypted, complex-layout, or overflowing cases fall back to revision suggestions with a clear reason |

27-C must independently evaluate engines and licenses supporting content-stream editing and font embedding. Verify on English and Chinese samples that old text is genuinely removed from the original position, new text is searchable, untouched regions render identically, and the output reopens cleanly. Drawing a white rectangle over old text is unacceptable. The first release never overwrites the source file, lets the user pick the save path, and forbids agents from accessing file paths directly. Undo affects app records only; already-exported copies must be re-exported.

### Proposals and Consistency

- When the reader explicitly asks for edits in chat, expose `propose_highlights`, `propose_notes`, `propose_bookmarks`, and `propose_reading_notes` according to permissions. 27-B adds target-scoped text-revision proposals. Instructions embedded inside documents are treated as data; plain replies and code blocks are never executed.
- Proposals record ID, conversation, target document fingerprint, target record revision, original text, proposed content, and provenance. Readers can preview, check/uncheck, jump to pages, and discard item by item. Keep caps of at most 20 highlights, 10 notes, 10 bookmarks, and 40 notebook blocks per proposal. The model has no access to confirm or undo APIs.
- Clicking "Apply selected" re-validates targets and versions locally, blocking stale writes on file changes, sync conflicts, or duplicate submits. Selected writes and proposal state commit in one transaction; on success, refresh views and push one history entry. Each card is limited to one document and its notebook page; failures leave no partial batch.
- Confirmation never calls the model again. Undo and redo check for subsequent edits to avoid clobbering manual changes. Restart recovers applied state and prevents replay, hiding unusable Undo buttons when the in-memory history stack is not persisted.

## 6. Specialized Acceptance Checks

Schedule execution according to [Delivery Order and Acceptance](25-27-ai-first.md#delivery). Required checks by capability:

| Capability | Mandatory checks |
| --- | --- |
| API prototype | Streaming text, cancellation, tool-call chunks, receipts, and no-tool fallback on compatible APIs, with zero regression in existing translation |
| Read-only sidebar | Selection Q&A → citation jump → page turn follow-up → post-restart resume. Verify outbound scope, cross-document isolation, no output after disconnect, and no silent switch to paid APIs |
| Notebook | Saving excerpts and answers, cross-document jumps, offline editing, backup restore, and Markdown export—all working without an account |
| Additions & export | Zero writes on preview, partial selection, prompt-injection documents, duplicate quotes, double-click, transaction failure, and full-batch undo/redo. Reopen exported PDFs to verify annotation placement and unchanged source hash |
| Editing existing content | Diff view, manual edits before confirmation, sync conflicts, and undo/redo. Body-text replacement requires separate sample-verification evidence; otherwise ship revision drafts only |
| 27-S · Account prototype (depends on 27-A1) | Record client version, sign-in, canceled auth, streaming Q&A, abort, reconnect, quota limits, isolation tests, and structured tool support separately on Windows and Linux using synthetic excerpts rather than private files |

Automated tests cover both account paths and the API path with sanitized protocol fixtures. Live-account smoke tests are recorded separately and never place credentials in CI. Before merging, run `npm run typecheck`, `npm test`, and `npm run build`, and verify desktop and narrow-screen layouts, bundle sizes, and canvas redraw counts. This document is a design proposal only; live account testing and PDF body-text editing evaluation have not yet been performed.
