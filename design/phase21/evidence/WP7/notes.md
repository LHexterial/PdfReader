# WP7 · Backup and sync plates

Both tabs share a 132 × 99 slot. Only sync off has a caption.
The cloud loop runs only during sync.
Restore success plays papers-settle once and holds its final frame until leaving the tab or pane.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Remove inline loop for D3 | Also reserved feedback and history rows and both button label widths | First sync still shifted the actions and summary by 0.001448 |

## Open questions

None.

## Sizes

Raw bytes against a46803f. Entry JS 216351 → 216351, CSS 124938 → 124938. CORE_ASSETS unchanged at 36.
New lazy WorkspaceBackupModal CSS 939. Existing WorkspaceBackupModal JS 12745 → 16065, SettingsDialog CSS 13238 → 13240, ornaments CSS 8756 → 8672.

## Layout shift

Chromium 1440 × 900 at 1×, including shifts after recent input.

| Interaction | CLS total |
| --- | --- |
| Off to WebDAV | 0 |
| Start and finish first sync, repeat sync | 0 |
| Local tab, preview and restore | 0 |
| Sync under both reduced settings | 0 |

One loop animation ran during sync and unmounted at completion. Three restore animations stopped within 1250 ms. Invalid input showed an alert without a settle. Both reduced paths had zero running animations. The plate hid at container width 479 px and phone size 375 × 812, including forced colors and increased contrast. Hit audit flagged the existing 16 × 16 checkbox inside a full-width label. No new controls.

## Tests

New file `tests/phase21Backup.test.tsx`

- reuses one Cloud plate from provider off through idle and manual sync
- uses the loop when sync is already running outside the pane
- plays the settle only after restore success and resets it when leaving the tab
- removes the inline loop style

No older tests changed. Fixed a duplicate click in the repeat-restore test. Typecheck and build passed. Three consecutive full runs with five workers passed, each with 104 files and 1451 tests.

## Temporary edits for evidence

External Chromium script seeded preferences and intercepted WebDAV requests with GET 404 and write 201. Held the response for mid-sync capture. Imported an invalid file and a snapshot exported from the test workspace. No temporary edits committed.

## Evidence index

- `cloud-idle--sepia--en.png` — Cloud idle, sepia, en
- `cloud-off--dark--en.png` — Cloud off, dark, en
- `cloud-off--dark--zh.png` — Cloud off, dark, zh
- `cloud-off--light--en.png` — Cloud off, light, en
- `cloud-off--light--zh.png` — Cloud off, light, zh
- `cloud-syncing--light--en.png` — Cloud syncing, light, en
- `cloud-syncing--reduced.png` — Cloud syncing, reduced
- `local--light--en.png` — Local, light, en
- `local-restored--dark--en.png` — Local restored, dark, en
- `local-restored--reduced.png` — Local restored, reduced
