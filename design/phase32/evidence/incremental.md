# Phase 32 WP3 · Streaming answers

2026-12-28 · [WP1 reference](baseline.md) · [Measurements](incremental.json) · [Regression tests](../../../tests/phase32Stream.test.tsx)

## Correctness

Each parser step records the last line it inspected and the number of blocks it produced. A change invalidates the first dependent step and everything after it. This includes a header waiting for a table divider, a display formula waiting for a closing delimiter across paragraphs, and a fence that changes from code to math. Unchanged blocks retain their object identity and line-based keys. Each mounted answer holds one local snapshot. React skips unchanged block views.

The incremental result matched a fresh parse at every update of 200 seeded stream partitions. The test also edits and truncates at each UTF-16 offset, including CRLF pairs and a surrogate pair. A separate local check compared 20,000 randomized replacements across mixed delimiters. A text selection survived a paragraph becoming a table below it in jsdom and survived all 20 frame samples in Chromium.

## Component timings

Median of six series, in milliseconds per 32-character update. Both measurements include synchronous rendering and forced layout. The last column counts actual top-level block view executions on the final update, measured with a temporary build-only counter. WP1 counted rebuilt React elements.

| Ending length | WP1 | WP3 | WP1 rebuilt | WP3 rendered |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 0.054 | 0.046 | 10 | 1 |
| 5,000 | 0.1255 | 0.056 | 50 | 1 |
| 10,000 | 0.221 | 0.073 | 100 | 1 |
| 20,000 | 0.4225 | 0.1085 | 200 | 1 |

At 20,000 characters the six WP3 batch estimates ranged from 0.105 to 0.118 ms, a 12.4% spread. The median fell about 74% relative to WP1. In a separate check, each Chromium process appended ten chunks on consecutive animation callbacks from 19,680 to 20,000 characters. Each callback spent 0.2–0.8 ms in rendering and layout, with one or two block views executed. The 625-update identity test also observed at most two new block objects per update.

These measurements cover the WP1 prose fixture. They exclude paint, PDF work and model latency. A large insertion, a change to earlier content or a newly closed formula can invalidate more blocks. Splitting and comparing lines still scales with answer length. The production first-load script set stayed at 766,371 bytes and all three fixture request bodies matched WP1 in size.

## Reproduce

Follow the [WP1 commands](baseline.md#reproduce) with the updated runner. Chromium now uses an offscreen window so animation callbacks run without a visible window. The counter is injected only into the temporary fixture. For the original WP1 probe use revision `a08bbaa3`.
