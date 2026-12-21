# WP0 · Copy, icons, guards, test paper and baseline
Done on `phase28/wp0-copy-and-guards`, in two parts. Part 1: the baseline, all 113 strings plus the changed backup
label, the four craft icons, the copy test and the phase guards. Part 2: the test paper generator
(`design/phase28/tools/make-paper.mjs`), `tests/fixtures/paper28.ts` with the 60 labelled sentences (in its own
commit), and screenshots of pages iii and 9. Nothing visible changes in the app.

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
| The paper: "two figures" | Figures 1 and 3; there is no Figure 2 | The selection sentences need *Fig. 3* to refer to a real figure, and a paper that skips a number is still a paper. Figure 1 is on page 2 (label), Figure 3 on page 6 |
| The paper: "one paragraph in Chinese" | Set in Adobe's standard `STSong-Light` (`UniGB-UTF16-H`), not embedded | No font file and no new dependency. pdf.js reads it through the app's own CMaps and draws it with a substitute font (see the page 9 screenshot) |
| The paper (not specified) | Fixture pages are typeset strictly: lines justified by placing each word, a 13 pt baseline grid, headings on three grid lines, headings only in the left column, right column at least as long as the left. The generator throws if a fixture page breaks a rule, or if any indented first line ends a sentence | Without these, the app's extractor merged paragraphs across the columns (see *Open questions*). The rules make the fixture a clean read of a two-column page, so tests in WP3, WP4, WP6 and WP9 test their own code, not the extractor's limits. Pages 1–2 and 5–8 follow the same grid without the column rules |
| `models`: `PageTextModel[]` | `tokens` left empty | With tokens the fixture is 119 KB of models (963 tokens); without, 13 KB. No Phase 28 work order reads tokens; the fixture's comment says how to rebuild them with `tokenize` |
| WP0 files: no fixture test listed | Added `tests/phase28Paper.test.ts` (8 tests) | It keeps the fixture honest: every label slices to its text, models match layouts, no paragraph spans both columns, and the stored sentences equal today's `splitSentences`. **Needs your approval** (see *Approvals*) |
| New-file guard: no `Sparkles`, `speechSynthesis`, `SpeechRecognition`, `innerHTML`, `dangerouslySetInnerHTML` | Also `new Audio(` and `AudioContext` | Brief §6.7 lists "no sound or speech code" among the phase guards; Phase 24's guard checked `new Audio(` too |

## Approvals
- **`tests/phase28Paper.test.ts`**, a test file outside WP0's file list. If you'd rather not have it, I'll drop the
  commit's test file and keep the fixture.

## Open questions
None blocking. Three things the paper showed about the app's text extraction (before any Phase 28 change, so not
WP0's to fix; WP3 and WP9 may want to know):
1. **Column gutters are fragile.** `detectColumnGutters` ends a gutter at a row with text in only one column, or at
   a heading beside body text. On the first drafts of the paper, a right-column heading or a short left-column line
   merged the paragraphs below it across both columns (one paragraph read "…a reader marked. The | but never the
   marks themselves"). Lines justified with word spacing (`Tw`) also measure up to 1.15 pt long in pdf.js, which
   was enough to break gutters. Real papers will hit this; the fixture avoids it on purpose.
2. **Chinese line joins add a space.** A sentence that wraps reads `它按阅读 顺序排列` in the model. The labels
   follow the extracted text.
3. **Full-width punctuation becomes ASCII.** NFKC turns `，！？` into `,!?` in the model's text (the PDF has the
   full-width forms; `。` stays). Sentence splitting still ends at each of them.

One more thing to know: the repository's TypeScript is **7.0.2**, the native compiler, which has no
classic `ts.createSourceFile`. The only compiler API it ships is `typescript/unstable/sync` and
`typescript/unstable/ast` (it runs the bundled `tsgo` binary). The ratchet uses that, so it parses real JSX as R3
requires (≈ 0.2 s for 129 files), but an upgrade of `typescript` could change that "unstable" API and break the
test rather than the app.

## Contracts
Consumed none (WP1 owns the contracts). Files created: `src/components/icons/craft.tsx` (R28),
`tests/phase28Copy.test.ts`, `tests/phase28Guards.test.ts`, `tests/fixtures/paper28.ts`, `tests/phase28Paper.test.ts`,
`design/phase28/tools/make-paper.mjs`. Files changed: `src/i18n/en.ts`, `src/i18n/zh-CN.ts`.

## The test paper
`node design/phase28/tools/make-paper.mjs /tmp/lexipdf-phase28` writes `slow-reading-at-scale.pdf` (151,244 B), 16
pages, Letter, labels `i`–`iv` then `1`–`12`. Same bytes on two runs (SHA-256 `31c27076…cd2`), because the
document's dates are fixed and pdf-lib's metadata update is off. Written from Phase 24's generator (copied).

