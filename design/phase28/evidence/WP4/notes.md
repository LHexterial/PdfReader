# WP4 · Smart page input

Built from 793ecaa. Ctrl/⌘ + G and the palette focus the original page field. Arrow keys select a location, Tab fills its label, Enter follows it and Escape restores the current page. The field also accepts wheel steps after a 300 ms dwell.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Combobox inside the popup | Keep one editable combobox in the toolbar, repeat the query in the popup with aria-hidden | Preserve focus, input method composition, field width and the existing shortcut. A lazy field itself was unavailable on first open in the Desk test. |
| Board shows printed page first and six readings of 3 | File page first, then a distinct printed page and numbered section. An explicit object query loads the index. | Preserve numeric Enter navigation and the W8 on-demand rule. No background indexing for ordinary page jumps. |
| TopBar page field only | Load RollingDigits lazily for both existing toolbar uses with static digits while loading | The synchronous page field and lazy finder otherwise exceeded the entry budget. |
| Wheel steps do not write history | Extend the existing go action with optional skipHistory and pass it only for wheel steps | Ordinary jumps always pushed to history. The wheel still uses normal viewport navigation. |
| Use Phase 24 references | Also recognize numbered display equations in referenceIndex when the expression and number share a baseline | The paper places (5) separately and has no Equation caption. Bare numbers on unrelated lines remain excluded. |

## Approvals

No additional approvals requested.

## Open questions

None blocking. The paper contains i–iv and Table 1. See the fixture coverage below.

## Contracts

ParsePageQuery, PageQuery, ResolveLocation, LocationContext, LocationCandidate, Command, Placeholder, getPageLabels and getReferenceIndex. No frozen signatures changed. The catalogue loads locationCommand. Without arguments it focuses the input. With a query and context it delegates to resolveLocation.

## Sizes

First-load JS 758,547 → 758,259 B. Entry CSS 130,549 → 130,566 B. CORE_ASSETS unchanged.
Raw / gzip bytes from the production build and gzip of each file

| Asset | Raw | Gzip |
| --- | ---: | ---: |
| PageFinder JS | 5849 | 2692 |
| location including pageQuery | 3393 | 1561 |
| PageFinder CSS | 2026 | 814 |
| Finder total | 11268 | 5067 |
| Existing RollingDigits, now lazy | 1433 | 738 |

## Performance

Node 26 with Vite SSR modules, 1,000 page labels and 1,000 numbered headings. Mean parse time across 10,000 calls per query was below 0.001 ms for 12, 3.2, sp and 图 3. After 20 warmups, p95 of 100 resolutions was 0.513 ms for 12, 0.141 ms for 3.2 and 0.841 ms for sp. Budgets are 1 and 16 ms. Object indexing is separate.

## Layout shift

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| Open, change between numeric, section, pending index, figure, equation and table, close, reopen with reduced motion and close | Electron 43 Chromium, 1440 × 900 | 0 | 0 |

PerformanceObserver counted layout-shift entries including recent input. Navigation width stayed 146 px. On the original paper §3.2 and Equation (5) resolved to page 9, Figure 3 to 10, Table 1 to 11, file page 12 to 12 and printed 12 to 16. The existing canvas render tests were unchanged.

## Tests

- phase28PageQuery.test.ts covers numeric ambiguity, W8 in both locales, conditional index loads, invalid inputs, ordering and bounds, equation placement, wheel history, registry dispatch and cancellation. Synthetic labels include A-3 and S4. A synthetic index supplies Table 2.
- phase28PageFinder.test.tsx covers focus and completion, keyboard navigation, Escape, status and stale results, wheel timing and click navigation with a vertical target.
- phase28Commands.test.tsx excludes resolve_location from the unimplemented command assertion.
- TypeScript, production build, contrast.py and git diff --check passed.

## Test runs

The first parser test failed on the missing module. The first UI integration run exposed the lazy field issue. Both passed after implementation and the synchronous field fix.

| Run | Result | Load-sensitive failures | Recheck |
| --- | --- | --- | --- |
| Initial full | 3 failed, 2912 passed, 17 skipped | None | All three CSS guards passed after replacing kit shadows with shared tokens and applying scroll-area. |
| Final defaults 1–3 | Three consecutive passes with 12 s between runs. 207 files, 2918 passed, 17 skipped each. 15.22, 15.28 and 15.48 s. | None | No retries |

## Temporary edits for evidence

An offscreen Electron profile used focus emulation and its own reader settings for locale and theme. The loading screenshot delayed requestIdleCallback by 800 ms. The reduced capture set data-motion on the root. A temporary copy of the generated paper used a Roman /PageLabels tree throughout so xii exists on page 12. Neither script nor PDF was committed. The original generator and original PDF were unchanged.

## Evidence index

- finder-label--paper--en.png shows xii on the temporary label variant.
- finder-figure--dark--zh.png shows 图 3 on the paper.
- finder-section--sepia--en.png shows the inferred 3.2 heading and dot leader.
- finder-looking--paper--en.png shows the pending reference lookup.
- finder--reduced.png shows both readings of 12 under reduced motion.
- page-finder--board-vs-app.png compares the board on the left with the paper on the right, both querying 3.
