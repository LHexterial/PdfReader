# Phase 32 WP5 · Prompt and PDF context

2026-12-28 · [Builder](../../../src/core/assistant/context.ts) · [Request fixtures](../../../tests/phase32Requests.test.ts) · [Context tests](../../../tests/phase32Context.test.ts)

## Extraction and comparison

Before extraction, six synthetic HTTP bodies were captured on WP4 (`018661f2`). After extraction (`8d3e2e57`) all six lengths and SHA-256 digests matched. The cases cover plain chat, a PDF follow-up, a crop, direct navigation and both rounds of a view lookup. The same regression snapshots still pass with the larger limits.

The fixed comparisons used the same offline inputs on the extraction commit and the expanded implementation. They measure evidence available to the model. Assessing generated answers is part of the separately approved model test after WP6.

| Question or fixture | Before | WP5 |
| --- | --- | --- |
| What does page 6 say about the pilot? | 24 of 30 paragraphs. Neither pilot fact reached the model. | 30 paragraphs in order. Both the fact after character 4,200 in paragraph four and the last paragraph were present. |
| Search for “pilot” across the page break | Both hits and the heading, plus unrelated paragraphs. Missing the sentence before the first hit. | Both hits, the Methods heading, the preceding and following sentences. Five distinct sources with linked IDs. |
| 55 completed pairs with 1,000-character answers | 20 pairs retained | 47 pairs within the 48,000-character budget |

## Decisions and limits

- Full-page reads use all text returned by the layout extractor, in column order. Page and rectangle stay attached to each local paragraph. The service receives text, page and a source ID. Scanned pages still need OCR.
- Search ranks up to 12 matches. Neighbours, headings and named-section results can make the total source count larger. Shared paragraphs have one ID per result. Detected headings can be absent. Previously shared crops are still excluded from later requests. Phase 34 owns generated figure history.
- Whole conversation pairs are retained newest first. Following an explicit size rejection, the builder drops the oldest half of the available pairs, rounded up, for one retry within the same question clock. It preserves the user question, active tool rounds, PDF sources and tool definitions. No resend occurs after partial output or when there is no history to remove. The reader sees a receipt, and local messages remain intact.
- Each logical model attempt records numeric UTF-16 lengths for system text, history, current question, source payload, image URLs, tools and round data. Counts exclude the transport envelope. Usage totals are recorded only when supplied. The storage allowlist discards unrecognized fields. Connection-level streaming fallback belongs to the same logical attempt.
- First-load JavaScript measured 766,359 B against [WP1](baseline.md) at 766,371 B. No threshold changed.

Run the offline checks from the repository root with `npm test -- tests/phase32Requests.test.ts tests/phase32Context.test.ts tests/phase7Ui.test.tsx tests/phase31Grounding.test.ts`. The sidebar test verifies the omission receipt and preservation of the local chat.
