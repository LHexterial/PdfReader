# WP2 · Plate frame and states

The answer parser tracks open and closed plate fences. StudyResponse loads the frame on demand. ChatPanel supplies only the live flag here, as required by WP2 step 9. Stable actions and page order isolate the frame from changing context objects.
The drawing area is reserved for WP3. Source is read-only. Manual correction is tested with a host and awaits WP6 in the app.

## Checks

- `npx vitest run tests/phase34Plate.test.tsx tests/phase32SetText.test.tsx` checks the same DOM node, zero extra parses or title reads over 200 pieces, no active markup, focus, states and the original set-text suite.
- In the built app, Electron with the generated paper and mock replies showed the failed and newer states in light, dark and sepia, each in English and Chinese. Two crops are attached. Other states were exercised in component tests. Cutoff removed the incomplete plate.
- Startup stayed 766,354 B. Vite gzip sizes in kB changed from 3.41 to 3.75 for StudyResult, from absent to 3.16 JS and 2.62 CSS for Plate, plus shared schema 4.14. DockPane stayed at 13.05. Passing the shell UI through StudyResult avoids duplicating its preload list.
- The first suite flagged slider styling and the scroll area. The thumb now follows the control token and uses a border and focus outline. The source uses the shared scrollbar. No guard changed.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs`, `npm run build` passed. `npx vitest run` passed 4,235 tests with two skipped in 28.65 s.

Open points — theme screenshots cover the failure pair. Sliders and export come later.
