# LexiPDF Phase 26–27 Architecture and Delivery Order

2026-12-26 · Baseline `7548fda` · For engineering review · Desktop-first, keeping Web / PWA

> **First-release priority update.** The [Phase 25–27 Primary Delivery Plan](25-27-ai-first.md) takes precedence. Deliver service connectivity and a single continuous chat sidebar first, reading source text, selections, and cropped figures on demand, then pull forward 27-A1 single-item annotation. Build the full notebook afterward. This document retains the full module scope. See [Research & source comparison](research-unified-chat.md).

**Prove reading, proposals, and undo over an API first, then let subscription accounts run on the exact same pipeline.** Phase 26 delivers traceable Q&A and an offline-editable notebook. Phase 27 delivers confirmed document edits, annotated PDF copies, and per-channel verification of ChatGPT and Google sign-in. Neither phase requires a self-hosted server.

**First acceptance case.** On page 5, the reader selects the experimental conditions and asks, "Why was this temperature used?" The reply cites the original sentence; clicking it returns to page 5. After closing and reopening the app, the reader can follow up and save the answer into the notebook. After upgrading to Phase 27, the reader asks, "Highlight this sentence in yellow and add a Chinese explanation." During preview the document stays unchanged; after confirmation a commented highlight appears, and one undo cleanly reverses it. Re-applying and saving an annotated copy lets an external PDF viewer read the annotation.

## 1. Planning Baseline

This document unifies work-package IDs, integration order, database versions, and write boundaries. The existing [Phase 25 Ask plan](25-phase25-ask-and-write.md), [Phase 26 Notebook plan](26-phase26-commonplace-book.md), and [Phase 27 Actions plan](27-phase27-assistant-actions.md) retain their interaction details and acceptance items. The [Subscription Access Proposal](26-27-subscription-assistant.md) and [Community Research](research-subscription-assistant.md) serve as background material. The newly added 27-B and 27-C are accepted independently and do not expand 27-A's write permissions.

| Current repository | Planning decision |
| --- | --- |
| Release version is already v0.19.0, yet only translation and `StudyThread` selection follow-ups exist | Implement the missing Phase 25 capabilities as 26-A. Keep existing follow-ups, add "Ask AI" to the selection popover, and do not migrate legacy ephemeral messages. Release numbers will be assigned before shipping |
| `aiEndpoint` and `readSseDeltaStream` exist, but the latter extracts text only | Support existing Chat Completions–compatible APIs first, extracting shared transport and event framing while keeping translation parsing independent |
| `lexipdf-db` v6 already includes `paperLinks` | Upgrade to v7 in Phase 26 to create both conversation and notebook stores together; upgrade to v8 in Phase 27 for the proposals store. Supersedes the earlier assumption that conversations used v6 |
| Current `span_for_quote` returns the first match on the entire page | Keep the existing command for viewing citations. Add passage-scoped uniqueness validation for writes while preserving existing command behavior |
| Undo history lives in memory per document, and each storage helper opens its own transaction | Scope each proposal to one target document; each confirmation uses a single cross-store transaction and a single history entry. Restart recovers state without promising cross-restart undo |

## 2. System Boundaries

```mermaid
flowchart TD
  UI["Right-side Ask & selection entry"] --> Run["Single-turn orchestrator & scope check"]
  Run --> Ctx["Local retrieval & evidence list"]
  Ctx --> PDF["Page text, search index, outline"]
  Run --> Gateway["Model request gateway"]
  Gateway --> Key["API adapter"]
  Gateway --> Login["Desktop auth & official clients"]
  Run --> Router["Tool allowlist & argument validation"]
  Router --> Read["Scoped reads & restricted navigation"]
  Router --> Draft["Phase 27 proposal generation"]
  Draft --> Card["Diff preview & item checkboxes"]
  Card -->|User confirms| Apply["Local transaction & undo"]
  Manual["Manual notebook editing"] --> Local["Local data layer"]
  Apply --> Local
  Local --> Export["User-initiated PDF or Markdown export"]
```

