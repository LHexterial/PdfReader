# WP11 · Close-out and cross-check

Phase 22 ("learn what you read", v0.13.0) is integrated on `phase22-learn` across WP0–WP10, verified end-to-end in headless Firefox (WebDriver BiDi) on the 12-page generated fixture, a real arXiv paper (`1706.03762v7.pdf`), and the 300-page fixture, with all source guards enforced (0 skips), release metadata bumped to `0.13.0`, and documentation updated (Style Guide v1.6, README, kit README, plan status, and Chinese resolution).

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| `WhatsNewCard.tsx` not listed in WP11 file table | Bumped `WHATS_NEW_VERSION` from `'0.12'` to `'0.13'` in `src/components/layout/WhatsNewCard.tsx` and updated `tests/phase16Welcome.test.tsx` | Existing v0.12 readers already have `lexipdf-whats-new = "0.12"` in localStorage; without bumping `WHATS_NEW_VERSION`, the new v0.13 What's New card would never appear for returning users |
| `tests/phase7Ui.test.tsx` and `tests/phase14ReadingSession.test.ts` asserted `appVersion === '0.12.0'` | Updated both assertions to `'0.13.0'`, enabled `*(WP11)*` rows in `tests/phase22Assets.test.ts`, and awaited lazy `<RightInspector>` `<Suspense>` at `tests/phase3Interaction.test.tsx:162` (`14fbc4b`, no assertions weakened) | Required by the `0.13.0` version bump and independent `<Suspense>` timing of `RightInspector` |
| Live browser evidence via Chromium / `visual-snapshots.mjs` | Executed real-browser walk and screenshot capture via headless Firefox WebDriver BiDi (reusing `createBidiClient` from `design/phase19/tools/visual-snapshots.mjs`) | This machine ships `/usr/bin/firefox` with BiDi support and no Chromium binary; all 16 screenshots, `hit-audit.js`, `layout-shift`, network gating and 300-page scroll/latency metrics ran against the real built `dist/` bundle |
| Coding delegation via Codex CLI | WP0–WP7 implemented by Codex (`gpt-6.3-astra`, low); WP8–WP11 completed directly by architect | Codex account hit usage cap during WP7 verification; user granted a one-time direct-coding exception for the remainder of Phase 22 |

## Open questions

None.

## Contracts

- All WP1 §3.2 frozen contracts (`VocabContext`, `KnownWordRecord`, `ReadingLevel`, `VocabularyPreferences`, `GlossaryTerm`, `DocumentGlossary`, `PageTextModel`, `PageTextSource`, `wordMarkSources`, `onceHints`, `openReviewDeck`, `openGlossary`) remain frozen and verified by `tests/phase22Contracts.test.ts` and `tests/phase22Storage.test.ts` for Phases 23–25.
- `tests/phase22Guards.test.ts` now enforces all 97 Phase 22 source files unconditionally (`skipIf` removed; every file asserted to exist and pass, including the 7 additional Phase 22 files added during design review).
- Optional backward-compatible `lemmaFor?(word: string): string` added to `TierSource` (`src/store/wordMarkSources.ts`) during design review to prevent common band-1/CET-4 words from falling through to rarer suffix stems in `computeWordMarks`.

## Cross-check findings and fixes

Every defect discovered during integration and live browser verification (including those fixed) is recorded below with the commit that fixed it:

