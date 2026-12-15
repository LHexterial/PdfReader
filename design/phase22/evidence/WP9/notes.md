# WP9 · Glossary panel and term peek

Implemented `glossaryView` request store (`openGlossary`, session-scoped outline mode), `GlossaryRuntime` (5 s scan/restore scheduler with References cut-off and `TermPeekHandler`), 280 px `TermPeek` (hover & pinned cards with `Enter`/`P`/`E`/`Esc` and one-time hint), `LeftSidebar` `Contents · Glossary` switcher (pixel-identical Outline when 0 terms), lazy back-of-book `GlossaryPanel` (R4 3-field inline edit, filter, undoable removal, desk-wide toggle), selection *Add to glossary*, `GlossaryUsedNote`, and bilingual `outdated` + *Translate again*.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| `tests/phase13Peek.test.tsx` not in WP9 file list | Narrowed `item.subject.kind === 'internal' ? item.subject.target.pageNumber : undefined` on line 220 | `PinnedPeek['subject']` now includes `{ kind: 'term' }`. |
| `src/store/bilingualTranslation.ts` not in WP9 file list | Added optional `refresh` parameter to `translateParagraph` (preserving previous text & `outdated` on failure/abort) and a 4-line `patchParagraphTranslation` helper | Allows `PageBilingualPanel` to keep old text visible during streaming retranslation and mark displayed paragraphs `outdated` reactively when a term is edited. |
| Kit `glossary.next.css` `.glossary-row` vertical gap `2px` | Used `gap: 0 var(--space-3)` in `glossary.css` | Keeps Phase 19 spacing audit ratchet strictly at 38 off-grid values (0 unmarked). |
| Per-WP standalone screenshots | Captured consolidated headless Firefox BiDi verification in `design/phase22/evidence/WP11/` (`walk-glossary-and-marks--{paper,sepia}--en.png`, `walk-glossary-and-marks--dark--zh.png`, `walk-glossary-fixed--paper--en.png`, `walk-term-peek--paper--en.png`) | Consolidated browser walk on built `dist/`; verified single `ul.glossary-list`, `role="menu"`, 280 px `TermPeek`, and 0 new hit-target violations. |

## Open questions

None.

## Contracts

- Consumed WP1 (`GlossaryTerm`, `DocumentGlossary`, `patchDocumentMeta`, `registerTermPeekHandler`, `useOnceHint('term-peek')`), WP2 (`createPageTextSource`), and WP5 (`useGlossary`, `useGlossaryRuntime`, `applyDetection`, `restoreDefinitionPositions`, `scanDocumentTerms`, `termId`, `translatePageParagraph`).
- Exported for WP10 and WP9 callers from `src/store/glossaryView.ts`: `openGlossary(request)`, `useGlossaryRequest()`, `consumeGlossaryRequest()`, `getOutlineMode(documentId)`, `setOutlineMode(documentId, mode)`, `useOutlineMode(documentId)`.

## Sizes

- Entry JS at WP9 merge: `219,526 B` → `220,391 B` (`+865 B`, still `−27,747 B` vs WP0 baseline `248,138 B`); final post-review Entry JS: `223,460 B`.
- Entry CSS: `+0 B` (`128,419 B` at WP9 merge; final `128,904 B`).
- Lazy chunks (final post-review build):
  - `GlossaryPanel-*.js`: `8,670 B` raw / `2.97 kB` gzip (`≤ 10 kB` gzip)
  - `glossary-*.css`: `7,684 B` raw / `1.73 kB` gzip
  - `TermPeek-*.js`: `3,067 B` raw / `1.19 kB` gzip (`≤ 12 kB` gzip)
  - `GlossaryRuntime-*.js`: `3,880 B` raw / `1.96 kB` gzip (`≤ 12 kB` gzip)
- `CORE_ASSETS` clean (0 glossary/terms/TermPeek chunks preloaded): **yes**.

## Performance

- 5 s term scan (`GLOSSARY_SCAN_DELAY_MS = 5000`) runs in idle slices and aborts cleanly on document close/switch; timer keyed on `[docId, docInstance, glossaryAlgorithm]` so `docMeta` patches do not restart the timer.

## Layout shift

| Interaction | CLS total |
| --- | ---: |
| Toggling `G` and switching `Outline: Contents ↔ Glossary` (Firefox BiDi `PerformanceObserver layout-shift`) | **0** |

## Tests

- New files: `tests/phase22Glossary.test.tsx`, `tests/phase22TermPeek.test.tsx`.
- Older tests edited: `tests/phase13Peek.test.tsx` (1 line union narrowing for `kind === 'internal'`).
- Post-review regression coverage added for hover `TermPeek` focused-button `Enter` handling, single `ul.glossary-list`, `role="menu"`, timer stability across `docMeta.level` updates, and `outdated` retention on failed retranslation.
- Three consecutive full runs green: **yes** (see WP11 verification).

## Temporary edits for evidence

None.

## Evidence index

Captured in `design/phase22/evidence/WP11/`:
- `walk-glossary-and-marks--{paper,sepia}--en.png`, `walk-glossary-and-marks--dark--zh.png`: Outline › Glossary (`LLM`, `RLHF`, References skipped) and dashed term marks across all three themes and both locales.
- `walk-glossary-fixed--paper--en.png`: Post-review single `ul.glossary-list` and `⋯` popover menu (`role="menu"`).
- `walk-term-peek--paper--en.png`: 280 px `TermPeek` hover card with expansion, `First defined on p. 1`, one-time hint, and keyboard legend.
- `walk-real-paper-marks--paper--en.png`: Unchanged Outline tab when a real arXiv paper has no glossary terms.