The model receives only authorized content and tool declarations. Only the local UI can invoke confirmation, undo, export, and connection management. Provider adapters must never import reader stores or database modules. The notebook has no dependency on AI modules and works standalone when no service is configured.

| Module & proposed location | Responsibilities | Explicit boundaries |
| --- | --- | --- |
| `src/components/layout/RightInspector.tsx`, `src/components/assistant/` | Add the Chat tab with unified composer and message stream; display attachments, citations, and proposals on demand | UI subscribes to store state; switching tabs never resets an in-flight request |
| `src/store/assistantView.ts`, `useAssistant.tsx` | Lazy-load seam; bind conversations, drafts, and Stop controls per document | PDF pages never subscribe to token-by-token streaming updates |
| `src/core/assistant/providers/` | Protocol encoding/decoding, capabilities, error classification, usage, cancellation | Decoupled from sign-in method; first release implements only the compatible API adapter |
| `src/core/assistant/context/` | Chunking, retrieval, scope filtering, token budget, citation verification | Pulls evidence only from an explicit document instance; never reads whichever document currently has focus |
| `src/core/assistant/loop.ts`, `tools/` | Single-send orchestration, call caps, tool receipts, and permissions | Wraps allowlisted commands from `src/core/commands/`; never iterates the registry to expose commands to the model |
| `src/core/notebook/`, `src/components/notebook/` | Block operations, source links, merge, Markdown, split-pane editing | Annotation comments and vocabulary entries remain single sources of truth |
| `src/core/assistant/proposals/`, `src/core/storage/` | Resolution, validation, preview building, transactional commit, and inverse operations | The model can only create candidates; write transactions are strictly decoupled from model calls |
| `desktop/main.cjs`, `preload.cjs`, proposed `desktop/assistant/` | Desktop accounts, credential storage, auth requests, and agent lifecycle | Never returns subscription tokens to the renderer; never exposes command execution or arbitrary network forwarding |

### 2.1 Connections and Model Protocols

Service configuration separates three concerns: **connection** determines whose quota is used, **protocol** determines the wire format, and **capabilities** determine which features appear. When the same model is accessed via two entry points, detect and display them separately, and never fail over to another account or paid channel on quota limits, timeouts, or auth errors.

| Order | Connection | Implementation and release gate |
| --- | --- | --- |
| 26-A required | User's own API key | First adapter targets `/chat/completions`, verified against OpenAI, Gemini's compatible endpoint, and custom gateways. Combinations that fail tool tests expose Q&A only |
| 27-S1 | ChatGPT subscription | Prioritize evaluating official direct auth and the Responses protocol. Confirm distribution eligibility first, then separately test account identity, plan authorization, streaming Q&A, function calling, and tool receipts. Keep Codex App Server as a fallback |
| 27-S2 | Google subscription | Validate ACP on an unmodified official Antigravity runtime. The official agent owns its internal loop; LexiPDF only consumes events and validates local tool requests. If isolation or cancellation cannot be guaranteed, do not enable this channel on that platform |
| Later as needed | Native Gemini, Claude, or other APIs | Add dedicated adapters when the compatible protocol falls short, without duplicating the sidebar or tools per vendor |

First-release settings offer "Use existing Translation AI config" and "Configure Ask separately." The former stores a reference; the latter stores an independent connection. Changing Ask never alters Translation settings. Typed API keys stay session-only by default, with optional OS-protected persistence on desktop. When reusing the existing config, disclose its existing storage and backup behavior without duplicating the key. Direct browser requests are subject to server CORS policy and explain failures clearly. Desktop continues routing through `src/platform/providerFetch.ts`. Existing `desktop/lib.cjs` allows AI POST only to paths matching Chat Completions; future protocols must add dedicated restricted routes rather than widening to arbitrary URLs.

The interface below reuses existing domain types. The orchestrator associates every event with a local `runId` and round number, and connection implementations look up credentials by `connectionId`.

