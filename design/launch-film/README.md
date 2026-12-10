# LexiPDF 1.0 launch film

A 30-second film at 1920 × 1080 and 60 fps, with an original synthesized score. The music is in D major at 96 BPM, so one beat is 0.625 s and one bar is 2.5 s. Cuts, taps, wipes and the logo sting land on beats. The product itself stays silent (STYLE_GUIDE §12). The sound belongs to the film only.

| Time | Picture | Sound |
| --- | --- | --- |
| 0–4.3 s | *Read slowly. Read well.* Letters rise out of blur on charcoal and the tracking tightens. The clay margin mark from the logo springs in. | A low swell. One felt-piano note per gesture climbs a D major 9 chord. |
| 4.3–9.5 s | Match cut: the camera pulls back and the mark becomes a margin note on a page. Light spreads from above with a warm bloom and a sheen crosses the paper. A highlight inks in and the ribbon drops. **A desk for close reading.** | A whoosh into the downbeat at 5.0 s. Pulse, bass, arpeggio and melody enter. Nib scratch, cloth fall. |
| 9.5–14.4 s | The camera pushes in on *palimpsest*. The Lookup card rises and **Save word** ripples. The word arcs into Vocabulary and the count springs from 128 to 129. **Every word, within reach.** | A tick on selection, a button click, a rising glint, and a bell as the word lands. |
| 14.4–18.8 s | The card morphs into Page Bilingual as the tab underline slides across. The Chinese translation streams in behind a clay caret. **Two languages. One page.** | A tab click and a swish. Soft key ticks, one per character. |
| 18.8–22.5 s | The card folds back into its paragraph. The reading lamp lights ¶ 2, follows the reading to ¶ 3, then floods the page. **A lamp for the paragraph you’re on.** | The band drops out. A lamp switch, warm shimmer, and an airy rise as the light floods. |
| 22.5–25 s | Theme wipes from the top right, each led by a soft edge: Paper → Sepia → Night | A whoosh on each wipe, and the pulse builds. |
| 25–27.4 s | The camera swoops to the end of the document and the leaf colophon unfurls. **Yours, and only yours.** | A deep swoop, a small chime, and a riser. |
| 27.4–30 s | Light comes up on the end card. The logo draws itself and its clay mark drops in on the beat with a sheen. **LexiPDF 1.0**, then *Read slowly. Read well.* | The final rolled chord with a sub boom, and a bell sting on the clay mark. |

The camera has a slight handheld drift, and film grain runs at 24 fps. Motion blur is adaptive. The page reports its fastest on-screen motion (`window.motionAt`), and the renderer takes enough sub-frames across a 180° shutter (up to 32) to keep each step under 1.5 px. It then averages them in linear light, so fast moves streak smoothly while still frames cost a single capture.

## Files

- `cues.js` holds every timing. Both the picture and the score read it, so edit timings here.
- `index.html` is the picture. Every frame is a pure function of time (`draw(t)`). Open the file in a browser to watch it loop silently in real time.
- `score.py` is the music and sound design, synthesized with numpy alone: felt piano, pad, bass, kick, ticks, FM bells, filtered-noise whooshes and a synthetic hall reverb. It uses no samples, so the audio is free of third-party licences.
- `render.mjs` captures the frames with headless Firefox, blends the motion-blur sub-frames, encodes H.264 and muxes in `score.wav` as AAC.
- `fonts/` holds the bundled Newsreader and DM Sans. Chinese uses the system Noto Serif CJK SC.
- `lexipdf-1.0-launch.mp4` is the finished film.

## Re-render

```sh
python3 score.py                                             # writes score.wav (about 10 s)
mkdir -p /tmp/pptr && npm i --prefix /tmp/pptr puppeteer-core
PUPPETEER_DIR=/tmp/pptr node render.mjs                      # full film with audio, about 15 min
PUPPETEER_DIR=/tmp/pptr node render.mjs --subframes 1        # no motion blur, about 3× faster
PUPPETEER_DIR=/tmp/pptr node render.mjs --stills 5,12.6,20.5 # PNG stills into ./stills
```

To change the copy, edit `CAPTIONS` in `index.html`. Camera moves are in `buildKeys()`. The harmony and melody are `CHORDS` and `MELODY` in `score.py`.
