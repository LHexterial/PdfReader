# Phase 32 · Foundations

Revision 3 · [Engineering closeout](../reports/phase32/closeout.md) · [Overview](32-37-ai-workspace.md) · Six packages · Adds no new surface · **31-B5 accepted · [WP1 baseline](../design/phase32/evidence/baseline.md) recorded · WP2 and [WP3](../design/phase32/evidence/incremental.md) complete · WP4 verified · [WP5](../design/phase32/evidence/context.md) and [WP6](../design/phase32/evidence/policy.md) verified · All six packages complete**

## 1. What it does

| Today | After |
| --- | --- |
| Tables, nested lists and small headings appear as raw text | They are set properly, in chat and notebook |
| The whole answer is parsed again on every update | Finished blocks are parsed once and kept |
| An answer stops 60 s after it starts, even mid-sentence | It stops on silence, or after 10 minutes for the whole question |
| A reply cut by the model's length limit looks complete | It says so and offers *Continue*. Its tool calls don't run |
| Reading a page gives the model up to 24 paragraphs in order, up to 4,000 characters each | It gets the page |
| The app has no content security policy | It has one, in the browser and on the desktop |

## 2. Interface

- **Tables**: rules across, none down; 1px `--strong-line` under the head. Columns that are all numbers align right with tabular figures. A wide table scrolls inside itself and has a focus stop.
- **Cut-off answers**: the existing recovery line, with *The reply reached the model's length limit.* and *Continue*.
- **Long requests**: a receipt, *Earlier messages were left out to fit this model*.
- Nothing else changes in appearance.

## 3. Architecture

| Part | Change |
| --- | --- |
| [StudyResult.tsx](../src/components/translation/StudyResult.tsx) | Move `markdownBlocks` to `src/core/assistant/setText.ts`. Add tables, nested lists, h4–h6 (set as h3), `[words](#part)` as plain text until Phase 36 |
| Incremental blocks | `readBlocks(text, previous)` keeps the prefix whose parser dependencies precede the first changed line. Blocks have stable keys and a memoised view |
| [aiProvider.ts](../src/core/translation/aiProvider.ts) | A new `onEnd(reason)` option beside `onDelta` and `onCalls`: `'stop' \| 'length' \| 'tools' \| 'unknown'`. **The function still returns a string**, so B5's `Completion` type, its loop and its test transport keep their shape |
| [providerHttp.ts](../src/core/translation/providerHttp.ts) | `withTimeout` accepts `{ first, silence }` and hands the request a `touch()`. Dictionaries, connection tests and non-streaming requests keep a plain total |
| [chat.ts](../src/core/assistant/chat.ts) | One clock per question, passed to each round. It pauses while the reader is asked to confirm. If a round ends with `'length'`, its calls are recorded as skipped and never run |
| Context | `src/core/assistant/context.ts` builds every request: system text, history, sources, tools. `chatMessages` moves into it. Same content first, then the larger limits |
| [document.ts](../src/core/assistant/document.ts) | `read_page` returns the page in reading order. `search_document` returns 12 passages with neighbours and heading. Every paragraph is a source with page, region and quote |
| [main.cjs](../desktop/main.cjs), `index.html` | The policy below. A header from the app protocol on desktop, a `meta` tag on the web |

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' https: blob:; worker-src 'self' blob:;
connect-src 'self' https: http: blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

`connect-src` stays open because readers enter their own service addresses. The policy's job here is scripts and frames.

**Permissions don't change.** Reading a whole page needs the PDF access the reader already gives, and the permission text must say that whole pages may be sent.

## 4. Assets and motion

None. No new icon, drawing or animation.

## 5. Budgets

First load unchanged. Answer rendering: at most 4 ms per frame at 20,000 characters, and at most 2 blocks re-rendered per chunk. Request size is recorded, not limited, except by what the service accepts.

## 6. Work packages

