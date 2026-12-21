# WP2 · Tooltips

Built on 36164c7 after the WP1 merge. The shell installs one delegated host. Its view and styles load on demand.
Migrated all 48 intrinsic or spreading title sites. The TypeScript ratchet is now zero.
The host is available for WP10 through the named export `tooltipHost` in `src/components/layout/tooltipHost.ts`.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Edit title sites and tooltip files | Also changed PDF search and annotation download imports in the stores, extracted nextMatchIndex and awaited lazy search in the desk search test (4b2cd36) | The first build reached 761,277 B. WP1 had only 47 B of guard headroom. Both utilities are needed after loading a document. Navigation stays synchronous. |
| WP0 supplied all copy | Added six bilingual reasons to the table and catalogs and updated the expected table length | Opening a document cannot fix first/last page, zoom bounds or empty undo/redo history. |
| Migrate the progress title | Removed the existing progress tooltip span and unused ambience rules | Prevent two tips on hover. |
| Existing tests used native titles | Updated selectors and assertions for accessible labels or data-tip, including keyboard hints | Keep the interaction and content checks applicable after migration. |
| Kit tail and stacking | Used half the extra-small radius and the existing float token without a fallback | Existing CSS guards require tokens. |
| Board shows Hide navigation | Captured Show navigation after collapsing the sidebar | Expanded controls are excluded by WP2, including the sidebar. |

## Approvals

No separate scope approval for these changes. The first-load guard is unchanged.

## Open questions

None. WP13 should review the six additional reasons. Other disabled actions without a supplied reason still show their label.

## Contracts

Consumed TipSpec, TipPlacement, TooltipHost and ReadTipSpec unchanged. An Element or a viewport DOMRect can anchor a tip.
The hidden description persists in the shell. Only supplementary detail is linked to the control.

## Sizes

| Asset | WP1 | WP2 |
| --- | ---: | ---: |
| First-load JS | 758,737 B | 758,614 B |
| Entry CSS | 131,371 B | 130,549 B |
| Entry JS | | 224,754 B |
| TooltipView JS | | 2,261 B (1.12 kB gzip) |
| TooltipView CSS | | 2,368 B (0.92 kB gzip) |

Phase growth is 1,988 B against 2,048 B. Guard headroom is 170 B. CORE_ASSETS generation is unchanged.
The generated list drops search and download preloads. It does not include TooltipView. No new runtime dependencies.

## Performance

Electron 43 Chromium, production build, software rendering. Timed renderTip with a connected toolbar anchor and two keycaps via performance.now().
After five warm-ups, 50 shows had median 0.4 ms and maximum 0.9 ms. This measures synchronous view construction and placement, excluding delays and module loading.
No pointermove handler. The tooltip does not subscribe to reader state.

## Layout shift

| Interaction | Browser | Entries | CLS total |
| --- | --- | --- | ---: |
| Show, swap, hide across toolbar, rail, fit menu | Chromium production, 1350 × 830 | [] | 0 |
| Toolbar, theme changes, edge flip, disabled detail and reduced motion | Chromium dev, 1440 × 900 | [] | 0 |

PerformanceObserver recorded all layout-shift entries, including recent input. The separate setup click collapsing the sidebar produced one entry of 0.111868 at 1350 and 0.107092 at 1440 before the first hover. No sidebar layout changes were made.

## Tests

18 tests in phase28Tooltip cover timing, warm swaps, keycaps, accessible descriptions, state changes, cancellation, dismissal, touch, coarse pointers, all four flips, reuse and Apple shortcut labels.
TypeScript, production build, contrast tool and three consecutive default full suites passed.

## Test runs

| Run | Result | Known load-sensitive failures | Each passed alone |
| --- | --- | --- | --- |
| Initial subset | 505 passed, 21 skipped | None | N/A |
| Five workers, iteration 1 | CSS token and stacking guards, lazy desk search timing failed. All three passed after fixes | None | N/A |
| Five workers, iteration 2 | Copy count failed after adding six rows. Updated 116 to 122 | None | N/A |
| Five workers, final | 2,826 passed, 21 skipped | None | N/A |
| Default 1 | 203 files, 2,826 passed, 21 skipped | None | N/A |
| Default 2 | 203 files, 2,826 passed, 21 skipped | None | N/A |
| Default 3 | 203 files, 2,826 passed, 21 skipped | None | N/A |

## Temporary edits for evidence

No source instrumentation committed. Used a temporary Electron profile, generated WP0 PDF, offscreen Chromium and CDP mouse input.
Set theme and motion attributes in the live page and switched locale via the profile's reader preference. For the edge screenshot only, requested right placement on More to exercise a left flip.
Touch emulation reported a coarse pointer and suppressed the tooltip. The Chromium accessibility tree showed one Previous page button with description Already on the first page.
Escape dismissed the tip while the fit menu stayed open.

## Evidence index

All full screenshots are Vite dev at 1440 × 900, 1×. The comparison shows the board on the left and app on the right.
The three toolbar images cover Paper, Sepia and Dark. Other images cover Chinese keycaps, disabled detail, right-edge flip and reduced motion.

For WP13 §10.12, use auto placement in the toolbar and explicit right placement in the rail. Clamp the bubble and tail separately.
At the left edge the bubble begins at 8 px and the tail still points to the toggle. A side flip near adjacent controls can cover their icons, so reserve lateral placement for vertical rails.
