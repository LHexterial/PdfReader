# WP10 · Entry points — Evidence & Notes

**Branch:** `phase22/wp10-entry-points`
**Status:** Implemented & verified (direct architect completion under user's one-time Codex quota exception)

## 1. Delivered Scope

- **Command Palette (`src/components/layout/shellActions.tsx`)**:
  - Added the 5 Phase 22 commands in the *Actions* group:
    1. `preview-words` (`palette.previewWords`, icon `WordKnown`, `needsDocument: true`, `dialog: true`): opens `openReviewDeck({ mode: 'preview', documentId, lemmas })` using `opened.docMeta.level.hardWords`, or dynamically imports `ensureReadingLevel` from `../learning/VocabularyRuntime` if `level` is not yet computed.
    2. `open-glossary` (`palette.openGlossary`, icon `Glossary`, `needsDocument: true`): dynamically calls `openGlossary({ documentId })`.
    3. `add-to-glossary` (`palette.addToGlossary`, icon `Glossary`, `needsDocument: true`): enabled only when a document is open and a 1–6 word selection ≤ 80 characters is active; dynamically calls `openGlossary({ documentId, addDraft })`.
    4. `suggested-glosses` (`palette.suggestedGlosses`, icon `GlossSuggest`, `stateKind: 'toggle'`, `pressed: state.suggestGlosses`): toggles `vocabulary.suggestGlosses`; defaults `glossTier` to `'cet6'` when turning on with `glossTier === undefined` and preserves `glossTier` when turning off (R14).
    5. `vocabulary-settings` (`palette.vocabularySettings`, icon `GlossSuggest`, `dialog: true`): opens Settings › Vocabulary (`commands?.openSettings('vocabulary')`).
  - Kept `VocabularyRuntime.tsx` and `glossaryView.ts` out of the entry chunk via dynamic `import()` inside `run`.
  - Verified all 5 Chinese labels match by pinyin initials through the existing `fuzzyMatch` matcher (`yxbwd`, `dksyb`, `jrsyb`, `jyzy`, `scsz`).
- **Shortcuts Reference (`src/components/layout/ShortcutsModal.tsx`)**:
  - Added the 5 new keys under *Translation & vocabulary*: **K** (`shortcuts.knowWord`), **S** (`shortcuts.saveWord`), **C** (`shortcuts.nextContext`), **J** (`shortcuts.jumpContext`), **E** (`shortcuts.termEdit`).

## 2. Bundle & Audit Measurements

| Metric | Value | Limit / Notes |
| --- | --- | --- |
| Entry JS (`dist/assets/index-*.js`) | **222,391 B** (`73.52 kB` gzip) | `-25,747 B` vs WP0 baseline (`248,138 B`); `+2,000 B` vs WP9 (`220,391 B`) because `shellActions.tsx` statically renders the 3 concept icon components (`WordKnown`, `Glossary`, `GlossSuggest`) and the 5 new action descriptors; well under total Phase 22 entry JS budget (`≤ 258,890 B`) |
| Entry CSS (`dist/assets/index-*.css`) | **128,419 B** | **+0 B** vs WP9 (hard limit ≤ 132,960 B) |
| `ShortcutsModal` chunk (lazy) | **3.85 kB** (`1.19 kB` gzip) | Lazy |
| `dist/index.html` / `CORE_ASSETS` | 0 Phase 22 data/runtime chunks | Verified clean |
| `design/phase22/tools/contrast.py` | 47 pairs, **0 failing** | Pass |
| `design/phase19/tools/spacing-audit.mjs` | **38 off-grid pixel values (0 unmarked)** | No ratchet growth |

## 3. Verification

- `npx tsc --noEmit`: pass (0 errors)
- `npm run build`: pass (0 warnings)
- `tests/phase22EntryPoints.test.tsx`: 5/5 passed
- `tests/phase22Guards.test.ts`: 90/90 passed (0 skipped)
- Full Vitest suite (`VITEST_MAX_WORKERS=6 npx vitest run`): 3 consecutive passes (136 files, 1,723 passed).
- Browser screenshots (`palette-learning--{paper,dark}--{en,zh}.png`, `shortcuts-vocabulary--paper--{en,zh}.png`) captured in consolidated headless Firefox BiDi walk during WP11.