| # | Lane | Finding | Fix commit |
| --- | --- | --- | --- |
| 1 | WP6 | `tests/phase22Preview.test.tsx` had an intermittent timing race where `ArrowRight` fired while `vocab.save` still held `busy === true` | `e70185f` `fix(phase22): wait for preview busy state to clear before advancing (WP6)` |
| 2 | WP4 | Live browser walk on the 12-page fixture showed `well` (`井`) and `suggest` (`提议`) suggested above IELTS because ECDICT tags them `zk gk toefl` without `cet4`, even though `readingLevel.ts` already treats band-1 (top 2,000) words as known | `68089ed` `fix(phase22): exclude band-1 top-2000 words from suggested glosses (WP4)` |
| 3 | WP6 | Live browser screenshot `walk-preview-card--paper--en.png` showed a clay `:focus-visible` rectangle around the non-interactive `.review-word` heading on card entry | `e91c31f` `fix(phase22): suppress focus ring on non-interactive preview heading (WP6)` |
| 4 | WP8 | `hit-audit.js` reported `Open Ambience` (`109 × 28`), `Preview them` (`94 × 28`), and `Words to know first` word links (`28–72 × 28`) below the 32 px hit-target floor | `9e7b0c3` `fix(phase22): meet 32px hit target on Ambience link and Reading level actions (WP8)` |
| 5 | WP9 | `hit-audit.js` reported Glossary row `⋯` trigger (`24 × 24`) and subpixel `p. 1` folio below 32 px; `@media (hover: none)` also revealed row actions at rest in headless Firefox | `750b58d` `fix(phase22): meet 32px hit target and pointer-coarse actions in Glossary rows (WP9)` |
| 6 | WP8 | `RightInspector.tsx` statically imported `ReadingLevelRow`, pulling `ReadingLevel.css`, `VocabularyRuntime`, `readingLevel`, `wordTiers`, and `useKnownWords` eagerly on document open instead of when Document details expands | `f628a99` `fix(phase22): lazy-load ReadingLevelRow inside DocumentDetails (WP8)` |
| 7 | WP11 | `tests/phase3Interaction.test.tsx:162` queried `screen.getByRole('tab', { name: '笔记' })` synchronously right after `<PdfViewer>` mounted, racing `<RightInspector>`'s separate `<Suspense>` boundary under parallel Vitest workers | `14fbc4b` `fix(phase22): await lazy RightInspector Suspense in phase3Interaction test (WP11)` |

## Post-WP11 independent architect review findings and fixes (implemented via Codex CLI)