```ts
type Capability = 'unknown' | 'supported' | 'unsupported'
type RunEvent =
  | { kind: 'text', delta: string }
  | { kind: 'call', id: string, name: string, args: unknown }
  | { kind: 'usage', input?: number, output?: number }
  | { kind: 'end', reason: 'answer' | 'calls' | 'truncated' }
  | { kind: 'error', code: string, retryable: boolean }

interface ModelAdapter {
  capabilities: { stream: Capability, tools: Capability, images: Capability }
  request(round: ModelRound, signal: AbortSignal): AsyncIterable<RunEvent>
}
```

- `ModelRound` carries only the connection ref, model, trimmed messages, allowed tool definitions, and paired receipts. Cache capabilities by normalized endpoint (including path), protocol, connection config revision, and model; changing account, model, or endpoint invalidates the cache. A passing basic connectivity check proves Q&A only; tool tests use side-effect-free fixtures.
- The API adapter handles a single model round, supporting both SSE and plain JSON, reassembling interleaved tool-call fragments by index, and preserving call IDs. Arguments pass to the orchestrator only after clean completion, size checks, and structural validation. Truncated streams, unknown tools, duplicate IDs, or missing end events must never commit writes. Keep existing compatibility tests for SSE streams without blank lines.
- Agentic clients use a separate `AgentSession` covering startup, events, tool-result returns, and abort, reusing the same display events. Never nest an app loop around an agent's internal loop. Display usage as unknown when internal billing is unobservable. Tools, scope, and cancellation must pass live platform verification before opening.
- On a 400/422 clearly stating tools are unsupported and before any output or side effect has occurred, retry once without tools. Auth failures prompt to reconnect, 429 displays quota/retry-later guidance, and network drops preserve the draft. Other errors do not auto-retry. Treat response text, PDF content, and tool results strictly as data; never parse executable commands from natural language or Markdown.

### 2.2 Document Material and Tools Within One Conversation

The first release uses LexiPDF's own React chat UI, with API and account adapters handling connectivity. It does not embed vendor websites, reuse web login cookies, or sync between two message stores. Responsibilities are split by lifecycle:

| Object | What it holds | When it is released or invalidated |
| --- | --- | --- |
| Conversation & unsent draft | Per-document messages, text draft, attachment refs, reading position, current model | New chat starts blank while older sessions remain restorable locally. Drafts are excluded from sync and backups |
| Send snapshot | Question, chosen attachments, authorized read targets for this turn, permission revision, conversation and connection IDs | Frozen on send. Switching accounts or revoking permissions invalidates dependent results |
| Evidence list | Passages actually supplied to the model, pages, offsets, or region rectangles with local source IDs | Re-verified against the document on jump. Reusing older evidence across turns re-validates it rather than trusting the model's paraphrase |
| Ephemeral protocol data | Tool-call/receipt pairings and opaque provider fields that must be echoed verbatim | Held only within the active request chain of the current adapter; never forwarded to other services, displayed, or backed up. If unrecoverable, end the old chain and continue from visible messages |
| Action proposals | Target, version, preview content, confirmation state | Bound to the originating reply revision. Stopping, regenerating, revoking permissions, or modifying source content blocks stale proposals. Applied results show only a receipt |

**Integration points.** `RightInspector.tsx` keys its content area by active tab, so active requests and drafts must live outside the panel component, with the UI subscribing to session state. Update `RightTab` in `readerState.ts`, the allowlist in `deskLayouts.ts`, the narrow-screen entry in `MobileBottomBar.tsx`, and the right-side document details accordingly. Keep one independently scrollable message list with a pinned composer; closing the panel triggers no new background work. Only clicking Stop or closing the source file aborts a request; an already-submitted reply may finish across tab switches.

**When to read.** Read this turn's attachments and necessary history first, then supplement via explicit document references or restricted model tool calls. Opening the panel never scans the full PDF. Switching to a general-knowledge question does not append the reading position. Revoking read access inserts a boundary marker in the conversation that future request assembly must never cross. If a tool protocol requires opaque history signatures, restore them only when they satisfy the current authorization boundary—never re-send revoked material just to reuse protocol state.

## 3. Phase 26 · Ask and Notebook

