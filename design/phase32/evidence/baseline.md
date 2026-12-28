# Phase 32 WP1 · Post-B5 baseline

2026-12-28 · App revision `7160f5bf` · [Measurements and script inventory](baseline.json)

**WP1 passed.** Two fresh Chromium processes agreed on counts and request bytes. The largest timing spread across all six series was 6.34% (maximum divided by minimum minus one). The WP3 target of at most two rebuilt blocks remains open.

## Streaming an answer

| Ending length | Process A, ms/update | Process B, ms/update | Spread | React block elements rebuilt | DOM blocks changed |
| ---: | --- | --- | ---: | ---: | ---: |
| 1,000 | .052 / .053 / .054 | .054 / .054 / .054 | 3.85% | 10 | 1 |
| 5,000 | .123 / .126 / .123 | .126 / .125 / .126 | 2.44% | 50 | 1 |
| 10,000 | .221 / .215 / .220 | .224 / .221 / .225 | 4.65% | 100 | 1 |
| 20,000 | .410 / .418 / .421 | .424 / .436 / .425 | 6.34% | 200 | 1 |

The current parser processes the entire answer on each update. React preserves most DOM nodes. WP3 should check both parsing work and DOM stability.

- Production React, 500 CSS px chat container, 100-character English paragraphs with emphasis, code and citations. Each batch appends ten 32-character chunks ending at the stated length. Timing includes synchronous React rendering and forced layout. Paint, PDF rendering, network and the rest of the chat are excluded. The 4 ms full-frame target needs separate verification.
- After 24 warm-up batches per length, each of three interleaved series reports the median of 15 samples of 100 updates. Pooling short measurements and fixing CPU affinity reduced clock and scheduling noise seen in pilot runs.
- Separate probe for the last 32 characters compares the pure B5 component's top-level element identities and counts distinct blocks touched by a MutationObserver. Adapt this probe when the component gains state or changes structure.

## First-load JavaScript

The [R38 guard](../../../tests/phase6Pwa.test.ts) counts **766,371 B** of uncompressed JavaScript, 93 B below its 766,464 B ceiling. All 49 scripts and script preloads total 911,398 B, including the excluded en and message chunks. Keep the baseline flat in WP2. This measures payload size only.

## Request body in UTF-8 bytes

| Web reader | System | Tools | History | Question | Sources and wrapper | Envelope | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Permission pending | 883 | 4,694 | 0 | 25 | 0 | 111 | 5,713 |
| PDF allowed, lazy read | 1,373 | 7,792 | 0 | 25 | 0 | 111 | 9,301 |
| PDF allowed, follow-up | 1,373 | 7,792 | 1,091 | 25 | 3,562 | 113 | 13,956 |

The same question goes through requestReply and the provider serializer. The follow-up reuses six synthetic 500-character passages and one previous turn with a 1,000-character answer. System and question count JSON string values, tools count the array, history counts serialized message objects, and sources count the extra encoded user content. The envelope includes all remaining punctuation, roles and options. These are first requests to a fixture provider, excluding HTTP headers and provider-specific options. No API key, real document or external service is involved.

## Reproduce

From the repository root on Linux with a display, Node 26 and Electron 43 (Chromium 150), on an idle machine. This run used an Intel Core Ultra 7 255HX. Adjust CPU numbers to match the host and set ELECTRON if the executable differs from electron43.

```sh
npm run build
taskset -c 2,3 node design/phase32/tools/baseline.mjs > /tmp/wp1-a.json
taskset -c 2,3 node design/phase32/tools/baseline.mjs > /tmp/wp1-b.json
```

The [runner](../tools/baseline.mjs) reads dist and builds a separate temporary [fixture](../tools/baseline.jsx). The [Electron process](../tools/baseline.cjs) blocks network requests. The saved JSON combines the two runs under processRuns and records the identical fields once.