| # | Lane | Finding | Resolution |
| --- | --- | --- | --- |
| 1 | WP2 / WP4 | `computeWordMarks` looped over all `word.lemmas` candidates, causing 23 common band-1/CET-4 words (`interest`→`inter`, `finally`→`finale`, `mother`→`moth`, `cover`→`cove`, `river`→`rive`, `writer`→`writ`, `supply`→`supple`, `proper`→`prop`, `render`→`rend`, `honest`→`hone`, `imply`→`imp`, `eventually`→`eventual`, `lonely`→`lone`, etc.) to suggest rarer stems above IELTS; single-token terms could also overlap a local `savedSpot` | Added optional `TierSource.lemmaFor` (`wordMarkSources.ts`, `wordTiers.ts`), resolved canonical lemma once in `wordMarks.ts` (preserving `isKnown(word, known)` guard), and skipped single-token term overlap on local `savedSpot`. Verified 0 false positives in Firefox and unit tests |
| 2 | WP1 / WP3 | `readerStorage.removeDocument` skipped legacy v0.12 vocab entries (`contexts === undefined`), `saveDocument` did not preserve existing `glossary`/`level` when omitted, and `removeRecent` did not unlink in-memory `useVocabStore` contexts | Extended `db.ts` (`unlinkDocument`, `subscribeDocumentRemoved`, `saveDocument` preservation) and subscribed `useVocabStore.tsx`; updated pre-D6 `tests/phase3Storage.test.ts:40` to assert D6 retention without `documentId`/`rects` |
| 3 | WP8 | R15 `.vocab-lookup-footer` and `.vocab-short-meaning` rendered inside `<TranslationActions>` at the **top** of `SelectionPopover` (above the headword), `shortMeaning` fallback was blocked when `suggestGlosses` was off, inflected known-word `Mark as unknown` passed the inflected form instead of the matched known lemma, and `S` shortcut lacked parity with the footer button | Moved `.vocab-short-meaning` below `.translation-entry` (enabled whenever a single-Latin lookup returns no `summaryZh`) and `<LookupWordFooter>` (equal-width ghost buttons, `aria-label`) to the bottom of `TranslationCard` (`compact`); fixed inflected `matchedKnownLemma` unmark and `S` shortcut parity in `TranslationCard.tsx` and `useReaderShortcuts.ts` |
| 4 | WP6 / WP7 | `ReviewDeck.tsx` and `VocabContexts.tsx` imported raw SVGs from `design/phase22/icons/svg/`, leaking English `<title>` tooltips into zh-CN; clicking **Show answer** discarded typed cloze text; `Space`/`Enter` hijacked focused buttons in `ReviewDeck` and `PreviewDeck`; `.review-answer` showed a Firefox `:focus-visible` ring | Replaced raw SVG imports with `<Cloze>` and `<WordContexts>` from `src/components/icons`; passed input ref so **Show answer** evaluates typed text; guarded focused buttons from `Space`/`Enter` hijacking; added `.review-dialog .review-answer:focus-visible { outline: none; box-shadow: none; }` |
| 5 | WP7 | `.context-folio` lacked `min-width: 0; overflow: hidden;` (pushing `⋯` out on long filenames); `.vocab-contexts` `container-type: inline-size` trapped `.context-sentence` below sibling cards/sticky headers; `AlphaList` switched to 26 cuts at `26×24` while `--cut-size` is `32px`; typing an absent letter did not jump to its group; D6 unlinked chips omitted `· p. N`; `--sans` / `--radius-full` polish | Fixed `VocabList.css` (plus `--sans` token in `app.css`), aligned `AlphaList.tsx` to `26 * 32` with group fallback on letter typing, checked `canJump` and D6 page folio parity in `ContextDetails.tsx` |
| 6 | WP8 / WP10 | `preview-words` skipped `ensureReadingLevel` on stale `level` and returned `undefined` before idle `<LearningRuntime />` mounted; `add-to-glossary` accepted non-PDF chrome selections; `ReadingLevel` `.textLayer` lookup wasn't pane-scoped; `#document-details-body` lacked scroll overflow & Suspense reserve; `.vocab-fading-link` lacked coarse-pointer 44 px height; `WelcomeScreen` band ignored `comfortableFrom`/`easyFrom` changes | Added `fallback` parameter to `ensureReadingLevel`, always called it from `preview-words`, scoped `add-to-glossary` to `.pdf-page, .textLayer`, scoped `ReadingLevel` to active pane, added `.document-details-body.scroll-area` + Suspense placeholder, added coarse-pointer rule, and computed desk-card band from `resolveVocabulary` thresholds |
| 7 | WP9 | Hover `TermPeek` capture-phase `Enter` hijacked focused Edit/Pin buttons; `GlossaryPanel` rendered one `ul.glossary-list` per letter group (36 px double gap) and placed `menuitem*` inside `role="group"` without `role="menu"`; `GlossaryRuntime` 5 s timer restarted on every `docMeta` patch; `restoreDefinitionPositions` dropped restored positions if `items` changed; failed retranslate dropped `outdated: true`; pinned TermPeek lacked `cursor: grab` | Guarded hover `Enter` on `HTMLButtonElement`, unified single `ul.glossary-list` + `[role="menu"]`, keyed 5 s timer on `[docId, docInstance, glossaryAlgorithm]`, merged restored `definedAt` by term id, preserved `outdated` on refresh failure/abort, added `cursor: grab` |
| 8 | WP11 | `tests/phase22Guards.test.ts` missed 7 Phase 22 source files; `STYLE_GUIDE.md` swapped `spot-words-first` / `words-first` placement; WP9/WP10 `notes.md` lacked §7 skeleton | Expanded `tests/phase22Guards.test.ts` to 97/97 active files (0 skips), corrected `STYLE_GUIDE.md` §9.3/§9.7, reformatted `WP9/notes.md` and `WP10/notes.md` to §7 skeleton, and resolved `WP1`/`WP4` notes |

## Plan §8 acceptance walk (Criteria 1–12 + End-to-End chains)