| Brief §9 asks for | Where |
| --- | --- |
| Abstract, headings to depth 3, inferable outline | `inferOutline` finds 27 headings: 5 unnumbered front-matter headings, sections 1–6 with 1.1–4.2, `2.2.1`, `2.2.2`, `3.2.1`, then Acknowledgements, Data availability, References, Appendices A and B |
| Two figures, one table, equations (1) and (5) | Figure 1 (label 2), Figure 3 (label 6), Table 1 (label 7), equation (1) (label 4, with Symbol `α` and `−`), equation (5) (label 5 = page 9) |
| *e.g.*, *et al.*, *Fig. 3*, a hyphenated line break | Pages iii and iv: also *i.e.*, *approx.*, *Dr.*, *Prof.*, *Eq.*, decimals, `v1.2.0`, a citation ending, a quotation ending, a parenthetical ending, and `repre-`/`sentation` |
| A Chinese paragraph with `。！？` endings | Page 9 (label 5), four sentences |
| 40 references | Labels 10–11, ten per column; [7] Hale et al. and [21] Okafor et al. are the ones page iii cites |

**Fixture.** `models` and `layouts` for pages 3, 4 and 9 as the app reads them (pdf.js with the app's CMaps,
`extractPageLayout`, `splitSentences`), rounded to 6 places: 9, 9 and 13 paragraphs (the extractor drops the arabic folio `5` as a page number but keeps the roman folios `iii` and `iv` as one-word paragraphs, as it does today on any paper); 37, 35 and 45 visual lines; one
column gutter on pages 3 and 4, two on page 9 (split by the equation). `labels` (16) and `outline` (27) come from
the whole paper. The 60 `sentences` were written out by hand as whole sentences, then located in the extracted
paragraph text; each is unique on its page and tagged (`abbreviation` 9, `cjk` 4, `hyphenation` 1, `citation` 2,
`quote`, `parenthesis`, `decimal`, `after-equation`, `column-top`…). **Labels against today's splitter: 60 of 60
agree**, so WP3 starts from a splitter that already gets these right and must keep them.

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
- `tests/phase28Paper.test.ts` (8 tests): see *Deviations*.
- Older tests edited: none.
- Three full runs green: yes.

## Test runs
| Run | Result | Known load-sensitive failures (§5.4) | Each passed alone |
| --- | --- | --- | --- |
| Baseline (before changes) | 194 files, 2,329 passed | none | — |
| 1 | 196 files, 2,706 passed, 49 skipped | none | — |
| 2 | 196 files, 2,706 passed, 49 skipped | none | — |
| 3 | 196 files, 2,706 passed, 49 skipped | none | — |
| Part 2 · 1 | 197 files, 2,714 passed, 49 skipped (14.7 s) | none | — |
| Part 2 · 2 | 197 files, 2,714 passed, 49 skipped (15.2 s) | none | — |
| Part 2 · 3 | 197 files, 2,714 passed, 49 skipped (15.1 s) | none | — |

After part 2: `npx tsc --noEmit` passes; `npm run build` passes with first-load JS 756,626 B, entry JS 219,881 B and
entry CSS 131,371 B, all unchanged.

## Temporary edits for evidence
- `icons-check.html` and `icons-check.tsx` at the worktree root: a page rendering the four icons at 12, 16 and
  20 px in Paper, Sepia and Dark with the app's own `tokens.css`, served by `npm run dev`. Deleted; never committed.
- Scratch files for the guard checks (`src/scratchTitle.tsx`, `src/components/scratch.css`,
  `src/core/commands/scratch.ts`). Deleted; never committed.
- `tests/zzCapturePaper28.test.ts` and `tests/zzItemsPaper28.test.ts`: read the generated PDF with pdf.js in Node and
  wrote the layouts, models, labels and outline to a scratch JSON file the fixture was built from. Deleted; never
  committed.
- `zz-paper28-evidence.pdf` at the worktree root, so the dev server could serve the paper to the app for the
  screenshots. Deleted; never committed. No PDF is committed.

## Evidence index
- `icons--paper--en.png`: the four icons at 12, 16 and 20 px in all three themes (the file is named for Paper,
  which is the first band), from the running app at 1440 × 900, 1× (headless Firefox). Compared with
  *board › Icons & art*: same shapes, stroke and `currentColor` behaviour in every theme.
- `paper-page-iii--paper--en.png` and `paper-page-9--paper--en.png`: the generated paper open in the running app
  (`npm run dev`, a fresh profile, Paper theme, English) at 1440 × 900, 1×, in headless Firefox driven over
  WebDriver BiDi. The PDF was handed to the app's own file input. Page iii shows the abbreviation sentences in two
  justified columns; page 9 shows headings `3.2` and `3.2.1`, equation (5) and the Chinese paragraph.
- No real paper or Chinese PDF from disk was used: WP0 changes nothing the app does with them.
