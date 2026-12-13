# WP0 · Kit assets and copy
Added six icons, five exported SVGs and the glossary empty state under src/components.
Folded the kit tokens into src/styles/tokens.css and added 148 keys per locale under src/i18n.
No surface consumes the additions yet. The R18 manifest entry limits WordContexts to card detail.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Append the generated icons unchanged | Added a purity annotation to each factory call and removed the obsolete palette reference in the WordContexts comment. All six icon definitions retain the kit geometry and names. | The unannotated calls added 1,397 B to entry JS. Tree shaking restores the baseline. R18 drops the palette placement. |
| Appendix A lists review.typeAnswer, prefs.suggestAbove, an unpunctuated gloss.markedKnown and a combined glossary.outdated action | Used review.typeAnswerLabel, prefs.vocab.suggestAbove, the punctuated toast and separate glossary.outdated and glossary.translateAgain keys | Brief §4.8 and WP0 require the full copy table verbatim. |
| Brief §4.11 calls 16 and 20 px icon-sm and icon-md | Rendered at the requested 16 and 20 px without changing the icon scale | Existing tokens and style guide §7 map those sizes to icon-md and icon-lg. |

## Open questions
**Which existing source patterns may the guard exempt?** The architect approved only the following exceptions in `tests/phase22Guards.test.ts`.

- The hex check skips `src/styles/tokens.css` because it defines the tokens (brief §4.6). In `src/App.tsx` it removes only the exact existing `const themeColors = { light: '#f6f4ee', sepia: '#ece4d3', dark: '#1f1e1c' };` line.
- The Sparkles import check skips only `src/components/translation/TranslationCard.tsx` for its existing AI context action (kit README §2.1).
- The duration check exempts one `--review-cover-exit: 0s;` in `src/components/vocab/ReviewDeck.css` and one `sync-pulse 1.5s` in `src/styles/annotations.css`. All other durations remain checked.

**May the firstSteps key check exempt `level.sampled`?** The architect approved this key alone under brief §5.3. It reports how many pages WP8 samples to estimate reading level. The sample document remains removed.

## Contracts
Consumed createLucideIcon, the Illustration wrapper and its paper and accent variables, the existing theme and paper selectors, and the enMessages and zhCNMessages catalogues keyed by MessageKey. No changes to consumer APIs. WP11 owns both whatsNew values.

## Sizes
Official baseline from phase22-learn at 5bbb8234 matches brief §4.3. Raw bytes from production builds follow.

| Asset | Before | After | Growth |
| --- | ---: | ---: | ---: |
| Entry JS | 248,138 | 248,138 | 0 |
| Entry CSS | 125,026 | 126,591 | 1,565 |
| en-*.js | 42,123 | 49,442 | 7,319 |
| message-*.js | 42,143 | 49,416 | 7,273 |

New chunks: None. CORE_ASSETS unchanged: yes. Both builds have the same 35 paths after normalizing hashes. All 24 core JS and CSS references appear in dist/index.html. The two preloaded catalogues grew by 14,592 B combined.

## Performance
Not applicable.

## Layout shift
| Interaction | CLS total |
| --- | --- |
| None | Not applicable. WP0 adds no controls or interactions. |

## Tests
- tests/phase22Assets.test.ts — “%s inherits the current colour at both sizes” (six icons), “%s is clean inline art” (five drawings), “hides the glossary illustration from assistive technology”, “matches kit values for every theme, paper mode and contrast override”, “matches every non-release copy row in both catalogues”.
- tests/phase22Guards.test.ts — “checks Phase 22 source rules in <path>” for brief §3.1 sources. The hex check covers 3, 4, 6 and 8 digits. WP11 removes skipIf.
- Edited tests/firstSteps.test.tsx to exclude only `level.sampled` from the `/sample/i` check in both dictionaries. phase18Ornaments passed all 13 tests unchanged and phase5I18n passed all six. No .txt files remain under src/.
- TypeScript and production build passed. Contrast passed for Phase 22 (47/47), Phase 16 (221/221) and Phase 17 (45/45). Spacing audit found 38 optical values and no unmarked declarations.

- Three full runs green: yes. Each consecutive `npx vitest run` passed all 111 test files with 1,541 passed, 41 skipped and 0 failed (1,582 total).

## Temporary edits for evidence
No application edits for evidence. For this verification, `node_modules` is a writable directory with symlinked entries so Vite can write its cache. The earlier evidence run used a temporary dependency copy. Headless Firefox exited 139 on the scratch HTML. Rendered SVG markup from the React exports with ReactDOMServer, rasterized with rsvg-convert and composed with Pillow at 1× using DM Sans and the theme colours. During the earlier run the linked worktree metadata was mounted read-only. Those commits used a temporary Git index, commit-tree and a checked update of the WP0 branch. The original index still reflects 5bbb8234. Refresh it against HEAD when writable before staging further changes. The earlier run removed the temporary index, dependency copy and rendering files. No commit was made during this verification. No scratch files committed.

## Evidence index
- icons--paper--en.png — all six icons at 16 and 20 px, stroke 1.75, on Paper and Dark at 1440 × 900.