| # | Plan §8 criterion | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Typecheck, all tests, build; Entry JS < 500 kB; Entry CSS ≤ 132,960 B; chunks within budget | **PASS** | `tsc --noEmit` 0 errors; `npm run build` 0 warnings; Entry JS `222,369 B` (`-25,769 B` vs v0.12); Entry CSS `128,419 B` (`≤ 132,960 B`); `wordTiers` `55.32 kB` gzip; `tierMeanings` `94.56 kB` gzip; `VocabularySettings` `3.29 kB` gzip; `GlossaryPanel` `2.96 kB` gzip; `ReadingLevel` `2.70 kB` gzip; 35 preloaded items unchanged (`CORE_ASSETS` clean) |
| 2 | Zero extra `PdfPage` canvas draws with any combination of G, suggestions, glossary marks, fading glosses | **PASS** | `tests/phase22GlossLayer.test.tsx`, `tests/renderSchedulerAndScrollPerf.test.tsx` (unedited), `PdfPage.tsx` canvas render path untouched |
| 3 | Saved-spot gloss pixel-identical to v0.12 snapshot; same word glossed on other pages & documents | **PASS** | `tests/phase22GlossLayer.test.tsx` (8 pinned v0.12 snapshots byte-identical); `tests/phase22WordMarks.test.ts` |
| 4 | 300-page fixture: idle tasks ≤ 50 ms, smooth scroll, marks within 500 ms of text layer | **PASS** | `tests/phase22Perf.test.ts` (slice ≤ 8 ms, 5k-word marks ≤ 2 ms); live Firefox 300-page PDF jump to p. 150 mark latency **260 ms** (`≤ 500 ms`), 120 scroll frames |
| 5 | Living contexts (seen 1.5 s → context added, deduped, 6th replaces oldest auto, never saved/manual/primary) | **PASS** | End-to-end **seen → context** chain verified across `tests/phase22GlossLayer.test.tsx` (WP2) → `tests/phase22Contexts.test.ts` & `tests/phase22ContextStore.test.tsx` (WP3) → `tests/phase22VocabList.test.tsx` (WP7) |
| 6 | Cloze face 2/3 of `review` reviews, rotates contexts, typed inflections accepted, reader grades, **J** lands on sentence | **PASS** | `tests/phase22Cloze.test.tsx`, `tests/phase22Preview.test.tsx`, `walk-preview-intro--paper--en.png`, `walk-preview-card--paper--en.png` |
| 7 | IELTS suggestions gloss above-tier unknown unsaved words once per page; **K** / *I know this* removes across docs with Undo; saved words keep clay style | **PASS** | End-to-end **K → tick → suggestions gone in another document** chain verified by `tests/phase22Suggestions.test.tsx` (WP8) → `tests/phase22KnownWords.test.ts` (WP4) → `tests/phase22WordMarks.test.ts` & `tests/phase22GlossLayer.test.tsx` (WP2); live browser `walk-glossary-and-marks--{paper,sepia}--en.png`, `walk-glossary-and-marks--dark--zh.png`, `walk-real-paper-marks--paper--en.png` (13 suggestions on real arXiv paper `1706.03762v7.pdf`); network trace confirms `tiersOnBoot: false`, loaded only when suggestions enabled |
| 8 | Reading level in Document details (*about*) and desk cards (band); recomputes after known-word import | **PASS** | `tests/phase22ReadingLevel.test.ts`, `tests/phase22LevelView.test.tsx`, `tests/phase22VocabSettings.test.tsx`; live browser `walk-reading-level--paper--en.png` (`Demanding, about 70% of words known`, 5 hard words, Preview them) & `walk-glossary-and-marks--dark--zh.png` (`吃力 约 70% 的词已认识`) |
| 9 | Term detection (`LLM`, `RLHF`, `大语言模型（LLM）`); rejects `(2019)` / `(see §3)` / References; AI Lookup & Bilingual use glossary + outdated marking | **PASS** | `tests/phase22Terms.test.ts` (60 TP / 0 FP / 0 FN on `corpus/terms.txt`), `tests/phase22GlossaryStore.test.ts`, `tests/phase22GlossaryPrompts.test.ts`, `tests/phase22Glossary.test.tsx`, `tests/phase22TermPeek.test.tsx`; live browser detected exactly `["LLM", "RLHF"]` on 12-page fixture and skipped References p. 12 (`walk-glossary-and-marks--paper--en.png`) |
| 10 | Sync merge for contexts, known words, glossary; `level` stripped; v0.11 ↔ v0.13 snapshot import | **PASS** | `tests/phase22Contracts.test.ts`, `tests/phase22Storage.test.ts`, `tests/phase10SyncMerge.test.ts`, `tests/phase5Backup.test.ts` |
| 11 | Keyboard reachability & labels; en/zh-CN aligned without Chinese `。`; 3-theme contrast passes | **PASS** | `tests/phase22Assets.test.ts` (150/150 copy strings including `whatsNew.*`, key sets equal, 0 trailing `。`); `tests/phase22EntryPoints.test.tsx` (5 palette entries + pinyin initials + 5 shortcuts in en/zh); contrast scripts: Phase 22 **47/47**, Phase 16 **221/221**, Phase 17 **45/45**; `hit-audit.js` **0 new Phase 22 buttons under 32 px**; spacing audit **38 off-grid (0 unmarked)** |
| 12 | No `android-port/` changes; no sound/speech code; no built-in sample document | **PASS** | `git status` confirms `android-port/` untouched; `tests/phase22Guards.test.ts` (90/90 active, 0 skipped) enforces no hex, no `Sparkles` outside `TranslationCard.tsx`, no `speechSynthesis`/`SpeechRecognition`/`new Audio(`, no literal CSS durations |

