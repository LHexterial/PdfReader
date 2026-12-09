# Phase 16 · refinement details

These are the small decisions that make the redesign feel finished rather than merely restyled. Each entry lists what to do, why, where its token or rule lives, the PR that owns it, and how to check it.
Entries marked **demo** have a working card in the review board's *Details* section (`mockups/index.html#details`).
Tokens live in `tokens/tokens.next.css`, and `tools/contrast.mjs` checks every color pair named here.

## 1. Surfaces and light

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 1.1 | **Half-pixel hairlines** (demo) | 1px warm lines on 2× screens make lists read like tables | `--hairline` is 1px, and .5px under `min-resolution: 2dppx`. Every divider and outline ring uses it. High-contrast mode forces 1px | A | Token scan: no `1px solid var(--line)` outside tokens |
| 1.2 | **Desk grain** (demo) | A desk should feel like a material, not a fill | `--desk-grain`, a static 180px SVG noise tile at about 2–4% alpha, used only as the `background-image` of the desk. Panels, popovers and the PDF never carry it. Turned off under `prefers-contrast: more` and `forced-colors` | A | No repaint when scrolling (Performance panel). It must be invisible in screenshots at 50% zoom; if you can spot it, it's too strong |
| 1.3 | **Top light in the dark** | Shadows vanish on charcoal, so raised layers need another cue | `--inner-highlight` (inset 1px top line at 5%) is appended to level-2 and level-3 shadows. In light mode it is transparent | A | Dark screenshots: menus separate from panels without borders |
| 1.4 | **Warm shadows only** | Neutral black shadows look grey and dirty on ivory | Light-mode shadows use `rgb(40 30 20 / …)`. Dark mode uses black, because warm black reads as mud | A | Token scan: no `#000` or `rgb(0 0 0` in light-mode shadows |
| 1.5 | **Concentric radii** (demo) | Nested curves that don't run parallel look accidental | Inner radius = outer radius − padding: inspector 16 with 8 padding gives 8px rows, and menu 12 with 6 padding gives 8 | D, E | Review the inspector, menus and settings nav |
| 1.6 | **Scroll-edge fades** (demo) | A divider under a header is visible all the time, even when nothing is underneath | `.fade-edges` with `--ft`/`--fb` set to `--edge-fade` only while content continues in that direction (one scroll listener, rAF-throttled). The inspector, sidebar list and palette results use it | D, E | Top fade absent at scrollTop 0; bottom fade absent at the end |

## 2. Type

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 2.1 | **CJK-aware balanced titles** (demo) | `text-wrap: balance` avoids one-word last lines, but on its own it splits Chinese words ("读几 / 页") | Titles get `text-wrap: balance`. Chinese titles add `word-break: keep-all`, and the strings carry zero-width spaces (`​`) at phrase boundaries. See `copy.md` | B, C | 375px welcome screenshot: every line break falls between phrases |
| 2.2 | **No orphans in prose** | A lone character on the last line of an answer looks broken | `text-wrap: pretty` on `.answer`, notes and translations | E | Spot-check streamed answers |
| 2.3 | **Hanging quotes** (demo) | An opening quote pushes the first line in, so the left edge looks ragged | `hanging-punctuation: first allow-end` where supported, plus a `.hang` fallback (`text-indent: -.42em`) on paragraphs that start with “ or 「 | E | Left text edge is straight in Safari and Chrome |
| 2.4 | **Two kinds of figures** (demo) | Lining tabular digits shout inside serif prose; old-style digits wobble in counters | Serif prose uses `oldstyle-nums proportional-nums`. The interface (page pill, counters, times) uses `tabular-nums lining-nums` | B | The page pill doesn't change width between 9 and 10 |
| 2.5 | **Tracking by size** | Large type looks loose and tiny labels look cramped at default spacing | `--tracking-display` (−0.015em) on greetings, `--tracking-title` on titles, `--tracking-label` (+0.02em) on 12px group labels | B | Token scan: letter-spacing only via tokens |
| 2.6 | **Middle truncation** (demo) | File names differ at the end (`…-v2.pdf` vs `…-v3-final.pdf`) | A `middleEllipsis(text, width, measure)` helper (in `mockups/details.js`) keeps 60% head and 40% tail plus the extension, and the full name goes in `title`. Used for tabs, recent rows and the top-bar title | C, D | Unit test: extension kept, result fits, ellipsis appears exactly once |
| 2.7 | **Chinese–Latin spacing in copy** | Mixed strings without spaces read as one blob | Copy always puts a space between CJK and Latin or digits ("翻译与 AI", "第 3 页"), with full-width punctuation in Chinese and half-width digits | All | i18n lint: regex for CJK next to `[A-Za-z0-9]` |

