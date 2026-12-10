#!/usr/bin/env python3
"""Original score and sound design for the LexiPDF 1.0 launch film, synthesized from scratch with numpy.

    python3 score.py [out.wav]

Everything here is generated (no samples, no third-party audio), so the result is free to use.
Timings come from cues.js, the same cue sheet the picture uses. The music runs at 96 BPM in D major:
one beat = 0.625 s, one bar = 2.5 s, 12 bars = 30 s, and cuts, wipes and taps land on beats.
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SR = 48000
src = (HERE / "cues.js").read_text()
body = src[src.index("window.CUES"):]
C = json.loads(body[body.index("{"): body.rindex("}") + 1])
DUR = float(C["duration"])
BEAT = 60.0 / C["bpm"]
BAR = 4 * BEAT
N = int(DUR * SR) + SR * 4          # room for tails; trimmed at the end
rng = np.random.default_rng(1729)

music = np.zeros((2, N))
sfx = np.zeros((2, N))
dry = np.zeros((2, N))               # elements that skip the reverb (sub, kick)


# ---------------------------------------------------------------- helpers
def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def tsec(n):
    return np.arange(n) / SR


def place(buf, t, sig, gain=1.0, pan=0.0):
    """Mix a mono (or stereo) signal into buf at time t with equal-power panning (-1 left .. 1 right)."""
    i = int(round(t * SR))
    if i >= buf.shape[1]:
        return
    if sig.ndim == 1:
        a = (pan + 1) * np.pi / 4
        sig = np.vstack([sig * np.cos(a), sig * np.sin(a)]) * np.sqrt(2)
    j = max(0, -i)
    sig = sig[:, j:]
    i = max(i, 0)
    n = min(sig.shape[1], buf.shape[1] - i)
    buf[:, i:i + n] += sig[:, :n] * gain


def spectral(x, gain_fn):
    """Zero-phase filter: multiply the spectrum by gain_fn(freqs)."""
    n = x.shape[-1]
    m = 1 << int(np.ceil(np.log2(n + 1)))
    X = np.fft.rfft(x, m)
    f = np.fft.rfftfreq(m, 1 / SR)
    return np.fft.irfft(X * gain_fn(f), m)[..., :n]


def lp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def hp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order))


def bp(lo, hi, order=2):
    return lambda f: lp(hi, order)(f) * hp(lo, order)(f)


def env_adsr(n, a, d, s, r, hold):
    """Attack, decay to sustain, hold (seconds from start), release."""
    t = tsec(n)
    e = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rel = np.where(t > hold, np.exp(-(t - hold) / max(r, 1e-4)), 1.0)
    return e * rel


def shaped_noise(dur, gain_at):
    """Noise shaped frame by frame in the frequency domain: gain_at(time_fraction, freqs) -> gains."""
    n = int(dur * SR)
    W, H = 2048, 256
    x = rng.standard_normal(n + W)
    win = np.hanning(W)
    f = np.fft.rfftfreq(W, 1 / SR)
    out = np.zeros(n + W)
    norm = np.zeros(n + W)
    for s in range(0, n, H):
        X = np.fft.rfft(x[s:s + W] * win)
        y = np.fft.irfft(X * gain_at(s / n, f), W) * win
        out[s:s + W] += y
        norm[s:s + W] += win ** 2
    return (out / np.maximum(norm, 1e-3))[:n]


# ---------------------------------------------------------------- instruments
def felt_piano(m, vel=0.5, hold=None, length=None):
    """Soft, felted piano: slightly inharmonic partials, two detuned strings each, a two-stage decay and a hammer thump."""
    f0 = mtof(m)
    length = length or min(5.5, 2.2 + 3.0 * (261.6 / f0) ** 0.6)
    n = int(length * SR)
    t = tsec(n)
    B = 0.00018 * (f0 / 261.6) ** 0.7
    sig = np.zeros(n)
    tau0 = 2.6 * (261.6 / f0) ** 0.55
    for k in range(1, 14):
        fk = f0 * k * np.sqrt(1 + B * k * k)
        if fk > 9000:
            break
        amp = vel ** (1 + 0.32 * (k - 1)) / k ** 1.25
        tau = tau0 / (1 + 0.55 * (k - 1))
        decay = 0.72 * np.exp(-t / (tau * 0.35)) + 0.28 * np.exp(-t / tau)
        for cents in (-0.9, 0.7):
            ph = rng.uniform(0, 2 * np.pi)
            sig += 0.5 * amp * np.sin(2 * np.pi * fk * (1 + cents / 1731) * t + ph) * decay
    sig *= 1 - np.exp(-t / 0.0035)
    thump = rng.standard_normal(n) * np.exp(-t / 0.010) * 0.04 * vel
    sig += spectral(thump, lp(900, 2))
    if hold is not None:
        sig *= np.where(t > hold, np.exp(-(t - hold) / 0.35), 1.0)
    sig = spectral(sig, lp(1400 + 3200 * vel, 1))
    sig *= np.minimum(1, (n - np.arange(n)) / (0.05 * SR))      # no click at the end of the buffer
    return sig


def pad_voice(m, dur, attack=1.1, release=1.6, bright=1.0):
    """Warm string-like pad: band-limited saw from two detuned oscillators, gentle vibrato."""
    f0 = mtof(m)
    n = int((dur + release) * SR)
    t = tsec(n)
    vib = 1 + 0.0012 * np.sin(2 * np.pi * 4.6 * t + rng.uniform(0, 6))
    sig = np.zeros(n)
    kmax = int(min(40, 2600 * bright / f0))
    for cents in (-6, 5):
        f = f0 * (1 + cents / 1731)
        phase = 2 * np.pi * f * np.cumsum(vib) / SR + rng.uniform(0, 6)
        for k in range(1, kmax + 1):
            sig += np.sin(k * phase) / k * np.exp(-k * 0.09)
    e = np.clip(t / attack, 0, 1) ** 1.6
    e *= np.where(t > dur, np.exp(-(t - dur) / (release / 3.5)), 1.0)
    return sig * e / kmax ** 0.3


def bell(m, vel=0.5, length=3.2, ratio=3.5):
    """FM bell, its index falling as it rings."""
    f = mtof(m)
    n = int(length * SR)
    t = tsec(n)
    idx = 2.2 * vel * np.exp(-t / 0.5)
    mod = np.sin(2 * np.pi * f * ratio * t)
    sig = np.sin(2 * np.pi * f * t + idx * mod) * np.exp(-t / (length / 4.2))
    sig += 0.35 * np.sin(2 * np.pi * f * 2.01 * t) * np.exp(-t / 0.6)
    sig *= 1 - np.exp(-t / 0.002)
    return sig * vel


def sub(m, dur, vel=0.5):
    f = mtof(m)
    n = int((dur + 0.6) * SR)
    t = tsec(n)
    sig = np.sin(2 * np.pi * f * t) + 0.22 * np.sin(4 * np.pi * f * t) + 0.08 * np.sin(6 * np.pi * f * t)
    e = (1 - np.exp(-t / 0.012)) * (0.55 + 0.45 * np.exp(-t / 0.35))
    e *= np.where(t > dur, np.exp(-(t - dur) / 0.12), 1.0)
    return spectral(sig * e * vel, lp(260, 2))


def kick(vel=0.5, deep=False):
    n = int((1.2 if deep else 0.5) * SR)
    t = tsec(n)
    f = (40 if deep else 50) + (55 if deep else 75) * np.exp(-t / (0.05 if deep else 0.028))
    ph = 2 * np.pi * np.cumsum(f) / SR
    sig = np.sin(ph) * np.exp(-t / (0.55 if deep else 0.22))
    sig += spectral(rng.standard_normal(n) * np.exp(-t / 0.004), bp(800, 3000)) * 0.08
    return sig * vel


def click(vel=0.3, tone=2400, length=0.05):
    n = int(length * SR)
    t = tsec(n)
    sig = spectral(rng.standard_normal(n) * np.exp(-t / 0.0018), bp(1500, 9000)) * 0.6
    sig += np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.006) * 0.5
    return sig * vel


def tick(vel=0.05):
    n = int(0.08 * SR)
    t = tsec(n)
    return spectral(rng.standard_normal(n) * np.exp(-t / 0.014), bp(6500, 14000)) * vel


def whoosh(dur, f0, f1, peak=0.6, width=1.1):
    """Band of noise whose centre glides f0 -> f1 (log), swelling to a peak at `peak` of the duration."""
    lf0, lf1 = np.log(f0), np.log(f1)

    def g(x, f):
        fc = np.exp(lerp(lf0, lf1, smooth(x)))
        return np.exp(-0.5 * (np.log(np.maximum(f, 1) / fc) / (0.45 * width)) ** 2)
    sig = shaped_noise(dur, g)
    x = np.linspace(0, 1, len(sig))
    e = np.where(x < peak, (x / peak) ** 2.2, ((1 - x) / (1 - peak)) ** 1.6)
    return sig * e


def lerp(a, b, x):
    return a + (b - a) * x


def smooth(x):
    return x * x * (3 - 2 * x)


def pan_of(x_px):
    return float(np.clip((x_px / 1920) * 2 - 1, -1, 1)) * 0.6


# ---------------------------------------------------------------- harmony (one entry per bar)
CHORDS = [
    ("Dmaj9", [50, 57, 61, 64, 66], 38),
    ("Dmaj9", [50, 57, 61, 64, 66], 38),
    ("Dmaj7", [50, 57, 61, 66], 38),
    ("Bm9", [50, 54, 57, 61], 35),
    ("Gmaj9", [50, 54, 57, 59], 43),
    ("A6sus2", [52, 54, 57, 59], 45),
    ("D/F#", [50, 57, 61, 64], 42),
    ("Bm7", [47, 50, 54, 57], 35),
    ("Gmaj7#11", [54, 57, 59, 61], 43),
    ("Asus4-A", [52, 57, 62, 64], 45),
    ("G6-A7", [52, 55, 59, 62], 43),
    ("Dmaj9", [50, 57, 61, 64, 66], 38),
]
MELODY = {   # bar: [(beat, midi, beats, velocity)]
    2: [(0, 78, 2, .55), (2, 76, 1, .45), (3, 73, 1, .42)],
    3: [(0, 74, 2, .52), (2, 73, 1, .43), (3, 71, 1, .40)],
    4: [(0, 71, 1.5, .48), (1.5, 74, .5, .42), (2, 78, 2, .55)],
    5: [(0, 76, 3, .52), (3, 71, 1, .40)],
    6: [(0, 78, 2, .56), (2, 81, 1, .50), (3, 76, 1, .44)],
    7: [(0, 74, 2, .52), (2, 78, 1, .46), (3, 76, 1, .42)],
    8: [(0, 83, 2, .38), (2, 85, 2, .36)],
    9: [(0, 81, 1, .5), (1, 76, 1, .46), (2, 74, 1, .5), (3, 73, 1, .52)],
    10: [(0, 79, 1, .55), (1, 78, 1, .52), (2, 76, 1, .54), (3, 73, 1, .56)],
}


def compose():
    # ---- pad: a bed under everything, opening up as the film goes ----
    for b, (_, notes, _) in enumerate(CHORDS):
        start = b * BAR
        segs = [(start, BAR, notes)]
        if b == 9:
            segs = [(start, BAR / 2, [52, 57, 62, 64]), (start + BAR / 2, BAR / 2, [52, 57, 61, 64])]
        if b == 10:
            segs = [(start, BAR / 2, [52, 55, 59, 62]), (start + BAR / 2, BAR / 2, [52, 55, 57, 61])]
        if b == 11:
            segs = [(start, 3.2, [38, 50, 57, 61, 64, 66])]
        level = [0.07, 0.085, 0.15, 0.15, 0.16, 0.16, 0.17, 0.17, 0.10, 0.17, 0.19, 0.22][b]
        bright = [0.6, 0.7, 0.9, 0.9, 1.0, 1.0, 1.1, 1.1, 0.8, 1.2, 1.4, 1.2][b]
        for s, d, ns in segs:
            for i, m in enumerate(ns):
                v = pad_voice(m, d + 0.15, attack=1.6 if b < 2 else 0.5, release=1.8 if b == 11 else 0.9, bright=bright)
                place(music, s - (0.3 if b < 2 else 0.02), v, level * 0.55, pan=(-0.35 + 0.7 * i / max(1, len(ns) - 1)))
    # the very first sound: a low swell out of the black
    place(music, 0.0, pad_voice(26, 4.0, attack=2.4, release=1.2, bright=0.4), 0.06)

    # ---- prelude: one note per gesture, climbing a D major 9 ----
    for t, m, v in [(C["markGrow"], 62, .42), (C["wordSlowly"][0], 66, .40), (C["wordSlowly"][1], 69, .40),
                    (C["wordWell"][0], 73, .44), (C["wordWell"][1], 76, .46)]:
        place(music, t, felt_piano(m, v), 0.36, pan=0.15)

    # ---- arpeggio, left hand, melody from the downbeat ----
    pattern = [0, 1, 2, 3, 1, 2, 3, 2]
    for b in range(2, 11):
        start = b * BAR
        notes = sorted(CHORDS[b][1])
        if b == 9:
            halves = [[57, 62, 64, 69], [57, 61, 64, 69]]
        elif b == 10:
            halves = [[55, 59, 62, 67], [55, 57, 61, 64]]
        else:
            tones = [n + 12 for n in notes[:4]]
            halves = [tones, tones]
        if b == 8:            # the lamp: the arpeggio drops out, a few slow tones remain
            for k, m in enumerate([66, 71, 73]):
                place(music, start + k * BEAT * 1.33, felt_piano(m, .3), 0.3, pan=0.25)
        else:
            for e in range(8):
                tones = halves[0] if e < 4 else halves[1]
                m = tones[pattern[e] % len(tones)]
                v = (0.34 if e % 2 == 0 else 0.27) + (0.06 if e == 0 else 0) + 0.02 * (b - 2) / 8
                place(music, start + e * BEAT / 2, felt_piano(m, v, length=2.4), 0.30, pan=-0.1 + 0.05 * (e % 4))
        # left hand: root and fifth on the downbeat
        root = CHORDS[b][2] + 12
        place(music, start, felt_piano(root, .45), 0.4, pan=-0.3)
        place(music, start + 0.012, felt_piano(root + 7, .38), 0.32, pan=-0.2)
        for beat, m, beats, v in MELODY.get(b, []):
            place(music, start + beat * BEAT, felt_piano(m, v, hold=beats * BEAT + 0.4), 0.62, pan=0.12)

    # ---- the final chord: rolled, with the low D under it ----
    t0 = C["finalChord"]
    for i, m in enumerate([38, 50, 57, 64, 66, 69, 74]):
        place(music, t0 + i * 0.022, felt_piano(m, .62 if m > 60 else .55, length=6.0), 0.5, pan=-0.35 + 0.1 * i)
    place(music, C["markDrop"], felt_piano(81, .42, length=5.0), 0.4, pan=0.15)

    # ---- bass ----
    for b in range(2, 11):
        start = b * BAR
        root = CHORDS[b][2]
        if b == 8:
            place(dry, start, sub(root, BAR * 0.95, .18), 1.0)
            continue
        roots = [root, root]
        if b == 10:
            roots = [43, 45]
        place(dry, start, sub(roots[0], BEAT * 1.9, .34), 1.0)
        place(dry, start + 2 * BEAT, sub(roots[1], BEAT * 1.9, .30), 1.0)
    place(dry, t0, sub(26, 2.6, .40), 1.0)

    # ---- pulse: a soft heartbeat kick, light ticks on the off-beats ----
    for b in range(2, 11):
        start = b * BAR
        if b == 8:
            continue
        beats = [0, 1, 2, 3] if b == 9 else [0, 2]
        for k in beats:
            v = 0.42 if k == 0 else 0.34
            if b == 9:
                v = 0.26 + 0.05 * k
            place(dry, start + k * BEAT, kick(v), 1.0)
        if b >= 3 and b != 8:
            for e in range(8):
                if e % 2 == 1:
                    place(music, start + e * BEAT / 2, tick(0.055 if b < 9 else 0.07), 1.0, pan=0.3 if e % 4 == 1 else -0.3)
    place(dry, t0, kick(0.75, deep=True), 1.0)


def design():
    W = C["wipeDur"]
    # camera moves and wipes: air moving past the lens
    place(sfx, C["pullBack"] - 0.05, whoosh(1.4, 220, 2200, peak=0.48), 0.16, pan=0.1)
    place(sfx, C["pushWord"] - 0.05, whoosh(1.15, 400, 2600, peak=0.55), 0.10, pan=0.15)
    place(sfx, C["morph"] - 0.05, whoosh(0.75, 900, 3400, peak=0.45, width=0.8), 0.07, pan=0.3)
    place(sfx, C["collapse"], whoosh(0.85, 2600, 500, peak=0.5), 0.08, pan=-0.1)
    place(sfx, C["sepia"] - 0.05, whoosh(W + 0.3, 600, 3200, peak=0.45), 0.10, pan=0.5)
    place(sfx, C["night"] - 0.05, whoosh(W + 0.3, 400, 2400, peak=0.45), 0.11, pan=0.5)
    place(sfx, C["swoop"] - 0.05, whoosh(1.3, 1800, 260, peak=0.45, width=1.3), 0.14, pan=0.0)
    place(sfx, C["lampMove"] - 0.02, whoosh(0.7, 700, 1600, peak=0.5, width=0.7), 0.025, pan=0.4)

    # ink: a nib drawn across paper
    n = int(0.66 * SR)
    t = tsec(n)
    grain = np.abs(rng.standard_normal(n)) ** 2 * (0.6 + 0.4 * np.sin(2 * np.pi * 37 * t + rng.uniform(0, 6)))
    scratch = spectral(rng.standard_normal(n) * grain, bp(2200, 7500)) * np.sin(np.pi * np.clip(t / 0.66, 0, 1)) ** 0.7
    place(sfx, C["ink"], scratch, 0.05, pan=0.3)

    # ribbon: a soft fall of cloth
    n = int(0.4 * SR)
    t = tsec(n)
    flup = spectral(rng.standard_normal(n), lp(900, 2)) * np.exp(-t / 0.06)
    flup += np.sin(2 * np.pi * np.cumsum(70 + 60 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.09) * 0.6
    place(sfx, C["ribbon"] + 0.06, flup, 0.12, pan=0.55)

    # selection, card, button
    place(sfx, C["select"], click(0.12, 3000), 1.0, pan=0.2)
    place(sfx, C["lookupIn"], whoosh(0.35, 1200, 4200, peak=0.6, width=0.7), 0.05, pan=0.3)
    place(sfx, C["press"] - 0.01, click(0.22, 1800), 1.0, pan=0.25)
    place(sfx, C["press"] + 0.07, click(0.10, 2400), 1.0, pan=0.25)

    # the word flies to the notebook: a rising glint, then a bell on arrival
    dur = C["land"] - C["fly"]
    n = int((dur + 0.1) * SR)
    t = tsec(n)
    x = np.clip(t / dur, 0, 1)
    f = np.exp(lerp(np.log(mtof(76)), np.log(mtof(88)), smooth(x)))
    glint = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * x) ** 1.5 * 0.5
    glint += whoosh(dur + 0.1, 3000, 8000, peak=0.7, width=0.6) * 0.6
    stereo = np.vstack([glint * np.cos(lerp(0.9, 0.45, x)), glint * np.sin(lerp(0.9, 1.15, x))])
    place(sfx, C["fly"], stereo, 0.09)
    place(sfx, C["land"], bell(88, .5, 3.0), 0.13, pan=0.5)
    place(sfx, C["land"], bell(76, .35, 2.4), 0.08, pan=0.5)

    # tab click as Lookup turns into Page Bilingual
    place(sfx, C["morph"] + 0.02, click(0.13, 2600), 1.0, pan=0.25)

    # the translation streams in: tiny key ticks, one per character
    chars = 88
    for i in range(chars):
        tt = C["streamStart"] + (C["streamEnd"] - C["streamStart"]) * (i + rng.uniform(-0.3, 0.3)) / chars
        place(sfx, tt, click(rng.uniform(0.025, 0.045), rng.uniform(2800, 4200), 0.03), 1.0, pan=rng.uniform(0.15, 0.55))
    place(sfx, C["para2"], whoosh(0.3, 1500, 4000, peak=0.5, width=0.6), 0.04, pan=0.4)

    # the card settles back into its paragraph
    place(sfx, C["collapse"] + 0.68, click(0.08, 900, 0.08), 1.0, pan=-0.2)

    # reading lamp: a switch, then warmth
    place(sfx, C["lampOn"] - 0.03, click(0.20, 1300, 0.06), 1.0, pan=0.35)
    place(sfx, C["lampOn"] + 0.02, click(0.12, 900, 0.06), 1.0, pan=0.35)
    for i, m in enumerate([74, 78, 83]):
        v = pad_voice(m, 1.6, attack=0.5, release=1.5, bright=0.7)
        place(sfx, C["lampOn"] + 0.05 + i * 0.07, v, 0.016, pan=0.2 + 0.2 * i)
    place(sfx, C["lampFlood"], whoosh(0.9, 500, 5000, peak=0.65, width=1.2), 0.08, pan=0.2)
    for i, m in enumerate([78, 81, 85]):
        place(sfx, C["lampFlood"] + 0.25 + i * 0.05, bell(m, .2, 2.2, ratio=2.0), 0.03, pan=-0.2 + 0.3 * i)

    # colophon: a small chime as the leaves unfurl
    place(sfx, C["colophon"], bell(86, .3, 2.6, ratio=2.0), 0.08, pan=0.25)
    place(sfx, C["colophon"] + 0.11, bell(81, .25, 2.4, ratio=2.0), 0.06, pan=0.3)

    # riser into the end card, then the sting on the logo's clay mark
    rs = C["finalChord"] - 2.0
    riser = whoosh(2.0, 300, 7000, peak=0.985, width=1.4)
    riser *= np.linspace(0, 1, len(riser)) ** 1.5
    place(sfx, rs, riser, 0.14, pan=0.0)
    place(sfx, C["endReveal"], whoosh(1.6, 4000, 900, peak=0.3, width=1.6), 0.06, pan=0.0)
    place(sfx, C["markDrop"], bell(86, .55, 4.5, ratio=2.0), 0.15, pan=0.05)
    place(sfx, C["markDrop"], click(0.09, 2200), 1.0, pan=0.05)


def hall_ir(length=3.2, rt_low=2.7, rt_high=1.1):
    n = int(length * SR)
    t = tsec(n)
    ir = np.zeros((2, n))
    for ch in range(2):
        noise = rng.standard_normal(n)
        low = spectral(noise, lp(1800, 2)) * np.exp(-6.9 * t / rt_low)
        high = spectral(noise, hp(1800, 2)) * np.exp(-6.9 * t / rt_high)
        ir[ch] = (low + 0.6 * high) * (1 - np.exp(-t / 0.012))
        for d, g in [(0.011, .5), (0.019, .4), (0.027, .33), (0.041, .26), (0.053, .2)]:
            ir[ch, int((d + 0.004 * ch) * SR)] += g * (1 if rng.random() > .5 else -1) * 6
    pre = int(0.022 * SR)
    ir = np.pad(ir, ((0, 0), (pre, 0)))[:, :n]
    return ir / np.sqrt(np.sum(ir ** 2) / 2)


def convolve(x, ir):
    n = x.shape[1] + ir.shape[1]
    m = 1 << int(np.ceil(np.log2(n)))
    out = np.zeros((2, x.shape[1]))
    for ch in range(2):
        y = np.fft.irfft(np.fft.rfft(x[ch], m) * np.fft.rfft(ir[ch], m), m)
        out[ch] = y[:x.shape[1]]
    return out


def main(out_path):
    compose()
    design()
    ir = hall_ir()
    mus = music + 0.30 * convolve(spectral(music, hp(180, 1)), ir)
    fx = sfx + 0.22 * convolve(spectral(sfx, hp(250, 1)), ir)
    mix = mus * 0.9 + fx * 2.8 + dry * 0.65
    mix = spectral(mix, hp(28, 2))
    # trim to the film, fade the last half second, soft-clip, normalise
    mix = mix[:, :int(DUR * SR)]
    fade = int(0.6 * SR)
    mix[:, -fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    mix[:, :int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))
    mix /= np.max(np.abs(mix)) + 1e-9
    mix = np.tanh(1.4 * mix) / np.tanh(1.4)
    mix *= 10 ** (-2.0 / 20)
    pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16).T.copy()
    with wave.open(str(out_path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(f"wrote {out_path}  ({DUR:.1f} s, {SR} Hz stereo)")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "score.wav")
