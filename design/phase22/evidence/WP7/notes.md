# WP7 · Vocabulary list, contexts and thumb index

VocabPanel displays saved contexts through a collapsed disclosure and loads ContextDetails on expansion.
The detail view supports sentence previews, document jumps, the context menu and manual capture.
AlphaList groups the filtered vocabulary, observes sticky headings and reserves space for the right-hand index.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Import WordContexts from the shared icon barrel | Rendered the kit's identical word-contexts.svg with Ornament at 16px, following WP6 | The barrel added 307 B in the first entry build. The raw asset stays lazy. |
| Kit cuts are 20 × 28px, with a 26 × 24px threshold | Used 32 × 32px targets and 44 × 44px on coarse pointers. Retained the 624px threshold. The track scrolls when taller than its viewport and follows the current cut. | Meets both the specified threshold and §4.7 hit areas. |
| Existing card showed a static quote | Replaced it with the disclosure and sentence previews. Kept the original source link. | Follows the W2 collapsed card design. |

## Open questions

Asked how to reconcile the 624px threshold with 32px targets. The scrollable track preserves both constraints. Architect to check the intermediate heights in browser capture.

## Contracts

- WP1 VocabEntry, VocabContext, entryContexts and primaryContext supply legacy and current chip data.
- WP3 useVocabActions supplies makeMainContext, removeContext and addManualContext. The queued store owns contextSentence, undo and capture toasts. Lazy locateWord and trimSentence use the same normalized token and lemma matching as capture.
- getSelectionReader, activeWindowId and readPdfSelection identify the page, cleaned text and normalized rectangles. The selection button prevents mouse-down from clearing the selection.
- Reader snapshot tabs, recents, cachedRecentIds, openRecent, goToPage(page, rect, true) and vocab.focus follow the deck jump path.
- PEEK_HOVER_DELAY_MS, useReducedMotion, Popover, copyToClipboard, history.showToast, MiddleEllipsisText, Ornament, existing vocab keys and theme tokens are reused. No contract changes.

## Sizes

Built at f8d589c before and after WP7. Entry JS 215,995 → 215,995 B. Entry CSS 128,419 → 128,419 B. CORE_ASSETS unchanged apart from hashes. The entry HTML has the same preload set and neither it nor the service worker precaches ContextDetails or RightInspector.

| Lazy output | Raw B | gzip B |
| --- | ---: | ---: |
| ContextDetails JS (new) | 5,547 | 2,592 |
| RightInspector JS | 46,687 | 14,809 |
| RightInspector CSS | 19,927 | 4,358 |
| formatWait JS (shared with the deck, includes ribbon) | 521 | 348 |

## Performance

No new scroll handlers. ResizeObserver watches panel, viewport and content. IntersectionObserver watches letter headings in a one-pixel strip at the top of the list. No PDF rendering changes. No additional timing benchmark requested.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Expand and collapse | Pending architect browser capture |
| Remove context | Pending architect browser capture |
| Show and hide thumb index | Pending architect browser capture |

The disclosure reserves the chip and action heights during lazy loading. The index is absolute and alpha padding is independent of index visibility. The DOM tests exercise hide conditions. Browser CLS and hit-audit results remain unmeasured.

## Tests

New file `tests/phase22VocabList.test.tsx` covers nine cases.

- discloses folios, marks the main context and jumps with a pulse only for linked documents
- peeks on hover and focus after the shared delay
- makes main by right-click and copies with a toast from the button menu
- removes with full motion
- removes with reduced motion
- requires an active-window word or lemma and trims the selected sentence around it
- groups A–Z before #, follows headings and jumps from cuts and list keys only
- keeps the alpha viewport but hides cuts below 30 words
- uses groups on tall coarse displays

No older tests edited. WP3's context store tests exercise manual writes, primary mirroring and removal undo/redo. The first integration run exposed a missing ResizeObserver fallback and scrollbar class, both fixed. The existing preview test also failed once on the ability meaning and passed on focused rerun.

TypeScript and production build passed. Contrast passed 47 pairs. Spacing audit reported 38 off-grid values and 0 unmarked declarations. Three consecutive `VITEST_MAX_WORKERS=8 npx vitest run` runs passed (130 files, 1,689 passed, 9 skipped; 18.26 s, 17.61 s, 17.69 s).

## Temporary edits for evidence

Temporarily restored the original VocabPanel to compare generated entry files, then reinstated WP7. Build logs and baseline comparisons stayed in /tmp. No application state overrides or commits.

## Evidence index

All screenshots pending architect browser capture, along with the hit audit and CLS measurements.

- contexts-row--{paper,sepia,dark}--{en,zh}.png — expanded folios and manual action in all six combinations
- contexts-menu--paper--en.png — three chip actions
- context-hover--paper--en.png — marked sentence
- contexts-row--reduced.png — completed removal
- thumb-index--{paper,dark}--en.png — 120 words with current group
- thumb-index--board-vs-app.png — kit comparison
- thumb-index-coarse--paper--en.png — grouped touch targets
- thumb-index--reduced.png — current cut after a jump