### 26-A Sidebar and Read-Only Tools

1. **Direct chat.** Add AI to the right inspector (using the existing sheet at `≤ 760px`). One input box handles all questions and requests without requiring mode or category selection. Attachments can be previewed and removed. Disclose destination and scope before first document use, after switching connections, or when expanding permissions. Ordinary questions draw on conversation history as needed without auto-attaching the current page.
2. **Pinned target.** On send, record `runId / conversationId / connectionId / model`, bind the document instance and pane locally, and fetch evidence only when needed. Reuse the content-hash document ID computed on open in `useReaderStore.tsx`. Allow at most one active request per conversation. Switching panes leaves results bound to the original conversation; closing the source document, disconnecting, or clicking Stop cancels the request and tools and discards late events. Switching services, accounts, or revoking access never forwards restricted history. Normal follow-ups never split the conversation.
3. **Local evidence retrieval.** Follow Phase 25 chunking and retrieval rules, reusing `pageText`, `search/tokenize.ts`, and the existing page index. Filter by scope first, rank with BM25, and send at most 6 passages initially. When no index exists, build lazily over authorized pages—never upload the full PDF to answer a question. Rewrite queries only on low recall or cross-language mismatch per Phase 25 §3.6. For scanned pages without a text layer, offer region capture so the reader previews and decides whether to send a crop. Skip retrieval for document-independent questions. Full-document search represents a candidate pool only; show which pages were actually inspected rather than claiming the whole paper was read.
4. **Evidence tracking.** Assign a local `evidenceId` to every passage, mapping document, page, paragraph, character range, source text snapshot, and chunk version. Record only content actually sent, including tool outputs. Clicking a citation jumps via the local mapping; fabricated IDs are flagged as unverified. Fuzzy hints are acceptable in Q&A, whereas writes require strict matching.
5. **Tool execution.** Implement `reading_context`, `search_document`, `read_passages`, and `go_to` first, then cover Phase 25's outline, section, page, object lookup, and `list_my_annotations`. Validate scope and result size on every call. Personal annotations are read only when authorized and shown as visible activity lines. Auto-jump at most once when the reader explicitly asked to navigate and the pane has not moved; render a button otherwise. Treat a command returning `undefined` as incomplete.
6. **Turn wrap-up.** Cap each send at 4 model rounds and 8 tool calls, reserving round 4 for the final answer. Cap each tool result at 1,500 words and each round total at 3,000 words, with a 16,000-token default input budget reserving output headroom. Trim history per turn, requesting a summary per the original plan only if local compaction still exceeds the budget. Track rewrites, summaries, retries, and actual request counts separately, marking missing provider usage as unknown.
7. **Persistence.** Store messages one record at a time, flushing streaming drafts at most once per second and terminal states immediately. Interruptions preserve partial text and reopen marked as interrupted without auto-retrying. Support new chat, resume, rename, delete, source jump, and save to notes.

### 26-B Offline Notebook

- Add a `notebook` leaf node to `src/store/windowTree.ts`, keeping the 4-pane cap. When all 4 panes are occupied, open temporarily as an overlay panel while preserving the layout. Verify layout save/restore, focus, shortcuts, and PDF-only toolbar controls. Narrow screens use a full-screen notebook view.
- Each document gets one on-demand reading-notes page, plus free pages for cross-document synthesis. Blocks support headings, paragraphs, lists, quotes, vocabulary words, and answers. Linked quote blocks point to the underlying annotation and write comments back to that record, keeping a snapshot if the source is deleted. Answer blocks retain their text and page citations so they remain readable even if the conversation is deleted.
- Keep manual "Add to notebook" and "Pin to page" clearly distinct. Manual excerpts may create a linked highlight; AI-drafted quotes never implicitly create highlights. Expose notebook operations through the command layer, preserving keyboard editing, find, backlinks, and Markdown export.
- Cap each page at 2,000 blocks, rendering visible blocks only once a page exceeds 300 blocks. Debounce typing at 500 ms and flush drafts before page switches, proposal confirmations, or sync. Cross-document organizing never automatically authorizes the model to read other PDFs; multi-document Q&A is a future extension requiring per-file authorization and document-qualified citations.

