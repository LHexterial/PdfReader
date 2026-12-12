# WP10 · About

About is the eighth and last Settings tab on desktop and phones, with an entry in the command palette.
The lazy colophon reads the version from package.json and lists the ten runtime packages.
The page mark and spine label are still. The four corners use neutral ink.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Include all runtime packages and two named fonts | Displayed the two Fontsource package IDs beside the font names | Each package appears once |
| Use the development app | Used isolated Chromium with Vite on port 5190 | The branch had a separate checkout |

## Open questions

None. Each package license was read from its installed manifest. The 20 KaTeX TTF notices identify OFL-1.1 for the fonts. The katex package identifies MIT for the software.

## Sizes

Raw bytes against da8305a. Entry JS 217464 → 217472, CSS 125026 → 125026, ornaments CSS 8672 → 8672. AboutPane adds 3051 JS and 1988 CSS. Shared page-mark JS is 413 bytes. All three assets remain outside the 36 CORE_ASSETS entries. The production chunk contains the version string and omits the rest of the manifest.

## Layout shift

| Interaction | CLS total including recent input |
| --- | ---: |
| Select About from another pane in all three themes and both languages | 0 |
| Phone list to About and back | 0 |
| Increased contrast or forced colors | 0 |

At 1280 × 800 the 660 px dialog contained all eight rows without scrolling (nav 658 px client and scroll height). At 375 × 812 the list had eight rows. About added no hit-audit findings or external requests. The existing Backup checkbox was reported separately. All six ornaments were still. Opening About by way of the palette exposed a shared closing issue. Settings and palette exit shifted by 0.095287 and 0.012020 respectively, also seen with General. Moving grid and flex layout properties outside the open selector reduced both measurements to zero in a browser trial. The two reduced-motion paths also exposed a 0.001158 shift of the tab indicator and a 0.004309 shift of the Backup footer on initial loading. WP11 fixed all four shifts and repeated the checks on v0.12.0. See [the final measurements](../WP11/notes.md).

## Tests

New file `tests/phase21About.test.tsx`

- opens the eighth tab from the desktop list and labels the pane and dialog
- opens the eighth tab from the phone list and labels the pane and dialog
- opens About from the Settings group in the command palette
- credits every runtime package with its installed license and separates KaTeX fonts

Updated `tests/phase16Settings.test.tsx` for the eighth item, End target, heading and keyboard wraparound. Nine focused tests and three consecutive full runs passed (108 files and 1473 tests each). Type checking and production build passed. Contrast suites passed 221/221 and 45/45. Spacing audit found 38 off-grid values and no unmarked declarations.

## Temporary edits for evidence

External Playwright scripts set preferences in disposable contexts and tried dialog exit styles in memory. No scripts or fixtures were committed.

## Evidence index

All seven screenshots were recaptured on the integrated v0.12.0 build. The branch measurements above refer to WP10 before the release bump.

- `about--light--en.png` and `about--light--zh.png` — Light desktop
- `about--sepia--en.png` and `about--sepia--zh.png` — Sepia desktop
- `about--dark--en.png` and `about--dark--zh.png` — Dark desktop
- `about-phone--light--en.png` — Light phone detail

