# WP0 · Copy, icons, guards, test paper and baseline
Part 1 of 2 is done on `phase28/wp0-copy-and-guards`: the baseline, all 113 strings plus the changed backup label,
the four craft icons, the copy test and the phase guards. Nothing visible changes in the app.
Part 2 (`make-paper.mjs`, `tests/fixtures/paper28.ts` with the 60 labelled sentences, the paper screenshots) is next.

## Baseline (brief §4.3), measured on `phase28-craft` at `97a9b96` before any change

| Measure | Value | Limit |
| --- | --- | --- |
| `npx tsc --noEmit` | pass | — |
| `npm run build` | pass | — |
| Test files / tests | 194 / 2,329, all passed (one run, 16.7 s) | — |
| Entry JS (`index-*.js`) | 219,881 B | < 500,000 B |
| First-load JS (entry + preloads, minus `en-*` and `message-*`) | 756,626 B over 42 files | guard 756,736 B |
| Entry CSS (`index-*.css`) | 131,371 B | ≤ 132,960 B |

These equal the lead's figures for `cb0c72d` and `eeebc03`. The test count is 2,329, not the brief's 2,328: the
`b34665e` stabilisation added one (recorded in the lead's notes on 2026-12-20).

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Hex guard: "compare against a list of today's offenders, as Phase 24's guard did" (Phase 24 listed whole lines) | A per-file count of hex values, with comments removed: `tokens.css` 139, `ornaments.css` 1, every other file 0 | `tokens.css` defines the colour tokens: listing its 139 lines would copy the file into the test. A count still fails on any added hex. It doesn't catch a token value swapped in place, which "no new tokens" (§4.6) and review cover |
| New-file guard: no `Sparkles`, `speechSynthesis`, `SpeechRecognition`, `innerHTML`, `dangerouslySetInnerHTML` | Also `new Audio(` and `AudioContext` | Brief §6.7 lists "no sound or speech code" among the phase guards; Phase 24's guard checked `new Audio(` too |

## Approvals
None.

## Open questions
None blocking. One thing to know: the repository's TypeScript is **7.0.2**, the native compiler, which has no
classic `ts.createSourceFile`. The only compiler API it ships is `typescript/unstable/sync` and
`typescript/unstable/ast` (it runs the bundled `tsgo` binary). The ratchet uses that, so it parses real JSX as R3
requires (≈ 0.2 s for 129 files), but an upgrade of `typescript` could change that "unstable" API and break the
test rather than the app.

## Contracts
Consumed none (WP1 owns the contracts). Files created: `src/components/icons/craft.tsx` (R28),
`tests/phase28Copy.test.ts`, `tests/phase28Guards.test.ts`. Files changed: `src/i18n/en.ts`, `src/i18n/zh-CN.ts`.

## Sizes
| Measure | Before | After |
| --- | --- | --- |
| First-load JS | 756,626 B | 756,626 B |
| Entry JS | 219,881 B | 219,881 B |
| Entry CSS | 131,371 B | 131,371 B |
| `en-*.js` (lazy, excluded from the guard) | 62.33 kB (18.61 kB gzip) | 67.30 kB (19.97 kB gzip) |
| `message-*.js`, zh-CN (lazy, excluded) | 62.21 kB (21.09 kB gzip) | 67.12 kB (22.52 kB gzip) |

No new chunks: nothing imports `craft.tsx` yet, so no icon is bundled (checked: no `second-pass` in `dist/assets`).
CORE_ASSETS unchanged: yes.

## Performance
Not applicable. The ratchet test parses `src/**/*.tsx` in about 0.2 s.

## Layout shift
Not applicable: no visible change.

## Tests
- `tests/phase28Copy.test.ts` (116 tests): parses the four-column tables of `copy/strings.md` at test time (116 rows:
  113 new keys, the changed `backup.includeReadingStats`, and the two `whatsNew.*` rows, which are skipped until
  WP13); each key has the exact English and Chinese text; en and zh-CN key sets equal; no Chinese value ends with
  `。`. Checked that it fails when a value changes or gains `。`.
- `tests/phase28Guards.test.ts` (261 run, 49 skipped until their files exist):
  - **title ratchet (R3):** `TITLE_ATTRIBUTE_SITES = 48`. The brief counted 57 `title=` in all; 9 are props on
    our own components (`Credits` 2, `EmptyState` 6, `ChapterCardFace` 1), so 47 intrinsic sites plus
    `IconButton` 1 = 48. `<iframe>` titles and SVG `<title>` elements are allowed. It also fails if a `.tsx` under
    `src` is missing from the program. Checked that a scratch `<span … title="…">` spanning several lines fails it.
  - **hex:** every `.ts`, `.tsx`, `.css` and `.svg` in `src/components` and `src/styles` (one test per file).
    Checked that a scratch `color: #abcdef` fails it.
  - **new files:** the 50 NEW paths of brief §3.1, each checked as soon as it exists (only `craft.tsx` exists now).
  - **command layer:** nothing in `src/core/commands/**` imports `core/translation/ai*`, `core/ask/**` or any `ai/`
    folder (relative imports resolved). Checked that a scratch `import … from '../translation/aiProvider'` fails it.
  - **android-port:** `git diff --name-only eeebc03 -- android-port/` is empty.
- Older tests edited: none.
- Three full runs green: yes.

## Test runs
| Run | Result | Known load-sensitive failures (§5.4) | Each passed alone |
| --- | --- | --- | --- |
| Baseline (before changes) | 194 files, 2,329 passed | none | — |
| 1 | 196 files, 2,706 passed, 49 skipped | none | — |
| 2 | 196 files, 2,706 passed, 49 skipped | none | — |
| 3 | 196 files, 2,706 passed, 49 skipped | none | — |

## Temporary edits for evidence
- `icons-check.html` and `icons-check.tsx` at the worktree root: a page rendering the four icons at 12, 16 and
  20 px in Paper, Sepia and Dark with the app's own `tokens.css`, served by `npm run dev`. Deleted; never committed.
- Scratch files for the guard checks (`src/scratchTitle.tsx`, `src/components/scratch.css`,
  `src/core/commands/scratch.ts`). Deleted; never committed.

## Evidence index
- `icons--paper--en.png`: the four icons at 12, 16 and 20 px in all three themes (the file is named for Paper,
  which is the first band), from the running app at 1440 × 900, 1× (headless Firefox). Compared with
  *board › Icons & art*: same shapes, stroke and `currentColor` behaviour in every theme.
- Part 2 adds a screenshot of page iii and page 9 of the generated paper.