**Phase 26 exit criteria.** Readers can edit and export notebook pages offline without an API key. Plain-text models support Q&A, citation jumps, and post-restart resumption. Tool-capable models retrieve and navigate within authorized scope. 26-A tools remain read-only; writes go solely through the separate 27-A1 confirmation flow. Manual saving of answers stays available.

## 4. Phase 27 · Controlled Edits and Account Access

Use the same sidebar, invoking tools based on the reader's message and explicitly referenced targets without mode switches. Effective tool permissions are the intersection of delivery stage, connection capabilities, authorized scope, and target type. Explicit modification requests may generate proposals, and the sole commit path is the reader clicking Confirm. When reliable tool support is unavailable, Q&A and manual saving remain available.

### 27-A Add First, Then Export

| Tool | Local validation | Resulting record |
| --- | --- | --- |
| `propose_notes` | Passage, quote, comment; at most 10 per send | Commented highlight, or an explicit page note. Never silently downgrade a failed quote anchor into a page note |
| `propose_highlights` | Passage, quote, allowed color; at most 20 per send | Native highlight record |
| `propose_bookmarks` | Authorized page or passage, title; at most 10 per send | Reader bookmark |
| `propose_reading_notes` | This document's notebook page, allowed block kinds and refs; at most 40 blocks | Editable notebook draft persisted on confirmation |

Limits apply in aggregate per user send and cannot be bypassed via repeated tool calls. Merge a plain highlight and a commented highlight on the same quote into one item, prompting the reader to choose if colors conflict. The first development slice implements only `propose_notes`, for example:

```json
{
  "name": "propose_notes",
  "arguments": {
    "items": [
      { "passage": "e5a", "quote": "The temperature was held at 37 °C.", "text": "The experimental group was kept at a constant temperature to compare treatment conditions." }
    ]
  }
}
```

Document ID, page number, paragraph offsets, coordinates, proposal ID, and permissions all come from local state. Region proposals replace the text passage and quote with the current turn's attachment ID and anchor strictly to that box. Example quotes must appear in `e5a` from the sent evidence list. The tool returns only the proposal ID, item count, and unresolved count, after which the model may emit only a brief closing reply. Accepting or rejecting never calls the model; the outcome is provided on the reader's next message.

**Resolution and preview.** Scope matching by `evidenceId` to the original paragraph and character range, allowing exact match or whitespace folding only while keeping original character-offset mappings. Compute rectangles via `textSpan` in `selectionUnits.ts`. If multiple matches exist, the quote spans unsupported paragraphs, or no text layer exists, display the reason and disable the checkbox. Do not fall back to the page's first match. Preview draws DOM overlays on visible pages only. Pages, notes, and history stay untouched; only proposal drafts and messages persist.

**Transaction boundary for a single confirmation**

1. Each card touches only one PDF and its own document notebook page. Only proposals from completed replies may be applied. The reader controls checking items and discarding. Applying a subset treats unchecked items as discarded and creates no records for them. The Confirm button carries only the proposal ID, preview revision, and checked item IDs; actual payloads are read from local storage.
2. Before commit, flush editor drafts, pin workspace and targets, and re-verify source, pages, quotes, and versions. Complete any PDF parsing, expensive computations, and ID pre-allocation first, then call `history.captureRecord(documentId)`. Validation failures return to preview and prompt to re-locate or regenerate.
3. Add transaction-accepting read/write helpers in `src/core/storage/`. Open one IndexedDB readwrite transaction covering `assistantProposals`, `documents`, `settings`, and whichever of `annotations / bookmarks / notebookPages` are involved. Inside the transaction, re-read proposal state, revision, target records, and tombstones; verify targets still exist, new IDs are unused, and pre-edit content is unchanged. Only if every check passes do we write selected items, provenance, tombstone updates, and the applied receipt. Never chain existing helpers such as `saveMany` that open separate transactions, and never await network or PDF parsing inside a transaction.
4. Any write failure aborts the entire transaction. Only after `tx.done` succeeds do we refresh stores, trigger normal sync, and register one `HistoryCommand`. Simultaneous double-clicks or commits from another window against the same revision succeed at most once. Even if a refresh interrupts immediately after commit, state recovers from the receipt and replay is prohibited.
5. Undo and redo perform the same checks. Undoing added items writes tombstones; undoing edited text restores the previous value under a fresh revision so sync cannot resurrect stale data. If records were modified afterward, refuse to overwrite the batch and identify conflicting items. A card's Undo button acts only on its own currently undoable history entry and never undoes unrelated actions.

