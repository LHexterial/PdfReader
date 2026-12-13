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

One older test changed: the repeat-restore test clicked Restore twice, which the new in-flight guard rightly ignores, so the duplicate click was removed. Typecheck and build passed. Three consecutive full runs with five workers passed, each with 104 files and 1451 tests.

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

## Post-review revision

The 132 × 99 slot pushed the Cloud tab past the settings pane at 1440 × 900. Both plates are now 96 × 72, with the caption row only where it exists and a tighter gap above the actions. At 1440 × 900 the Cloud tab fits in en and zh, scroll height equal to client height. The Local tab still scrolls by 43 px in en (646 against 603). Before Phase 21 it fit with 37 px to spare, so any plate above its intro needs a layout change there. This was first recorded as an open deviation.

Final revision: both tabs now open with their text on the left and the 96 × 72 plate in a fixed 96 px column on the right, with a 16 px gap and top edges aligned (`.backup-lead`). The "sync is off" caption became the first line of the text column. The plate is hidden below a 480 px container or a 760 px window, and the text then takes the full row.

| Check | Result |
| --- | --- |
| 1440 × 900 and 1024 × 768, en and zh, Light, Sepia and Dark, both tabs | Settings content does not scroll |
| Text column at 1440 × 900 | 491 px wide. Cloud is 88 px tall in en and 70 px in zh. Local is 91 px in en and 91 px in zh |
| Toggle sync provider Off ↔ GitHub Gist (zh) | Lead row stays 72 px tall |
| Toggle sync provider (en) | The caption makes the text column taller than the plate, so content below moves 16 px. This happens only in response to the user's own choice |
| Narrow pane, 512 px wide | Plate hidden, text full width |

`phase21Backup` now requires exactly one plate per tab, as the last child of the lead after the text.

The five backup and sync plates carry `data-fixed-stroke`, so their lines stay 1.5 px at the smaller size. None of them uses `m-draw`. `papers-settle` moves with `m-settle` and `loop-sync` with `m-loop-travel`, so fixed-width strokes don't distort a dash animation. §4.2 limits fixed strokes to still art, so this is an extension of that rule.