## 3. Interaction

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 3.1 | **Two-layer focus ring** (demo) | A lone ring disappears on clay buttons and gets cut off at rounded corners | The rule (not a token) is `box-shadow: 0 0 0 var(--focus-ring-gap) var(--focus-gap, var(--desk)), 0 0 0 calc(gap + width) var(--focus-ring)`. Panels set `--focus-gap` to their own background. ⚠ Don't put the composite in a token: custom properties resolve where they are declared, so `--focus-gap` would freeze at `.app-shell` | A | Tab through each screen: the ring is visible on every surface |
| 3.2 | **Inputs glow, buttons ring** (demo) | A thick ring around a text field feels like an error | Fields get a hairline border toward clay plus `--composer-glow` (4px at 10–14%). Buttons get the ring. The caret is `--caret` (clay) | A, E | Contrast: caret ≥ 3:1 on `--raised` |
| 3.3 | **Tooltip warm-up** (demo) | Instant tooltips flash when the pointer passes over; slow ones make scanning a toolbar tedious | First one after `--tooltip-delay` (500ms). Within `--tooltip-cooldown` (800ms) of the last, others show after `--tooltip-warm-delay` (120ms). Shortcut shown inside. No tooltip on buttons that already have a visible label. Keyboard focus shows it too | D | Fake timers in `phase16Shell.test.tsx` |
| 3.4 | **Send becomes stop** (demo) | The stop control should be where the hand already is | While streaming, `.send.stop` is an ink circle with a 10px rounded square, same size and place. `Esc` also stops | E | `aria-label` changes between Send and Stop |
| 3.5 | **Undo instead of confirm** (demo) | Confirm dialogs train people to click "OK" without reading | Destructive but recoverable actions (delete highlight or note, remove recent, close tab) run immediately and show a toast with Undo for 5s. A hairline timer drains, pausing on hover or focus. Only irreversible actions (clear all data) keep a dialog | F | Test: undo restores; timer pauses while focused |
| 3.6 | **Disabled items explain themselves** | A grey item that does nothing is a dead end | Menu items that can't run stay visible, use `--quiet`, and say why in the label ("逐段对照（需先翻译）") | D, H | Command palette shows the same hint |
| 3.7 | **Menus open on pointerdown, act on pointerup** | Feels instant, and allows press-drag-release selection | Menus and segmented controls only. Buttons stay on click | D, F | Manual check |
| 3.8 | **Submenu safe triangle** | A diagonal move toward a submenu shouldn't close it | Hover intent cone toward the open submenu, plus a 300ms grace | D | Manual check |
| 3.9 | **Touch targets** (demo) | 32px is a good look and a poor target | Under `pointer: coarse`, `.icon-btn::before` expands the hit area to `--hit-min` (44px) without changing layout | F | Playwright mobile: tap 6px outside the glyph |
| 3.10 | **Controls aren't text** | An I-beam over a button, or selecting its label by accident, feels cheap | `user-select: none; cursor: default` on controls. Content (PDF, answers, notes, names) stays selectable | A | Drag across the toolbar: nothing gets selected |
| 3.11 | **Panels own their scroll** | Hitting the end of the inspector shouldn't scroll the PDF behind it | `overscroll-behavior: contain` on the inspector, sidebar, menus and palette | D, E | Wheel past the end: the PDF doesn't move |
| 3.12 | **Thin warm scrollbars** | Default grey gutters break the palette | `scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) transparent` | A | Visual check in both themes |
| 3.13 | **Platform-true shortcuts** | "Ctrl" on a Mac reads like a port | Render `⌘` and `⌥` on Apple platforms and `Ctrl`/`Alt` elsewhere, in every hint, tooltip and the palette. Key caps never wrap (`white-space: nowrap`) | D, H | `shortcuts.test.tsx` per platform |