```text
Reply done → pending → applied ⇄ undone
                  ↘ discarded
Target conflict → Keep preview, disable apply; re-validation produces a new revision
Transaction failure → Preserve prior state and allow safe retry
```

Applied records carry provenance (source, model, timestamp, conversation reference) and set `edited` once manually modified. Closing a conversation, deleting history, or disconnecting an account never deletes confirmed records. After a restart, pending cards can be re-validated, applied cards show only their outcome, and disabled/invalid Undo buttons are hidden once the in-memory history stack resets.

### 27-B Editing Existing Content

Expose `propose_text_revision` solely for an annotation comment or editable notebook text block that the reader explicitly clicked in the UI. Issue a one-time target reference for the turn; the model returns replacement text only and cannot alter IDs, anchors, quote snapshots, or other fields. The card shows original text, proposed revision, and a diff. Shared comments on quote blocks resolve to the underlying annotation. When selected text comes from the PDF body, offer a revision annotation or Markdown draft and state clearly that the PDF body is unchanged. Deletion, auto-apply, and arbitrary file-path saves are not exposed.

### 27-S Bringing Subscription Accounts Into the Same Acceptance Flow

Integrate after the API single-annotation workflow passes. For ChatGPT, validate direct authorization first, then run the same fixtures for citations, tools, and cancellation. For Google, independently verify whether the official agent can be confined to permitted scope, and forbid turning it into an arbitrary inference proxy. Login failures on one channel never affect the other, and readers can always disconnect and switch back to a manually chosen API.

- Test Windows and Linux separately for clean install, canceled login, restart, token-refresh failure, disconnect, quota limits, and packaging. The main process validates IPC sender, request ID, and payload size. Disallow plaintext fallback when OS secure storage is unavailable. Exclude desktop SDKs from the Web bundle.
- For agents with built-in tools, place synthetic samples and out-of-scope canary files in an isolated working directory to verify reads, writes, commands, external tools, and cancellation. Prompts, read-only labels, or permission dialogs alone are insufficient to ship; disable the entire agent channel if boundaries cannot be guaranteed. Re-verify eligibility, scopes, and client versions against the official links in [Community Research](research-subscription-assistant.md) before release.

### 27-C PDF Body-Text Editing Feasibility Validation

27-A already generates PDF copies with native annotations via `pdfInteropClient.ts`, `pdfInteropWorker.ts`, and `exportPdf.ts`, saved to a user-chosen destination. Bookmarks and notebook blocks stay in the app and Markdown exports. App undo never modifies an already-exported file.

The current `pdf-lib` library lacks a general API for replacing page body text. 27-C independently evaluates candidate editing engines for license, bundle size, font embedding, platform support, and layout fidelity. Round 1 tests only short single-column sentences in English and Chinese, verifying that old text is removed from the content stream, new text is searchable and copyable, untouched areas remain visually identical, links still work, and the original file's hash is unchanged. Scanned pages, complex layouts, signed/encrypted files, missing glyphs, or text overflow fall back to revision suggestions. Failure to pass samples blocks shipping body-text editing without blocking 27-A/B.

## 5. Data, Backup, and Sync