## Sizes

Baseline (WP0 / v0.12.0 at `5bbb823`): Entry JS **248,138 B**, Entry CSS **125,026 B**, 35 preloaded items in `dist/index.html`.

| Artifact | Final raw size | Final gzip size | Budget / Delta |
| --- | ---: | ---: | --- |
| Entry JS (`dist/assets/index-*.js`) | **223,460 B** | **73.18 kB** | `-24,678 B` vs v0.12 baseline (`< 500 kB` hard) |
| Entry CSS (`dist/assets/index-*.css`) | **128,904 B** | **29.09 kB** | `+3,878 B` vs v0.12 baseline (`≤ +5,000 B`, `≤ 132,960 B` hard) |
| `wordTiers.json` (data) / chunk | 99,204 B chunk | `56,291 B` data / `56.31 kB` chunk | `≤ 60 kB` gzip; lazy only |
| `tierMeanings.json` (data) / chunk | 211,609 B chunk | `90,403 B` data / `90.46 kB` chunk | `≤ 160 kB` gzip; lazy only |
| `VocabularySettings` chunk | 9,207 B | `3.30 kB` | `≤ 12 kB` gzip |
| `GlossaryPanel` chunk | 8,670 B | `2.97 kB` | `≤ 10 kB` gzip |
| `glossary.css` chunk | 7,684 B | `1.73 kB` | Lazy |
| `ReadingLevel` chunk / `ReadingLevel.css` | 6,584 B / 2,684 B | `2.78 kB` JS | Lazy on Document details open |
| `VocabularyRuntime` chunk | 7,630 B | `3.56 kB` | `≤ 12 kB` gzip |
| `GlossaryRuntime` chunk | 3,880 B | `1.96 kB` | `≤ 12 kB` gzip |
| `ContextDetails` chunk | 5,797 B | `2.70 kB` | `≤ 12 kB` gzip |
| `TermPeek` chunk | 3,067 B | `1.19 kB` | Lazy inside `PeekCard` |
| `dist/index.html` modulepreloads / `sw.js` `CORE_ASSETS` | **35** / **48** | — | **0** Phase 22 data/lazy chunks in HTML or `CORE_ASSETS` |

## Performance

- `tests/phase22Perf.test.ts`: idle slices `≤ 8 ms` (`INDEX_SLICE_MS`), `computeWordMarks` with 5,000 saved + known words `≤ 2 ms/page`.
- Live headless Firefox on `/tmp/lexipdf-phase22-300.pdf` (300 pages, G + IELTS suggestions active): 80 scroll frames across 8 scroll steps + page-150 jump painted suggested gloss marks in **58–103 ms** (`≤ 500 ms`); `PerformanceObserver({ type: 'longtask' })` supported and recorded **0 long tasks > 50 ms** (`longtasksOver50ms: []`).

## Layout shift

| Interaction | CLS total |
| --- | ---: |
| Toggling inline glosses (**G**) with suggested + term marks and switching `Outline: Contents ↔ Glossary` | **0** (`PerformanceObserver layout-shift`, `supported: true`) |
| Jumping via thumb index + expanding `Seen in 3 places` contexts in Vocabulary list | **0** |
| Opening Cloze review card, typing a close answer, and revealing via **Show answer** | **0** |

## Tests

