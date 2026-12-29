# WP4 · SVG plates and model trial

The v1 plate uses type `svg`, a title, optional caption and an `svg` string. The [production instructions](system-after.txt) favour structured plots and flowcharts and reserve illustrations for spatial relationships. The app only renders the rebuilt WP3 tree. Original Markdown remains available for source editing, keeping and revision. Only validated content reaches image export. The export mounts a fresh copy of the tree offscreen, uses the light palette and rasterizes it into the shared diagram frame. SVG labels in PNGs use a system sans-serif font and may have different metrics.

The XML limit remains 40,000 characters. The JSON envelope allows 82,000 characters for quoting and metadata. Other plate types retain the 16,000-character source limit. Seven model captions exceeded the common 160-character field limit, up to 511 characters. The instructions now ask for a brief caption (1–2 sentences) while the SVG caption validator allows up to 1,200 characters as a defensive limit so valid drawings are not rejected for slightly longer prose. Earlier conversation summaries include at most 160 caption characters.

## Live trial and offline review

The owner approved DeepSeek deepseek-flash with thinking disabled, 15 synthetic questions, no personal documents, a 15-request cap and no retries. The [trial runner](../../tools/svg-trial.mjs) sent the figure rules in use at the time and one explicit drawing question per call. All 15 returned a stop finish reason. Usage was 18,631 prompt tokens and 6,164 completion tokens. The run did not measure price, automatic choice of format or paper retrieval. Repeating it requires new authorization. No API key or raw response log is included.

The current [instruction snapshot](system-after.txt) includes offline changes made after the trial. The live results do not measure those revisions.

The original 15 answers were replayed locally in the production build with Electron 43 using a temporary variant of the Phase 34 loopback harness. All 15 drew and exported as PNG after the caption change, with no correction request. The initial replay revealed clipped arrows in the lever example. Its marker dimensions used hyphenated attribute names. The parser now normalizes just these two aliases and checks the numbers. A paper edge improves labels that cross lines. Both changes were checked by replaying the same answers.

| Subject | Visual review of the production drawing |
| --- | --- |
| [01 Triangle](shot-01-light.png) | Altitude and perpendicular foot are distinct. |
| [02 Tangent](shot-02-light.png) | Point P is close to the tangent. The right-angle square is on the extension. |
| [03 Rectangle](shot-03-light.png) | Both diagonals meet at the highlighted midpoint. |
| [04 Lens](shot-04-light.png) | Rays meet at F. The long caption makes this plate tall. |
| [05 Reflection](shot-05-light.png) | Rays are symmetric about the normal. The angle arcs are schematic. |
| [06 Pendulum](shot-06-light.png) | Length and deviation from vertical are clear. |
| [07 Spring](shot-07-light.png) | Wall, spring, block and direction are distinct. |
| [08 Beam](shot-08-light.png) | Pin, roller and load are visible. The arrow overlaps the beam. |
| [09 Wavefronts](shot-09-light.png) | The outward label crosses a wavefront. |
| [10 Vector](shot-10-light.png) | Dashed projections are visible. The vector label crosses the diagonal. |
| [11 Lever](shot-11-light.png) | Both force arrows are now complete. |
| [12 Beaker](shot-12-light.png) | The liquid level and submerged bulb are visible. |
| [13 Sets](shot-13-light.png) | The overlap is marked. The model answered a Chinese question in English. |
| [14 Lunar eclipse](shot-14-light.png) | The ordering is clear. The expanding shadow is misleading for the umbra. Do not use as a precise optical diagram. |
| [15 Pipe](shot-15-light.png) | The narrowing and direction are visible. |

This supports keeping SVG for simple explanatory drawings. The renderer cannot establish scientific correctness or repair a model's geometry. The screenshots show model responses and are not reference answers.

| Theme | English | Chinese |
| --- | --- | --- |
| Light | [Triangle](shot-01-light.png) | [杠杆](zh-11-light.png) · [烧杯](zh-12-light.png) |
| Sepia | [Triangle](shot-01-sepia.png) | [杠杆](zh-11-sepia.png) · [烧杯](zh-12-sepia.png) |
| Dark | [Triangle](shot-01-dark.png) | [杠杆](zh-11-dark.png) · [烧杯](zh-12-dark.png) |

PNG examples include the [lever](export-11.png) and [beaker](zh-export-12.png). Captures preceded the final switch from literal 14 px to the equivalent text-md token.

## Engineering checks

- The WP3 browser corpus still refused 44 drawings and stripped attributes from 11. No request attempts, script flags, console errors or page exceptions. The boundary check measured 3.4 ms cold and 1.5 ms warm median.
- The new [integration cases](../../../../tests/phase35Illustration.test.tsx) cover the model example, limits, refused inputs, streaming, page citations, original source, marker dimensions and notebook edits.
- TypeScript and the production build passed. Startup stayed at 766,416 B. Flow layout and drawing total 17.76 kB gzip. Compared with WP1, the shared plate entry adds about 1.5 kB. SVG added 2.12 kB to schema and 0.11 kB to shared drawing JS relative to WP2. These components total about 21.5 kB. The separate on-demand PNG exporter is 3.35 kB.
- Full Vitest run passed 4,350 tests in 306 files with two skips. The first run caught the literal font size. The final run passed the token checks.