| Data | Key and lifecycle | Workspace backup | Cloud sync |
| --- | --- | --- | --- |
| v7 `conversations` | `id`, indexed by document ID and `updatedAt`; never split by question type | Included | No |
| v7 `conversationMessages` | `[conversationId, seq]`, with citation snapshots and bounded receipts | Included; strip action permissions and credentials | No |
| v7 `notebookPages` | Stable document key for document pages, standalone ID for free pages; blocks have stable IDs and ordering | Included | Per-block merge |
| v8 `assistantProposals` | `id`, indexed by conversation and message; stores revision, selection, state, and result IDs | No (keep only static summary in messages) | No |
| Applied annotations, bookmarks, notes | Keep existing schemas with optional `origin` | Included | Follow each record's existing sync rules |
| Connection state, capabilities, disclosures, access tokens | Separate connection from auth scope; tokens in OS secure storage | Exclude all new connection secrets | No |

- Migrate in `db.ts` via `oldVersion < 7` and `oldVersion < 8`, covering fresh installs, v6→7, v7→8, and v6→8 while preserving existing documents, indexes, and `paperLinks`. Update version assertions in `tests/phase23Db.test.ts` and `tests/phase29Storage.test.ts` while retaining existing migration checks.
- Follow Phase 25 O2. Because backup and sync currently share workspace snapshot logic, separate local-backup and remote-sync allowlists in `backup.ts` and `syncMerge.ts`. Validate inputs before restore, remain readable on older backups lacking new fields, and import conversations as viewable/continuable only—never restore executable proposals. Clearly warn before export that conversations contain quotes and reader-attached material.
- Merge notebook pages by per-block version with deterministic tie-breaking on equal timestamps. Both pages and blocks carry tombstones; order conflicts resolve by position and stable ID. Never transmit conversation content or executable proposals to remotes. Detect risk of older clients dropping new fields; prompt to upgrade and pause overwrites when incompatible sync schemas collide.
- Before deleting a document, warn that its conversations and proposals will also be deleted and cancel active requests. Manually saved notes keep snapshots and mark their source as missing. Deleting a conversation never deletes annotations. Logs record only protocol, error codes, latencies, and counts—never text, keys, or login URLs.

## 6. Work Packages and Acceptance

Use [Delivery Order and Acceptance](25-27-ai-first.md#delivery) as the unified schedule. Items 01–03 connect an API and build the continuous chat sidebar; 04–07 add paper reading, figures, tools, and session restore; 08–09 deliver single-item annotation early; 10–12 deliver the notebook, batch actions, and text revisions. Subscription accounts and PDF body editing validate independently. The criteria below govern acceptance across rounds.

**Testing and evidence**

- Maintain three protocol fixture classes: tool-capable, text-only, and malformed/interrupted streams, covering cross-chunk UTF-8, interleaved arguments, duplicate calls, injected text, out-of-scope reads, document switches, offline drops, quota exhaustion, and late events after cancellation. CI never uses private keys or files. Record live-service results per date, platform, model, and capability; mark untested items as unknown.
- Write-regression tests cover repeated quotes on the same page, cross-column text, missing text layers, two panes showing the same PDF, manual edits before undo, concurrent confirmation from two windows, sync races, storage quota errors, immediate restart after commit, and backup-import replay attempts. Verify exported copies in an external viewer for anchor accuracy and Chinese annotations.
- Keep original phase performance budgets: Ask seam and notebook seam each add `≤ 512 B`, and 27-A adds `0 B` to first load. Lazy chunks stay within `≤ 24 / 16 / 30 / 10 kB gzip` for Ask UI, assistant core, notebook, and proposals respectively. First-load JS `< 500 kB`; entry CSS `≤ 132,960 B`. Retrieval over 2,000 passages `≤ 20 ms`; resolving a 20-item preview on loaded pages `≤ 30 ms` (track cold page loads separately). Zero extra PDF canvas redraws during streaming and preview. Verify en / zh-CN, all three themes, keyboard navigation, reduced motion, and `≤ 760px` layouts.
- Run corresponding Vitest suites per package. Before merging a phase, run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:perf`, registering new perf cases in the script. Record protocol fixtures, migration results, interaction screenshots, actual bundle sizes, and failed checks. Any account channel, model, or body-editing feature that fails verification must not appear in the available-features list.
