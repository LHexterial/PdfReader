# WP8 · Vocabulary settings, suggestions and reading level

Implemented `VocabularyRuntime` (known-word sync, lazy tier publishing on demand, one-time G-off hint, 10s reading-level scheduler, `ensureReadingLevel`), Settings › Vocabulary with Known-words import/export/clear, R15 Lookup footer (`TranslationActions`), `K`/`S` shortcuts, Document details Reading level + Words to know first (`ReadingLevel.tsx`), and desk-card band labels (`WelcomeScreen.tsx`).

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Lookup footer buttons labelled "Save word" and "I know this" | Rendered `Save word <kbd>S</kbd>` and `I know this <kbd>K</kbd>` (matching board.js) | Keeps the existing icon button's exact accessible name `"Save word"` unique for legacy tests while displaying the shortcut hints per R15. |
| Kit `level-rule.next.css` uses `border-radius: 1px` on `.level-marker` | Used `var(--radius-full)` | Matches Phase 16 radius token guard (same as WP6). |
| Reading level row imports `ReadingLevel` icon from `../icons` | Imported `GlossSuggest`, `WordKnown`, `ReadingLevel` from `../icons` | Kept all three kit icons on the barrel; `wordTiers` and `tierMeanings` remain in lazy chunks and total entry JS stays 28.6 kB below the v0.12 baseline. |

## Open questions

None.

## Contracts

- Consumed WP1 (`VocabularyPreferences`, `ReadingLevel`, `patchDocumentMeta`, `wordMarkSources`), WP2 (`createPageTextSource`, `peekPageText`, `loadPageText`), WP4 (`useKnownWords`, `attachKnownHistory`, `setKnownVocabulary`, `loadWordTiers`, `loadTierMeanings`, `createTierSource`, `parseKnownList`, `scanReadingLevel`, `isStale`), and WP1 `openReviewDeck`.
- Exported for WP10 from `src/components/learning/VocabularyRuntime.tsx`:
  - `ensureReadingLevel(documentId: string): Promise<ReadingLevel | undefined>` (reuses any in-flight scan; reach via dynamic `import()` from `shellActions.tsx`).
  - `useReadingLevelComputing(documentId?: string): boolean`.

## Sizes

Measured via `npm run build` at `42c500a` → WP8:

- Entry JS: `215,995 B` → `219,526 B` (still `−28,612 B` vs v0.12.0 baseline `248,138 B`; delta reflects the three kit icons from `src/components/icons/index.tsx` and K/S shortcut guards).
- Entry CSS: `128,419 B` → `128,419 B` (+0 B).
- New lazy chunks:
  - `VocabularySettings-*.js`: 9.16 kB raw / 3.26 kB gzip (≤ 12 kB gzip budget)
  - `VocabularySettings-*.css`: 1.40 kB raw / 0.49 kB gzip
  - `KnownWordsImport-*.js`: 1.14 kB raw / 0.55 kB gzip
  - `VocabularyRuntime-*.js`: 7.44 kB raw / 3.53 kB gzip
  - `useKnownWords-*.js`: 3.13 kB raw / 1.58 kB gzip
  - `wordTiers-*.js`: 99.20 kB raw / 55.32 kB gzip (≤ 60 kB gzip)
  - `tierMeanings-*.js`: 211.60 kB raw / 94.56 kB gzip (≤ 160 kB gzip)
- `CORE_ASSETS` unchanged for Phase 22 lazy chunks / data packs: yes (`dist/index.html` preloads none of the above).

## Performance

- `wordTiers.json` and `tierMeanings.json` never load while `suggestGlosses` is off (`phase22Suggestions.test.tsx` verifies zero calls until enabled).
- Reading-level scan waits 10 s (`READING_LEVEL_DELAY_MS = 10_000`) and aborts on close/unmount.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Open Settings › Vocabulary, toggle controls, lookup footer, level row computing → value, desk card band | Pending consolidated browser verification pass (WP11) |

## Tests

- New files:
  - `tests/phase22Suggestions.test.tsx` (lazy tier loading, one-time G-off hint, R15 footer states, announceKnown payload, short-meaning fallback, K/S shortcut guards)
  - `tests/phase22VocabSettings.test.tsx` (all controls, R14 Off preserving glossTier, slider ordering, 1,000-line import with 37 bad lines, export, confirm clear)
  - `tests/phase22LevelView.test.tsx` (computing, too-few, meter aria/values, animate-once, reduced motion, preview launch, desk card band without numbers, 10s scheduler)
- Older tests edited: `tests/phase16Settings.test.tsx` (added `'Vocabulary'` to `categories` after `'Translation & AI'`) and `tests/phase21About.test.tsx` (updated tab count from 8 to 9 and About index to 8, per brief §5.3).
- Contrast passed: Phase 22 (47/47), spacing audit unchanged (38 off-grid values, 0 unmarked).
- Three full runs green: yes (see verification log).

## Temporary edits for evidence

None.

## Evidence index

Screenshots pending consolidated Firefox BiDi browser verification pass in WP11:
- `settings-vocabulary--{paper,sepia,dark}--{en,zh}.png`, `known-import-summary--paper--en.png`, `known-clear-confirm--paper--zh.png`
- `suggested-glosses--{paper,sepia,dark}--en.png`, `suggested-glosses-150--paper--en.png`
- `popover-footer--{unsaved,saved,known}--paper--en.png`, `know-this-tick--paper--en.png`, `know-this--reduced.png`
- `level-details--{paper,dark}--{en,zh}.png`, `level-computing--paper--en.png`, `level-board-vs-app.png`, `desk-band--paper--en.png`
