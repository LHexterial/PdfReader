# Phase 32 WP6 · Security policy

2026-12-28 · [Policy](../../../desktop/lib.cjs) · [Runner](../tools/policy.mjs) · [Regression tests](../../../tests/phase32Policy.test.ts)

**WP6 passed.** No violation in any run, so the policy is enforced without a report-only release.

## Where it lives

One string in `desktop/lib.cjs`, as written in the plan. The desktop app protocol sends it as a header with every file, so workers are covered too. The production build writes it as the first element of the page head. On the web the `meta` tag governs the page and what it may start. A worker loaded from the network takes its rules from its own response, so a host that wants the same cover there must send the header. The development server has no policy, because hot reload needs an inline script and a websocket.

## Runs

Chromium 150 (Electron 43), headless, with a new profile per run. The desktop runs start the real `desktop/main.cjs`. All external services were mocks. A browser ignores report-only in a `meta` tag, so the report pass sends the policy as a header.

| Shell | Mode | Checks passed | Violations while reading |
| --- | --- | ---: | ---: |
| Web | Report only | 42 | 0 |
| Web | Enforced | 47 | 0 |
| Desktop | Report only | 38 | 0 |
| Desktop | Enforced | 43 | 0 |

| Feature | What was checked |
| --- | --- |
| PDF decoders | JPEG 2000 and JBIG2 through WebAssembly, by pixel colour and without the script fallback. ICC on the web |
| CJK text | A Chinese font that isn't embedded, with its character map fetched |
| Lookup | Dictionary, recordings, MyMemory |
| AI | Connection tests for OpenAI, DeepSeek, OpenRouter and a loopback address like Ollama's, a streamed translation, and an answer with a table and KaTeX with its fonts |
| Crop and export | An area dragged on the page and sent as an image, an annotated PDF downloaded |
| Sync | WebDAV and Gist, each writing a snapshot. The app has no folder sync |
| Service worker | A reload with the server stopped (web) |

After those checks each run injects an inline script, an inline handler, a remote script, a frame, an object, a base address and `eval` in the page and in a worker. When enforced, all were refused and no request left the page. Reports from the page and the worker both reached the collector, so silence in the first part is meaningful.

## Found on the way

- **Recordings at plain `http:` addresses** broke `media-src`. `audioAddress` now asks for the `https:` copy. If the host has none, speech takes over as before.
- **ICC colour on the desktop, not caused by the policy.** pdf.js turns its ICC decoder off when the page address isn't http(s), so the desktop uses approximate conversion for those colours. It did so in report-only mode as well. Left unchanged.

## Not covered

The packaged Windows build (it uses the same two files), Firefox and Safari, and the live services themselves. First-load JavaScript measures 766,381 B.

## Reproduce

```sh
npm run build
node design/phase32/tools/policy.mjs
```

All four runs together take about six seconds.