| WP | Work | Touches B5 files | Check |
| --- | --- | --- | --- |
| 1 | **Fresh baseline**, taken after B5: render time by answer length, redraws, first load, request size by part. Save as `design/phase32/evidence/baseline.md` | No | Numbers repeat within 10% |
| 2 | Extract the parser unchanged, then tables, lists, headings | No | 79 existing checks passed before adding [12 parser and rendering cases](../tests/phase32SetText.test.tsx) |
| 3 | Incremental blocks | No | [200 chunkings, selection retention and timing](../design/phase32/evidence/incremental.md) |
| 4 | `onEnd`, first response, silence, one clock per question | Yes | Fake clock: 5 minutes of slow text succeeds, 60 s of silence fails, four rounds share 10 minutes, time spent confirming is free |
| 5 | The prompt builder, then fuller pages, search and history | Yes | [Six identical request bodies and fixed evidence comparisons](../design/phase32/evidence/context.md) |
| 6 | Security policy, report-only first, then enforced | No | [Every feature below with zero violations](../design/phase32/evidence/policy.md), on web and desktop |

**WP2 verification.** The shared [parser](../src/core/assistant/setText.ts) requires a matching divider directly below a header. Rows with a different column count end the table and remain readable. Nested lists support 16 levels below the root. The chat and notebook load [answer styles](../src/components/translation/StudyResult.css) independently. In Chromium, a 280 px component fixture kept wide tables scrollable and focusable in both contexts in light, sepia and dark themes. Numeric columns aligned right and the header rule measured 1 px. First-load JavaScript stayed at 766,371 B. Full suite 3,912 passed, 2 skipped. After separating the styles, 75 targeted checks passed.

**WP4 verification.** [Provider and agent tests](../tests/phase32Clock.test.ts) exercise the 180 s first response, 60 s of silence, five minutes of slow output, four rounds sharing 600 s of request time, and a one-hour wait for PDF confirmation. Text, reasoning and tool fragments count as progress. Empty events do not reset the timer. Non-streaming retries retain a fixed deadline.

A length marker ends the round immediately. Structured and written tool calls in that round are skipped, including complete calls preceding a fragment. Earlier successful actions retain their receipts and undo. The [sidebar test](../tests/phase7Ui.test.tsx) checks that *Continue* starts a new question, keeps the draft and uses the partial answer without replaying tool payloads. Only the cutoff flag is added to saved messages. Missing finish reasons remain unknown. Offline fixtures were used throughout.

The image analysis prompt now loads on demand. First-load JavaScript measured 766,198 B, down 173 B from WP1. The existing ceiling is unchanged.

WP4 and WP5 share files with B5. Keep the B5 regression suite green throughout.

WP6 must exercise: opening PDFs with WASM image decoders, CJK fonts, KaTeX, crop and export, every translation and dictionary provider, pronunciation audio, WebDAV or folder sync, the service worker, and the desktop build.

## 7. Acceptance and tests

All six packages are closed. Run `npm run test:phase32` for the offline reference and scripted service checks, plus the full project checks in the [closeout](../reports/phase32/closeout.md). Provider benchmarks remain independent. Phase 33 starts with WP1.

- Unit: parser golden files (tables with pipes in code, empty cells, CJK, RTL), 200 random chunkings, timeouts, an ending of every kind, requests too long for the service.
- A reply cut off in the middle of `go_to` moves nothing.
- "What does page 6 say about the pilot?" puts all of page 6 in the request, in order, each paragraph with its id.
- Component: a finished block keeps its DOM node while the next one streams. Text selected in it stays selected.
- Security: an injected inline script and an injected frame are both refused, on web and desktop.
- All Phase 31 tests pass. Notebook text that looked right before looks the same, except raw tables.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| The policy breaks a provider or decoder not covered | Report-only for a whole release if WP6 finds anything unexplained |
| Old notebook text containing `\|` turns into a table | A table needs a divider row directly under its head |
| More context makes a small model worse | The fixed questions are compared before and after. Limits are per part, so one can be lowered alone |
| A service has a small context window | One shorter resend, with a receipt |
| Some services send no ending at all | `'unknown'` is treated as complete, as today |
| Two-column or scanned pages read in the wrong order | Uses the app's existing layout reading. Scanned pages wait for 31-H3 |
