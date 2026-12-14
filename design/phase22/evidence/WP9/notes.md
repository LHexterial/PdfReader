# WP9 · Glossary panel and term peek — Evidence & Notes

**Branch:** `phase22/wp9-glossary`
**Status:** Implemented & verified (direct architect completion under user's one-time Codex quota exception)

## 1. Delivered Scope

- **Glossary view request store** (`src/store/glossaryView.ts`):
  - Small external store (~782 B lazy chunk) providing `openGlossary({ documentId?, termIds?, editTermId?, addDraft? })`, `useGlossaryRequest()`, `consumeGlossaryRequest()`, `getOutlineMode()`, `setOutlineMode()`, and `useOutlineMode()` (backed by `sessionStorage` per document, non-synced).
  - Keeps `GlossaryPanel.tsx` lazy for all callers (WP9 selection action, "Using your glossary" links, TermPeek `E` key, WP10 palette commands).
- **Glossary runtime** (`src/components/learning/GlossaryRuntime.tsx`, replacing WP1 stub):
  - Mounts `useGlossaryRuntime()` from WP5.
  - Opens LeftSidebar › Outline › Glossary whenever `openGlossary()` fires.
  - Registers `TermPeekHandler` via `registerTermPeekHandler`: opens hover peek `{ kind: 'term', termId, documentId }` for the active document (gated by **G** in WP2 `GlossLayer`) and closes via `schedulePeekClose()`.
  - 5 s term scan scheduler (`GLOSSARY_SCAN_DELAY_MS = 5000`): dynamically loads `createPageTextSource` and `scanDocumentTerms` when `docMeta.glossary?.algorithm !== 1`, passing `findReferencesPage(outline)` (matches `references|bibliography|参考文献` across PDF or inferred outlines) and applying results with `applyDetection`; otherwise calls `restoreDefinitionPositions` in idle time. Aborts cleanly on document switch/close.
- **Term peek** (`src/store/usePeekStore.ts`, `src/components/viewer/PeekCard.tsx`, `src/components/viewer/TermPeek.tsx`, `src/components/viewer/peek.css`):
  - Added `{ kind: 'term'; termId: string; documentId: string }` to `PeekSubject` and `PinnedPeek['subject']`, updated `sameSubject` and `pinPeek` (respects `MAX_PINNED_PEEKS = 3` per window).
  - Lazy `TermPeek.tsx` renders in a 280px card (R9): term (sans `--text-sm` 560), expansion (serif `--text-md`), translation (serif `--muted`), `First defined on p. N` folio button, `Enter`/`P`/`E`/`Esc` keyboard shortcuts, `glossary.peekKeys`, `glossary.peekAria`, and `useOnceHint('term-peek')` (`glossary.hintPeek`).
  - `PeekCard.tsx` passes a reactive `labelId` to `TermPeek` so `PeekCard` has zero static dependency on `useGlossary.ts` or `terms.ts`.
  - Motion uses `float-rise` in / `float-away` out (`.presence[data-presence="closing"] > .term-peek`), disabled under both reduced-motion paths.
- **Outline › Glossary switcher & panel** (`src/components/layout/LeftSidebar.tsx`, `src/components/layout/GlossaryPanel.tsx`, `src/components/layout/glossary.css`):
  - `LeftSidebar.tsx` renders `TextSwitcher` (`glossary.switcher`: `glossary.contents` / `glossary.tab`) ONLY when the document has ≥ 1 effective term or Glossary mode is active; computes term presence from `docMeta.glossary` + `preferences.glossary` without statically importing `useGlossary.ts` or `terms.ts`.
  - When hidden (no terms), Outline tab DOM and layout remain identical to v0.12.
  - Lazy `GlossaryPanel.tsx` + `glossary.css` implements R4 back-of-book rows (serif term, sans muted expansion, translation or `—`, page ref jump, `from p. N` for detected rows, letter headings `A–Z`/`#`), filter + `termIds` filter banner, `+ Add term` and inline 3-field edit (`Enter` saves, `Esc` cancels, `Tab` navigates, `--dur-2` field fade-in), `⋯` menu (`Use in all documents` / `Used in all documents`, animated undoable `Remove`), single bottom `Detected · may be incomplete` note when any unedited detected row exists, `<EmptyState>` with `EmptyGlossaryIllustration`, and `No terms match`.
- **Add to glossary & AI translation notes** (`src/components/translation/SelectionAnnotationActions.tsx`, `src/components/translation/GlossaryUsedNote.tsx`, `src/components/translation/TranslationCard.tsx`, `src/store/bilingualTranslation.ts`, `src/components/translation/PageBilingualPanel.tsx`):
  - Selection popover adds the `Glossary` icon button (`glossary.addSelection`) for 1–6 word selections ≤ 80 chars, calling `openGlossary({ documentId, addDraft })` and dismissing the popover.
  - `GlossaryUsedNote.tsx` renders quiet sans `--text-xs` `glossary.used` (`aria-label` `glossary.usedAria`), filtering GlossaryPanel on click; added as a single element in `TranslationCard.tsx` (without touching `TranslationActions`) and under glossary-backed AI paragraphs in `PageBilingualPanel.tsx`.
  - `PageBilingualPanel.tsx` renders `.glossary-outdated` (`glossary.outdated` · `glossary.translateAgain`) fading in with `--dur-3`, reactively re-checking cached `outdated` flags when document/desk glossary changes without auto-retranslating; clicking *Translate again* calls `translateParagraph(paragraph, true)` which keeps the previous translation visible until new streaming deltas arrive.

## 2. Bundle & Audit Measurements

| Metric | Value | Limit / Notes |
| --- | --- | --- |
| Entry JS (`dist/assets/index-*.js`) | **220,391 B** (`73.02 kB` gzip) | `-27,747 B` vs WP0 baseline (`248,138 B`); `+865 B` vs WP8 (`219,526 B`) due to `bilingualTranslation.ts` refresh support (~250 B) + Vite `__vite__mapDeps` manifest entries for new lazy chunks |
| Entry CSS (`dist/assets/index-*.css`) | **128,419 B** | **+0 B** vs WP8 (budget: +0 B, hard limit ≤ 132,960 B) |
| `GlossaryPanel` chunk | **8,565 B** (`2.95 kB` gzip) | ≤ 10 kB gzip |
| `glossary.css` chunk (lazy) | **7,386 B** | Lazy-loaded on demand |
| `TermPeek` chunk (lazy) | **3,025 B** | Lazy-loaded inside `PeekCard` |
| `GlossaryRuntime` chunk (lazy) | **3,855 B** (`1.95 kB` gzip) | Lazy-loaded via `LearningRuntime` |
| `glossaryView` chunk (lazy) | **782 B** | Lazy shared request store |
| `dist/index.html` / `CORE_ASSETS` | 0 Phase 22 glossary/terms chunks | Verified clean |
| `design/phase22/tools/contrast.py` | 47 pairs, **0 failing** | Pass |
| `design/phase19/tools/spacing-audit.mjs` | **38 off-grid pixel values (0 unmarked)** | No ratchet growth |

## 3. Deviations & Notes

1. **`tests/phase13Peek.test.tsx` line 220**: Narrowed `item.subject.kind === 'internal' ? item.subject.target.pageNumber : undefined` because `PinnedPeek['subject']` now includes `{ kind: 'term' }`.
2. **`src/store/bilingualTranslation.ts`**: Added optional `refresh` parameter to `translateParagraph` (so old translation stays visible while retranslating and passes `{ refresh: true }` to WP5's `translatePageParagraph`) and a 4-line `patchParagraphTranslation` helper so `PageBilingualPanel` can mark currently-displayed paragraphs `outdated` reactively when the reader edits a term in the left sidebar.
3. **`.glossary-row` vertical gap**: Used `gap: 0 var(--space-3)` instead of `2px var(--space-3)` in `glossary.css` so the Phase 19 spacing audit ratchet stays strictly at 38 off-grid values without growth.
4. **Browser screenshots & CLS/hit-audit**: Consolidated headless Firefox WebDriver BiDi visual capture and live CLS/hit-audit walk will run in WP11 across all Wave 2–4 surfaces.

## 4. Verification

- `npx tsc --noEmit`: pass (0 errors)
- `npm run build`: pass (0 warnings)
- `tests/phase22Guards.test.ts`: 90/90 passed (0 skipped)
- `tests/phase22Glossary.test.tsx`: 7/7 passed
- `tests/phase22TermPeek.test.tsx`: 5/5 passed
- Full Vitest suite (`VITEST_MAX_WORKERS=6 npx vitest run`): 3 consecutive passes (135 files, 1,718 passed).