## 4. Motion and time

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 4.1 | **Sequenced entrance** (demo) | Everything appearing at once feels like a page load, not an arrival | Greeting, then input, then list: fade up 6px, `--stagger` (60ms) apart, under 400ms total. Cold start only. Never on returning from a document | C | Reduced motion: instant |
| 4.2 | **Rolling page number** (demo) | A flicker of changing digits is noise; a roll shows direction | Only the changed digits roll, by `--dur-2`. Tabular digits keep the width fixed. Skipped while scrolling quickly (more than 3 pages a second), so it never animates continuously | D | Reduced motion: instant |
| 4.3 | **Loading rhythm** (demo) | A spinner that flashes for 80ms looks like a glitch | Show nothing for `--loading-delay` (300ms). Once a skeleton shows, keep it at least `--loading-min` (450ms). Skeletons use warm `--skeleton` with a slow sheen (1.6s), with no sheen under reduced motion | E | Fake timers: fast path never renders the skeleton |
| 4.4 | **Streaming that doesn't yank the page** | Auto-scrolling while someone reads earlier text is hostile | Stick to the bottom only if the reader was already within 24px of it. Otherwise show a quiet "新内容 ↓" pill | E | Test with scrollTop mid-answer |
| 4.5 | **No transition storms on theme change** | Hundreds of color transitions make the switch look slow and smeared | Add `.theme-switching` for one frame with `transition: none !important`, and let the Phase 11 wipe (`--theme-wipe`) do the animation | I | Performance: a single paint |
| 4.6 | **Relative time that stays still** | "刚刚 → 1 分钟前" ticking under the cursor is distracting | Relative under 7 days, absolute after. Update once a minute, and never while the row is hovered. The full timestamp goes in `title` | C | Unit test for the formatter |

## 5. Content and states

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 5.1 | **Empty states that guide** (demo) | "No data" is a dead end | Small drawing in the logo's line language (`brand/src/glyph.svg`, page in `--strong-line`, clay mark), one line on what appears here, one line on how to start with its shortcut | E | Each panel tab has one |
| 5.2 | **Finished documents** | A full progress bar is the least informative 100% | At 100%, a recent row swaps the bar for "✓ 已读完" in `--quiet` with a clay check | C | Visual |
| 5.3 | **Matches don't rely on color** | Clay-only highlighting fails for color-blind readers and in sepia | Palette matches use `--match-ink`, weight 560 and a thin underline. Pinyin-initial matches highlight the whole characters | H | Contrast: `--match-ink` ≥ 4.5:1 on `--raised` |
| 5.4 | **"Recent" is labelled, not just sorted** | Unexplained ordering feels random | Recently used palette actions lead, with a small "最近使用" tag | H | — |
| 5.5 | **"What's new", once** (demo) | People need to learn where things moved, without being nagged | One dismissible card after the update, never over the page, never shown again after "知道了" | I | Stored flag; test that it shows once |

## 6. System preferences

| # | Detail | Why | How | PR | Check |
| --- | --- | --- | --- | --- | --- |
| 6.1 | **More contrast** (demo) | Low-vision readers need lines and secondary text to step up | `@media (prefers-contrast: more)` darkens `--line` and `--strong-line`, raises `--muted`/`--quiet` to ≥ 4.5:1 (muted ≥ 7:1), forces 1px hairlines and turns off the grain | A | `contrast.mjs` checks the `+more` themes (221 pairs) |
| 6.2 | **Less transparency** | Frosted bars are hard to read for some people | `prefers-reduced-transparency: reduce` makes `--toolbar` solid | A | — |
| 6.3 | **Forced colors** | Windows high contrast replaces the palette | `forced-colors: active` hands the focus ring and accent to `Highlight`, and turns off the grain | A | Manual check in Windows high contrast |
| 6.4 | **Reduced motion** | Already a project rule; listed so nothing new slips through | Every demo and new motion above falls back to instant. The palette caret stops blinking | All | Existing reduced-motion tests, extended |

## Not doing (considered and rejected)

- **Sound on actions**: the project dropped sound in Phase 12, and that stays.
- **Accent-colored scrollbar or selection handles**: too much clay. Accent stays for primary, active, focus and progress (plan §2.1.2).
- **Animated gradients or shimmering borders on AI output**: it would read as imitation, and it's loud. Waiting stays three breathing dots.
- **Grain on panels or the PDF**: panels must stay clean, and the PDF is content.