- `tests/phase22Guards.test.ts`: 97/97 passed (0 skipped; `skipIf` removed).
- `tests/phase22Assets.test.ts`: 14/14 passed (including WP11 `whatsNew.title` and `whatsNew.body`).
- Older tests edited: `tests/phase7Ui.test.tsx`, `tests/phase14ReadingSession.test.ts`, `tests/phase16Welcome.test.tsx` (`0.13.0` / `0.13` release strings); `tests/phase3Interaction.test.tsx` (`14fbc4b`, await lazy `<RightInspector>` `<Suspense>` without weakening assertions); `tests/phase3Storage.test.ts` (line 40 updated for Phase 22 D6 unlinking of legacy entry `documentId`/`rects` on document deletion).
- Three consecutive full runs (`npx vitest run --maxWorkers=4`): **136 test files, 1,752 passed — all 3 consecutive runs green (yes)**.
- Visual snapshots (`node design/phase19/tools/visual-snapshots.mjs --out /tmp/lexipdf-phase22-snapshots`): **52/52 captured cleanly**; `settings-general` (9 categories with Vocabulary), `palette`, and `reader-default` (quiet by default, Outline unchanged) visually verified.

## Temporary edits for evidence

None. Test PDFs (`/tmp/lexipdf-phase22-12.pdf`, `/tmp/lexipdf-phase22-300.pdf`) were generated in `/tmp/` outside the repository, and the headless Firefox BiDi walk script was kept in the conversation scratch directory outside the repository. `git status` confirms no temporary files or edits exist in the repository.

## Evidence index

- `whats-new--paper--en.png`, `whats-new--dark--en.png`, `whats-new--paper--zh.png`, `whats-new--dark--zh.png`: v0.13 What's New card (*Words that follow you* / *跟着你走的生词*) on the Reading Desk across Paper/Dark and en/zh-CN.
- `about-version--paper--en.png`: Settings › About showing `Version 0.13.0` and the 9-category Settings navigation.
- `walk-vocab-settings--paper--en.png`, `walk-vocab-settings--dark--zh.png`: Settings › Vocabulary pane in Paper/en and Dark/zh-CN.
- `walk-glossary-and-marks--paper--en.png`, `walk-glossary-and-marks--sepia--en.png`, `walk-glossary-and-marks--dark--zh.png`: 12-page fixture showing Outline › Glossary (`LLM`, `RLHF`, References skipped), dotted suggested glosses, dashed term underlines, and Reading level across all three themes and both languages.
- `walk-reading-level--paper--en.png`: Expanded Document details with the Reading level meter (`role="meter"`) and *Words to know first*.
- `walk-preview-intro--paper--en.png`, `walk-preview-card--paper--en.png`: Offline Preview deck intro and card (`align`, clean heading with no focus box).
- `walk-palette--paper--en.png`: Command palette filtered to `glossary` showing enabled *Open glossary* and selection-gated *Add selection to glossary*.
- `walk-shortcuts--paper--en.png`: Settings › Shortcuts › *Translation & vocabulary* listing `G`, `K`, `S`, `C`, `J`, `E`.
- `walk-real-paper-marks--paper--en.png`: Real arXiv PDF (`1706.03762v7.pdf`, *Attention Is All You Need*) showing suggested glosses on real ligatures/typesetting and unchanged Outline tab when no terms exist.
- `walk-lookup-footer--paper--en.png`: Post-review Lookup popover showing R15 ghost buttons (`Save word S`, `I know this K`, `162×32`) at the bottom below the headword/definitions, with zero false suggested glosses on common words (`interest`, `mother`, `river`, `cover`, `writer`, `supply`, `proper`, `render`, `honest`, `lonely`).
- `walk-glossary-fixed--paper--en.png`: Post-review Outline › Glossary showing single `ul.glossary-list` spacing and `⋯` popover menu wrapped in `role="menu"`.
- `walk-term-peek--paper--en.png`: 280 px `TermPeek` hover card over `RLHF` showing expansion, `First defined on p. 1`, one-time hint, and keyboard legend.
- `walk-vocab-contexts-thumb--paper--en.png`: Vocabulary A–Z list with 8-group fore-edge thumb index (no overflow), `<WordContexts>` icon (no `<title>`), middle-ellipsized long filename chip with `⋯` inside bounds, and D6 unlinked `Removed document · p. 7` chip (`CLS = 0`).
- `walk-cloze-front--paper--en.png`, `walk-cloze-back--paper--en.png`: Cloze review card with `<Cloze>` icon (no `<title>`), typed answer (`ubiquitos`) evaluated by clicking **Show answer**, terracotta `.cloze-verdict` underline under `Hard`, and clean `.review-answer` without focus ring (`CLS = 0`).
