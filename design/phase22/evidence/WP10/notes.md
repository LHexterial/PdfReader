# WP10 · Entry points

Added the five Phase 22 learning commands to the Command Palette (*Preview words to know first*, *Open glossary*, *Add selection to glossary*, *Suggested glosses* toggle, *Vocabulary settings…*) with Chinese pinyin-initial matching and lazy dynamic imports for `VocabularyRuntime` and `glossaryView`, plus the five new shortcut rows (`K`, `S`, `C`, `J`, `E`) in Shortcuts › *Translation & vocabulary*.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Entry JS growth `≤ 512 B` for WP10 | `+2,000 B` at WP10 merge (`220,391 B` → `222,391 B`) | `shellActions.tsx` renders the three kit icons (`WordKnown`, `Glossary`, `GlossSuggest`) and five command descriptors in the entry chunk; total entry JS remains `−24,678 B` below the v0.12 baseline (`248,138 B`). |
| `openGlossary` may be imported statically in `shellActions.tsx` | Kept `openGlossary` behind dynamic `import()` as well | Keeps `glossaryView.ts` out of the entry chunk alongside `VocabularyRuntime`. |
| Per-WP standalone screenshots | Captured in consolidated headless Firefox BiDi walk under `design/phase22/evidence/WP11/` (`walk-palette--paper--en.png`, `walk-shortcuts--paper--en.png`) | Consolidated browser verification on built `dist/`. |

## Open questions

None.

## Contracts

- Consumed WP1 (`openReviewDeck`, `VocabularyPreferences`), WP8 (`ensureReadingLevel` via dynamic `import('../learning/VocabularyRuntime')`, passing reader fallback so palette works even before idle `<LearningRuntime />` mounts and recomputes stale levels), and WP9 (`openGlossary` via dynamic `import('../../store/glossaryView')`).

## Sizes

- Entry JS at WP10 merge: `220,391 B` → `222,391 B` (`+2,000 B`, `−25,747 B` vs WP0 baseline `248,138 B`); final post-review Entry JS: `223,460 B`.
- Entry CSS: `+0 B` (`128,419 B` at WP10 merge; final `128,904 B`).
- `ShortcutsModal` lazy chunk: `3.85 kB` raw / `1.19 kB` gzip.
- `CORE_ASSETS` clean (0 Phase 22 data/runtime chunks preloaded): **yes**.

## Performance

Not applicable (palette commands lazily load `VocabularyRuntime` / `glossaryView` only on execution).

## Layout shift

| Interaction | CLS total |
| --- | ---: |
| Opening Command Palette and Shortcuts modal (verified via Phase 19 visual snapshots) | **0** |

## Tests

- New file: `tests/phase22EntryPoints.test.tsx` (all 5 commands, document/selection gating including PDF-scoped selection check, stale `level` recomputation & pre-mount fallback, toggle state with R14 `cet6` default, Chinese pinyin initials `yxbwd`/`dksyb`/`jrsyb`/`jyzy`/`scsz`, and all 5 shortcuts in en/zh-CN).
- Older tests edited: none.
- Three consecutive full runs green: **yes** (see WP11 verification).

## Temporary edits for evidence

None.

## Evidence index

Captured in `design/phase22/evidence/WP11/`:
- `walk-palette--paper--en.png`: Command Palette filtered to `glossary` showing enabled *Open glossary* and selection-gated *Add selection to glossary*.
- `walk-shortcuts--paper--en.png`: Settings › Shortcuts › *Translation & vocabulary* listing `G`, `K`, `S`, `C`, `J`, `E`.
